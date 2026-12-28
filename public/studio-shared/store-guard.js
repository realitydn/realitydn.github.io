/* ============================================================
   REALITY STUDIOS — when the browser's storage doesn't answer
   ------------------------------------------------------------
   A transaction that another tab, or the browser itself, never finishes
   leaves every later one on the same object store waiting: no error, no
   event, no end. So nothing that matters may wait on a store without a
   limit. This is that limit, once, for every Studio that needs it
   (blobs.js: Poster's photos; print-store.js: Print's photos, and its
   sheet and templates). First written for blobs.js, 28.12.26.

   guardStore({ db, store, stalled, back })
     db     — () => an openDB handle of this guard's OWN: a probe drops the
              connection and opens a fresh one, under nobody else's feet
     store  — the one object store it watches (locks are per store)
     stalled, back — what the console says
     .run(mode, fn)   → like db.tx(store, mode, fn), but REJECTS with an error
                        isStall() knows once nothing has moved for LIMIT_MS,
                        having aborted its transaction so nothing of ours stays
                        queued. While the store counts as stalled it rejects at
                        once: one slow answer never adds a wait to every call.
     .stalled(mode)   → true while it does ('readonly' | 'readwrite')
     .watch()         → treat it as stalled from here (an open that failed),
                        and keep looking until it works
     .onHealth(fn)    → fn('stalled' | 'back'), for telling a person: 'stalled'
                        only once a probe has failed too; 'back' always, for
                        whatever couldn't be read meanwhile. Returns its own undo.
     .onClear(fn)     → fn() when reads and writes both work again: the moment to
                        save what waited

   Reads and writes stall separately: a long read elsewhere holds up only the
   writes. A stall means "can't say", which is never "isn't there".
   ============================================================ */
const LIMIT_MS = 2500, TICK_MS = 250;            // nothing moved for this long = not answering
const PROBE_MS = 1200, PROBE_EVERY_MS = 3000;    // how long a probe waits, and how often one goes

function isStall(e){ return !!e && e.name==='PhotoStoreStalled'; }
function stallError(){ const e = new Error('the store is not answering'); e.name = 'PhotoStoreStalled'; return e; }

function guardStore({ db, store, stalled:saysStalled, back:saysBack }){
  const _stalled = { readonly:false, readwrite:false };
  let _moved = 0;                                // when anything here last got an answer

  function attempt(mode, fn, limit){
    return new Promise((res, rej)=>{
      let t = null, over = false, waited = 0, last = performance.now(), seen = _moved;
      /* only the time this page was running counts: a laptop that slept, a long
         render or a question box left open is not the store being slow */
      const iv = setInterval(()=>{
        const now = performance.now(), gap = Math.min(now - last, TICK_MS*2); last = now;
        if(_moved!==seen){ seen = _moved; waited = 0; return; }
        waited += gap;
        if(waited < limit) return;
        end(); if(t){ try{ t.abort(); }catch(e){} }
        rej(stallError());
      }, TICK_MS);
      const end = ()=>{ over = true; clearInterval(iv); };
      db().tx(store, mode, s=>{
        t = s.transaction;
        if(over){ t.abort(); return; }
        return fn(s);
      }).then(v=>{ if(over) return; end(); _moved = performance.now(); res(v); }, e=>{ if(over) return; end(); rej(e); });
    });
  }
  function run(mode, fn){
    if(_stalled[mode]) return Promise.reject(stallError());
    return attempt(mode, fn, LIMIT_MS).catch(e=>{ if(isStall(e)) stall(mode); throw e; });
  }

  const _health = new Set(), _clear = new Set();
  let _said = false, _probing = false;
  const each = (set, v)=> set.forEach(fn=>{ try{ fn(v); }catch(e){ console.warn('[store] a listener failed', e); } });
  function onHealth(fn){ _health.add(fn); if(_said) fn('stalled'); return ()=>{ _health.delete(fn); }; }
  function onClear(fn){ _clear.add(fn); return ()=>{ _clear.delete(fn); }; }
  function stall(mode){
    _stalled[mode] = true;
    if(mode==='readonly') _stalled.readwrite = true;   // whatever holds up a read holds up a write
    if(!_probing){ _probing = true; probe(); }
  }
  async function probe(){
    for(;;){
      db().reset();   // this page's own connection may be the thing that is stuck
      try{
        await attempt('readonly', s=>{ s.count(); }, PROBE_MS);
        if(_stalled.readonly){ _stalled.readonly = false; each(_health, 'back'); }
        await attempt('readwrite', s=>{ s.count(); }, PROBE_MS);
        _stalled.readwrite = false; _probing = false;
        if(_said){ _said = false; console.info(saysBack); }
        each(_health, 'back'); each(_clear);
        return;
      }catch(e){}
      /* said only once a probe has failed too: a hiccup nobody needs to hear about */
      if(!_said){ _said = true; each(_health, 'stalled'); console.info(saysStalled); }
      await new Promise(r=>setTimeout(r, PROBE_EVERY_MS));
    }
  }

  return { run, onHealth, onClear, stalled:(mode)=>_stalled[mode||'readonly'], watch:()=>stall('readonly') };
}

export { guardStore, isStall };

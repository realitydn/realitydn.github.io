/* ============================================================
   REALITY PRINT STUDIO — storage: the sheet and "My templates"
   ------------------------------------------------------------
   Both are records in 'reality-print' ('doc' and 'templates' in the
   kv store; print-store.js has the schema). They used to be in
   localStorage, which Poster and Schedule fill too; what is still
   there is moved across, and removed only once it is safely in.

   WHEN THE BROWSER DOESN'T ANSWER (28.12.26). Reads and writes give up
   after a limit (../studio-shared/store-guard.js) and this goes into
   HELD: the work is written to a journal of this tab's own in
   localStorage instead, and brought back into the store when it answers
   again, now or on a later load. The rule: neither what was stored nor
   what was made meanwhile is ever overwritten by the other.
     • The journal is a new key per tab, never the old doc key: that one
       is dropped when the store already has a sheet.
     • It says which stored sheet it follows on from (\`base\`). The store
       still has that one → the journal replaces it, as a normal save would.
       It has ANY OTHER sheet (this tab never got to read it, or another
       tab saved since) → that one goes to My templates first.
     • Templates merge by id: stored ones this tab never saw are kept.
     • Both happen in ONE transaction (print-held.js reconcile), and the journal is
       removed only after it has landed.

   PrintDocs
     .load()        → { doc, tpls, backend:'idb'|'held', kept:[names], turn }
                      'held' = the store didn't open: doc is the newest
                      journal if there is one, else null
     .saveDoc(doc, turn) · .saveTpls(list, turn) → `turn` is the one its boot
                      came with: after 'opened', a last word from the screen
                      being replaced must not land on the sheet replacing it.
                      Resolve once it is stored OR in the
                      journal (held() says which); reject when it is neither
     .held()        → true while the journal is in use
     .heldDocs()    → the sheets and templates in every tab's journal
     .onHealth(fn)  → fn('stalled' | 'back'), store-guard.js
     .onEvent(fn)   → { type:'opened', boot }  the store opened late, and this
                          sheet hasn't been touched: show the stored one
                      { type:'settled', tpls, kept }  what was held is stored
   reconcile() is pure: print-held.js, checked by scripts/selftest.mjs.
   ============================================================ */
import { makeWriter } from '../studio-shared/store.js';
import { guardStore, isStall } from '../studio-shared/store-guard.js';
import { reconcile, sig, ids } from './print-held.js';
import { PrintImg, printDB, KV } from './print-store.js';

const LS_DOC='reality-print-doc-v1', LS_TPL='reality-print-templates-v1', LS_HELD='reality-print-held-v1:';
const JOURNAL_MS=600;      // a save not answered by then is written to the journal as well
const HELD_EVERY_MS=250;   // how often the journal is written while editing
const RETRY_MS=10000;

/* ---- localStorage: the old copies, and the journals ---- */
function lsGet(k){ try{ return localStorage.getItem(k); }catch(e){ return null; } }
function lsDrop(k, was){ try{ if(was===undefined || localStorage.getItem(k)===was) localStorage.removeItem(k); }catch(e){} }
function parse(s){ try{ return s ? JSON.parse(s) : null; }catch(e){ return null; } }
let _key=LS_HELD+Date.now().toString(36);
try{ _key=LS_HELD+window.crypto.randomUUID(); }catch(e){}
function readLegacy(){
  const d=lsGet(LS_DOC), t=lsGet(LS_TPL), doc=parse(d), tpls=parse(t);
  return { doc: doc && typeof doc==='object' ? doc : null, tpls: Array.isArray(tpls) ? tpls : null,
           drop:()=>{ if(doc) lsDrop(LS_DOC, d); if(Array.isArray(tpls)) lsDrop(LS_TPL, t); } };
}
function readHeld(){   // every OTHER tab's journal, oldest first
  const out=[];
  try{ for(let i=0;i<localStorage.length;i++){ const k=localStorage.key(i);
    if(!k || k.indexOf(LS_HELD)!==0 || k===_key) continue;
    const raw=lsGet(k), h=parse(raw); if(h && (h.doc || h.tpls)) out.push(Object.assign(h, { drop:()=>lsDrop(k, raw) })); } }catch(e){}
  return out.sort((a,b)=>a.at-b.at);
}

/* ---- this tab ---- */
const db=printDB();
const kv=guardStore({ db:()=>db, store:KV,
  stalled:'[print] storage is not answering; the sheet is kept in a journal.',
  back:'[print] storage is answering again.' });
const _subs=new Set();
const emit=(ev)=> _subs.forEach(fn=>{ try{ fn(ev); }catch(e){ console.error(e); } });
let _held=false, _opened=false, _settling=false, _epoch=0;
let _doc=null, _docDirty=false, _base=[];           // the newest sheet; is it stored; the stored one it follows
let _tpls=null, _tplsDirty=false, _tplBase=[];      // the same for the list; ids this tab has seen stored
let _journaled=false, _turn=1;

function journal(){   // throws when localStorage refuses, on purpose
  if(!_docDirty && !_tplsDirty) return;
  localStorage.setItem(_key, JSON.stringify({ at:Date.now(), base:_base.map(sig), doc:_docDirty?_doc:null,
    tpls:_tplsDirty?_tpls:null, tplBase:_tplBase }));
  _journaled=true;
}
function journalQuietly(){ try{ journal(); }catch(e){ console.warn('[print] the journal did not save', e); } }
/* after a save lands: the journal goes, or is written again with only what is
   still waiting — an old sheet left in it would come back over a newer one */
function clean(){
  if(!_journaled) return;
  if(_docDirty || _tplsDirty){ journalQuietly(); return; }
  lsDrop(_key); _journaled=false;
}
window.addEventListener('pagehide', journalQuietly);   // closed with a save still on its way

function hold(){ if(!_held){ _held=true; _epoch++; } }
function stored(r){ _opened=true; _base=r.doc==null?[]:[r.doc]; _tplBase=ids(r.tpls); }

/* one transaction: read both, work out what they should be, write what changed */
function settleTx(helds, legacy){
  return kv.run('readwrite', s=>{
    const out={}, a=s.get('doc'), b=s.get('templates');
    b.onsuccess=()=>{
      const was={ doc:a.result==null?null:a.result, tpls:b.result==null?null:b.result };
      Object.assign(out, reconcile(was, helds, legacy));
      if(out.doc!==was.doc) s.put(out.doc, 'doc');
      if(out.tpls!==was.tpls) s.put(out.tpls, 'templates');
    };
    return out;
  });
}

async function load(){
  const legacy=readLegacy(), helds=readHeld();
  try{
    let r;
    if(helds.length || legacy.doc || legacy.tpls){
      r=await settleTx(helds, legacy);
      helds.forEach(h=>h.drop()); legacy.drop();
    } else {
      let a, b; await kv.run('readonly', s=>{ a=s.get('doc'); b=s.get('templates'); });
      r={ doc:a.result==null?null:a.result, tpls:b.result==null?null:b.result, kept:[] };
    }
    stored(r);
    return { doc:r.doc, tpls:r.tpls, kept:r.kept, backend:'idb', turn:_turn };
  }catch(e){
    console.warn('[print] the saved sheet did not open', e);
    _held=true;
    if(!isStall(e)) kv.watch();   // refused outright: keep looking all the same
    const last=(k)=>{ for(let i=helds.length-1;i>=0;i--) if(helds[i][k]) return helds[i]; return legacy[k] ? legacy : null; };
    const d=last('doc'), t=last('tpls');
    _base=d ? [d.doc] : []; _tplBase=t ? ids(t.tpls).concat(t.tplBase||[]) : [];
    return { doc:d && d.doc, tpls:t && t.tpls, kept:[], backend:'held', turn:_turn, error:e };
  }
}

/* the store is answering again: everything held goes in */
async function settle(){
  if(!_held || _settling) return;
  _settling=true;
  try{
    /* a photo on its way to the sheet is an edit nobody has reported yet */
    while(PrintImg.busy()) await new Promise(r=>setTimeout(r, 100));
    const kept=[]; let mine, r;
    do{
      const legacy=readLegacy(), others=readHeld();
      mine={ at:Infinity, base:_base.map(sig), doc:_docDirty?_doc:null, tpls:_tplsDirty?_tpls:null, tplBase:_tplBase };
      r=await settleTx(others.concat(mine), legacy);
      others.forEach(h=>h.drop()); legacy.drop();
      kept.push(...r.kept);
      if(mine.doc) _base=_base.concat(mine.doc);
      if(mine.tpls) _tplBase=_tplBase.concat(ids(mine.tpls));
      if(!_opened && !_docDirty) await new Promise(r=>setTimeout(r, 60));   // an edit still on its way through the screen
    }while((_docDirty && _doc!==mine.doc) || (_tplsDirty && _tpls!==mine.tpls));   // edited meanwhile
    const late=!_opened && !_docDirty; if(late) _turn++;
    _held=false; _epoch++; _docDirty=_tplsDirty=false; stored(r); clean();
    emit(late ? { type:'opened', boot:{ doc:r.doc, tpls:r.tpls, kept, backend:'idb', turn:_turn } } : { type:'settled', tpls:r.tpls, kept });
  }catch(e){
    if(!isStall(e)){ console.error('[print] what was held did not go in yet', e); setTimeout(settle, RETRY_MS); }
  }
  _settling=false;
}
kv.onClear(settle);

/* One write in flight per record, the newest value queued behind it (store.js
   makeWriter): a drag fires a doc change per frame, and this lands the LAST
   one without a transaction per pixel. */
function writer(key, landed){
  return makeWriter(async (v)=>{
    if(!_held){
      const epoch=_epoch, t=setTimeout(journalQuietly, JOURNAL_MS);
      /* it may land after we've stopped waiting for it */
      if(key==='doc') _base=_base.slice(0,1).concat(v); else _tplBase=_tplBase.concat(ids(v));
      try{
        await kv.run('readwrite', s=>{ s.put(v, key); });
        if(epoch===_epoch){ landed(v); clean(); }
        return;
      }catch(e){ if(!isStall(e)) throw e; hold(); }
      finally{ clearTimeout(t); }
    }
    else await new Promise(r=>setTimeout(r, HELD_EVERY_MS));
    if(_held) journal();
  });
}
const writeDoc=writer('doc', v=>{ _base=[v]; if(_doc===v) _docDirty=false; });
const writeTpls=writer('templates', v=>{ _tplBase=ids(v); if(_tpls===v) _tplsDirty=false; });

const PrintDocs={ load,
  saveDoc:(v, turn)=>{ if(turn!==_turn) return Promise.resolve(); _doc=v; _docDirty=true; return writeDoc(v); },
  saveTpls:(v, turn)=>{ if(turn!==_turn) return Promise.resolve(); _tpls=v; _tplsDirty=true; return writeTpls(v); },
  held:()=>_held, onHealth:kv.onHealth,
  heldDocs:()=> readHeld().reduce((o,h)=>o.concat(h.doc||[], (h.tpls||[]).map(t=>t&&t.doc)), []).filter(Boolean),
  onEvent:(fn)=>{ _subs.add(fn); return ()=>{ _subs.delete(fn); }; } };

export { PrintDocs };

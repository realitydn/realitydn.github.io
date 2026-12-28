/* ============================================================
   REALITY STUDIOS — photos by reference (content-addressed blobs)
   ------------------------------------------------------------
   Each image is stored ONCE, as a Blob keyed by the SHA-256 of its
   bytes; a doc, a template or an undo step keeps only a short
   reference to it:

       el.src = 'ref:sha256:<64 hex>'

   — a string no browser treats as a URL, so it can never be mistaken
   for one (an old build handed it would fail to load it, not fetch
   something). Everything that draws a photo resolves it through
   url(ref) (one objectURL per image, cached, revoked on eviction) and
   still accepts an inline data URL, forever: old docs, old templates
   and cloud drafts all carry them.

   The blobs live in their OWN database, so no Studio's existing
   database changes shape (an old tab may still have it open, and an
   upgrade it can't perform would block):

     'reality-blobs'  v1  images{keyPath:hash}
       { hash, blob, head, size, at, owners:['poster', …] }

   `head` is the data URL's own header ('data:image/jpeg;base64'), so
   an image turns back into EXACTLY the data URL it came in as — the
   cloud payloads and the template export depend on that. `at` is the
   last time anything stored it (a re-paste of the same photo refreshes
   it), which is what the sweep's age test reads. `owners` lets two
   Studios share one image: a sweep only lets go of its own claim, and
   the record goes when nobody claims it.

   makeBlobStore({ owner })
     .adopt(dataUrl)   → Promise<ref> — store an inline image; RESOLVES
                          WITH THE DATA URL ITSELF if it can't (no
                          crypto.subtle, storage refused, not base64), so
                          a photo is never lost to the store failing
     .put(blob, head)  → Promise<ref>
     .putChecked(blob, hash) → Promise<ref|null> — only if the bytes hash to `hash`
     .get(ref)         → Promise<Blob|null>
     .has(ref)         → Promise<boolean>
     .url(ref)         → Promise<objectURL> (LRU, revoked on eviction)
     .toDataUrl(ref)   → Promise<string> — the original data URL
     .gc(keep, { minAgeMs }) → Promise<{ deleted, released, kept }>
     .stats()          → Promise<{ count, bytes }> (this owner's)
     .onHealth(fn)     → fn('stalled' | 'back'); returns its own undo
     .stalled()        → true while photos can't be read

   WHEN THE BROWSER DOESN'T ANSWER (28.12.26). A transaction another tab, or
   the browser itself, never finishes leaves every later one on this store
   waiting: no error, no event. A new photo waited with it, and so did every
   save of the poster it was on. So nothing here waits without a limit:
     • an operation that has seen nothing move for LIMIT_MS is called off (its
       transaction aborted, so nothing of ours stays in the queue) and the
       store counts as stalled;
     • while it is stalled every call answers at once: adopt() with the data
       URL, the reads with an error isStall() knows ("can't say", which is not
       "isn't there");
     • a probe looks again every few seconds, on a fresh connection, and the
       first one that gets through puts everything back to normal.
   Reads and writes stall separately: a long read elsewhere holds up only the
   writes. A write called off too late, that lands anyway, is harmless: a record
   is its bytes under their own hash, and one nothing refers to is swept.
   isStall(e), isRef(s), isInline(s), REF_PREFIX
   ============================================================ */
import { openDB } from './store.js';

const REF_PREFIX = 'ref:sha256:';
const REF_RE = /^ref:sha256:[0-9a-f]{64}$/;
function isRef(s){ return typeof s==='string' && REF_RE.test(s); }
function isInline(s){ return typeof s==='string' && s.indexOf('data:')===0; }
function hashOf(ref){ return ref.slice(REF_PREFIX.length); }

const DB_NAME = 'reality-blobs', DB_VER = 1, STORE = 'images';
const LIMIT_MS = 2500, TICK_MS = 250;            // nothing moved for this long = not answering
const PROBE_MS = 1200, PROBE_EVERY_MS = 3000;    // how long a probe waits, and how often one goes
const GC_STEP = 40;                              // records the sweep looks at in one go
const RECENT = 12;                               // photos stored this session, kept in memory too
let _db = null;
function db(){
  if(!_db) _db = openDB({
    name: DB_NAME, version: DB_VER, blockedMessage: 'IndexedDB open blocked (image store)',
    upgrade(d){ if(!d.objectStoreNames.contains(STORE)) d.createObjectStore(STORE, { keyPath:'hash' }); },
  });
  return _db;
}

/* ---- one transaction, never waited on without a limit (see the header) ---- */
const _stalled = { readonly:false, readwrite:false };
let _moved = 0;                                  // when anything here last got an answer
function moved(){ _moved = performance.now(); }
function isStall(e){ return !!e && e.name==='PhotoStoreStalled'; }
function stallError(){ const e = new Error('the photo store is not answering'); e.name = 'PhotoStoreStalled'; return e; }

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
    db().tx(STORE, mode, s=>{
      t = s.transaction;
      if(over){ t.abort(); return; }
      return fn(s);
    }).then(v=>{ if(over) return; end(); moved(); res(v); }, e=>{ if(over) return; end(); rej(e); });
  });
}
function run(mode, fn){
  if(_stalled[mode]) return Promise.reject(stallError());
  return attempt(mode, fn, LIMIT_MS).catch(e=>{ if(isStall(e)) stall(mode); throw e; });
}

const _health = new Set();
let _said = false, _probing = false;
function tell(what){ _health.forEach(fn=>{ try{ fn(what); }catch(e){} }); }
function onHealth(fn){ _health.add(fn); if(_said) fn('stalled'); return ()=>{ _health.delete(fn); }; }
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
      if(_stalled.readonly){ _stalled.readonly = false; if(_said) tell('back'); }
      await attempt('readwrite', s=>{ s.count(); }, PROBE_MS);
      _stalled.readwrite = false; _probing = false;
      if(_said){ _said = false; tell('back'); console.info('[blobs] the photo store is answering again.'); }
      return;
    }catch(e){}
    /* said only once a probe has failed too: a hiccup nobody needs to hear about */
    if(!_said){ _said = true; tell('stalled'); console.info('[blobs] the photo store is not answering; new photos stay on the poster itself.'); }
    await new Promise(r=>setTimeout(r, PROBE_EVERY_MS));
  }
}

function hex(buf){
  const b = new Uint8Array(buf); let s = '';
  for(let i=0;i<b.length;i++) s += (b[i]<16?'0':'') + b[i].toString(16);
  return s;
}
function canHash(){ try{ return !!(window.crypto && window.crypto.subtle && window.crypto.subtle.digest); }catch(e){ return false; } }

/* 'data:image/jpeg;base64,AAAA' → { head:'data:image/jpeg;base64', type:'image/jpeg', bytes } —
   base64 only (every photo a canvas encodes is); anything else stays inline. */
function parseDataUrl(s){
  const comma = s.indexOf(',');
  if(comma<0) return null;
  const head = s.slice(0, comma);
  if(!/;base64$/i.test(head)) return null;
  const type = head.slice(5).split(';')[0] || 'application/octet-stream';
  let bin;
  try{ bin = atob(s.slice(comma+1)); }catch(e){ return null; }
  const bytes = new Uint8Array(bin.length);
  for(let i=0;i<bin.length;i++) bytes[i] = bin.charCodeAt(i);
  return { head, type, bytes };
}
function blobToBase64(blob){
  return new Promise((res, rej)=>{
    const fr = new FileReader();
    fr.onload = ()=>{ const s = String(fr.result||''); res(s.slice(s.indexOf(',')+1)); };
    fr.onerror = ()=>rej(fr.error || new Error('read failed'));
    fr.readAsDataURL(blob);
  });
}

function makeBlobStore({ owner, urlCap }){
  const CAP = urlCap || 40;

  const _recent = new Map();

  /* ---- write: one record per distinct image ---- */
  async function putBytes(bytes, type, head){
    const hash = hex(await window.crypto.subtle.digest('SHA-256', bytes));
    const now = Date.now(), blob = new Blob([bytes], { type });
    head = head || ('data:'+type+';base64');
    await run('readwrite', s=>{
      const rq = s.get(hash);
      rq.onsuccess = ()=>{
        const have = rq.result;
        if(have && have.blob instanceof Blob){
          /* already stored — claim it and refresh its age; the bytes are the same by definition */
          if(have.head) head = have.head;
          const owners = Array.isArray(have.owners) ? have.owners.slice() : [];
          if(owners.indexOf(owner)<0) owners.push(owner);
          s.put(Object.assign({}, have, { owners, at: now }));
        } else {
          s.put({ hash, blob, head,
                  size: bytes.byteLength, at: now, created: now, owners: [owner] });
        }
      };
    });
    /* in memory as well, so a photo just added draws without reading it back */
    _recent.delete(hash); _recent.set(hash, { hash, blob, head });
    while(_recent.size > RECENT) _recent.delete(_recent.keys().next().value);
    return REF_PREFIX + hash;
  }
  async function put(blob, head){
    const bytes = new Uint8Array(await blob.arrayBuffer());
    return putBytes(bytes, blob.type || 'application/octet-stream', head);
  }
  /* A blob that came from somewhere else (the hub) under a hash it claims:
     stored only if its bytes really hash to that — a wrong or damaged copy
     must never sit under a ref it doesn't match. → the ref, or null. */
  async function putChecked(blob, hash){
    if(!blob || !/^[0-9a-f]{64}$/.test(hash||'') || !canHash()) return null;
    const bytes = new Uint8Array(await blob.arrayBuffer());
    const got = hex(await window.crypto.subtle.digest('SHA-256', bytes));
    if(got!==hash){ console.warn('[blobs] a fetched photo did not match its hash; not stored', hash.slice(0,12)); return null; }
    return putBytes(bytes, blob.type || 'application/octet-stream');
  }

  /* inline data URL → ref, remembered by the string itself (a doc interned on
     every save re-hashes nothing it has seen this session).
     opts.waitMs: answer within this, whatever the store is busy with — with the
     data URL if the photo isn't in yet. It still goes in, and the next save
     finds it there. */
  const _adopted = new Map();
  function adopt(dataUrl, opts){
    if(!isInline(dataUrl) || !canHash()) return Promise.resolve(dataUrl);
    const p = _adopted.get(dataUrl) || (_stalled.readwrite ? Promise.resolve(dataUrl) : adoptNow(dataUrl));
    if(!(opts && opts.waitMs)) return p;
    return new Promise(res=>{
      const t = setTimeout(()=>res(dataUrl), opts.waitMs);
      p.then(v=>{ clearTimeout(t); res(v); });
    });
  }
  function adoptNow(dataUrl){
    const p = (async ()=>{
      const d = parseDataUrl(dataUrl);
      if(!d) return dataUrl;
      return putBytes(d.bytes, d.type, d.head);
    })().catch(e=>{ _adopted.delete(dataUrl); if(!isStall(e)) console.warn('[blobs] kept a photo inline — the image store refused it', e); return dataUrl; });
    _adopted.set(dataUrl, p);
    while(_adopted.size > 64) _adopted.delete(_adopted.keys().next().value);
    return p;
  }

  /* ---- read ---- */
  async function getRec(ref){
    if(!isRef(ref)) return null;
    const have = _recent.get(hashOf(ref)); if(have) return have;
    let rq; await run('readonly', s=>{ rq = s.get(hashOf(ref)); });
    const r = rq.result;
    return (r && r.blob instanceof Blob) ? r : null;
  }
  async function get(ref){ const r = await getRec(ref); return r ? r.blob : null; }
  /* rejects when the store isn't answering: "no" would send the caller off to
     fetch a photo that is most likely right here */
  async function has(ref){ try{ return !!(await getRec(ref)); }catch(e){ if(isStall(e)) throw e; return false; } }

  /* ref → objectURL. Small LRU; the evicted URL is revoked. Whatever already
     decoded from it keeps its pixels — revoking only stops NEW loads, and the
     next draw of an evicted image simply asks here again. */
  const _urls = new Map(), _pendingUrl = new Map();
  function url(ref){
    const have = _urls.get(ref);
    if(have){ _urls.delete(ref); _urls.set(ref, have); return Promise.resolve(have); }
    if(_pendingUrl.has(ref)) return _pendingUrl.get(ref);
    const p = get(ref).then(blob=>{
      _pendingUrl.delete(ref);
      if(!blob) throw new Error('image not in storage: '+ref);
      const u = URL.createObjectURL(blob);
      _urls.set(ref, u);
      while(_urls.size > CAP){
        const k = _urls.keys().next().value, old = _urls.get(k);
        _urls.delete(k); try{ URL.revokeObjectURL(old); }catch(e){}
      }
      return u;
    }, e=>{ _pendingUrl.delete(ref); throw e; });
    _pendingUrl.set(ref, p);
    return p;
  }

  /* ref → the data URL it was adopted from, byte for byte */
  const _inline = new Map();
  function toDataUrl(ref){
    if(!isRef(ref)) return Promise.resolve(ref);
    if(_inline.has(ref)) return _inline.get(ref);
    const p = getRec(ref).then(async r=>{
      if(!r) throw new Error('image not in storage: '+ref);
      return r.head + ',' + await blobToBase64(r.blob);
    });
    p.catch(()=>_inline.delete(ref));
    _inline.set(ref, p);
    while(_inline.size > 8) _inline.delete(_inline.keys().next().value);
    return p;
  }

  /* ---- sweep ----
     Lets go of this owner's claim on every image NOT in `keep` (a Set of refs
     or hashes) that nothing has stored for minAgeMs, and deletes the records
     nobody claims any more. The caller decides when it is safe (everything
     that holds refs read cleanly, no other tab open) — see the Studio.
     In small steps, each its own short transaction. It was one cursor over the
     whole store, which needs this page's scripts for every record: a tab left
     on an open question box ("Load it?") stopped halfway and kept the store
     from every other tab until somebody answered it (Chrome; 28.12.26). The
     looking is finished off with commit(), so it needs no script to end; the
     deleting looks at each record again first, in case a tab has just stored
     that photo anew. */
  async function gc(keep, opts){
    const minAge = (opts && opts.minAgeMs) || 0;
    const keepH = new Set(); (keep||[]).forEach(r=>{ if(isRef(r)) keepH.add(hashOf(r)); else if(r) keepH.add(r); });
    const now = Date.now(), res = { deleted:0, released:0, kept:0 };
    const ownersOf = (v)=> v && Array.isArray(v.owners) ? v.owners : [];
    const mine = (v)=> ownersOf(v).indexOf(owner)>=0;
    const goes = (v)=> mine(v) && !keepH.has(v.hash) && (now - (v.at||0)) >= minAge;
    const look = async (ask)=>{ let rq; await run('readonly', s=>{ rq = ask(s); if(s.transaction.commit) s.transaction.commit(); }); return rq.result; };

    const keys = await look(s=>s.getAllKeys());
    const drop = [];
    for(let i=0;i<keys.length;i+=GC_STEP){
      const last = Math.min(i+GC_STEP, keys.length)-1;
      (await look(s=>s.getAll(IDBKeyRange.bound(keys[i], keys[last])))).forEach(v=>{ if(goes(v)) drop.push(v.hash); else if(mine(v)) res.kept++; });
    }
    for(let i=0;i<drop.length;i+=GC_STEP){
      await run('readwrite', s=>{ drop.slice(i, i+GC_STEP).forEach(h=>{
        const rq = s.get(h);
        rq.onsuccess = ()=>{
          const v = rq.result;
          if(!goes(v)){ if(mine(v)) res.kept++; return; }
          const rest = ownersOf(v).filter(o=>o!==owner);
          if(rest.length){ s.put(Object.assign({}, v, { owners: rest })); res.released++; }
          else { s.delete(h); res.deleted++; }
          _forget(REF_PREFIX + h);
        };
      }); });
    }
    return res;
  }
  function _forget(ref){
    const u = _urls.get(ref); if(u){ _urls.delete(ref); try{ URL.revokeObjectURL(u); }catch(e){} }
    _inline.delete(ref); _recent.delete(hashOf(ref));
  }

  async function stats(){
    let rq; await run('readonly', s=>{ rq = s.getAll(); });
    const mine = (rq.result||[]).filter(v=>v && Array.isArray(v.owners) && v.owners.indexOf(owner)>=0);
    return { count: mine.length, bytes: mine.reduce((n, v)=>n + (v.size||0), 0) };
  }

  return { owner, adopt, put, putChecked, get, has, url, toDataUrl, gc, stats, onHealth, stalled: ()=>_stalled.readonly, open: ()=>db().open() };
}

export { makeBlobStore, isStall, isRef, isInline, REF_PREFIX, parseDataUrl };

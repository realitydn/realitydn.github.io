/* ============================================================
   REALITY PRINT STUDIO — storage: the photos
   ------------------------------------------------------------
   Photo elements carry only a short `imgId`; the pixels live in
   IndexedDB (room for gigabytes), NOT in the doc. Baking 0.3–3 MB
   of base64 into the doc would blow a ~5 MB localStorage cap and
   silently fail to save. So: upload → downscale → store the image in
   IDB under a uid → element references the id. On load the photo
   element resolves its image lazily through the in-memory cache.

   The working doc and "My templates" are in the same database (v2,
   23.09.26), in their own object store: print-docs.js.

   Exports (ES module, in Print Studio's bundle):
     printDB()  — a fresh handle on 'reality-print'
     KV         — the name of the doc + templates store
     PrintStore — gcImages(keepSet, minAgeMs)
     PrintImg   — cache: add(dataURL,w,h)→id, load(id)→Image|null,
                  peek(id)→Image|null, meta(id)→{w,h}|null,
                  unsaved()→[ids kept in memory only], waiting(id),
                  busy(), stalled(), onHealth(fn), onChange(fn)
   A photo the store REFUSES is broadcast as a window 'printstore:error'
   event ({ detail:{ kind, message } }) so the chrome can show it.

   WHEN THE BROWSER DOESN'T ANSWER (28.12.26; ../studio-shared/
   store-guard.js, shared with Poster). Nothing here waits without a limit:
     • a new photo is on the sheet within SOON_MS whatever the store does.
       It is in memory, counts as unsaved ('waiting'), and goes in by itself
       as soon as the store answers again;
     • load() and meta() answer null only when the photo is NOT THERE. When
       that can't be told they REJECT, and nobody may treat it as missing: a
       PDF must not go out with a white box where a photo was.

   The IndexedDB plumbing is ../studio-shared/store.js, shared with Poster
   and Schedule. This file keeps Print's schema: its database name, version,
   stores, keys and records are unchanged.
   ============================================================ */
import { openDB } from '../studio-shared/store.js';
import { guardStore, isStall } from '../studio-shared/store-guard.js';

const STORE='images', KV='kv';
const SOON_MS=1000;      // a new photo is handed back by then, saved or not
const GC_STEP=20;        // records the sweep looks at in one go

function printDB(){
  return openDB({
    name: 'reality-print', version: 2, errorEvent: 'printstore:error',
    /* an older tab still holds v1 open — the upgrade waits on it */
    blockedMessage: 'Close other Print Studio tabs',
    upgrade(d){
      if(!d.objectStoreNames.contains(STORE)) d.createObjectStore(STORE,{keyPath:'id'});
      if(!d.objectStoreNames.contains(KV))    d.createObjectStore(KV);
    },
  });
}
const db = printDB();
const images = guardStore({ db:()=>db, store:STORE,
  stalled:'[print] the photo store is not answering; new photos wait in memory.',
  back:'[print] the photo store is answering again.' });
const sleep = (ms)=> new Promise(r=>setTimeout(r, ms));

/* one request, looked up in a transaction that needs no script to finish — so
   a question box left open in this tab can't leave it holding the store */
async function look(ask){
  let rq; await images.run('readonly', s=>{ rq = ask(s); if(s.transaction.commit) s.transaction.commit(); });
  return rq.result;
}

/* ---- decoded-image cache: id → { data(dataURL), w, h, img, unsaved } ----
   unsaved: false · 'waiting' (goes in when the store answers) · true (refused) */
const _cache=new Map(), _loading=new Map(), _subs=new Set();
let _seq=0, _busy=0;
function changed(){ _subs.forEach(fn=>{ try{ fn(); }catch(e){} }); }
function newImgId(){ return 'img'+Date.now().toString(36)+'_'+(_seq++); }
function decode(dataURL){ return new Promise((res,rej)=>{ const im=new Image(); im.onload=()=>res(im); im.onerror=rej; im.src=dataURL; }); }

/* Never rejects. Refused (storage full) is REPORTED: the photo works for this
   session but will be gone after a reload, and the user needs to know that now,
   not when the PDF comes out blank. Not answered is not refused: it waits. */
async function save(id){
  const c=_cache.get(id); if(!c || c.saving) return;
  c.saving=true;
  try{
    await images.run('readwrite', s=>{ s.put({ id, data:c.data, w:c.w, h:c.h, ts:Date.now() }); });
    c.unsaved=false;
  }catch(e){
    if(!isStall(e)){ c.unsaved=true; db.report('image', 'A photo couldn’t be saved ('+((e&&e.message)||'storage full')+'). It will be gone after a reload.'); }
  }
  c.saving=false; changed();
}
images.onClear(async ()=>{ for(const [id, c] of Array.from(_cache)) if(c.unsaved==='waiting') await save(id); });

/* store a fresh data URL → its new id (and cache the decoded image) */
async function add(dataURL, w, h){
  _busy++;
  try{
    const id=newImgId();
    let img=null; try{ img=await decode(dataURL); }catch(e){}
    _cache.set(id, { data:dataURL, w, h, img, unsaved:'waiting' });
    await Promise.race([save(id), sleep(SOON_MS)]);
    return id;
  }finally{ _busy--; }
}
/* resolve an id → decoded HTMLImageElement (cache → IDB → decode). null = it
   isn't there (or is damaged); a rejection = the store couldn't say. */
function load(id){
  if(!id) return Promise.resolve(null);
  const c=_cache.get(id); if(c && c.img) return Promise.resolve(c.img);
  if(_loading.has(id)) return _loading.get(id);
  const p=(async ()=>{
    try{
      const rec=await look(s=>s.get(id));
      if(!rec || !rec.data) return null;
      let img=null; try{ img=await decode(rec.data); }catch(e){ return null; }
      _cache.set(id,{ data:rec.data, w:rec.w, h:rec.h, img, unsaved:false });
      return img;
    }finally{ _loading.delete(id); }
  })();
  _loading.set(id, p);
  return p;
}
function peek(id){ const c=id&&_cache.get(id); return (c && c.img) ? c.img : null; }
/* natural size of a stored image — the preflight's dpi and "missing" checks.
   null and a rejection mean what they do for load(). */
async function meta(id){
  if(!id) return null;
  const c=_cache.get(id); if(c && c.w && c.h) return { w:c.w, h:c.h };
  const im=await load(id); if(!im) return null;
  const n=_cache.get(id)||{};
  return { w:n.w||im.naturalWidth, h:n.h||im.naturalHeight };
}
function unsaved(){ const out=[]; _cache.forEach((v,k)=>{ if(v.unsaved) out.push(k); }); return out; }

const PrintImg={ add, load, peek, meta, unsaved, busy:()=>_busy>0,
  waiting:(id)=>{ const c=_cache.get(id); return !!c && c.unsaved==='waiting'; },
  onHealth:images.onHealth, stalled:()=>images.stalled('readwrite'),
  onChange:(fn)=>{ _subs.add(fn); return ()=>{ _subs.delete(fn); }; } };

/* Orphan sweep. Nothing ever called delImage, so every photo ever uploaded
   stayed in IDB forever. Deletes records NOT in `keep` — and, to stay
   conservative, only ones older than minAgeMs (a photo placed a minute ago
   in another tab, or deleted and still undoable, survives). The app only
   calls this after the doc AND the templates both loaded cleanly.
   In short transactions that need no script to finish: it was one cursor over
   every photo, and a question box opened halfway ("Replace the current sheet?")
   kept the store from every other tab until somebody answered it (Chrome). */
async function gcImages(keep, minAgeMs){
  const now=Date.now(), mine=new Set(unsaved()), drop=[];
  const ids=(await look(s=>s.getAllKeys())).filter(id=>!keep.has(id) && !mine.has(id));
  for(const id of ids){
    const v=await look(s=>s.get(id));   // one at a time: a photo is up to a few MB
    if(v && !(v.ts && (now-v.ts) < (minAgeMs||0))) drop.push(id);
  }
  for(let i=0;i<drop.length;i+=GC_STEP) await images.run('readwrite', s=>{
    drop.slice(i, i+GC_STEP).forEach(id=>s.delete(id));
    if(s.transaction.commit) s.transaction.commit();
  });
  return drop.length;
}
const PrintStore={ gcImages };

export { PrintStore, PrintImg, printDB, KV };

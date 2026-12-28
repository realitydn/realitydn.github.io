/* ============================================================
   REALITY PRINT STUDIO — useStorage: autosave + the store wiring
   ------------------------------------------------------------
   Everything between the app and print-docs.js / print-store.js: the
   autosave of the working doc (and saying so when a write fails), "My
   templates", the image store's own error events, the notice when the
   browser stops answering, the other-tab warning, and the
   once-per-load sweep of orphaned photos. The
   status badges that show all this are topbar.jsx SaveStatus.
   Storage errors are in words a person can act on: storeErrText is
   store.js's describeStoreError (the Poster's badge reads the same).
   (Split out of print-app.jsx, Phase 3.)
   ============================================================ */
import { describeStoreError as storeErrText, watchOtherTabs } from '../studio-shared/store.js';
import { PrintStore, PrintImg } from './print-store.js';
import { PrintDocs } from './print-docs.js';
import { migrateElements as apMigrate } from './print-preflight.js';

/* "My templates" as stored, brought up to the current rules (old QR eyes go
   back to square) — the doc's own hydrate is use-doc.js hydrateDoc. */
function hydrateTpls(a){
  if(!Array.isArray(a)) return [];
  return a.filter(t=>t && t.doc && Array.isArray(t.doc.elements))
          .map(t=>Object.assign({}, t, { doc:Object.assign({}, t.doc, { elements:apMigrate(t.doc.elements) }) }));
}

/* ---- when the browser doesn't answer: said once per load ---- */
const NOT_OPENED = 'This browser hasn’t opened your saved sheet and templates. Close any other Studio tabs. If that doesn’t help, restart the browser. Anything you make here is kept, but new photos are lost if you close this tab.';
const NOT_SAVING = 'This browser has stopped saving normally. Your sheet is kept, but new photos are lost if you close this tab. Close any other Studio tabs. If that doesn’t help, save your PDF, then restart the browser.';
const putAside = (names)=> names.length===1 ? 'Your earlier sheet is in My templates, as “'+names[0]+'”.' : 'Your earlier sheets are in My templates: '+names.map(n=>'“'+n+'”').join(', ')+'.';
let _told = false;
const isStuck = (n)=> n===NOT_OPENED || n===NOT_SAVING;

function useStorage(boot, { doc, docRef, hist }){
  const [userTpls, setUserTpls] = React.useState(()=>hydrateTpls(boot.tpls));
  const [saveSt, setSaveSt] = React.useState(boot.backend!=='held' ? 'saved' : boot.doc ? 'held' : 'unopened');   // saved | saving | failed | held (print-docs.js) | unopened
  const [saveErr, setSaveErr] = React.useState(null);
  const [tplErr, setTplErr] = React.useState(null);
  const [storeErr, setStoreErr] = React.useState(null);
  const [notice, setNotice] = React.useState(()=>{
    if(boot.backend==='held'){ _told = true; return boot.doc ? NOT_SAVING : NOT_OPENED; }
    return boot.kept && boot.kept.length ? putAside(boot.kept) : null;
  });
  const [photoTick, tickPhotos] = React.useState(0);
  const [otherTab, setOtherTab] = React.useState(false);

  /* ---- autosave. Every doc change goes to PrintDocs (IndexedDB; one write in
     flight, the newest queued), and a failed write SAYS so — the old
     localStorage write swallowed the error, so a full bucket (shared with
     Poster and Schedule) meant edits silently stopped persisting. The first
     render is the doc we just loaded; writing it back would only let a second
     tab clobber the first by opening. ---- */
  const saveSeq = React.useRef(0);
  const firstSave = React.useRef(true);
  React.useEffect(()=>{
    if(firstSave.current){ firstSave.current=false; return; }
    const n = ++saveSeq.current;
    setSaveSt('saving');
    PrintDocs.saveDoc(doc, boot.turn).then(()=>{ if(n===saveSeq.current){ setSaveSt(PrintDocs.held() ? 'held' : 'saved'); setSaveErr(null); } })
      .catch(e=>{ console.error('autosave failed', e); if(n===saveSeq.current){ setSaveSt('failed'); setSaveErr(storeErrText(e)); } });
  }, [doc]);
  const persistTpls = (next)=>{
    setUserTpls(next);
    PrintDocs.saveTpls(next, boot.turn).then(()=>setTplErr(null))
      .catch(e=>{ console.error('template save failed', e); setTplErr(storeErrText(e)); });
  };
  /* the browser stopped answering, or is answering again and what was held is in */
  React.useEffect(()=>{
    const health = (w)=>{
      if(w==='stalled'){ if(!_told){ _told = true; setNotice(NOT_SAVING); } }
      else if(!PrintDocs.held() && !PrintImg.stalled()) setNotice(n=>isStuck(n)?null:n);
    };
    const offs = [
      PrintImg.onChange(()=>tickPhotos(n=>n+1)),
      PrintImg.onHealth(health), PrintDocs.onHealth(health),
      PrintDocs.onEvent(ev=>{
        if(ev.type!=='settled') return;
        if(ev.tpls) setUserTpls(hydrateTpls(ev.tpls));
        setSaveSt('saved'); setSaveErr(null); setTplErr(null);
        if(ev.kept.length) setNotice(putAside(ev.kept)); else health('back');
      }),
    ];
    return ()=>offs.forEach(off=>off());
  }, []);
  /* photos on the sheet that are only in memory: the chip, and a question from
     the browser before the tab is closed on them (or on a sheet kept nowhere) */
  const unsavedPhotos = React.useMemo(()=>{ const un = PrintImg.unsaved(); return doc.elements.filter(e=>e.type==='image' && un.indexOf(e.imgId)>=0).length; }, [doc.elements, photoTick]);
  const losing = unsavedPhotos>0 || saveSt==='failed';
  React.useEffect(()=>{
    if(!losing) return;
    const ask = (e)=>{ e.preventDefault(); e.returnValue = ''; };
    window.addEventListener('beforeunload', ask); return ()=>window.removeEventListener('beforeunload', ask);
  }, [losing]);
  /* the image store reports its own failures (a photo kept in memory only) */
  React.useEffect(()=>{
    const h = (e)=>{ const d=e.detail||{}; setStoreErr(d.message||'storage error'); };
    window.addEventListener('printstore:error', h); return ()=>window.removeEventListener('printstore:error', h);
  }, []);

  /* ---- two tabs, one working doc. Both autosave to the same record, so the
     last one to change anything wins and the other's work is gone on reload.
     Tabs announce themselves on a BroadcastChannel; any other voice on it
     raises the warning (and a `storage` event covers a tab writing its journal,
     print-docs.js, which fires one here) — store.js
     watchOtherTabs. ---- */
  const tabs = React.useRef(null);
  React.useEffect(()=>{
    tabs.current = watchOtherTabs({ channel:'reality-print-studio', storagePrefix:'reality-print', onChange:setOtherTab });
    return ()=>{ tabs.current.stop(); tabs.current = null; };
  }, []);

  /* ---- orphaned photos. Nothing ever called delImage, so every upload stayed
     in IDB for good. Once per load, and only when the doc AND the templates
     both came out of IndexedDB cleanly and no other tab answered the hello:
     delete stored images nothing references (the working doc, every "My
     template", this session's undo history) that are over a day old. ---- */
  const tplsRef = React.useRef(userTpls); tplsRef.current = userTpls;
  React.useEffect(()=>{
    if(boot.backend!=='idb') return;
    const t = setTimeout(()=>{
      if((tabs.current && tabs.current.peers()>0) || PrintDocs.held()) return;
      const keep = new Set();
      const take = (els)=> (els||[]).forEach(e=>{ if(e && e.imgId) keep.add(e.imgId); });
      take(docRef.current.elements);
      tplsRef.current.forEach(tp=> take(tp.doc && tp.doc.elements));
      hist.snapshots().forEach(d=>take(d && d.elements));
      PrintDocs.heldDocs().forEach(d=>take(d.elements));   // another tab's, not brought back yet
      PrintStore.gcImages(keep, 24*3600*1000)
        .then(n=>{ if(n) console.info('Print Studio: removed '+n+' orphaned image'+(n===1?'':'s')+' from storage'); })
        .catch(e=>console.warn('image sweep skipped', e));
    }, 2500);
    return ()=>clearTimeout(t);
  }, []);

  return {
    userTpls, persistTpls, saveSt, saveErr, tplErr, storeErr, dismissStoreErr:()=>setStoreErr(null), otherTab,
    notice, say:setNotice, unsavedPhotos, photoTick,
  };
}

export { useStorage, hydrateTpls };

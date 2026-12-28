/* ============================================================
   REALITY POSTER STUDIO — useCloud
   useCloudSession: who is signed in (and whether that is running out),
   what didn't reach the hub, and the topbar's progress line.
   useCloud: sign in / out, the working-doc push, and the newer-draft check.
   ============================================================ */
import { RCloud } from '../../studio-shared/cloud.js';
import { RStore } from '../studio-store.js';
import { stampEngine, sortTpls, applyTextRule, bootState } from '../doc.js';
import { internDoc } from '../photos.js';
import { classifyPush, draftIsNewer, listedAt, makeDraftGate, tplStamp, shouldPullOnReturn, warnOnLeave } from '../cloud-sync.js';

/* RCloud.authInfo() plus whole minutes left — the topbar's "ends in 9 min"
   has to move on, so the minutes are part of what counts as a change. */
function readAuth(){
  try{
    const a = RCloud && RCloud.authInfo ? RCloud.authInfo() : null;
    if(!a) return null;
    return Object.assign({}, a, { mins: a.expiresAt ? Math.max(0, Math.ceil((a.expiresAt - Date.now())/60000)) : null });
  }catch(e){ return null; }
}
const authKey = (a)=> a ? [a.signedIn, a.email, a.soon, a.mins, a.lapsed && a.lapsed.reason, a.lapsed && a.lapsed.email].join('|') : '';

function useCloudSession(){
  /* ---- WP9 cloud sign-in state (best-effort; this browser's IndexedDB stays
     the source of truth). `cloudUser` is for the toolbar label; null =
     local-only.
     It used to be set on sign-in and sign-out only, so when the 12-hour token
     ran out (or the hub refused it) the topbar went on showing the email while
     every push quietly did nothing. It follows RCloud.onAuth now, and looks
     again every 30s and whenever the tab comes back: a token runs out on the
     clock, not on a request, and reading it is what notices. `auth.lapsed` is
     the account that was signed out without being asked; `auth.soon`, the
     last 15 minutes. ---- */
  const [auth, setAuth] = React.useState(readAuth);
  const refreshAuth = React.useCallback(()=>{
    setAuth(prev=>{ const n = readAuth(); return authKey(n)===authKey(prev) ? prev : n; });
  }, []);
  React.useEffect(()=>{
    if(!RCloud || !RCloud.onAuth) return;
    const off = RCloud.onAuth(refreshAuth);
    const iv = setInterval(refreshAuth, 30000);
    const onVis = ()=>{ if(document.visibilityState==='visible') refreshAuth(); };
    document.addEventListener('visibilitychange', onVis);
    return ()=>{ try{ off(); }catch(e){} clearInterval(iv); document.removeEventListener('visibilitychange', onVis); };
  }, []);
  /* …and on the dot: at the 15-minute mark and the moment it runs out, so the
     chip doesn't wait up to half a minute for the next look. */
  const expiresAt = auth && auth.signedIn ? auth.expiresAt : null;
  React.useEffect(()=>{
    if(!expiresAt) return;
    const ts = [expiresAt - 15*60000, expiresAt + 50].map(at=>at - Date.now())
      .filter(ms=>ms > 0 && ms < 2147483647).map(ms=>setTimeout(refreshAuth, ms));
    return ()=>{ ts.forEach(clearTimeout); };
  }, [expiresAt]);
  const cloudUser = auth && auth.signedIn ? (auth.email || 'signed in') : null;

  /* What didn't reach the hub: templates (RStore keeps those, across reloads)
     and the working draft (this tab's last push). Shown in the topbar. */
  const [tplIssues, setTplIssues] = React.useState({ failed:[], pushing:0 });
  React.useEffect(()=>{
    try{ if(RStore && RStore.onCloudIssues) return RStore.onCloudIssues(setTplIssues); }catch(e){}
  }, []);
  const [draftIssue, setDraftIssue] = React.useState(null);

  /* Restoring a library onto a new computer is one request per template — say so,
     rather than looking idle for a few minutes. */
  const [cloudMsg, setCloudMsg] = React.useState(null);
  const cloudProgress = React.useCallback((done, total)=>{
    setCloudMsg(done>=total ? null : 'Syncing '+done+'/'+total+'…');
  }, []);

  return { cloudUser, auth, refreshAuth, tplIssues, draftIssue, setDraftIssue, cloudMsg, setCloudMsg, cloudProgress };
}

function useCloud({ session, doc, docRef, setDoc, setSelectedIds, setUserTpls, forgetTplThumb }){
  const { cloudUser, refreshAuth, tplIssues, draftIssue, setDraftIssue, setCloudMsg, cloudProgress } = session;

  /* Pull the account's templates and put the result on screen. Re-reads the
     store rather than taking the pull's own list — that list predates the
     round-trip, and a save made while it ran must not be rolled back — and
     leaves the list alone when nothing in it changed (coming back to the tab
     mustn't re-render every card for nothing). */
  const sameLib = (a, b)=> Array.isArray(a) && Array.isArray(b) && a.length===b.length &&
    a.every((t, i)=> t && b[i] && t.id===b[i].id && tplStamp(t)===tplStamp(b[i]) && t.name===b[i].name);
  async function pullNow(){
    try{
      if(!RStore || !RStore.cloudPull) return;
      await RStore.cloudPull(cloudProgress, forgetTplThumb);
      const after = await RStore.tplGetAll();
      if(Array.isArray(after) && after.length){
        const sorted = sortTpls(after);
        setUserTpls(prev=> sameLib(prev, sorted) ? prev : sorted);
      }
    }catch(e){}
    finally{ setCloudMsg(null); }
  }

  async function cloudSignIn(){
    try{
      if(!RCloud) return;
      const t = await RCloud.signIn();
      refreshAuth();
      // on connect: migrate THIS browser's templates UP to the account, then pull any
      // the account has that this browser lacks or has an older copy of. Both
      // best-effort; never throw.
      if(t && RStore){
        try{ if(RStore.cloudPushAll) await RStore.cloudPushAll(); }catch(e){}
        await pullNow();
      }
    }catch(e){ /* never throws into render */ }
  }
  /* Signing out (or the token running out) re-arms the "newer draft in the
     cloud?" check below: the check effect runs on every cloudUser change, and
     nothing goes up until it has finished again. */
  function cloudSignOut(){ try{ if(RCloud) RCloud.signOut(); }catch(e){}
    setDraftIssue(null); refreshAuth(); }

  /* ---- WP9 working-doc cloud sync — beside the IndexedDB autosave.
     Debounced ~2s push of the working doc to studio_documents (poster/working).
     IndexedDB is the offline source of truth; this is purely additive and
     fully guarded (RCloud no-ops when signed-out / hub dormant). Photos go up
     once each, full size, by hash, and the draft carries their references
     (RStore.docForCloud, 19.12.26) — a few KB, where the inline draft was
     ~1.35 MB on every push. A hub that can't take photos gets the old draft:
     every photo inline, re-cut to 860px (RStore.slimDocForCloud).
     This used to push 2s after ANY change — the doc that had just loaded
     included — and to compare the hub's draft with the time the tab opened.
     So a laptop opened with yesterday's draft offered nothing (the hub's copy,
     saved this morning on the other machine, was "older" than the tab) and
     then overwrote it. The gate (cloud-sync.js makeDraftGate) holds every push
     until the check against the hub has finished, and then sends only real
     edits; each draft carries its own savedAt. Schedule Studio's rules.
     And one push at a time (19.12.26): while one is going up, edits only mark
     the draft dirty, and when it lands the latest doc goes up once (gate.done).
     Four overlapping 1.35 MB uploads on the venue's line took two minutes. ---- */
  const gateRef = React.useRef(null);
  if(!gateRef.current) gateRef.current = makeDraftGate(bootState.at);
  const gate = gateRef.current;
  const [cloudReady, setCloudReady] = React.useState(false);
  const [pushTick, setPushTick] = React.useState(0);
  React.useEffect(()=>{ gate.changed(Date.now()); }, [doc]);   // before the push effect: same commit, declared first
  const sendRef = React.useRef(null);
  sendRef.current = function sendDraft(){
    try{ if(!RCloud || !RCloud.isSignedIn() || !gate.take()) return; }catch(e){ return; }
    let ok = false;
    (async()=>{
      try{
        const d = stampEngine(docRef.current), at = gate.at || Date.now();
        /* photos by hash first (once each), then a draft holding refs — or, if
           the hub can't take photos, the old inline draft (RStore.docForCloud) */
        const out = RStore && RStore.docForCloud ? await RStore.docForCloud(d) : null;
        if(out && out.mode==='held'){ setDraftIssue({ why:'storage', status:0 }); return; }   // finally marks it unsent
        const sd = out ? out.doc
          : RStore && RStore.slimDocForCloud ? await RStore.slimDocForCloud(d) : d;
        const r = await RCloud.putDoc('poster','working', d.title||'', Object.assign({}, sd, { savedAt: at }), at, { detail:true });
        const f = classifyPush(r); ok = !f; setDraftIssue(f);
      }catch(e){ setDraftIssue({ why:'offline', status:0 }); }
      finally{ if(gate.done(ok)){ try{ sendRef.current(); }catch(e){} } }
    })();
  };
  const cloudPushRef = React.useRef(null);
  React.useEffect(()=>{
    if(!cloudUser || !RCloud || !cloudReady || !gate.dirty) return;
    if(cloudPushRef.current) clearTimeout(cloudPushRef.current);
    cloudPushRef.current = setTimeout(()=>{ sendRef.current(); }, 2000);
    return ()=>{ if(cloudPushRef.current) clearTimeout(cloudPushRef.current); };
  }, [doc, cloudUser, cloudReady, pushTick]);

  /* The topbar's Retry: the draft again now (edit or no edit) if it was what
     failed, every failed template, and a pull if a download didn't come down. */
  function cloudRetry(){
    if(draftIssue){ gate.failed(); setPushTick(n=>n+1); }
    try{ if(RStore && RStore.cloudRetry) RStore.cloudRetry(); }catch(e){}
    if(tplIssues && tplIssues.pullFailed && tplIssues.pullFailed.length) pullNow();
  }

  /* Is the hub's working draft newer than the one on screen? If so, offer a
     one-line confirm before replacing it (last-write-wins, no merge). Cancel
     keeps this copy and pushes nothing until you edit here. Never throws.
     `live()` says whether the caller still wants the answer. The draft can be
     a couple of MB with its photos inline, so its download gets a size-sized
     budget (cloud.js downloadBudgetMs) rather than the flat 20s. */
  async function checkDraft(live){
    try{
      const remote = await RCloud.getDoc('poster','working', { big:true });
      if(!live() || !remote) return;
      let remoteDoc = remote.json;
      if(typeof remoteDoc==='string'){ try{ remoteDoc = JSON.parse(remoteDoc); }catch(e){ remoteDoc = null; } }
      if(!remoteDoc || !remoteDoc.elements) return;
      try{ if(RStore && RStore.clearPullIssue) RStore.clearPullIssue(RStore.DRAFT_ISSUE); }catch(e){}   // re-noted below if still so
      /* Same poster as the one on screen (photos aside — the cloud copy's are
         re-cut smaller) → nothing to offer. Catches this tab's own push
         coming back after a sign-out/in, whatever the clocks say. */
      const sig = (d)=>{ try{ return JSON.stringify([d.elements, d.overrides||{}, d.theme, d.accent, d.title||''],
        (k,v)=>(k==='src'||k==='src2') ? (v?1:0) : v); }catch(e){ return Math.random(); } };
      if(sig(remoteDoc)===sig(docRef.current)) return;
      const remoteAt = +remoteDoc.savedAt || listedAt(remote);
      /* older than this copy: this one goes up (an edit made signed out, or
         a push that never landed — the draft's "Retry on the next load") */
      if(!draftIsNewer(remoteDoc, remote.updatedAt, gate.at)){ if(gate.at > remoteAt) gate.ahead(); return; }
      /* house date (d.m.yy, no leading zeros) + the laptop's own time */
      const on = new Date(remoteAt);
      const when = on.getDate()+'.'+(on.getMonth()+1)+'.'+String(on.getFullYear()).slice(2)+' '+on.toLocaleTimeString();
      /* A draft holding refs: its photos come down first. If any can't, it
         isn't offered — loading it would put a broken poster on screen — and
         the topbar says so; the next check tries again. */
      if(RStore && RStore.hydrateDoc){
        const hyd = await RStore.hydrateDoc(remoteDoc);
        if(!live()) return;
        if(hyd.missing.length){
          console.info('[studio] the cloud has a newer draft, but '+hyd.missing.length+' of its photos couldn’t be fetched; not offered yet.');
          try{ RStore.notePullIssue(RStore.DRAFT_ISSUE, 'the newer cloud draft', 'photos'); }catch(e){}
          return;
        }
        try{ RStore.clearPullIssue(RStore.DRAFT_ISSUE); }catch(e){}
      }
      if(window.confirm('The cloud has a newer Poster Studio draft'+(remoteDoc.title? ', “'+remoteDoc.title+'”' : '')+' (last edited '+when+').\n\nLoad it? This replaces what’s on screen — Ctrl+Z brings this copy back.\n\nCancel keeps this copy; the cloud draft is only overwritten once you edit here.')){
        /* an inline draft's photos come in as references (a refs draft's already are) */
        let incoming = remoteDoc;
        try{ incoming = await internDoc(remoteDoc); }catch(e){}
        incoming = applyTextRule(incoming);
        if(!live()) return;
        const { savedAt, ...rest } = incoming;   // the stamp rides the push, not the doc
        gate.adopt(remoteAt);
        setDoc(d=>Object.assign({}, d, rest));
        setSelectedIds([]);
      } else gate.keepLocal();
    }catch(e){ /* local-only on any failure */ }
  }

  /* On mount (and on every sign-in) the check runs before anything goes up;
     the push gate opens when it has finished, however it finished. */
  React.useEffect(()=>{
    gate.reset(); setCloudReady(false);
    if(!cloudUser || !RCloud) return;
    let live = true;
    (async()=>{
      try{ await checkDraft(()=>live); }
      finally{ if(live){ gate.checked(); setCloudReady(true); } }
    })();
    return ()=>{ live=false; };
  }, [cloudUser]);

  /* ---- coming back to the tab (19.12.26) ----
     The other machine's changes used to show up only on a reload or a sign-in.
     Now the tab becoming visible or focused — at most every 2 min, signed in
     (cloud-sync.js shouldPullOnReturn) — pulls the templates and looks for a
     newer draft. The draft check is skipped while the first one hasn't
     finished, and while this tab's own push is going up (it is about to
     overwrite whatever is there, and its landing is the newer copy). */
  React.useEffect(()=>{
    if(!cloudUser || !RCloud) return;
    let live = true, busy = false, lastBack = Date.now();   // the load has just looked
    const onBack = ()=>{
      try{
        if(busy || document.visibilityState==='hidden') return;
        const lastPull = RStore && RStore.cloudLastPull ? RStore.cloudLastPull() : 0;
        if(!shouldPullOnReturn(RCloud.isSignedIn(), Math.max(lastPull || 0, lastBack), Date.now())) return;
        lastBack = Date.now(); busy = true;
        (async()=>{
          try{
            await pullNow();
            if(live && gate.ready && !gate.sending) await checkDraft(()=>live);
          }finally{ busy = false; }
        })();
      }catch(e){}
    };
    document.addEventListener('visibilitychange', onBack);
    window.addEventListener('focus', onBack);
    return ()=>{ live = false; document.removeEventListener('visibilitychange', onBack); window.removeEventListener('focus', onBack); };
  }, [cloudUser]);

  /* ---- closing mid-upload (19.12.26) ----
     A push still going up when the tab closes is lost until the next load
     sends it again — so the browser's "Leave site?" asks first, as autosave's
     does for an unsaved write. Only while something is actually in flight. */
  React.useEffect(()=>{
    const onBeforeUnload = (e)=>{
      let iss = null;
      try{ iss = RStore && RStore.cloudIssues ? RStore.cloudIssues() : null; }catch(err){}
      if(!warnOnLeave(gate, iss)) return;
      e.preventDefault(); e.returnValue = ''; return '';
    };
    window.addEventListener('beforeunload', onBeforeUnload);
    return ()=>{ window.removeEventListener('beforeunload', onBeforeUnload); };
  }, []);

  return { cloudSignIn, cloudSignOut, cloudRetry };
}

export { useCloudSession, useCloud };

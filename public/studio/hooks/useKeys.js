/* ============================================================
   REALITY POSTER STUDIO — useKeys
   The keyboard, and Ctrl/⌘-V with an image.
   ============================================================ */
import { historyKey } from '../../studio-shared/history.js';
import { imageFromClipboard } from '../../studio-shared/image-intake.jsx';
import { takePhoto } from '../photos.js';
import { newPhoto } from '../place-photo.js';
import { FORMATS as AP_FMT, STEP, uid } from '../studio-data.jsx';
import { NUDGE } from '../doc.js';

/* A field that takes typed text (a slider or a checkbox has focus too, but has no use for a paste). */
const NOT_TEXT = /^(button|checkbox|color|file|image|radio|range|reset|submit)$/;
const isTextField = n => !!n && (n.isContentEditable || n.tagName==='TEXTAREA' || (n.tagName==='INPUT' && !NOT_TEXT.test(n.type)));

function useKeys({ undo, redo, say, docRef, setDoc, setSelectedIds, selIdsRef, selRef, updateElRef, resolvedRef, actionsRef, exportingRef }){
  /* Keyboard. Nothing here fires while you're typing in an inspector field
     (bar the save/export chords, which blur the field first so its value
     commits), nor while a dialog is up. */
  React.useEffect(()=>{
    function onKey(e){
      if(document.querySelector('.rs-overlay')) return;     // the event picker has the keyboard
      const ae = document.activeElement;
      const typing = ae && (ae.tagName==='INPUT'||ae.tagName==='TEXTAREA'||ae.tagName==='SELECT'||ae.isContentEditable);
      const mod = e.ctrlKey||e.metaKey;
      if(historyKey(e, undo, redo)) return;
      /* Ctrl-S keeps the poster as a template (never the browser's "save page"),
         Ctrl-E saves the images. Both work from inside a field: blur it first so
         whatever you just typed — the poster name, usually — is committed, then
         act once React has rendered it. */
      if(mod && !e.altKey && (e.key==='s'||e.key==='S'||e.key==='e'||e.key==='E')){
        e.preventDefault();
        if(e.repeat) return;
        const save = e.key==='s'||e.key==='S';
        if(typing && ae.blur) ae.blur();
        setTimeout(()=>{ const A = actionsRef.current;
          if(save) A.saveTpl && A.saveTpl(); else A.exportImages && A.exportImages(); }, 0);
        return;
      }
      if(typing) return;
      const ids = selIdsRef.current;

      if(mod && (e.key==='a'||e.key==='A')){ e.preventDefault(); setSelectedIds(docRef.current.elements.map(x=>x.id)); return; }
      if(mod && (e.key==='d'||e.key==='D')){
        e.preventDefault();
        if(!ids.length) return;
        const cur = docRef.current, copies = [];
        ids.forEach(id=>{ const src = cur.elements.find(x=>x.id===id);
          if(src) copies.push(Object.assign(JSON.parse(JSON.stringify(src)), { id:uid(), x:src.x+40, y:src.y+40 })); });
        if(copies.length){ setDoc(d=>({ ...d, elements:[...d.elements, ...copies] })); setSelectedIds(copies.map(c=>c.id)); }
        return;
      }
      if(e.key==='Escape'){ setSelectedIds([]); return; }

      /* [ and ] step the selected box back / forward one layer; with Shift
         (which types { and }) all the way to the back / front. */
      if(!mod && (e.key==='['||e.key===']'||e.key==='{'||e.key==='}')){
        if(!ids.length) return;
        e.preventDefault();
        const L = actionsRef.current.layer; if(!L) return;
        L(e.key==='[' ? -1 : e.key===']' ? 1 : e.key==='{' ? 'back' : 'front');
        return;
      }

      if(e.key==='Delete' || e.key==='Backspace'){
        if(!ids.length) return;
        e.preventDefault();
        /* On an output format, Delete HIDES the box in that format — the same
           thing the inspector's Visibility · Hidden does. It used to delete the
           element from Master, i.e. from every format, without a word, while
           you were looking at just one of them. Master still deletes. */
        const cur = docRef.current;
        if(cur.activeFormat!=='master'){
          const up = updateElRef.current;
          ids.forEach(id=>up && up(id, { hidden:true }));
          const lab = (AP_FMT[cur.activeFormat]||{}).label || cur.activeFormat;
          say('Hidden in '+lab+' only — it’s still in every other format. Delete on Master removes it everywhere; Visibility in the inspector brings it back here.', 4600);
          return;
        }
        setDoc(d=>{ const overrides=Object.assign({}, d.overrides);
          Object.keys(overrides).forEach(f=>{ let fo=overrides[f]; if(!fo) return; let changed=false;
            ids.forEach(id=>{ if(fo[id]){ if(!changed){ fo=Object.assign({},fo); changed=true; } delete fo[id]; } });
            if(changed) overrides[f]=fo; });
          return {...d, elements:d.elements.filter(e=>ids.indexOf(e.id)<0), overrides};
        });
        setSelectedIds([]);
        return;
      }

      if(e.key==='ArrowLeft'||e.key==='ArrowRight'||e.key==='ArrowUp'||e.key==='ArrowDown'){
        if(!ids.length) return;
        e.preventDefault();
        /* A small nudge (NUDGE, a ninth of a step), or with Shift one whole grid
           step — so Shift-arrows move along the same armature a drag snaps to.
           (This used to say "6px = one grid step"; the step has been 45 since
           the 23.08 grid, so Shift's 30 landed off it every time.) */
        const st = e.shiftKey ? STEP : NUDGE;
        const dx = e.key==='ArrowLeft'?-st : e.key==='ArrowRight'?st : 0;
        const dy = e.key==='ArrowUp'?-st : e.key==='ArrowDown'?st : 0;
        const up = updateElRef.current;
        ids.forEach(id=>{ const r = resolvedRef.current.find(x=>x.id===id);
          if(r) up(id, { x:r.x+dx, y:r.y+dy }); });
        return;
      }
    }
    window.addEventListener('keydown', onKey);
    return ()=>window.removeEventListener('keydown', onKey);
  }, [undo, redo, say]);

  /* Ctrl/⌘-V with an image, wherever the cursor is. It used to need a photo
     selected and the cursor out of every field, and otherwise did nothing without
     a word — so a paste with the cursor still in Poster name looked broken.
       • a photo or logo is selected → replaces its image;
       • nothing like that selected  → replaces the poster's only photo, adds one
         if there is none, or asks which when there are several.
     A text field keeps its own paste whenever the clipboard has text in it, with
     or without an image alongside. Same pipeline as upload and drop. */
  React.useEffect(()=>{
    const busy = ()=>say('Wait for the export to finish, then paste again.');
    function onPaste(e){
      if(document.querySelector('.rs-overlay, .rs-palwrap')) return;   // a dialog is open
      const cd = e.clipboardData, ae = document.activeElement, typing = isTextField(ae);
      if(!cd || (typing && cd.getData('text/plain'))) return;
      const file = imageFromClipboard(cd);
      if(!file){
        if(cd.files && cd.files.length){ e.preventDefault(); say('That isn’t an image. JPEG, PNG and WebP work.'); }
        return;
      }
      e.preventDefault();
      if(exportingRef.current){ busy(); return; }
      const els = resolvedRef.current, holdsImage = x=>!!x && (x.type==='photo' || x.type==='logo');
      const chosen = holdsImage(selRef.current) ? [selRef.current] : els.filter(x=>holdsImage(x) && selIdsRef.current.indexOf(x.id)>=0);
      const targets = chosen.length ? chosen : els.filter(x=>x.type==='photo');
      if(targets.length>1){ say('This poster has several photos. Click the one to replace, then paste again.', 4600); return; }
      const target = targets[0] || null;
      /* Out of the field, so Ctrl-Z is the poster's undo and brings the old photo
         back. Leaving it commits what was typed there (the poster name), so the
         photo waits for that to be filed as an undo step of its own. */
      let filed = Promise.resolve();
      if(ae && /^(INPUT|TEXTAREA|SELECT)$/.test(ae.tagName)){ ae.blur(); filed = new Promise(r=>setTimeout(r, 400)); }
      takePhoto(file, ({ data:src })=>filed.then(()=>{
        if(exportingRef.current){ busy(); return; }                   // an export began while it was being read
        if(!target){
          const el = newPhoto(docRef.current, src);
          setDoc(d=>({ ...d, elements:[...d.elements, el] }));
          setSelectedIds([el.id]);
          return;
        }
        if(!docRef.current.elements.some(x=>x.id===target.id)) return;   // deleted meanwhile
        updateElRef.current(target.id, { src });
        setSelectedIds([target.id]);
        if(target.hidden) say('Photo replaced. It’s hidden in this format.');
      }), m=>window.alert(m));
    }
    window.addEventListener('paste', onPaste);
    return ()=>window.removeEventListener('paste', onPaste);
  }, [say]);
}

export { useKeys };

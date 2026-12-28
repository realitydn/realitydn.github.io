/* ============================================================
   REALITY PRINT STUDIO — useKeys + usePaste: the keyboard
   ------------------------------------------------------------
   Window-level keys (undo / redo through history.js historyKey,
   select all, duplicate, delete, nudge, Esc) — ignored while typing
   in a field — and pasted images, wherever the cursor is: onto the
   selected photo frame, or as a new image part centred on the sheet.
   (Split out of print-app.jsx, Phase 3.)
   ============================================================ */
import { historyKey } from '../studio-shared/history.js';
import { processImageFile, imageFromClipboard, isTextField } from '../studio-shared/image-intake.jsx';
import { uid as apUid } from '../studio-shared/util.js';
import { placePhoto } from './place-photo.js';

/* ---- keyboard: delete, undo/redo, duplicate, select-all, nudge, esc ---- */
function useKeys({ docRef, selIdsRef, setDoc, setSelectedIds, undo, redo }){
  React.useEffect(()=>{
    function onKey(e){
      const ae = document.activeElement;
      const typing = ae && (ae.tagName==='INPUT'||ae.tagName==='TEXTAREA'||ae.tagName==='SELECT'||ae.isContentEditable);
      const mod = e.ctrlKey||e.metaKey;
      if(historyKey(e, undo, redo)) return;
      if(typing) return;
      const ids = selIdsRef.current;
      if(mod && (e.key==='a'||e.key==='A')){ e.preventDefault(); setSelectedIds(docRef.current.elements.map(x=>x.id)); return; }
      if(mod && (e.key==='d'||e.key==='D')){ e.preventDefault();
        if(!ids.length) return;
        const cur=docRef.current; const copies=[];
        ids.forEach(id=>{ const src=cur.elements.find(x=>x.id===id); if(src){ const c=Object.assign(JSON.parse(JSON.stringify(src)),{id:apUid(), x:src.x+12, y:src.y+12}); copies.push(c); } });
        if(copies.length){ setDoc(d=>({ ...d, elements:[...d.elements, ...copies] })); setSelectedIds(copies.map(c=>c.id)); }
        return; }
      if(e.key==='Escape'){ setSelectedIds([]); return; }
      if(e.key==='Delete'||e.key==='Backspace'){
        if(!ids.length) return;
        e.preventDefault();
        setDoc(d=>({ ...d, elements:d.elements.filter(x=>ids.indexOf(x.id)<0) })); setSelectedIds([]);
        return;
      }
      if(e.key==='ArrowLeft'||e.key==='ArrowRight'||e.key==='ArrowUp'||e.key==='ArrowDown'){
        if(!ids.length) return;
        e.preventDefault();
        const st = e.shiftKey?10:1;
        const dx = e.key==='ArrowLeft'?-st : e.key==='ArrowRight'?st : 0;
        const dy = e.key==='ArrowUp'?-st : e.key==='ArrowDown'?st : 0;
        setDoc(d=>({ ...d, elements:d.elements.map(x=> ids.indexOf(x.id)>=0 ? {...x, x:x.x+dx, y:x.y+dy} : x) }));
        return;
      }
    }
    window.addEventListener('keydown', onKey); return ()=>window.removeEventListener('keydown', onKey);
  }, [undo, redo]);
}

/* ---- pasted images ----
   Taken wherever the cursor is: with it still in File name, a paste used to do
   nothing, without a word. A text field keeps its own paste whenever the
   clipboard has text in it. The same rules as Poster (studio/hooks/useKeys.js). */
function usePaste({ docRef, selIdsRef, setDoc, setSelectedIds, updateEl, say }){
  React.useEffect(()=>{
    function onPaste(e){
      if(document.querySelector('.ps-palwrap')) return;   // a dialog is open
      const cd=e.clipboardData, ae=document.activeElement;
      if(!cd || (isTextField(ae) && cd.getData('text/plain'))) return;
      const file=imageFromClipboard(cd);
      if(!file){
        if(cd.files && cd.files.length){ e.preventDefault(); say('That isn’t an image. JPEG, PNG and WebP work.'); }
        return;
      }
      e.preventDefault();
      const ids=selIdsRef.current, target=docRef.current.elements.find(x=>x.id===ids[ids.length-1] && x.type==='image');
      /* out of the field, so Ctrl-Z is the sheet's own undo; leaving it commits
         what was typed there, which waits to be filed as an undo step of its own */
      let ready=null;
      if(ae && /^(INPUT|TEXTAREA|SELECT)$/.test(ae.tagName)){ ae.blur(); ready=new Promise(r=>setTimeout(r, 400)); }
      processImageFile(file, (pic)=>placePhoto(pic, { target, ready, docRef, setDoc, setSelectedIds, updateEl }));
    }
    window.addEventListener('paste', onPaste); return ()=>window.removeEventListener('paste', onPaste);
  }, []);
}

export { useKeys, usePaste };

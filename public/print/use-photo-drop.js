/* ============================================================
   REALITY PRINT STUDIO — usePhotoDrop: a photo dropped on the sheet
   ------------------------------------------------------------
   Nothing listened for a dropped file, so the browser took it and
   opened the picture in place of the Studio. Caught at the window, so
   a drop that misses can't do that; on the stage it lands on the photo
   frame under it, or as a new image part where it was let go. Poster
   does the same (studio/hooks/useImageDrop.js).
   ============================================================ */
import { processImageFile, looksLikeImage } from '../studio-shared/image-intake.jsx';
import { placePhoto } from './place-photo.js';

function usePhotoDrop({ docRef, setDoc, setSelectedIds, updateEl, view, say }){
  React.useEffect(()=>{
    const isFiles = (e)=>{ const t = e.dataTransfer && e.dataTransfer.types; return !!t && Array.prototype.indexOf.call(t, 'Files')>=0; };
    const over = (e)=>{ const st = view.stageRef.current; if(!st) return false;
      const r = st.getBoundingClientRect(); return e.clientX>=r.left && e.clientX<=r.right && e.clientY>=r.top && e.clientY<=r.bottom; };
    function onOver(e){ if(!isFiles(e)) return; e.preventDefault(); e.dataTransfer.dropEffect = over(e) ? 'copy' : 'none'; }
    function onDrop(e){
      if(!isFiles(e)) return;
      e.preventDefault();
      if(!over(e)){ say('Drop photos onto the sheet.'); return; }
      const file = Array.prototype.find.call(e.dataTransfer.files||[], looksLikeImage);
      if(!file){ say('That isn’t an image. JPEG, PNG and WebP work.'); return; }
      const hit = document.elementFromPoint(e.clientX, e.clientY), box = hit && hit.closest ? hit.closest('[data-elid]') : null;
      const target = box ? docRef.current.elements.find(x=>x.id===box.getAttribute('data-elid') && x.type==='image') : null;
      const cr = view.canvasRef.current.getBoundingClientRect(), sc = view.scaleRef.current;
      const at = { x:(e.clientX-cr.left)/sc, y:(e.clientY-cr.top)/sc };
      processImageFile(file, (pic)=>placePhoto(pic, { target, at, docRef, setDoc, setSelectedIds, updateEl }));
    }
    window.addEventListener('dragover', onOver); window.addEventListener('drop', onDrop);
    return ()=>{ window.removeEventListener('dragover', onOver); window.removeEventListener('drop', onDrop); };
  }, []);
}

export { usePhotoDrop };

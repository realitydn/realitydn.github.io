/* ============================================================
   REALITY PRINT STUDIO — a pasted or dropped photo, onto the sheet
   ============================================================ */
import { PrintImg } from './print-store.js';
import { sizeDims as apDims } from './print-paper.js';
import { DEFAULTS as AP_DEF, makeElement as apMake } from './print-data.jsx';

/* `target` (an image frame) takes it, keeping its box if it already had a
   photo; otherwise a new image part, centred on `at` or near the top. `ready`:
   something to wait for before the sheet changes. */
async function placePhoto({ data, w, h }, { target, at, ready, docRef, setDoc, setSelectedIds, updateEl }){
  const [id] = await Promise.all([PrintImg.add(data, w, h), ready]);
  const cur = docRef.current;
  if(target){
    const el = cur.elements.find(x=>x.id===target.id); if(!el) return;   // deleted meanwhile
    updateEl(el.id, { imgId:id, h: el.imgId ? el.h : Math.max(20, Math.round(el.w*h/w)) });
    setSelectedIds([el.id]); return;
  }
  const dd = apDims(cur.size, cur.orient), elw = Math.min(AP_DEF.image.w, Math.round(dd.wpt-40)), elh = Math.max(20, Math.round(elw*h/w));
  const ne = apMake('image', Math.round(at ? at.x-elw/2 : (dd.wpt-elw)/2), Math.round(at ? at.y-elh/2 : 60));
  ne.w = elw; ne.h = elh; ne.imgId = id;
  setDoc(x=>({ ...x, elements:[...x.elements, ne] })); setSelectedIds([ne.id]);
}

export { placePhoto };

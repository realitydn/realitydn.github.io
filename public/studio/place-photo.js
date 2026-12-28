/* ============================================================
   REALITY POSTER STUDIO — a new photo on the poster
   Shared by drop (hooks/useImageDrop.js) and paste (hooks/useKeys.js).
   ============================================================ */
import { DEFAULTS as AP_DEF, FORMATS as AP_FMT, STEP, pointToMaster as apToMaster, makeElement as apMake } from './studio-data.jsx';

/* A photo element holding `src`, its box centred on `at` — { x, y } in the px of
   the view you're in, default the middle of it — and mapped back to Master, exactly
   like dragging a part in. */
function newPhoto(doc, src, at){
  const d = AP_DEF.photo, vf = doc.activeFormat==='master' ? doc.masterFormat : doc.activeFormat, f = AP_FMT[vf];
  const c = at || { x:f.w/2, y:f.h/2 };
  let vx = c.x - d.w/2, vy = c.y - d.h/2;
  if(doc.snap){ vx=Math.round(vx/STEP)*STEP; vy=Math.round(vy/STEP)*STEP; }
  const m = apToMaster('photo', vx, vy, doc.masterFormat, vf);
  return Object.assign(apMake('photo', Math.round(m.x), Math.round(m.y)), { src });
}

export { newPhoto };

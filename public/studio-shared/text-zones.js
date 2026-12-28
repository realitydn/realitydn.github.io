/* ============================================================
   REALITY STUDIOS — text zones
   ------------------------------------------------------------
   Where bare type sits over a photo that has Swing, graphics or another
   of the bigger moves on, the picture under it prints calm: in the
   scheme's darkest inks under light type, in its palest under dark type
   (riso-press.js `gfxText`). This works out WHERE, from the boxes on the
   sheet, for Poster and Print alike. Which parts count as bare type, and
   how light each one's colour is, is the host's to say (`toneOf`).

   A photo with none of those moves on gets no zone, so nothing saved
   before 29.12.26 moves. `textZone:false` on the photo turns it off.
   ============================================================ */

/* `els` in drawing order, `photo` one of them. toneOf(el) → 'dark' (the
   type is light, print dark under it) · 'light' · null (not bare type).
   Returns a STRING (a stable prop for a memoised renderer), or null. */
function textZones(els, photo, toneOf){
  const RP = window.RISO && window.RISO.press;
  if(!RP || !RP.playOn || !photo || photo.textZone===false || RP.VOICE_TREATMENTS.indexOf(photo.treatment)<0 || !RP.playOn(photo)) return null;
  const at = els.findIndex(e=>e.id===photo.id); if(at<0) return null;
  const rad = d=>(d||0)*Math.PI/180, out = [];
  const pc = photo.x+photo.w/2, pd = photo.y+photo.h/2, pr = rad(-photo.rot), pcos = Math.cos(pr), psin = Math.sin(pr);
  for(let i=at+1;i<els.length;i++){
    const e = els[i]; if(!e || e.hidden || !(e.w>0) || !(e.h>0)) continue;
    const tone = toneOf(e); if(!tone) continue;
    /* the box's corners, turned with it, then read in the photo's own frame */
    const cx = e.x+e.w/2, cy = e.y+e.h/2, a = rad(e.rot), c = Math.cos(a), s = Math.sin(a);
    let x0=9, y0=9, x1=-9, y1=-9;
    for(const [u,v] of [[-1,-1],[1,-1],[1,1],[-1,1]]){
      const px = cx + u*e.w/2*c - v*e.h/2*s - pc, py = cy + u*e.w/2*s + v*e.h/2*c - pd;
      const X = (px*pcos - py*psin)/photo.w + 0.5, Y = (px*psin + py*pcos)/photo.h + 0.5;
      x0=Math.min(x0,X); x1=Math.max(x1,X); y0=Math.min(y0,Y); y1=Math.max(y1,Y);
    }
    /* a margin, so type set hard against its box doesn't sit on the zone's edge */
    const m = 0.016*photo.w; x0-=m/photo.w; x1+=m/photo.w; y0-=m*0.4/photo.h; y1+=m*0.4/photo.h;
    x0=Math.max(0,x0); y0=Math.max(0,y0); x1=Math.min(1,x1); y1=Math.min(1,y1);
    if(x1-x0<0.01 || y1-y0<0.005) continue;
    out.push([x0,y0,x1,y1].map(v=>Math.round(v*1e4)/1e4).concat([tone]));
  }
  return out.length ? JSON.stringify(out) : null;
}
const readZones = (z)=> z ? JSON.parse(z) : null;

/* A photo re-prints when a zone moves, which is far too much work for every
   frame of dragging a title across it: while editing, the new zones wait
   until the box has been still a moment. An export takes them at once. */
function useSettled(value, now, ms){
  const [held, setHeld] = React.useState(value);
  React.useEffect(()=>{
    if(value===held) return undefined;
    const t = setTimeout(()=>setHeld(value), now ? 0 : (ms||180));
    return ()=>clearTimeout(t);
  }, [value, held, now]);
  return now ? value : held;
}

export { textZones, readZones, useSettled };

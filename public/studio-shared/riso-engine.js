/* ============================================================
   REALITY — RISO PHOTO ENGINE
   Pixel-level riso treatments rendered to <canvas>.
   Exposes window.RISO. ONE copy, at public/studio-shared/, loaded
   by Poster Studio and Print Studio alike (Print's true-white
   paper is the press's `white` stock, not a fork of this file).

   Depends on riso-press.js (window.RisoPress) loaded first: the
   pure separation / screening / press core that this engine and
   the app's Darkroom both build on. Everything that is physics
   lives there; everything that is a canvas lives here.
   ============================================================ */
(function(){
  "use strict";

  const RP = window.RisoPress;
  if(!RP) throw new Error('riso-engine.js: riso-press.js must be loaded first');

  /* ---- locked palette — the press's tables, one source ----
     PAL: seven accents + the two neutrals (pickable anywhere an ink key is
     stored). PAPER: the stocks, `day`/`night` being the keys the themes map
     to. INK: what the mono drum prints on each stock. */
  const PAL = RP.PAL;
  const PAPER = RP.PAPER;
  const INK   = RP.INK;
  /* warm/cool partner for misregister + overprint passes */
  const PARTNER = RP.PARTNER;

  /* ---- color helpers ---- */
  function hex2rgb(h){ h=h.replace('#',''); if(h.length===3) h=h.split('').map(c=>c+c).join('');
    return [parseInt(h.slice(0,2),16),parseInt(h.slice(2,4),16),parseInt(h.slice(4,6),16)]; }
  function lerp(a,b,t){ return [ a[0]+(b[0]-a[0])*t, a[1]+(b[1]-a[1])*t, a[2]+(b[2]-a[2])*t ]; }
  function rampSample(stops,t){ // stops: array of rgb
    if(t<=0) return stops[0]; if(t>=1) return stops[stops.length-1];
    const s=(stops.length-1)*t, i=Math.floor(s); return lerp(stops[i],stops[i+1],s-i);
  }
  function rgbCss(c){ return 'rgb('+(c[0]|0)+','+(c[1]|0)+','+(c[2]|0)+')'; }
  function rgbHex(c){ return '#'+[c[0],c[1],c[2]].map(v=>('0'+Math.round(Math.max(0,Math.min(255,v))).toString(16)).slice(-2)).join(''); }
  function inkRGB(key,fallback){ return hex2rgb(PAL[key]||fallback||PAL.pink); }

  /* ---- source handling ---- */
  let SRC = null; // HTMLImageElement | HTMLCanvasElement
  function setSource(el){ SRC = el; }
  /* optional second exposure — blended into the source inside drawCover, so
     every treatment (and the luminance buffer) sees the mixed image */
  let SRC2 = null;
  function setSource2(el){ SRC2 = el; }
  function loadImage(url){
    return new Promise((res,rej)=>{ const im=new Image(); im.crossOrigin='anonymous';
      im.onload=()=>res(im); im.onerror=rej; im.src=url; });
  }

  /* ---- image transform within the frame (pan / zoom / rotate) ----
     scale: multiplier on the cover-fit size (1 = fill); x,y: pan as a
     fraction of the frame; rot: degrees. Set just before render(). */
  let TF = { scale:1, x:0, y:0, rot:0 };
  function setTransform(t){ TF = Object.assign({ scale:1, x:0, y:0, rot:0 }, t||{}); }
  let TF2 = { scale:1, x:0, y:0, rot:0 };
  function setTransform2(t){ TF2 = Object.assign({ scale:1, x:0, y:0, rot:0 }, t||{}); }
  /* second-exposure mix, set per render() */
  let MIX2 = { amount:0, mode:'screen' };

  /* cover-fit draw one source into ctx of size w×h, honouring a transform */
  function drawOne(ctx,w,h,fit,src,tf){
    const sw=src.naturalWidth||src.width, sh=src.naturalHeight||src.height;
    const base = fit==='contain' ? Math.min(w/sw,h/sh) : Math.max(w/sw,h/sh);   // contain = whole mark shows (logos)
    const s=base*(tf.scale||1), dw=sw*s, dh=sh*s;
    ctx.save();
    ctx.translate(w/2 + (tf.x||0)*w, h/2 + (tf.y||0)*h);
    if(tf.rot) ctx.rotate(tf.rot*Math.PI/180);
    ctx.drawImage(src, -dw/2, -dh/2, dw, dh);
    ctx.restore();
  }
  /* what the press photographs: the main image + the optional second exposure,
     RECOMPOSED when a move is set (see RECOMPOSE below). Every treatment reads
     the photo through here, so a move reaches all of them. */
  function drawCover(ctx,w,h,fit){
    if(COVER_FX && SRC){ ctx.drawImage(fxCover(w,h,fit),0,0); return; }
    if(COMPOSE && SRC){ ctx.drawImage(composedCover(w,h,fit),0,0); return; }
    drawCoverRaw(ctx,w,h,fit);
  }
  function drawCoverRaw(ctx,w,h,fit){
    if(!SRC){ ctx.fillStyle='#777'; ctx.fillRect(0,0,w,h); return; }
    drawOne(ctx,w,h,fit,SRC,TF);
    if(SRC2 && MIX2.amount>0.001){
      ctx.save();
      ctx.globalAlpha=Math.min(1,MIX2.amount);
      ctx.globalCompositeOperation=MIX2.mode||'screen';
      drawOne(ctx,w,h,fit,SRC2,TF2);
      ctx.restore();
    }
  }

  /* brightness shift (-0.5..0.5), set per render() — applied in lumBuffer */
  let BRIGHT = 0;
  /* soft-focus blur spec applied to the source BEFORE the press screens it —
     spreads halftone dots / posterize bands. { amount, type, angle, x, y,
     pos, width } — see applyBlur. Set per render(). */
  let PREBLUR = null;
  /* halftone glyph-dot character, set per render() */
  let GLYPH = 'R';

  /* luminance buffer (0..1) at canvas res, with brightness + contrast + gamma.
     extraBlur: additional gaussian (design px) a treatment needs for stable
     edges (contour / outline), on top of the user's soft focus. */
  function lumBuffer(w,h,contrast,extraBlur){
    const c=document.createElement('canvas'); c.width=w; c.height=h;
    const cx=c.getContext('2d',{willReadFrequently:true}); drawCover(cx,w,h);
    applyBlur(c, PREBLUR);
    if(extraBlur) blurCanvas(c, extraBlur);
    const d=cx.getImageData(0,0,w,h).data, L=new Float32Array(w*h);
    const k=contrast||1;
    for(let i=0,p=0;i<d.length;i+=4,p++){
      let l=(0.299*d[i]+0.587*d[i+1]+0.114*d[i+2])/255;
      l=(l-0.5)*k+0.5+BRIGHT;          // contrast about mid, then brightness
      L[p]=l<0?0:l>1?1:l;
    }
    return L;
  }
  function smooth(e0,e1,x){ const t=Math.max(0,Math.min(1,(x-e0)/(e1-e0))); return t*t*(3-2*t); }
  /* normalize a luminance buffer to span the full 0..1 range (key-independent) */
  function stretch(L){ let mn=1,mx=0; for(let p=0;p<L.length;p++){ if(L[p]<mn)mn=L[p]; if(L[p]>mx)mx=L[p]; }
    const r=Math.max(0.001,mx-mn); for(let p=0;p<L.length;p++) L[p]=(L[p]-mn)/r; return L; }

  /* seeded value noise 0..1 sampled at (x,y), `cell` px blotches — smooth
     organic wobble for torn band edges, inky field texture, roller streaks.
     Always built from the same seed, so re-renders repeat exactly. */
  function valueNoise(w,h,cell,seed){
    const gw=Math.max(2,Math.ceil(w/cell)+2), gh=Math.max(2,Math.ceil(h/cell)+2);
    const rnd=mulberry32(seed||0x51ED), g=new Float32Array(gw*gh);
    for(let i=0;i<g.length;i++) g[i]=rnd();
    return function(x,y){
      const fx=x/cell, fy=y/cell, ix=fx|0, iy=fy|0, tx=fx-ix, ty=fy-iy;
      const sx=tx*tx*(3-2*tx), sy=ty*ty*(3-2*ty);
      const a=g[iy*gw+ix], b=g[iy*gw+ix+1], c=g[(iy+1)*gw+ix], d=g[(iy+1)*gw+ix+1];
      return a+(b-a)*sx+(c-a+(d-b-c+a)*sx)*sy;
    };
  }

  /* ============================================================
     TREATMENTS — each fills `cv` given opts
     opts: { ink, paper('day'|'night'), contrast, dot, bands, threshold }
     ============================================================ */
  function paperRGB(o){ return hex2rgb(o._stock||PAPER[o.paper]); }
  function inkBaseRGB(o){ return hex2rgb(o._ink||INK[o.paper]); }
  /* ink density — how much ink the plate lays down, 0.4..1. A drum has one
     colour; how DARK it prints is coverage, and yellow is run under-density on
     every real press: at 100% over black it is nearly white in luminance and
     washes a room; at 72% the same drum prints an ochre. Less than full lets
     the stock through — darker on night, paler on day. Ported from the app's
     Darkroom (inkDensity). Absent = 1 = every poster ever saved. */
  function atDensity(rgb,o){
    const d = o.inkDensity!=null ? o.inkDensity : 1;
    if(d>=1) return rgb;
    return lerp(paperRGB(o), rgb, Math.max(0.2, Math.min(1, d)));
  }
  function accentRGB(o){ return atDensity(hex2rgb(PAL[o.ink]), o); }
  /* the second ink: an explicit pick (o.ink2) wins, else the auto partner */
  function partnerRGB(o){ return atDensity(hex2rgb(PAL[o.ink2] || PAL[PARTNER[o.ink]||'blue']), o); }

  /* 1 · DUOTONE — luminance lerped between two inks
       params: balance (tonal pivot), shadowTint, invert
       midInk  — optional third ink at the midtones (tritone)
       hiTint / hiInk — split-tone: pull the light end toward a second ink */
  function duotone(cv,o){
    const w=cv.width,h=cv.height,cx=cv.getContext('2d'),L=lumBuffer(w,h,o.contrast*1.05);
    const k=Math.pow(4,(o.balance-0.5)*2);             // gamma pivot from tone balance
    const lo = !o._dark? inkBaseRGB(o) : paperRGB(o);
    let hi = !o._dark? paperRGB(o)   : accentRGB(o);
    const loTint = lerp(lo, accentRGB(o), (!o._dark?o.shadowTint:o.shadowTint*0.6));
    if(o.hiTint>0) hi = lerp(hi, hex2rgb(PAL[o.hiInk]||PAL[PARTNER[o.ink]||'blue']), Math.min(1,o.hiTint));
    /* split tone (the app's two-drum ramp): night runs paper → second ink →
       ink; day runs second ink → ink → paper with NO black plate at all. Wins
       over the older mid-ink tritone when both are set. */
    /* option D — a night poster's duotone is a black plate under an accent
       plate on cream: the shadows in ink, the mids in the accent, the lights
       cream. (The day duotone keeps the accent as a tint in the shadows.) */
    const nightD = o.paper==='night' && !o.stock && !o._dark;
    const stops = o.splitTone
      ? (!o._dark
          ? [ partnerRGB(o), accentRGB(o), paperRGB(o) ]
          : [ lerp(paperRGB(o), partnerRGB(o), o.shadowTint*0.6), partnerRGB(o), accentRGB(o) ])
      : o.midInk ? [loTint, inkRGB(o.midInk), hi]                // tritone ramp
      : nightD ? [ lerp(inkBaseRGB(o), accentRGB(o), o.shadowTint*0.5), accentRGB(o), hi ]
      : null;
    const out=cx.createImageData(w,h),d=out.data;
    for(let p=0,i=0;p<L.length;p++,i+=4){ let l=Math.pow(L[p],k); if(o.invert) l=1-l;
      const c= stops? rampSample(stops,l) : lerp(loTint,hi,l);
      d[i]=c[0];d[i+1]=c[1];d[i+2]=c[2];d[i+3]=255; }
    cx.putImageData(out,0,0);
  }

  /* 2 · OFF-REGISTER — two ink passes, offset (the misprint)
       params: offset (distance), angle (deg), spread (coverage)
       ink3  — optional third pass, offset off-axis (three-colour drift)
       ghost — a faint double-hit of the main ink at 1.8× the offset
       sep   — the two plates come from a real separation of the colour
               photograph instead of one luminance buffer read twice
     Retrofit (22.09.26): the offset is a real registration miss — the
     author's shift, plus the press's own drift / skew / stretch when those
     are set — and the passes stack as transmittances on the stock (opaque on
     a dark stock) instead of canvas multiply / screen, so the overlap is the
     colour those two inks actually make. Coverages go through the press
     curve; ink density is coverage. */
  function offRegister(cv,o){
    const w=cv.width,h=cv.height,cx=cv.getContext('2d'),K=w/520;
    const night=o._dark;
    const sp=o.spread!=null?o.spread:1.25, dens=o.inkDensity!=null?Math.max(0.2,Math.min(1,o.inkDensity)):1;
    const keyA=o.ink||'pink', keyB=o.ink2||PARTNER[o.ink]||'blue';
    const hexA=PAL[keyA]||PAL.pink, hexB=PAL[keyB]||PAL.blue;
    const so=sepOpts(o);
    let plA, plB;
    if(o.sep){
      const src=rgbBuffer(w,h);
      const sep=RP.separate(src.data,w,h,Object.assign({},so,{ inks:[keyA,keyB], stock:o._stock, opaque:o.opaque, contrast:o.contrast, brightness:o.brightness }));
      plA=sep.plates[0]; plB=sep.plates[1];
      for(let p=0;p<plA.length;p++){ plA[p]=Math.min(1,plA[p]*sp*dens); plB[p]=Math.min(1,plB[p]*sp*dens); }
    } else {
      const L=lumBuffer(w,h,o.contrast*1.1);
      plA=new Float32Array(w*h); plB=plA;
      for(let p=0;p<L.length;p++) plA[p]=Math.min(1,(night? L[p] : 1-L[p])*sp)*dens;
    }
    const mag=(o.offset!=null?o.offset:13)*K, a=(o.angle!=null?o.angle:47)*Math.PI/180;
    const dx=Math.cos(a)*mag, dy=Math.sin(a)*mag;
    /* the press's own miss (drift / skew / stretch, the run) rides on top of
       the author's offset; plate 0 of regSet is always true, so the main ink
       stays where the photo is */
    const regs=RP.regSet(4, so, w, h, K);
    const P=[], H=[], reg=[];
    /* Drum order matters now: a later drum transfers less onto wet ink, and
       an opaque drum covers what is under it. Translucent stock: the MAIN ink
       goes down first at full transfer so the shadows keep its colour and the
       partner is what thins in the overlap (the signature blue-with-pink-
       fringe). Dark stock (opaque): the main ink goes LAST so it is the one
       on top where the two coincide. */
    const opaque = o.opaque!=null ? !!o.opaque : RP.isDark(o._stock);
    const mainReg=regs[0], partReg=Object.assign({},regs[1],{ dx:regs[1].dx+dx, dy:regs[1].dy+dy });
    const pushMain=()=>{ P.push(plA); H.push(hexA); reg.push(mainReg); };
    const pushPart=()=>{ P.push(plB); H.push(hexB); reg.push(partReg); };
    if(o.ink3){ P.push(plA); H.push(PAL[o.ink3]||hexB); reg.push(Object.assign({},regs[3],{ dx:regs[3].dx+Math.cos(a+2.1)*mag*0.8, dy:regs[3].dy+Math.sin(a+2.1)*mag*0.8 })); }
    if(opaque) pushPart(); else pushMain();
    if(o.ghost>0){ const g=Math.min(1,o.ghost)*0.5, pg=new Float32Array(w*h); for(let p=0;p<pg.length;p++) pg[p]=plA[p]*g;
      P.push(pg); H.push(hexA); reg.push(Object.assign({},regs[2],{ dx:regs[2].dx+dx*1.8, dy:regs[2].dy+dy*1.8 })); }
    if(opaque) pushMain(); else pushPart();
    const NK=nightKPlate(w,h,o); if(NK){ P.unshift(NK); H.unshift(PAL.ink); reg.unshift(regs[0]); }
    o._pressed=true;
    const out=cx.createImageData(w,h);
    RP.stackPlates(P, H, o._stock, w, h, Object.assign(so, { reg:reg, opaque:o.opaque }), out.data);
    cx.putImageData(out,0,0);
  }


  /* one screen dot at (gx,gy); amt = coverage 0..1 already gained */
  function drawDot(cx,shape,gx,gy,amt,step,pucker){
    if(amt<=0) return;
    if(shape==='line'){ const t=amt*step; cx.fillRect(gx-step/2, gy-t/2, step+1, t); return; }
    if(shape==='square'){ const s=amt*step*1.25; cx.fillRect(gx-s/2,gy-s/2,s,s); return; }
    if(shape==='diamond'){ const r=amt*step*0.82; if(r<0.5) return;       // 4-point pucker — concave star vs a flat square
      const pk=pucker!=null?pucker:0.35, p=[[0,-r],[r,0],[0,r],[-r,0]];
      cx.beginPath(); cx.moveTo(gx+p[0][0],gy+p[0][1]);
      for(let k=0;k<4;k++){ const a=p[k], b=p[(k+1)%4];
        cx.quadraticCurveTo(gx+(a[0]+b[0])/2*(1-pk), gy+(a[1]+b[1])/2*(1-pk), gx+b[0], gy+b[1]); }
      cx.closePath(); cx.fill(); return; }
    if(shape==='ring'){ const r=amt*step*0.74; if(r<0.6) return; const lw=Math.max(0.6,r*0.42);
      cx.beginPath(); cx.arc(gx,gy,r,0,7); cx.arc(gx,gy,Math.max(0.05,r-lw),0,7,true); cx.fill('evenodd'); return; }
    if(shape==='cross'){ const s=amt*step*1.15; if(s<0.8) return; const t=Math.max(0.6,s*0.34);
      cx.fillRect(gx-s/2, gy-t/2, s, t); cx.fillRect(gx-t/2, gy-s/2, t, s); return; }
    if(shape==='hex'){ const r=amt*step*0.78; if(r<0.5) return;
      cx.beginPath(); for(let k=0;k<6;k++){ const a=Math.PI/6+k*Math.PI/3;
        const x=gx+Math.cos(a)*r, y=gy+Math.sin(a)*r; k?cx.lineTo(x,y):cx.moveTo(x,y); }
      cx.closePath(); cx.fill(); return; }
    if(shape==='star'){ const r=amt*step*0.9; if(r<0.6) return; const r2=r*0.42;
      cx.beginPath(); for(let k=0;k<10;k++){ const a=-Math.PI/2+k*Math.PI/5, rr=(k%2)?r2:r;
        const x=gx+Math.cos(a)*rr, y=gy+Math.sin(a)*rr; k?cx.lineTo(x,y):cx.moveTo(x,y); }
      cx.closePath(); cx.fill(); return; }
    if(shape==='glyph'){ const s=amt*step*1.5; if(s<3) return;   // the letter IS the dot
      cx.font='800 '+s+"px Montserrat, sans-serif"; cx.textAlign='center'; cx.textBaseline='middle';
      cx.fillText(GLYPH, gx, gy); return; }
    const r=amt*step*0.72; if(r<0.4) return; cx.beginPath(); cx.arc(gx,gy,r,0,7); cx.fill();   // circle
  }

  /* 3 · HALFTONE — rotated dot screen sized by luminance, now in colour.
       inkMode: single (accent) | black (paper's mono ink) | gradient | two (rosette)
       gradient: gradMode tone|frame, gradA/gradB inks, gradAngle (frame)
       field: paper | tint | ink  (+ fieldInk, fieldStrength)
       shape: circle|square|diamond|ring|line · dotGain · jitter · invert
       params: dot (spacing), angle (deg), screenOffset (two-ink)
     Retrofit (22.09.26): the basic dots (circle, square, diamond, line) are
     the press's own per-pixel spot function — antialiased, linking into a
     chain at 50 %, any angle for the same cost — and the tone goes through
     the press curve. `two` is a real two-ink separation of the colour
     photograph, one plate per drum at its own angle, stacked as ink on the
     field, instead of one luminance buffer screened twice. The drawn dots
     (ring, cross, hex, star, letter), gradient inking and hand-set jitter
     keep the per-cell renderer, with the press curve on their tone. */
  const HT_CORE_SHAPES = { circle:'chain', square:'square', diamond:'diamond', line:'line' };
  function halftone(cv,o){
    const w=cv.width,h=cv.height,cx=cv.getContext('2d'),K=w/520;
    const step=Math.max(4, o.dot|0)*K;
    GLYPH = (o.glyphChar && String(o.glyphChar).trim()) ? String(o.glyphChar).trim().slice(0,2) : 'R';
    const night=o._dark;
    const shape=o.shape||'circle';
    const mode=o.inkMode||'single';
    const gain=o.dotGain!=null?o.dotGain:1;
    const jit=(o.jitter||0)*step*0.5;            // max wobble: half a cell
    const inv=!!o.invert;
    const pucker=o.pucker!=null?o.pucker:0.35;   // diamond concavity
    const baseAngle=o.angle!=null?o.angle:-20;
    const accent=accentRGB(o), partner=partnerRGB(o), paper=paperRGB(o);
    const dens=o.inkDensity!=null?Math.max(0.2,Math.min(1,o.inkDensity)):1;

    /* ---- field (the ground the dots print over) ---- */
    const fieldInk = o.fieldInk? inkRGB(o.fieldInk) : accent;
    const fieldC = o.field==='ink' ? fieldInk
                 : o.field==='tint' ? lerp(paper, fieldInk, Math.max(0,Math.min(1,o.fieldStrength!=null?o.fieldStrength:0.12)))
                 : paper;
    const fieldHex = rgbHex(fieldC);
    const so=sepOpts(o);
    const tp=RP.pressOpts(so);

    /* ---- the press's own screen: the basic dots, no jitter, one ink or two ---- */
    if(HT_CORE_SHAPES[shape] && !jit && mode!=='gradient'){
      let plates, hexes, angles;
      if(mode==='two'){
        const src=rgbBuffer(w,h);
        const keyB=o.ink2||PARTNER[o.ink]||'blue';
        const sep=RP.separate(src.data,w,h,Object.assign({},so,{ inks:[o.ink||'pink', keyB], stock:fieldHex, opaque:o.opaque, contrast:o.contrast, brightness:o.brightness }));
        plates=sep.plates; hexes=sep.inkHexes;
        angles=[baseAngle, baseAngle+(o.screenOffset!=null?o.screenOffset:30)];
        if(inv) for(const pl of plates) for(let p=0;p<pl.length;p++) pl[p]=1-pl[p];
      } else {
        const L=lumBuffer(w,h,o.contrast), pl=new Float32Array(w*h);
        for(let p=0;p<L.length;p++){ let ink= night? L[p] : 1-L[p]; if(inv) ink=1-ink; pl[p]=Math.min(1,ink*gain); }
        plates=[pl]; hexes=[ mode==='black' ? o._ink : (PAL[o.ink]||PAL.pink) ]; angles=[baseAngle];
      }
      if(dens<1) for(const pl of plates) for(let p=0;p<pl.length;p++) pl[p]*=dens;
      const opaque = o.opaque!=null ? !!o.opaque : RP.isDark(fieldHex);
      const NK=nightKPlate(w,h,o);
      if(NK && !opaque){ plates.unshift(NK); hexes.unshift(PAL.ink); angles.unshift(45); }   // the black drum first, at 45°
      o._pressed=true;
      const out=cx.createImageData(w,h);
      RP.pressPlates({ plates:plates, inkHexes:hexes, inkKeys:null, paperHex:fieldHex, opaque:opaque,
                       o:Object.assign({}, RP.DEFAULTS, so, { screen:'am', shape:HT_CORE_SHAPES[shape], pitch:Math.max(4,o.dot|0), angles:angles, inks:null }) },
                     w, h, out.data);
      cx.putImageData(out,0,0);
      return;
    }

    /* ---- the drawn screen: exotic dots, gradient inking, hand-set jitter ---- */
    const L=lumBuffer(w,h,o.contrast);
    cx.fillStyle=fieldHex; cx.fillRect(0,0,w,h);

    /* draw one rotated screen; `color` is a CSS string (constant) or fn(l,sx,sy) */
    function screen(angleDeg,color,seed){
      const ang=angleDeg*Math.PI/180, cos=Math.cos(ang), sin=Math.sin(ang);
      const diag=Math.ceil(Math.hypot(w,h));
      const rj=mulberry32((seed||0x9E3779B1)+(o.pull|0)*7919);
      const fn= typeof color==='function'? color : null;
      if(!fn) cx.fillStyle=color;
      cx.save(); cx.translate(w/2,h/2); cx.rotate(ang); cx.translate(-w/2,-h/2);
      for(let gy=-diag/2; gy<diag*1.5; gy+=step){
        for(let gx=-diag/2; gx<diag*1.5; gx+=step){
          let jx=0,jy=0; if(jit){ jx=(rj()*2-1)*jit; jy=(rj()*2-1)*jit; }   // advance per cell → deterministic
          const sx=(gx-w/2)*cos-(gy-h/2)*sin + w/2;
          const sy=(gx-w/2)*sin+(gy-h/2)*cos + h/2;
          if(sx<0||sx>=w||sy<0||sy>=h) continue;
          const l=L[(sy|0)*w+(sx|0)];
          let ink= night? l : 1-l; if(inv) ink=1-ink;
          if(ink<0.01) continue;
          /* the press curve decides how much ink lands; the dot's area is that
             coverage, so its radius is the square root */
          const cov=RP.press(Math.min(1,ink*gain*dens), tp);
          if(cov<=0.002) continue;
          const amt=Math.sqrt(cov);
          if(fn) cx.fillStyle=fn(l,sx,sy);
          drawDot(cx,shape,gx+jx,gy+jy,amt,step,pucker);
        }
      }
      cx.restore();
    }

    if(mode==='two'){
      cx.globalCompositeOperation = night? 'screen':'multiply';
      const off=o.screenOffset!=null?o.screenOffset:30;
      screen(baseAngle,        rgbCss(accent),  0x1f1f1f);
      screen(baseAngle+off,    rgbCss(partner), 0x2e2e2e);
      cx.globalCompositeOperation='source-over';
    } else if(mode==='gradient'){
      const A=inkRGB(o.gradA||o.ink), B=inkRGB(o.gradB|| (PARTNER[o.ink]||'blue'));
      let fn;
      if((o.gradMode||'tone')==='frame'){
        const ga=(o.gradAngle!=null?o.gradAngle:90)*Math.PI/180, gc=Math.cos(ga), gs=Math.sin(ga);
        const D=(w*Math.abs(gc)+h*Math.abs(gs))||1;
        fn=(l,sx,sy)=>{ let t=0.5+((sx-w/2)*gc+(sy-h/2)*gs)/D; t=t<0?0:t>1?1:t; return rgbCss(lerp(A,B,t)); };
      } else { fn=(l)=>rgbCss(lerp(A,B,l)); }                              // by tone: shadow→A, light→B
      screen(baseAngle,fn,0x3a3a3a);
    } else if(mode==='black'){
      screen(baseAngle, o._ink, 0x4b4b4b);                          // mono — paper's own ink
    } else {
      screen(baseAngle, rgbCss(accent), 0x5c5c5c);                        // single accent ink (default)
    }
  }


  /* 4 · POSTERIZE — hard tonal bands snapped to a palette ramp
       bandInks   — per-band ink override (array, dark→light; null = ramp)
       bandJitter — seeded blotch noise on the thresholds: torn, hand-pulled edges */
  function posterize(cv,o){
    const w=cv.width,h=cv.height,cx=cv.getContext('2d'),L=lumBuffer(w,h,o.contrast*1.1,(o.toneSmooth||0));
    const n=Math.max(2,o.bands|0);
    stretch(L); // histogram stretch so bands always read regardless of image key
    /* split: the second drum takes the band the paper-tint held — night's second
       step, day's first — so a three-colour banded print is three plates */
    const stops = o.splitTone
      ? (!o._dark
          ? [ partnerRGB(o), accentRGB(o), lerp(accentRGB(o),paperRGB(o),0.55), paperRGB(o) ]
          : [ paperRGB(o), partnerRGB(o), accentRGB(o), lerp(accentRGB(o),[255,251,241],0.6) ])
      : !o._dark
      ? [ inkBaseRGB(o), accentRGB(o), lerp(accentRGB(o),paperRGB(o),0.55), paperRGB(o) ]
      : [ paperRGB(o), lerp(paperRGB(o),accentRGB(o),0.5), accentRGB(o), lerp(accentRGB(o),[255,251,241],0.6) ];
    const cols=[]; for(let b=0;b<n;b++){ const key=o.bandInks&&o.bandInks[b];
      cols.push((key&&PAL[key])? inkRGB(key) : rampSample(stops, n===1?0:b/(n-1))); }
    const jit=o.bandJitter||0, nz= jit>0? valueNoise(w,h,Math.max(6,16*(w/520)),0xBADD+(o.pull|0)*17) : null;
    const out=cx.createImageData(w,h),d=out.data;
    for(let p=0,i=0;p<L.length;p++,i+=4){
      let l=L[p];
      if(nz) l+=(nz(p%w,(p/w)|0)-0.5)*jit*(1.4/n);
      const band=Math.max(0,Math.min(n-1,Math.floor(l*n)));
      const c=cols[band];
      d[i]=c[0];d[i+1]=c[1];d[i+2]=c[2];d[i+3]=255;
    }
    cx.putImageData(out,0,0);
  }

  /* 5 · INK CUTOUT — single-ink subject knocked out over a solid accent field
       params: threshold, softness, invert
       cutEdge / cutEdgeInk — an outline traced along the cut, in a third ink
       cutSlip / cutSlipAngle — the outline slips off-register from the fill */
  function cutout(cv,o){
    const w=cv.width,h=cv.height,cx=cv.getContext('2d'),L=stretch(lumBuffer(w,h,o.contrast*1.25,(o.toneSmooth||0)));
    const field=accentRGB(o);
    const ink = inkBaseRGB(o);
    const thr=o.threshold!=null?o.threshold:0.52, soft=Math.max(0.005,o.softness!=null?o.softness:0.12);
    const eW=o.cutEdge||0;
    const eInk = eW>0 ? inkRGB(o.cutEdgeInk||PARTNER[o.ink]||'blue') : null;
    const sa=(o.cutSlipAngle!=null?o.cutSlipAngle:45)*Math.PI/180, sm=(o.cutSlip||0)*(w/520);
    const sdx=Math.round(Math.cos(sa)*sm), sdy=Math.round(Math.sin(sa)*sm);
    const out=cx.createImageData(w,h),d=out.data;
    for(let p=0,i=0;p<L.length;p++,i+=4){
      let a=smooth(thr-soft,thr+soft,L[p]);   // lit subject prints
      if(o.invert) a=1-a;
      let c=lerp(field,ink,a);
      if(eW>0){
        const x=p%w, y=(p/w)|0;
        const q=Math.min(h-1,Math.max(0,y-sdy))*w + Math.min(w-1,Math.max(0,x-sdx));
        const l2=L[q];
        const e=smooth(thr-eW,thr,l2)*(1-smooth(thr,thr+eW,l2));   // peaks on the cut
        if(e>0.003) c=lerp(c,eInk,e);
      }
      d[i]=c[0];d[i+1]=c[1];d[i+2]=c[2];d[i+3]=255;
    }
    cx.putImageData(out,0,0);
  }

  /* 6 · OVERPRINT — two flat ink fields overlap to bloom a third colour
       params: offset, angle (deg), split (gap between the two field thresholds)
       ink3 — optional third field at the midtone, quarter-turn offset
       fieldTexture — seeded blotch noise thins the ink coverage (roller texture)
       sep — the fields are cut from a real separation's plates rather than
             from one luminance buffer
     Retrofit (22.09.26): the fields stack as transmittances on the stock —
     and a later drum transfers less onto wet ink — so the overlap is the
     colour those two drums actually make, not what canvas `multiply` makes
     of sRGB bytes. Offsets are registration misses (plus the press's own). */
  function overprint(cv,o){
    const w=cv.width,h=cv.height,cx=cv.getContext('2d'),K=w/520;
    const night=o._dark;
    const dens=o.inkDensity!=null?Math.max(0.2,Math.min(1,o.inkDensity)):1;
    const keyA=o.ink||'pink', keyB=o.ink2||PARTNER[o.ink]||'blue';
    const hexA=PAL[keyA]||PAL.pink, hexB=PAL[keyB]||PAL.blue;
    const mag=(o.offset!=null?o.offset:8)*K;
    const a=(o.angle!=null?o.angle:45)*Math.PI/180;
    const dx=Math.cos(a)*mag, dy=Math.sin(a)*mag;
    const split=o.split!=null?o.split:0.16;
    const t1=0.5+split, t2=0.5-split;             // two flat thresholds → solid fields
    const tex=o.fieldTexture||0, nz= tex>0? valueNoise(w,h,Math.max(4,7*K),0x0F1E1D+(o.pull|0)*29) : null;
    const so=sepOpts(o);
    /* what each field is cut from: the luminance (lit → ink), or the
       separation's own plates */
    let srcA, srcB, srcC;
    if(o.sep){
      const src=rgbBuffer(w,h);
      const inks=[keyA,keyB]; if(o.ink3) inks.push(o.ink3);
      const sep=RP.separate(src.data,w,h,Object.assign({},so,{ inks:inks, stock:o._stock, opaque:o.opaque, contrast:o.contrast, brightness:o.brightness }));
      srcA=sep.plates[0]; srcB=sep.plates[1]; srcC=sep.plates[2]||null;
    } else {
      const L=stretch(lumBuffer(w,h,o.contrast*1.15,(o.toneSmooth||0)));
      const lit=new Float32Array(w*h); for(let p=0;p<L.length;p++) lit[p]= night? L[p] : 1-L[p];
      srcA=lit; srcB=lit; srcC=lit;
    }
    function field(src,thr){
      const pl=new Float32Array(w*h);
      for(let p=0;p<pl.length;p++){
        let on=smooth(thr-0.06,thr+0.06,src[p]);
        if(nz && on>0.003) on*= 1-tex*(0.2+0.8*nz(p%w,(p/w)|0));
        pl[p]=on*dens;
      }
      return pl;
    }
    const regs=RP.regSet(3, so, w, h, K);
    const P=[], H=[], reg=[];
    if(o.ink3 && srcC){ P.push(field(srcC, o.sep?0.5:0.5)); H.push(PAL[o.ink3]||hexB); reg.push(Object.assign({},regs[2],{ dx:regs[2].dx-dy, dy:regs[2].dy+dx })); }
    const opaque = o.opaque!=null ? !!o.opaque : RP.isDark(o._stock);
    const fA=()=>{ P.push(field(srcA, o.sep?0.5:t1)); H.push(hexA); reg.push(Object.assign({},regs[0],{ dx:regs[0].dx-dx, dy:regs[0].dy })); };
    const fB=()=>{ P.push(field(srcB, o.sep?0.5:t2)); H.push(hexB); reg.push(Object.assign({},regs[1],{ dx:regs[1].dx+dx, dy:regs[1].dy+dy })); };
    /* the main ink first on translucent stock (it keeps its colour; the
       partner thins in the wet overlap), last on an opaque one (it covers) */
    if(opaque){ fB(); fA(); } else { fA(); fB(); }
    const NK=nightKPlate(w,h,o); if(NK){ P.unshift(NK); H.unshift(PAL.ink); reg.unshift(regs[0]); }
    o._pressed=true;
    const out=cx.createImageData(w,h);
    RP.stackPlates(P, H, o._stock, w, h, Object.assign(so, { reg:reg, opaque:o.opaque }), out.data);
    cx.putImageData(out,0,0);
  }


  /* 7 · UNTREATED — the raw photo in full colour. Brightness/contrast still
       nudge it (via canvas filter), soft-focus + the finish passes still apply.
       Honours the in-frame pan / zoom / rotate like every other treatment. */
  function untreated(cv,o){
    const w=cv.width,h=cv.height,cx=cv.getContext('2d');
    if(!o.transparent){ cx.fillStyle=o.paperFill||o._stock; cx.fillRect(0,0,w,h); }   // logos keep their alpha; paperFill tints the card
    const canFilter = typeof cx.filter==='string';
    if(canFilter){ const b=1+(o.brightness||0), k=o.contrast||1;
      const sat=o.saturation!=null?o.saturation:1, hue=o.hue||0;
      cx.filter='brightness('+b+') contrast('+k+')'
        +(sat!==1?' saturate('+sat+')':'')+(hue?' hue-rotate('+hue+'deg)':''); }
    drawCover(cx,w,h, o.fit==='contain'?'contain':'cover');                    // logos contain (whole mark, paper around); photos cover
    if(canFilter) cx.filter='none';
    /* temperature: a warm / cool wash pressed over the photo */
    const temp=o.temperature||0;
    if(temp){
      cx.save();
      cx.globalCompositeOperation = o.transparent? 'source-atop' : 'soft-light';
      cx.globalAlpha = Math.min(1,Math.abs(temp)) * (o.transparent?0.3:0.9);
      cx.fillStyle = temp>0 ? '#ff9a3c' : '#3c7dff';
      cx.fillRect(0,0,w,h);
      cx.restore();
    }
    applyBlur(cv, PREBLUR);
  }

  /* 8 · SPOT — a luminance band flooded with solid accent, sitting over either
       a duotone rendering or the raw photo (spotBase). Outside the band you see
       the backdrop; inside, flat accent — a spot-colour pop.
       params: spotLo, spotHi (the band), spotSoft (edge), spotInvert, spotBase */
  function spot(cv,o){
    const w=cv.width,h=cv.height,cx=cv.getContext('2d');
    const L=lumBuffer(w,h,o.contrast,(o.toneSmooth||0));
    const night=o._dark;
    const accent=accentRGB(o);
    const lo=o.spotLo!=null?o.spotLo:0.35, hi=o.spotHi!=null?o.spotHi:0.65;
    const soft=Math.max(0.002,o.spotSoft!=null?o.spotSoft:0.08);
    const base=o.spotBase||'duotone';
    const hueMode = o.spotMode==='hue';                    // pick by the photo's colour, not its tone
    let img=null;
    if(base==='image' || hueMode){                         // sample the raw photo
      const c=document.createElement('canvas'); c.width=w; c.height=h;
      const ix=c.getContext('2d',{willReadFrequently:true});
      ix.fillStyle=o._stock; ix.fillRect(0,0,w,h); drawCover(ix,w,h);
      applyBlur(c, PREBLUR);
      img=ix.getImageData(0,0,w,h).data;
    }
    /* duotone backdrop endpoints — mirror the duotone treatment's day/night feel */
    const k=Math.pow(4,((o.balance!=null?o.balance:0.5)-0.5)*2);
    const dlo = night? paperRGB(o) : lerp(inkBaseRGB(o), accent, (o.shadowTint!=null?o.shadowTint:0.18));
    const dhi = night? accent : paperRGB(o);
    const tgtH=o.spotHue!=null?o.spotHue:340, rng=Math.max(8,o.spotHueRange!=null?o.spotHueRange:45);
    const band2 = !!o.spot2 && !hueMode;
    const lo2=o.spot2Lo!=null?o.spot2Lo:0.7, hi2=o.spot2Hi!=null?o.spot2Hi:0.9;
    const ink2 = band2? inkRGB(o.spot2Ink||PARTNER[o.ink]||'blue') : null;
    const out=cx.createImageData(w,h),d=out.data;
    for(let p=0,i=0;p<L.length;p++,i+=4){
      const l=L[p];
      let m;
      if(hueMode){
        const r=img[i]/255,g=img[i+1]/255,b=img[i+2]/255;
        const mx=Math.max(r,g,b), mn=Math.min(r,g,b), dd=mx-mn;
        let hd=0; if(dd>0.0001){ if(mx===r) hd=60*(((g-b)/dd)%6); else if(mx===g) hd=60*((b-r)/dd+2); else hd=60*((r-g)/dd+4); if(hd<0) hd+=360; }
        const sat= mx>0? dd/mx : 0;
        let dh=Math.abs(hd-tgtH); if(dh>180) dh=360-dh;
        m = (1-smooth(rng*0.6,rng,dh)) * smooth(0.10,0.30,sat);   // near the hue, and colourful enough
      } else {
        m = smooth(lo-soft,lo+soft,l) * (1-smooth(hi-soft,hi+soft,l));   // band membership
      }
      if(o.spotInvert) m=1-m;
      const bg = base==='image' ? [img[i],img[i+1],img[i+2]] : lerp(dlo,dhi,Math.pow(l,k));
      let c=lerp(bg,accent,m);
      if(band2){
        const m2=smooth(lo2-soft,lo2+soft,l)*(1-smooth(hi2-soft,hi2+soft,l));
        if(m2>0.003) c=lerp(c,ink2,m2);
      }
      d[i]=c[0];d[i+1]=c[1];d[i+2]=c[2];d[i+3]=255;
    }
    cx.putImageData(out,0,0);
  }

  /* 9 · DITHER — 1-bit zine screen. Tone is decided on a coarse grid (bayer
       matrix, clustered dot, scanlines, seeded noise, or serpentine
       error-diffusion) and upscaled hard, so the cells stay square.
       params: ditherMode (bayer|cluster|lines|noise|diffusion), ditherScale
         ditherAngle — rotates the ordered lattices (bayer / cluster / lines)
         invert, inkMode ('single' accent | 'black' mono | 'gradient' —
         gradA→gradB by gradMode tone|frame, gradAngle)
         field: paper | tint | ink (+ fieldInk, fieldStrength) — the ground */
  const BAYER8=[ [0,32,8,40,2,34,10,42],[48,16,56,24,50,18,58,26],[12,44,4,36,14,46,6,38],
    [60,28,52,20,62,30,54,22],[3,35,11,43,1,33,9,41],[51,19,59,27,49,17,57,25],
    [15,47,7,39,13,45,5,37],[63,31,55,23,61,29,53,21] ];
  function dither(cv,o){
    const w=cv.width,h=cv.height,cx=cv.getContext('2d');
    const cell=Math.max(1,(o.ditherScale||3)*(w/520));
    const rw=Math.max(2,Math.round(w/cell)), rh=Math.max(2,Math.round(h/cell));
    const L=stretch(lumBuffer(rw,rh,o.contrast));
    const night=o._dark;
    const inkC=(o.inkMode==='black')? inkBaseRGB(o) : accentRGB(o);
    /* the ground the screen prints over — paper, an ink tint, or solid ink */
    const fieldInkC = o.fieldInk? inkRGB(o.fieldInk) : accentRGB(o);
    let papC;
    if(o.field==='ink') papC=fieldInkC;
    else if(o.field==='tint'){ const s=Math.max(0,Math.min(1,o.fieldStrength!=null?o.fieldStrength:0.12)); papC=lerp(paperRGB(o),fieldInkC,s); }
    else papC=paperRGB(o);
    const mode=o.ditherMode||'bayer';
    const inked=new Uint8Array(rw*rh);
    if(mode==='diffusion'){
      const buf=Float32Array.from(L);
      for(let y=0;y<rh;y++){
        const ltr=(y%2)===0;
        for(let s=0;s<rw;s++){
          const x= ltr? s : rw-1-s, p=y*rw+x;
          const q= buf[p]<0.5? 0:1, err=buf[p]-q;
          inked[p]= night? q : 1-q;                       // ink carries dark on day, light on night
          const dx= ltr?1:-1;
          if(x+dx>=0&&x+dx<rw) buf[p+dx]+=err*7/16;
          if(y+1<rh){
            if(x-dx>=0&&x-dx<rw) buf[p+rw-dx]+=err*3/16;
            buf[p+rw]+=err*5/16;
            if(x+dx>=0&&x+dx<rw) buf[p+rw+dx]+=err*1/16;
          }
        }
      }
    } else {
      const rnd=mulberry32(0xD17E4+(o.pull|0)*131);
      const ang=(o.ditherAngle||0)*Math.PI/180, ca=Math.cos(ang), sa=Math.sin(ang);
      for(let y=0;y<rh;y++) for(let x=0;x<rw;x++){
        const p=y*rw+x;
        let t;
        if(mode==='noise') t=rnd();
        else {
          const rx= ca*x+sa*y, ry= -sa*x+ca*y;            // rotate the ordered lattice
          if(mode==='cluster'){
            const P=8, fx=rx-Math.floor(rx/P)*P-P/2, fy=ry-Math.floor(ry/P)*P-P/2;
            t=Math.max(0.02, 1-Math.hypot(fx,fy)/(P*0.62));   // round dots grow from cell centres
          } else if(mode==='lines'){
            const P=4, f=ry-Math.floor(ry/P)*P;
            t=1-Math.abs(f/P*2-1);                            // stripes thicken with tone
          } else {
            t=(BAYER8[((Math.round(ry)%8)+8)%8][((Math.round(rx)%8)+8)%8]+0.5)/64;
          }
        }
        const q= L[p]<t? 0:1;
        inked[p]= night? q : 1-q;
      }
    }
    /* gradient inking — the printed cells ramp A→B by tone or across the frame */
    const grad = o.inkMode==='gradient';
    let gA,gB,gFrame=false,gc=0,gs=0,gD=1;
    if(grad){
      gA=inkRGB(o.gradA||o.ink); gB=inkRGB(o.gradB||PARTNER[o.ink]||'blue');
      gFrame=(o.gradMode||'tone')==='frame';
      if(gFrame){ const ga=(o.gradAngle!=null?o.gradAngle:90)*Math.PI/180; gc=Math.cos(ga); gs=Math.sin(ga); gD=(rw*Math.abs(gc)+rh*Math.abs(gs))||1; }
    }
    const sm=document.createElement('canvas'); sm.width=rw; sm.height=rh;
    const sx=sm.getContext('2d'), id=sx.createImageData(rw,rh), d=id.data;
    for(let p=0,i=0;p<rw*rh;p++,i+=4){
      let on=inked[p]; if(o.invert) on=1-on;
      let c;
      if(!on) c=papC;
      else if(grad){
        if(gFrame){ const x=p%rw, y=(p/rw)|0; let tt=0.5+((x-rw/2)*gc+(y-rh/2)*gs)/gD; tt=tt<0?0:tt>1?1:tt; c=lerp(gA,gB,tt); }
        else c=lerp(gA,gB,L[p]);
      }
      else c=inkC;
      d[i]=c[0];d[i+1]=c[1];d[i+2]=c[2];d[i+3]=255;
    }
    sx.putImageData(id,0,0);
    cx.save(); cx.imageSmoothingEnabled=false; cx.drawImage(sm,0,0,w,h); cx.restore();
  }

  /* 10 · HATCH — engraving: parallel strokes whose weight carries the tone;
        an optional cross pass builds up in the shadows; wobble bends the line
        like a hand-pulled burin. params: hatchSpacing, angle, hatchWeight,
        hatchCross, hatchWobble, toneSmooth,
        inkMode ('single' | 'black' | 'gradient' — gradA→gradB by gradMode
        tone|frame, gradAngle),
        field: paper | tint | ink (+ fieldInk, fieldStrength) — the ground */
  function hatch(cv,o){
    const w=cv.width,h=cv.height,cx=cv.getContext('2d');
    const L=lumBuffer(w,h,o.contrast,(o.toneSmooth||0));
    const night=o._dark;
    const step=Math.max(3,(o.hatchSpacing||9))*(w/520);
    const wgt=o.hatchWeight!=null?o.hatchWeight:1;
    const wob=(o.hatchWobble||0)*step*0.45;
    /* the ground the strokes print over — paper, an ink tint, or solid ink */
    const fieldInkC = o.fieldInk? inkRGB(o.fieldInk) : accentRGB(o);
    if(o.field==='ink'){ cx.fillStyle=rgbCss(fieldInkC); }
    else if(o.field==='tint'){ const fs=Math.max(0,Math.min(1,o.fieldStrength!=null?o.fieldStrength:0.12)); cx.fillStyle=rgbCss(lerp(paperRGB(o),fieldInkC,fs)); }
    else { cx.fillStyle=o._stock; }
    cx.fillRect(0,0,w,h);
    /* gradient inking — stroke colour ramps A→B by tone or across the frame */
    const grad = o.inkMode==='gradient';
    let gA,gB,gFrame=false,gc=0,gsn=0,gD=1;
    if(grad){
      gA=inkRGB(o.gradA||o.ink); gB=inkRGB(o.gradB||PARTNER[o.ink]||'blue');
      gFrame=(o.gradMode||'tone')==='frame';
      if(gFrame){ const ga=(o.gradAngle!=null?o.gradAngle:90)*Math.PI/180; gc=Math.cos(ga); gsn=Math.sin(ga); gD=(w*Math.abs(gc)+h*Math.abs(gsn))||1; }
    }
    cx.fillStyle=(o.inkMode==='black')? o._ink : rgbCss(accentRGB(o));
    const sub=Math.max(1.2, step*0.22);
    const baseAng=o.angle!=null?o.angle:-22;
    function pass(angleDeg, shadowOnly, phase){
      const ang=angleDeg*Math.PI/180, cos=Math.cos(ang), sin=Math.sin(ang);
      const diag=Math.ceil(Math.hypot(w,h));
      cx.save(); cx.translate(w/2,h/2); cx.rotate(ang); cx.translate(-w/2,-h/2);
      let row=0;
      for(let gy=-diag/2; gy<diag*1.5; gy+=step, row++){
        const ph=row*2.399+phase;
        for(let gx=-diag/2; gx<diag*1.5; gx+=sub){
          const yy=gy + (wob? Math.sin(gx/(step*2.6)+ph)*wob : 0);
          const sxp=(gx-w/2)*cos-(yy-h/2)*sin + w/2;
          const syp=(gx-w/2)*sin+(yy-h/2)*cos + h/2;
          if(sxp<0||sxp>=w||syp<0||syp>=h) continue;
          const l=L[(syp|0)*w+(sxp|0)];
          let ink= night? l : 1-l;
          if(shadowOnly) ink=Math.max(0, ink*2-1);
          if(ink<0.02) continue;
          const t=Math.min(step*0.92, Math.pow(ink,0.85)*step*wgt);
          if(t<0.35) continue;
          if(grad){
            let tt;
            if(gFrame){ tt=0.5+((sxp-w/2)*gc+(syp-h/2)*gsn)/gD; tt=tt<0?0:tt>1?1:tt; }
            else tt=l;
            cx.fillStyle=rgbCss(lerp(gA,gB,tt));
          }
          cx.fillRect(gx, yy-t/2, sub+0.6, t);
        }
      }
      cx.restore();
    }
    pass(baseAng, false, 0);
    if(o.hatchCross) pass(baseAng+90, true, 1.7);
  }

  /* 11 · PHOTOCOPY — toner-crushed mono: noise, then an s-curve crush per
        generation (each recopy harder), then roller streaks down the page.
        params: toner, copyNoise, streaks, generations, inkMode
          field 'tint' + fieldInk/fieldStrength — run the toner on coloured stock
     Retrofit (22.09.26) — xerography. A copier moves toner by ELECTRIC
     FIELD, and the field bends at every edge of the charge image: edges
     over-develop into a dark rim (copyEdge — an unsharp mask with a physical
     cause) while the middles of big solids are starved of field and come out
     grey (copyHollow — big blacks develop grey-centred with a hard rim). Toner
     flies off the edge as it transfers (copySatellites), and the drum repeats
     its faults once per circumference (copyDrum / copyDrumPeriod). */
  function photocopy(cv,o){
    const w=cv.width,h=cv.height,cx=cv.getContext('2d'),K=w/520;
    const night=o._dark;
    const inkC=(o.inkMode==='single')? accentRGB(o) : inkBaseRGB(o);
    /* tinted copy stock — the page the toner crushes onto */
    let papC=paperRGB(o);
    if(o.field==='tint'){
      const fieldInkC=o.fieldInk? inkRGB(o.fieldInk) : accentRGB(o);
      const fs=Math.max(0,Math.min(1,o.fieldStrength!=null?o.fieldStrength:0.12));
      papC=lerp(papC,fieldInkC,fs);
    }
    const noiseAmt=(o.copyNoise||0)*0.30;
    /* toner speckle sampled from a fixed design-resolution grid (≈1 design px
       cells) — a bare per-device-pixel rnd() would render finer on the 2×
       export than in the 900px preview, breaking WYSIWYG. The same grid
       decides where a satellite lands, for the same reason. */
    const gw=520, gh=Math.max(2,Math.round(520*h/w)), nb=new Float32Array(gw*gh);
    { const rn=mulberry32(0xC0B1E5+(o.pull|0)*331); for(let q=0;q<nb.length;q++) nb[q]=rn()*2-1; }
    const gens=Math.max(1,Math.min(5,(o.generations|0)||2));
    const toner=o.toner!=null?o.toner:0.55;
    const streaks=o.streaks||0;
    const edge=o.copyEdge!=null?o.copyEdge:0.45;            // fringe-field enhancement
    const hollow=o.copyHollow!=null?o.copyHollow:0.35;      // solid-area starvation
    const sat=o.copySatellites!=null?o.copySatellites:0.3;  // toner scatter at edges
    const drumPer=Math.max(8,(o.copyDrumPeriod||150)*K);   // one OPC circumference
    const drumAmt=o.copyDrum!=null?o.copyDrum:0.06;
    let sk=null;                                    // 1-D streak profile across x
    if(streaks>0){ const nz=valueNoise(w,2,Math.max(8,26*K),0x57EA+(o.pull|0)*61);
      sk=new Float32Array(w); for(let x=0;x<w;x++){ const v=nz(x,0); sk[x]=v*v*streaks*0.5; } }
    const cw=0.5-toner*0.22, bias=(toner-0.5)*0.24;  // harder + darker with more toner
    const L=stretch(lumBuffer(w,h,o.contrast));
    /* a blurred copy of the tone gives both the edge term and the
       solid-interior term for the price of one pass */
    let near=null, far=null;
    if(edge>0 || hollow>0 || sat>0){
      const bc=document.createElement('canvas'); bc.width=w; bc.height=h;
      const bx=bc.getContext('2d',{willReadFrequently:true});
      const tmp=bx.createImageData(w,h);
      for(let p=0,i=0;p<L.length;p++,i+=4){ const v=L[p]*255; tmp.data[i]=tmp.data[i+1]=tmp.data[i+2]=v; tmp.data[i+3]=255; }
      bx.putImageData(tmp,0,0);
      const blurTo=(design)=>{ const c=document.createElement('canvas'); c.width=w; c.height=h;
        const x=c.getContext('2d',{willReadFrequently:true}); x.drawImage(bc,0,0); blurCanvas(c,design);
        return x.getImageData(0,0,w,h).data; };
      near=blurTo(1.6);      // tight — the fringe field
      far=blurTo(14);        // wide  — "am I inside a big solid?"
    }
    const out=cx.createImageData(w,h),d=out.data;
    for(let p=0,i=0;p<L.length;p++,i+=4){
      const x=p%w, y=(p/w)|0;
      const gi=Math.min(gh-1,(y*gh/h)|0)*gw + Math.min(gw-1,(x*gw/w)|0);
      let l=L[p] + nb[gi]*noiseAmt;
      if(near){
        /* FRINGE FIELD: the charge image steps at every edge; the field bends
           across the step, over-developing the dark side and starving the
           light one — the crunchy outline on every photocopy */
        const nearV=near[i]/255, farV=far[i]/255;
        if(edge>0) l = l - edge*(nearV-l)*2;
        /* HOLLOW SOLIDS: inside a large dark area the field is weak and
           perpendicular to the plate, so the middle develops LESS toner */
        if(hollow>0){ const inSolid=(1-smooth(0.15,0.55,farV)); l += hollow*inSolid*(1-smooth(0.0,0.35,l))*0.55; }
        for(let g=0; g<gens; g++) l=smooth(0.5-cw-bias, 0.5+cw-bias, l);
        /* SATELLITES: toner flies off during transfer and lands just outside
           the edge it came from */
        if(sat>0){ const grad=Math.abs(nearV-farV); if(grad>0.04 && (nb[gi]+1)*0.5 < sat*grad*0.9) l=l*0.35; }
      } else {
        for(let g=0; g<gens; g++) l=smooth(0.5-cw-bias, 0.5+cw-bias, l);
      }
      /* the drum repeats its faults once per circumference */
      if(drumAmt>0) l*= 1 - drumAmt*0.5*(1+Math.cos(6.2831853*y/drumPer));
      if(sk){ const s=sk[x]; l= night? Math.min(1,l+s) : Math.max(0,l-s); }
      l = l<0?0:l>1?1:l;
      const c= night? lerp(papC,inkC,l) : lerp(inkC,papC,l);
      d[i]=c[0];d[i+1]=c[1];d[i+2]=c[2];d[i+3]=255;
    }
    cx.putImageData(out,0,0);
  }


  /* Line-art WYSIWYG: edge/boundary detection reads a PER-PIXEL slope, so on a
     wider export the same tonal edge spans more pixels, reads weaker, and drops
     out — the export loses linework the preview showed. The cure is to detect
     on a FIXED-resolution grid (ADET, = the preview cap) and scale the finished
     line mask to the output, so preview and every export width trace identical
     lines. These helpers grow + paint that grid. */
  const ADET = 900;
  function detW(w){ return ADET; }
  function detH(w,h){ return Math.max(2, Math.round(ADET*h/w)); }
  /* grow a 1-bit mask on a gw×gh grid to radius r (contour of the shape only) */
  function dilateMask(mask,gw,gh,r){
    for(let it=1; it<r; it++){
      const m2=new Uint8Array(mask);
      for(let y=1;y<gh-1;y++) for(let x=1;x<gw-1;x++){
        const p=y*gw+x;
        if(mask[p] && !(mask[p-1]&&mask[p+1]&&mask[p-gw]&&mask[p+gw])){ m2[p-1]=1;m2[p+1]=1;m2[p-gw]=1;m2[p+gw]=1; }
      }
      mask=m2;
    }
    return mask;
  }
  /* paint a 1-bit mask as solid ink on its own transparent gw×gh canvas */
  function maskCanvas(mask,gw,gh,inkC){
    const lc=document.createElement('canvas'); lc.width=gw; lc.height=gh;
    const lx=lc.getContext('2d'), id=lx.createImageData(gw,gh), dd=id.data;
    for(let p=0,i=0;p<mask.length;p++,i+=4){ if(mask[p]){ dd[i]=inkC[0];dd[i+1]=inkC[1];dd[i+2]=inkC[2];dd[i+3]=255; } }
    lx.putImageData(id,0,0); return lc;
  }
  /* The two line detectors, on the fixed aw×ah grid, each returning the
     dilated 1-bit mask. Shared by the Contour / Outline treatments and the
     Linework layer, so a line drawn either way is the same line.
     contourMask — the boundaries between `n` tonal bands of a pre-smoothed,
       stretched luminance (contrast already includes Contour's ×1.1).
     outlineMask — Sobel edges over a threshold set by `detail`, specks under
       `clean` cells swept, then grown to `weight` design px. */
  function contourMask(aw,ah,contrast,smoothPx,n,weight){
    const La=stretch(lumBuffer(aw,ah,contrast, smoothPx));
    const idx=new Uint8Array(aw*ah);
    for(let p=0;p<La.length;p++) idx[p]=Math.min(n-1,(La[p]*n)|0);
    let mask=new Uint8Array(aw*ah);
    for(let y=0;y<ah-1;y++) for(let x=0;x<aw-1;x++){
      const p=y*aw+x;
      if(idx[p]!==idx[p+1] || idx[p]!==idx[p+aw]) mask[p]=1;
    }
    return dilateMask(mask,aw,ah,Math.max(1,Math.round(weight*(aw/520))));
  }
  function outlineMask(aw,ah,contrast,smoothPx,detail,clean,weight){
    const L=stretch(lumBuffer(aw,ah,contrast, smoothPx));
    const thr=0.9-detail*0.75, tt=thr*thr*0.16;
    let mask=new Uint8Array(aw*ah);
    for(let y=1;y<ah-1;y++) for(let x=1;x<aw-1;x++){
      const p=y*aw+x;
      const gx=L[p-aw+1]+2*L[p+1]+L[p+aw+1]-L[p-aw-1]-2*L[p-1]-L[p+aw-1];
      const gy=L[p+aw-1]+2*L[p+aw]+L[p+aw+1]-L[p-aw-1]-2*L[p-aw]-L[p-aw+1];
      if(gx*gx+gy*gy > tt) mask[p]=1;
    }
    if(clean>=2) mask=despeckleMask(mask,aw,ah,clean);
    return dilateMask(mask,aw,ah,Math.max(1,Math.round(weight*(aw/520))));
  }

  /* 12 · CONTOUR — the photo as a topographic map: tonal band boundaries
        traced as ink lines over paper, a faint accent tint, or the full ramp.
        params: bands, contourWeight, contourFill (paper|tint|bands)
          contourSmooth — pre-blur (design px) melting detail into clean loops
          contourTint   — strength of the accent tint under the 'tint' fill
          contourLine (auto|ink|black) / contourInk — what the lines print in
          contourSlip / contourSlipAngle — linework off-register from the fill
          contourEcho / contourEchoAngle / contourEchoInk — double-strike
          bandInks — per-band ink override for the 'bands' fill (dark→light) */
  function contour(cv,o){
    const w=cv.width,h=cv.height,cx=cv.getContext('2d');
    const n=Math.max(2,o.bands|0);
    const accent=accentRGB(o), papC=paperRGB(o);
    const stops = !o._dark
      ? [ inkBaseRGB(o), accent, lerp(accent,papC,0.55), papC ]
      : [ papC, lerp(papC,accent,0.5), accent, lerp(accent,[255,251,241],0.6) ];
    const smoothPx = o.contourSmooth!=null ? o.contourSmooth : 2.2;
    /* fill at full resolution (smooth ground) */
    const Lf=stretch(lumBuffer(w,h,o.contrast*1.1, smoothPx));   // pre-smoothed so bands stay clean
    const fill=o.contourFill||'tint';
    const tintHi=o.contourTint!=null?o.contourTint:0.19, tintLo=tintHi*0.32;
    /* the ramp fill honours posterize's per-band ink overrides (dark→light) */
    const cols=[]; if(fill==='bands'){ for(let b=0;b<n;b++){ const key=o.bandInks&&o.bandInks[b];
      cols.push((key&&PAL[key])? inkRGB(key) : rampSample(stops, n===1?0:b/(n-1))); } }
    const out=cx.createImageData(w,h),d=out.data;
    for(let p=0,i=0;p<Lf.length;p++,i+=4){
      let c;
      if(fill==='bands') c=cols[Math.min(n-1,(Lf[p]*n)|0)];
      else if(fill==='tint') c=lerp(papC, accent, tintLo+(tintHi-tintLo)*(o._dark? Lf[p] : 1-Lf[p]));
      else c=papC;
      d[i]=c[0];d[i+1]=c[1];d[i+2]=c[2];d[i+3]=255;
    }
    cx.putImageData(out,0,0);
    /* boundary lines traced at the fixed detection resolution, scaled to fit */
    const aw=detW(w), ah=detH(w,h);
    const mask=contourMask(aw,ah,o.contrast*1.1,smoothPx,n,o.contourWeight||2);
    const lineMode=o.contourLine||'auto';
    const lineC = lineMode==='black' ? inkBaseRGB(o)
                : lineMode==='ink'   ? inkRGB(o.contourInk||o.ink)
                : (fill==='bands')? inkBaseRGB(o) : accent;   // auto: ramp fill wants mono lines
    /* the linework can slip off-register from the fills — same grammar as the
       cutout's outline slip (design px on the 520 grid) */
    const sa=(o.contourSlipAngle!=null?o.contourSlipAngle:45)*Math.PI/180, sm=(o.contourSlip||0)*(w/520);
    const sdx=Math.round(Math.cos(sa)*sm), sdy=Math.round(Math.sin(sa)*sm);
    cx.imageSmoothingEnabled=true;
    /* echo — Outline's double-strike, offset relative to the (slipped) lines */
    const em=(o.contourEcho||0)*(w/520);
    if(em>0){
      const ea=(o.contourEchoAngle!=null?o.contourEchoAngle:45)*Math.PI/180;
      const echoC=inkRGB(o.contourEchoInk||PARTNER[o.ink]||'blue');
      cx.drawImage(maskCanvas(mask,aw,ah,echoC), sdx+Math.round(Math.cos(ea)*em), sdy+Math.round(Math.sin(ea)*em), w,h);
    }
    cx.drawImage(maskCanvas(mask,aw,ah,lineC), sdx, sdy, w,h);
  }

  /* drop 4-connected mask blobs smaller than minPx cells — sweeps the salt
     noise Sobel leaves on skin and sky; pushed hard it keeps only the major
     lines. Runs pre-dilate on the fixed detection grid, so one threshold
     means the same clean-up at every export width. */
  function despeckleMask(mask,gw,gh,minPx){
    const N=gw*gh, seen=new Uint8Array(N), stack=new Int32Array(N), comp=new Int32Array(N);
    const out=new Uint8Array(N);
    for(let p0=0;p0<N;p0++){
      if(!mask[p0]||seen[p0]) continue;
      let top=0,cn=0; seen[p0]=1; stack[top++]=p0;
      while(top){
        const p=stack[--top]; comp[cn++]=p;
        const x=p%gw;
        if(x>0    && mask[p-1]  && !seen[p-1]){  seen[p-1]=1;  stack[top++]=p-1; }
        if(x<gw-1 && mask[p+1]  && !seen[p+1]){  seen[p+1]=1;  stack[top++]=p+1; }
        if(p>=gw  && mask[p-gw] && !seen[p-gw]){ seen[p-gw]=1; stack[top++]=p-gw; }
        if(p<N-gw && mask[p+gw] && !seen[p+gw]){ seen[p+gw]=1; stack[top++]=p+gw; }
      }
      if(cn>=minPx){ for(let i=0;i<cn;i++) out[comp[i]]=1; }
    }
    return out;
  }

  /* 13 · EDGES — ink linework: Sobel edges printed in ink over paper, a solid
        ink field, a pale duotone, or the raw photo.
        params: edgeDetail, edgeThick, edgeBackdrop (paper|ink|duotone|image), inkMode
          edgeInk    — the line ink (default: the main ink)
          fieldInk   — 'ink' backdrop colour; its lines knock out in paper
          edgeWash   — paper wash over duotone/image (null = 0.5 duotone, 0 image)
          edgeSmooth — pre-blur before detection: fewer, more confident lines
          edgeClean  — sweep specks smaller than this many detection cells
          edgeEcho / edgeEchoAngle / edgeEchoInk — double-strike: the same
          linework re-struck off-register in a second ink under the main pass
          edgeSlip / edgeSlipAngle — the whole linework slips off the backdrop */
  function edges(cv,o){
    const w=cv.width,h=cv.height,cx=cv.getContext('2d');
    const backdrop=o.edgeBackdrop||'paper';
    const wash=o.edgeWash!=null?o.edgeWash:(backdrop==='duotone'?0.5:0);
    /* backdrop at full resolution (stays crisp) */
    if(backdrop==='image'){ untreated(cv, Object.assign({},o,{transparent:false})); }
    else if(backdrop==='duotone'){ duotone(cv,o); }
    else if(backdrop==='ink'){ cx.fillStyle=rgbCss(inkRGB(o.fieldInk||o.ink)); cx.fillRect(0,0,w,h); }
    else { cx.fillStyle=o._stock; cx.fillRect(0,0,w,h); }
    if(wash>0 && (backdrop==='duotone'||backdrop==='image')){
      cx.save(); cx.globalAlpha=wash; cx.fillStyle=o._stock; cx.fillRect(0,0,w,h); cx.restore();   // washed pale so the line does the talking
    }
    /* Sobel detection on the fixed grid, scaled to the frame — so preview and
       every export width trace the SAME lines (a per-pixel Sobel on the wider
       export reads weaker and drops most of them). */
    const aw=detW(w), ah=detH(w,h);
    const mask=outlineMask(aw,ah,o.contrast, o.edgeSmooth!=null?o.edgeSmooth:1.6,
      o.edgeDetail!=null?o.edgeDetail:0.3, o.edgeClean|0, o.edgeThick||2);
    const inkC = backdrop==='ink' ? paperRGB(o)
               : (o.inkMode==='black')? inkBaseRGB(o) : inkRGB(o.edgeInk||o.ink);
    cx.imageSmoothingEnabled=true;
    /* the whole linework can slip off-register from the backdrop (echo rides along) */
    const sa=(o.edgeSlipAngle!=null?o.edgeSlipAngle:45)*Math.PI/180, sm=(o.edgeSlip||0)*(w/520);
    const sdx=Math.round(Math.cos(sa)*sm), sdy=Math.round(Math.sin(sa)*sm);
    const em=(o.edgeEcho||0)*(w/520);
    if(em>0){
      const ea=(o.edgeEchoAngle!=null?o.edgeEchoAngle:45)*Math.PI/180;
      const echoC=inkRGB(o.edgeEchoInk||PARTNER[o.ink]||'blue');
      cx.drawImage(maskCanvas(mask,aw,ah,echoC), sdx+Math.round(Math.cos(ea)*em), sdy+Math.round(Math.sin(ea)*em), w,h);
    }
    cx.drawImage(maskCanvas(mask,aw,ah,inkC), sdx, sdy, w,h);
  }

  /* LINEWORK — Outline or Contour lines as their OWN plate, printed opaque
        over whatever the treatment made (the raw photo included), after the
        press and How the ink sits, before the finish — so grain, paper and
        ink bleed land on the lines like any other ink. Proposal 13.10.26:
        it retires the Outline / Contour treatments for new work.
        params: lines ('none' | 'outline' | 'contour')
          lineDetail, lineClean   — Outline's threshold and de-speckle
          lineBands               — Contour's band count
          lineSmooth              — pre-blur; null = 1.6 Outline / 2.2 Contour
          lineWeight              — design px
          lineInk                 — any ink key; null = Auto, the second ink
          lineFade                — 0..1, the print faded toward the stock
                                    under the lines (1 = lines on bare paper)
        Detection reads the framed, recomposed photo on the fixed ADET grid
        at a fixed contrast, so the lines don't move when you switch the
        treatment under them, and preview = export. The line plate misses
        register with the press: it takes the drift / skew / stretch of one
        more drum after the print's plates. */
  const LINE_CONTRAST = 1.2;
  function lineReg(o,w,h){
    if(o.pressOff || !(o.drift || o.skew || o.stretch)) return null;
    let n=2;
    try{ n=Math.max(2, platesFor(o._name, o).length); }catch(e){}
    const regs=RP.regSet(n+1, { drift:o.drift, driftSeed:o.driftSeed, skew:o.skew, stretch:o.stretch,
      duo:o.duo, pull:o.pull, run:o.pressRun }, w, h, w/520);
    return regs[n];
  }
  function linework(cv,o){
    const kind=o.lines; if(kind!=='outline' && kind!=='contour') return;
    const w=cv.width,h=cv.height,cx=cv.getContext('2d');
    const fade=Math.max(0,Math.min(1,o.lineFade||0));
    if(fade>0){
      cx.save(); cx.globalCompositeOperation='source-atop'; cx.globalAlpha=fade;
      cx.fillStyle=o._stock; cx.fillRect(0,0,w,h); cx.restore();
    }
    const aw=detW(w), ah=detH(w,h), weight=o.lineWeight||2;
    const mask = kind==='outline'
      ? outlineMask(aw,ah,LINE_CONTRAST, o.lineSmooth!=null?o.lineSmooth:1.6,
          o.lineDetail!=null?o.lineDetail:0.3, o.lineClean|0, weight)
      : contourMask(aw,ah,LINE_CONTRAST*1.1, o.lineSmooth!=null?o.lineSmooth:2.2,
          Math.max(2,(o.lineBands|0)||5), weight);
    const inkC = o.lineInk && PAL[o.lineInk] ? inkRGB(o.lineInk) : partnerRGB(o);
    const lc=maskCanvas(mask,aw,ah,inkC);
    const rg=lineReg(o,w,h);
    if(!rg){ cx.imageSmoothingEnabled=true; cx.drawImage(lc,0,0,w,h); return; }
    /* off register: lay the plate at full size, then read it through the
       same miss the press gives its own drums (riso-press regXY) */
    const full=document.createElement('canvas'); full.width=w; full.height=h;
    const fx=full.getContext('2d',{willReadFrequently:true}); fx.imageSmoothingEnabled=true; fx.drawImage(lc,0,0,w,h);
    const sd=fx.getImageData(0,0,w,h).data, out=fx.createImageData(w,h), d=out.data, xy=[0,0];
    for(let y=0,i=0;y<h;y++) for(let x=0;x<w;x++,i+=4){
      RP.regXY(x,y,w,h,rg,xy);
      const qx=xy[0]|0, qy=xy[1]|0;
      if(qx<0||qy<0||qx>=w||qy>=h) continue;
      const j=(qy*w+qx)*4;
      d[i]=sd[j]; d[i+1]=sd[j+1]; d[i+2]=sd[j+2]; d[i+3]=sd[j+3];
    }
    fx.putImageData(out,0,0);
    cx.drawImage(full,0,0);
  }

  /* 14 · MOSAIC — chunky tiles snapped to the paper→ink ramp, optional grout.
        params: cellSize, mosaicDepth, mosaicGap
          mosaicShape (square|round|diamond) · mosaicBond (grid|brick)
          mosaicJitter — hand-laid wobble (seeded, repeats exactly)
          mosaicGrout (paper|black|accent) — the ground between tiles
          bandInks — per-depth ink override (array, dark→light; null = ramp) */
  function mosaic(cv,o){
    const w=cv.width,h=cv.height,cx=cv.getContext('2d');
    const cell=Math.max(3,(o.cellSize||16)*(w/520));
    const rw=Math.max(1,Math.round(w/cell)), rh=Math.max(1,Math.round(h/cell));
    const L=stretch(lumBuffer(rw,rh,o.contrast));
    const n=Math.max(2,Math.min(6,(o.mosaicDepth|0)||4));
    const accent=accentRGB(o), papC=paperRGB(o);
    const stops = !o._dark
      ? [ inkBaseRGB(o), accent, lerp(accent,papC,0.55), papC ]
      : [ papC, lerp(papC,accent,0.5), accent, lerp(accent,[255,251,241],0.6) ];
    const cols=[]; for(let b=0;b<n;b++){ const key=o.bandInks&&o.bandInks[b];
      cols.push((key&&PAL[key])? inkRGB(key) : rampSample(stops, n===1?0:b/(n-1))); }
    const grout=o.mosaicGrout||'paper';
    cx.fillStyle = grout==='black'? rgbCss(inkBaseRGB(o)) : grout==='accent'? rgbCss(accent) : o._stock;
    cx.fillRect(0,0,w,h);
    const gap=Math.min(0.45,o.mosaicGap||0)*Math.min(w/rw,h/rh);
    const cw2=w/rw, ch2=h/rh;
    const shape=o.mosaicShape||'square';
    const brick=o.mosaicBond==='brick';
    const jit=Math.max(0,Math.min(1,o.mosaicJitter||0));
    const rj=mulberry32(0x7E55E+(o.pull|0)*977);
    for(let y=0;y<rh;y++){
      const off= (brick && (y&1))? 0.5 : 0;               // brick rows shift half a tile
      for(let x=(off? -1:0);x<rw;x++){
        const sxi=Math.max(0,Math.min(rw-1, off? x+1 : x));   // sample at the tile centre
        const band=Math.min(n-1,(L[y*rw+sxi]*n)|0);
        let px=(x+off)*cw2+gap/2, py=y*ch2+gap/2;
        const tw=cw2-gap, th=ch2-gap;
        if(jit>0){ px+=(rj()-0.5)*jit*cw2*0.5; py+=(rj()-0.5)*jit*ch2*0.5; }
        cx.fillStyle=rgbCss(cols[band]);
        if(shape==='round'){ cx.beginPath(); cx.ellipse(px+tw/2,py+th/2,tw/2,th/2,0,0,6.2832); cx.fill(); }
        else if(shape==='diamond'){ cx.beginPath(); cx.moveTo(px+tw/2,py); cx.lineTo(px+tw,py+th/2); cx.lineTo(px+tw/2,py+th); cx.lineTo(px,py+th/2); cx.closePath(); cx.fill(); }
        else cx.fillRect(px,py,tw,th);
      }
    }
  }

  /* 16 · THRESHOLD — two inks, one cut, and the grain living on the cut.
        Photoshop's Threshold + Grain: the photo is split at one tone into
        a dark ink and a light ground, but the film grain is added BEFORE
        the cut, so the boundary does not run as a line — it dissolves into
        specks of each ink scattered into the other, densest where the tone
        sits nearest the cut. Flat areas far from it stay solid; a soft
        gradient becomes a spray. It is a stochastic screen whose only
        mid-tones are at the edges.
        The grain is the same particle field as the Finish grain (round,
        clumping, design px), so it is crisp on the export.
        params: gtLevel (the cut), gtGrain (how far the grain reaches across
          it — 0 is a clean threshold), gtSize (particle size, design px),
          gtClump, toneSmooth, invert,
          inkMode ('single' accent | 'black' mono drum),
          field: paper | ink (+ fieldInk; Auto = the warm/cool partner) */
  /* The two drums the cut prints on, in drum order — shared with platesFor
     so a host's Proof picker lists exactly these. The light ground goes
     down first on translucent stock (the subject's ink lands on top and
     keeps its colour where a misfeed overlaps them), last on an opaque one. */
  function thresholdInks(o){
    const darkKey = o.inkMode==='black' ? (o._dark ? 'cream' : 'ink') : (o.ink||'pink');
    const lightKey = o.field==='ink' ? (o.fieldInk || o.ink2 || PARTNER[o.ink] || 'blue') : null;
    if(!lightKey || lightKey===darkKey) return [darkKey];
    const opaque = o.opaque!=null ? !!o.opaque : o._dark;
    return opaque ? [darkKey, lightKey] : [lightKey, darkKey];
  }
  function grainThreshold(cv,o){
    const w=cv.width,h=cv.height,cx=cv.getContext('2d');
    const L=stretch(lumBuffer(w,h,o.contrast,(o.toneSmooth||0)));
    const K=w/520;
    const amp=Math.max(0,o.gtGrain!=null?o.gtGrain:0.5)*0.24;     // the grain's σ, in tone
    const F= amp>0 ? grainField(w,h,Math.max(0.25,o.gtSize||1)*K, o.gtClump!=null?o.gtClump:0.3, 0x7E5+(o.pull|0)) : null;
    const lvl=o.gtLevel!=null?o.gtLevel:0.5;
    const dens=o.inkDensity!=null?Math.max(0.2,Math.min(1,o.inkDensity)):1;
    const e=0.012;                                                  // the cut's own antialiasing
    /* two stencils, not a picture: the dark drum where the grained tone falls
       below the cut, the light drum everywhere else. Pressed straight from
       here rather than re-separated from flat colour (pressThrough), so a
       yellow ground prints as yellow ink — the separation's table pulls a
       pure accent towards its neighbours — and a misfeed opens real gaps
       and overlaps between the two. */
    const inks=thresholdInks(o), two=inks.length>1;
    const darkI=inks.indexOf(o.inkMode==='black' ? (o._dark?'cream':'ink') : (o.ink||'pink'));
    const plDark=new Float32Array(w*h), plLight= two? new Float32Array(w*h) : null;
    for(let p=0;p<L.length;p++){
      const v=L[p]+(F?F[p]*amp:0);
      let a=(lvl-v)/e+0.5; a=a<0?0:a>1?1:a;                        // 1 = below the cut = dark ink
      if(o.invert) a=1-a;
      plDark[p]=a*dens;
      if(two) plLight[p]=(1-a)*dens;
    }
    const P = two ? (darkI===0 ? [plDark,plLight] : [plLight,plDark]) : [plDark];
    o._pressed=true;
    const out=cx.createImageData(w,h);
    RP.stackPlates(P, inks.map(k=>PAL[k]||PAL.pink), o._stock, w, h, Object.assign(sepOpts(o), { opaque:o.opaque }), out.data);
    cx.putImageData(out,0,0);
  }

  /* 15 · SEPARATION — the press itself. A colour photograph becomes N
        greyscale plates (one per drum), each screened at its own angle and
        printed in its own translucent ink, in its own pass, with its own
        registration error. The default for photos; the fourteen above are
        the specific moves you reach for on purpose. All of the physics is in
        riso-press.js — this function only photographs the source and hands
        the pixels over.
        params (engine names → core names where they differ):
          inks (ordered plate list; null = accent + partner, night adds the
          black plate first) · stock (null = cream, option D) · opaque
          screen (fm|am) · sepShape→shape · pitch · grainPitch · levels
          sepGCR · sepBoost · tac · gain · linear · solidity · ceiling ·
          floor · floodCap · drift · skew · stretch · duo · drumBand→band ·
          drumStreak→streak · starve · wet · pull · pressRun→run · pressOff
          fountainTo/fountainPlate/fountainAngle/fountainSoft → fountain[]
          proofPlate→only · proofGrey→plateGrey · invertSource */
  function sepOpts(o){
    const c = {
      inks: (Array.isArray(o.inks) && o.inks.length) ? o.inks : null,
      ink:o.ink, ink2:o.ink2, paper:o.paper, stock:o.stock||null, opaque:o.opaque,
      sepGCR:o.sepGCR, sepBoost:o.sepBoost, tac:o.tac,
      contrast:o.contrast, brightness:o.brightness, saturation:o.saturation, invertSource:!!o.invertSource,
      screen:o.screen, shape:o.sepShape, pitch:o.pitch, grainPitch:o.grainPitch, levels:o.levels,
      gain:o.gain, linear:o.linear, solidity:o.solidity, ceiling:o.ceiling, floor:o.floor, floodCap:o.floodCap,
      drift:o.drift, driftSeed:o.driftSeed, skew:o.skew, stretch:o.stretch, duo:o.duo,
      band:o.drumBand, bandPeriod:o.bandPeriod, streak:o.drumStreak, starve:o.starve, wet:o.wet,
      pull:o.pull, run:o.pressRun, pressOff:!!o.pressOff,
      only: o.proofPlate!=null && o.proofPlate>=0 ? o.proofPlate : null, plateGrey:!!o.proofGrey,
      screens:o.screens, pitches:o.pitches, designW:520
    };
    /* the inspector offers one split fountain — a second ink loaded on one
       drum — which is the case a shop actually runs */
    if(o.fountainTo){ const f=[]; f[Math.max(0,o.fountainPlate|0)] = { to:o.fountainTo, angle:o.fountainAngle||0, soft:o.fountainSoft!=null?o.fountainSoft:1 }; c.fountain=f; }
    /* undefined dials must not shadow the core's defaults */
    for(const k in c) if(c[k]===undefined) delete c[k];
    return c;
  }
  /* what the press photographs, as RGBA over the stock: the framed source +
     the second exposure + the soft focus, exactly what lumBuffer reads but in
     colour. Transparent pixels (logos) stay transparent — the core treats them
     as paper and the alpha is restored after the press. */
  function rgbBuffer(w,h){
    const c=document.createElement('canvas'); c.width=w; c.height=h;
    const cx=c.getContext('2d',{willReadFrequently:true}); drawCover(cx,w,h);
    applyBlur(c, PREBLUR);
    return cx.getImageData(0,0,w,h);
  }
  function separation(cv,o){
    const w=cv.width,h=cv.height,cx=cv.getContext('2d');
    const src=rgbBuffer(w,h);
    const sep=RP.separate(src.data, w, h, sepOpts(o));
    const out=cx.createImageData(w,h);
    RP.pressPlates(sep, w, h, out.data);
    if(o.transparent){ const s=src.data, d=out.data; for(let i=3;i<d.length;i+=4) d[i]=s[i]; }
    cx.putImageData(out,0,0);
  }
  /* the stock a render sits on, and whether it is dark — read by the finish
     passes (a misprint exposes the STOCK, not the theme paper; on option D a
     night print is on cream). The fourteen still print on the theme paper
     until their retrofit lands. */
  function stockOf(name,o){
    if(name==='separation') return RP.resolveStock(sepOpts(o));
    if(o.stock) return RP.stockHex(o.stock);          // an explicit stock — Print's white sheet, a kraft job
    if(name==='none') return PAPER[o.paper];          // the photo as shot sits on the theme surface
    return PAPER.day;                                 // option D: a press treatment prints on cream, on either theme
  }

  /* ---- the press, under every treatment ----------------------------------
     Retrofit (22.09.26). Each of the fourteen still decides WHAT prints — its
     ramp, its bands, its lines, its screen — and the press decides how the
     ink lands: the finished picture is separated back into plates for the
     inks that treatment used, with the black drum among them, and pressed
     FLAT (no second screen), so the press curve, the registration miss, the
     drum, the run and the proof view apply to all of them alike. On a night
     poster the black plate also carries the photograph's own shadows
     (nightPlate), which is what "riso on cream with a black plate" means:
     the print's darkness follows the subject and reaches the Night surface.
     Treatments that already stack their own plates (halftone's press screen,
     off-register, overprint) skip this and add the night plate themselves. */
  const INK_PROPS=['ink2','ink3','fieldInk','gradA','gradB','cutEdgeInk','edgeInk','edgeEchoInk','contourInk','contourEchoInk','midInk','hiInk','spot2Ink'];
  function plateSetFor(o){
    const set=[];
    const add=k=>{ if(k && PAL[k] && set.indexOf(k)<0 && set.length<5) set.push(k); };
    if(!o._dark) add('ink'); else add('cream');       // the mono drum for this stock
    add(o.ink); add(o.ink2||PARTNER[o.ink]);
    INK_PROPS.forEach(p=>add(o[p]));
    if(o.bandInks) o.bandInks.forEach(add);
    return set;
  }
  /* the night plate: the photograph's shadows in black, on cream. Only for
     the treatments whose print does not already carry the shadows in ink — a
     duotone's ramp, a banded print's darkest band, a cutout's subject and the
     copier's toner are the black plate already; a screen of accent dots, a
     hatch, a line drawing or a two-colour misprint are not, and on a night
     poster they get the photograph's shadows printed under them in black. */
  const NIGHT_K = { halftone:1, dither:1, hatch:1, contour:1, edges:1, offregister:1, overprint:1 };
  function nightKPlate(w,h,o){
    if(o.paper!=='night' || o.stock || o._dark || !NIGHT_K[o._name]) return null;
    const amt=o.nightPlate!=null?o.nightPlate:1; if(amt<=0) return null;
    const L=lumBuffer(w,h,o.contrast), pl=new Float32Array(w*h);
    for(let p=0;p<L.length;p++) pl[p]=Math.min(1, smooth(0.4,0.92,1-L[p])*amt);
    return pl;
  }
  function pressThrough(cv,o){
    const w=cv.width,h=cv.height,cx=cv.getContext('2d',{willReadFrequently:true});
    const src=cx.getImageData(0,0,w,h);
    const inks=plateSetFor(o);
    const so=Object.assign(sepOpts(o), { inks:inks, stock:o._stock, opaque:o.opaque, contrast:1, brightness:0, saturation:1,
      invertSource:false, sepBoost:1, sepGCR:0.05, tac:5, flat:true,
      /* the picture was drawn in these inks: a flat ink, a tint of one or a
         two-ink edge goes back on its own plate(s) wherever that prints
         nearer than the solve — which turns a yellow field olive or orange */
      snap:2.5 });
    const sep=RP.separate(src.data,w,h,so);
    const K=nightKPlate(w,h,o), ki=inks.indexOf('ink');
    if(K && ki>=0){ const pl=sep.plates[ki]; for(let p=0;p<pl.length;p++) if(K[p]>pl[p]) pl[p]=K[p]; }
    const out=cx.createImageData(w,h);
    RP.pressPlates(sep,w,h,out.data);
    if(o.transparent){ const sd=src.data,d=out.data; for(let i=3;i<d.length;i+=4) d[i]=sd[i]; }
    cx.putImageData(out,0,0);
  }

  /* ---- THE RISO VOICE (19.12.26) ------------------------------------------
     Newsprint, Dot + line and Cut: texture taken FROM the picture (a blurred
     copy through a round AM screen over the sharp original, an ink drawing,
     a flattened cut) and colour from TONE mapped onto a brand ramp — or the
     press's own separation when Colour is Photo. All the pixel work is the
     core's (riso-press.js voiceRender); this photographs the source and hands
     it over. They do NOT go through pressThrough: none of the press's extras
     (registration, drum, starvation, wet-on-wet, the pull) and none of the
     Finish wear looks apply to them — the voice is the stylisation, not a
     simulation of a machine. A dark stock prints on cream (option D). */
  const VOICE = { news:1, dotline:1, cut:1 };
  function voicePaper(o){ return o._dark ? PAPER.day : o._stock; }
  function voiceRampKey(o){ return o.ramp && o.ramp!=='photo' && RP.RAMPS[o.ramp] ? o.ramp : null; }
  /* the inks a voice print runs: the ramp's, or the press's plate set for photo colour */
  function voiceInkSet(o){ return RP.voiceInks({ ramp:voiceRampKey(o), inks:RP.resolveInks(sepOpts(o)) }); }
  function voicePrint(cv,o){
    const w=cv.width,h=cv.height,cx=cv.getContext('2d');
    const src=rgbBuffer(w,h);
    /* levels come from the photo itself, not from a move's softened copy */
    let lv=null;
    if(COVER_FX){ const c=document.createElement('canvas'); c.width=w; c.height=h;
      const x=c.getContext('2d',{willReadFrequently:true}); drawCoverRaw(x,w,h); applyBlur(c, PREBLUR); lv=x.getImageData(0,0,w,h).data; }
    const vo={ treatment:o._name, ramp:voiceRampKey(o), inv:!!o._inv, inks:RP.resolveInks(sepOpts(o)), paperHex:voicePaper(o),
      sep:{ paper:o.paper, sepGCR:o.sepGCR, sepBoost:o.sepBoost, tac:o.tac, solidity:o.solidity },
      contrast:o.contrast, brightness:o.brightness, levelsSrc:lv };
    for(const k in RP.VOICE_DEFAULTS) if(k!=='ramp' && o[k]!=null) vo[k]=o[k];
    /* rev 6: swing, the second ramp, seeded graphics, the bigger moves */
    for(const k in RP.PLAY_DEFAULTS) if(o[k]!=null) vo[k]=o[k];
    const out=cx.createImageData(w,h);
    RP.voiceRender(src.data, w, h, vo, out.data);
    if(o.transparent){ const s=src.data, d=out.data; for(let i=3;i<d.length;i+=4) d[i]=s[i]; }
    cx.putImageData(out,0,0);
    o._pressed=true;
  }

  /* ---- PRINT-STAGE MOVES (19.12.26) ----------------------------------------
     The other moves recompose the SOURCE before the treatment (drawCover).
     These three, from Donald's own pieces, act on the PRINT, so they hook in
     after the print stage (render → PRINT_MOVES) instead:
       bands    vertical slices printed a second time with the tone turned
                over (a ramp reversed; Photo turns over as Infrared; the
                older treatments print the photo's negative), and a margin
                where the photo shows blurred and saturated, a strip of the
                Move colour at its left edge                     (refs/4)
       stripes  bars hang from the top and stop where the picture turns
                dark — the image decides where they end          (refs/5)
       inset    the print made from the photo blurred σ16, so it reads as
                colour fields, and a square window of the photo as shot,
                in grey, framed in ink with three rings of dots  (refs/4)
     Inset's soft print is the one change before the treatment: COVER_FX
     softens what drawCover hands every treatment, cached per size like the
     recomposed cover. Bands' second print reuses the same seam to hand the
     older treatments a negative.
     Colours come from the print's own scheme (RP.moveColours): the ramp, or
     the ink set, on the paper — never a fixed hex. Lengths are design px at
     a 1000 px wide photo, like the voice. */
  let COVER_FX = null;
  const FX_CACHE = new Map();
  function fxCover(w,h,fit){
    const key=w+'x'+h+'|'+(fit||'')+'|'+JSON.stringify(COVER_FX);
    const hit=FX_CACHE.get(key); if(hit) return hit;
    const c=document.createElement('canvas'); c.width=w; c.height=h;
    const x=c.getContext('2d',{willReadFrequently:true}); drawCoverRaw(x,w,h,fit);
    const im=x.getImageData(0,0,w,h), d=im.data;
    if(COVER_FX.blur>0){
      const pl=RP.planesFrom(d,w,h,'#000000'), sig=COVER_FX.blur*w/RP.VOICE_W, b=RP.blurPlanes(pl,w,h,sig);
      for(let p=0,i=0;p<w*h;p++,i+=4){ d[i]=b[0][p]*255; d[i+1]=b[1][p]*255; d[i+2]=b[2][p]*255; }
    }
    if(COVER_FX.neg) for(let i=0;i<d.length;i+=4){ d[i]=255-d[i]; d[i+1]=255-d[i+1]; d[i+2]=255-d[i+2]; }
    x.putImageData(im,0,0);
    FX_CACHE.set(key,c);
    return c;
  }
  /* the framed photo as shot — no move, no soft focus — as RGBA */
  function rawCover(w,h){
    const c=document.createElement('canvas'); c.width=w; c.height=h;
    const x=c.getContext('2d',{willReadFrequently:true}); drawCoverRaw(x,w,h);
    return x.getImageData(0,0,w,h).data;
  }
  function moveScheme(name,o){
    if(VOICE[name]) return RP.moveColours(voiceRampKey(o), voiceInkSet(o), voicePaper(o));
    return RP.moveColours(null, platesFor(name,o), o._stock||PAPER.day);
  }
  function movePair(name,o,mv){
    const sc=moveScheme(name,o), k=(o.moveColour||'auto')==='auto' ? RP.MOVE_AUTO[mv] : o.moveColour;
    return sc[k] || sc[RP.MOVE_AUTO[mv]];
  }
  const BAND_CUTS=[0.04,0.13,0.22,0.6,0.77,0.96];
  /* Donald's cuts at the first seed; a Shuffle deals new ones (the margins
     stay); the poster grid snaps them to its lines */
  function bandCuts(o,w){
    let c=BAND_CUTS.slice();
    if((o.composeSeed|0)>1){
      const rnd=cmpRnd(o,97), seg=[]; let tot=0;
      for(let i=0;i<5;i++){ const v=0.35+rnd(); seg.push(v); tot+=v; }
      let at=0.04; c=[0.04]; for(let i=0;i<4;i++){ at+=seg[i]/tot*0.92; c.push(at); } c.push(0.96);
    }
    let px=c.map(v=>Math.round(v*w));
    const G=cmpGrid(o,w/520);
    if(G) for(let i=1;i<5;i++){ px[i]=Math.round(G.ox+Math.round((px[i]-G.ox)/G.step)*G.step); px[i]=Math.max(px[i-1]+1,Math.min(px[5]-1,px[i])); }
    return px;
  }
  function mvBands(cv,name,o){
    const w=cv.width,h=cv.height,cx=cv.getContext('2d',{willReadFrequently:true}), K=w/RP.VOICE_W;
    /* the second print, its tone turned over */
    const cv2=document.createElement('canvas'); cv2.width=w; cv2.height=h;
    const o2=Object.assign({}, o, { _inv:true, _pressed:false });
    if(!VOICE[name]) COVER_FX={ neg:true };
    try { printStage(cv2,name,o2); } finally { COVER_FX=null; }
    const A=cx.getImageData(0,0,w,h), d=A.data, B=cv2.getContext('2d').getImageData(0,0,w,h).data;
    const c=bandCuts(o,w), m=Math.round(w*0.04), mt=Math.round(h*0.04);
    for(let s=1;s<c.length-1;s+=2){ const x0=Math.max(0,c[s]), x1=Math.min(w,c[s+1]);
      for(let y=mt;y<h-mt;y++) for(let x=x0;x<x1;x++){ const i=(y*w+x)*4; d[i]=B[i]; d[i+1]=B[i+1]; d[i+2]=B[i+2]; d[i+3]=B[i+3]; } }
    /* the margin: the photo as if it ran off the sheet — blurred 18, saturated 1.5 */
    const pl=RP.planesFrom(rawCover(w,h),w,h,'#000000'), b=RP.blurPlanes(pl,w,h,18*K), S=1.5;
    for(let y=0,p=0;y<h;y++) for(let x=0;x<w;x++,p++){
      if(x>=m && x<w-m && y>=mt && y<h-mt) continue;
      const r=b[0][p], g=b[1][p], bl=b[2][p], i=p*4;
      const R=(0.2126+0.7874*S)*r+(0.7152-0.7152*S)*g+(0.0722-0.0722*S)*bl;
      const G=(0.2126-0.2126*S)*r+(0.7152+0.2848*S)*g+(0.0722-0.0722*S)*bl;
      const Bb=(0.2126-0.2126*S)*r+(0.7152-0.7152*S)*g+(0.0722+0.9278*S)*bl;
      d[i]=R*255; d[i+1]=G*255; d[i+2]=Bb*255; d[i+3]=255;
    }
    /* the strip down the left edge and the tab along the top */
    const col=hex2rgb(movePair(name,o,'bands')[0]);
    const fill=(x0,y0,x1,y1)=>{ for(let y=Math.max(0,y0);y<Math.min(h,y1);y++) for(let x=Math.max(0,x0);x<Math.min(w,x1);x++){ const i=(y*w+x)*4; d[i]=col[0]; d[i+1]=col[1]; d[i+2]=col[2]; d[i+3]=255; } };
    fill(0,0,c[1],mt); fill(0,0,m,h);
    cx.putImageData(A,0,0);
  }
  function mvStripes(cv,name,o){
    const w=cv.width,h=cv.height,cx=cv.getContext('2d',{willReadFrequently:true});
    const L=RP.lumaPlane(RP.planesFrom(rawCover(w,h),w,h,'#000000')), lv=RP.voiceLevels(L);
    /* the picture read at 100 px across, softened, levelled */
    const sw=100, sh=Math.max(1,Math.round(100*h/w)), Ls=RP.blurPlane(RP.downPlane(L,w,h,sw,sh),sw,sh,3);
    const r=Math.max(1e-6,lv.hi-lv.lo), lvl=o.stripeLevel!=null?o.stripeLevel:0.4;
    const n=Math.max(2,(o.stripeCount|0)||26), pitch=w/n, bw=pitch*0.5;
    const pair=movePair(name,o,'stripes'), c0=hex2rgb(pair[0]), c1=hex2rgb(pair[1]);
    const A=cx.getImageData(0,0,w,h), d=A.data;
    for(let b=0;b<n;b++){
      const cxp=(b+0.5)*pitch, col=Math.min(sw-1,Math.floor(cxp/w*sw)); let y=0;
      while(y<sh && (Ls[y*sw+col]-lv.lo)/r>lvl) y++;
      const end=(y/sh)*h - h*0.02; if(end<h*0.1) continue;
      const x0=Math.max(0,Math.round(cxp-bw/2)), x1=Math.min(w,x0+Math.round(bw)), y1=Math.min(h,Math.round(end));
      for(let yy=0;yy<y1;yy++){ const t=Math.min(1,(yy+0.5)/end);
        const R=c0[0]+(c1[0]-c0[0])*t, G=c0[1]+(c1[1]-c0[1])*t, B=c0[2]+(c1[2]-c0[2])*t;
        for(let x=x0;x<x1;x++){ const i=(yy*w+x)*4; d[i]=R; d[i+1]=G; d[i+2]=B; d[i+3]=255; } }
    }
    cx.putImageData(A,0,0);
  }
  function mvInset(cv,name,o){
    const w=cv.width,h=cv.height,cx=cv.getContext('2d',{willReadFrequently:true}), K=w/RP.VOICE_W;
    const s=Math.max(2,Math.round(w*(o.insetSize!=null?o.insetSize:0.34)));
    const rx=Math.round(w*(0.5+(o.insetX!=null?o.insetX:0.03))-s/2), ry=Math.round(h*(0.5+(o.insetY!=null?o.insetY:-0.08))-s/2);
    const bd=Math.round(w*0.012), col=hex2rgb(movePair(name,o,'inset')[0]);
    const A=cx.getImageData(0,0,w,h), d=A.data;
    const put=(x,y,a)=>{ if(x<0||y<0||x>=w||y>=h||a<=0) return; const i=(y*w+x)*4;
      d[i]+= (col[0]-d[i])*a; d[i+1]+= (col[1]-d[i+1])*a; d[i+2]+= (col[2]-d[i+2])*a; d[i+3]=255; };
    /* three rings of shrinking halftone dots round the frame */
    for(let k=1;k<=3;k++){
      const off=bd+k*7*K, rr=Math.max(0.6,3.1-k*0.8)*K, per=s+2*off;
      for(let t=0;t<per*4;t+=8*K){
        const side=Math.floor(t/per), u=t%per; let px,py;
        if(side===0){ px=rx-off+u; py=ry-off; } else if(side===1){ px=rx+s+off; py=ry-off+u; }
        else if(side===2){ px=rx+s+off-u; py=ry+s+off; } else { px=rx-off; py=ry+s+off-u; }
        for(let y=Math.floor(py-rr-1);y<=Math.ceil(py+rr+1);y++) for(let x=Math.floor(px-rr-1);x<=Math.ceil(px+rr+1);x++){
          const a=rr-Math.hypot(x+0.5-px,y+0.5-py)+0.5; put(x,y,a<0?0:a>1?1:a); }
      }
    }
    for(let y=ry-bd;y<ry+s+bd;y++) for(let x=rx-bd;x<rx+s+bd;x++) put(x,y,1);
    /* the window: the photo as shot, zoomed, in grey (contrast 1.15, brightness 1.04) */
    const raw=rawCover(w,h), z=o.insetZoom!=null?o.insetZoom:1.35, cxw=rx+s/2, cyw=ry+s/2;
    const pl=RP.planesFrom(raw,w,h,'#000000');
    const cl=v=>v<0?0:v>1?1:v;
    for(let y=Math.max(0,ry);y<Math.min(h,ry+s);y++) for(let x=Math.max(0,rx);x<Math.min(w,rx+s);x++){
      const fx=cxw+(x+0.5-cxw)/z-0.5, fy=cyw+(y+0.5-cyw)/z-0.5;
      const g=0.2126*bilin(pl[0],w,h,fx,fy)+0.7152*bilin(pl[1],w,h,fx,fy)+0.0722*bilin(pl[2],w,h,fx,fy);
      const v=cl(cl((g-0.5)*1.15+0.5)*1.04)*255, i=(y*w+x)*4;
      d[i]=v; d[i+1]=v; d[i+2]=v; d[i+3]=255;
    }
    cx.putImageData(A,0,0);
  }
  function bilin(pl,w,h,fx,fy){
    fx=fx<0?0:fx>w-1?w-1:fx; fy=fy<0?0:fy>h-1?h-1:fy;
    const x0=fx|0,y0=fy|0,x1=x0<w-1?x0+1:x0,y1=y0<h-1?y0+1:y0,tx=fx-x0,ty=fy-y0;
    const a=pl[y0*w+x0],b=pl[y0*w+x1],c=pl[y1*w+x0],e=pl[y1*w+x1];
    return a+(b-a)*tx+(c-a+(e-b-c+a)*tx)*ty;
  }
  const PRINT_MOVES = { bands:mvBands, stripes:mvStripes, inset:mvInset };

  /* The plates the press will run for `name` at these dials, as ink keys in
     drum order — what a host's Proof picker lists, so "Plate 2 · Blue" is the
     plate `proofPlate: 1` isolates. No pixels are touched. It MIRRORS the
     stacking in separation / offRegister / overprint / halftone's core screen
     and plateSetFor (everything else, via pressThrough): change a stack order
     there and change it here. [] for 'none', which never meets the press. */
  function platesFor(name, opts){
    const o=Object.assign({}, RENDER_DEFAULTS, opts||{});
    for(const kk in RENDER_DEFAULTS){ if(o[kk]==null && RENDER_DEFAULTS[kk]!=null) o[kk]=RENDER_DEFAULTS[kk]; }
    if(!name || name==='none') return [];
    o._stock=stockOf(name,o); o._dark=RP.isDark(o._stock); o._name=name;
    if(name==='separation') return RP.resolveInks(sepOpts(o));
    if(VOICE[name]) return voiceInkSet(o);
    const keyA=o.ink||'pink', keyB=o.ink2||PARTNER[o.ink]||'blue';
    const mono = o._dark ? 'cream' : 'ink';
    const nightK = o.paper==='night' && !o.stock && !o._dark && !!NIGHT_K[name] && (o.nightPlate!=null?o.nightPlate:1)>0;
    const stockOpaque = o.opaque!=null ? !!o.opaque : o._dark;
    let L=null;
    if(name==='offregister'){
      L=[]; if(o.ink3) L.push(o.ink3);
      L.push(stockOpaque?keyB:keyA); if(o.ghost>0) L.push(keyA); L.push(stockOpaque?keyA:keyB);
      if(nightK) L.unshift('ink');
    } else if(name==='overprint'){
      L=[]; if(o.ink3) L.push(o.ink3);
      if(stockOpaque) L.push(keyB,keyA); else L.push(keyA,keyB);
      if(nightK) L.unshift('ink');
    } else if(name==='threshold'){
      L=thresholdInks(o);
    } else if(name==='halftone' && HT_CORE_SHAPES[o.shape||'circle'] && !(o.jitter>0) && (o.inkMode||'single')!=='gradient'){
      const mode=o.inkMode||'single';
      L = mode==='two' ? [keyA,keyB] : [mode==='black' ? mono : keyA];
      const fieldDark = (o.field||'paper')==='paper' ? o._dark : (o.field==='ink' && (o.fieldInk||keyA)==='ink');
      if(nightK && !(o.opaque!=null ? !!o.opaque : fieldDark)) L.unshift('ink');
    }
    return L || plateSetFor(o);
  }

  const TREATMENTS = { separation, duotone, offregister:offRegister, halftone, posterize, cutout, overprint, none:untreated, spot,
                       dither, hatch, photocopy, contour, edges, mosaic, threshold:grainThreshold,
                       /* the riso voice, 19.12.26 */
                       news:voicePrint, dotline:voicePrint, cut:voicePrint };

  /* ---- blend modes ----------------------------------------------------
     One channel of a separable blend: backdrop `a` (the photograph showing
     through) under source `b` (the print). W3C compositing formulas, so a
     multiply here matches a multiply anywhere else the operator has used one.
     Ported back from the app's Darkroom (src/lib/riso-photo.ts), which took
     this engine's treatments and finish stack in the first place. */
  function blendChannel(mode,a,b){
    switch(mode){
      case 'multiply':   return a*b;
      case 'screen':     return a+b-a*b;
      case 'overlay':    return a<=0.5 ? 2*a*b : 1-2*(1-a)*(1-b);
      case 'hard-light': return b<=0.5 ? 2*a*b : 1-2*(1-a)*(1-b);
      case 'soft-light': {
        if(b<=0.5) return a-(1-2*b)*a*(1-a);
        const dd = a<=0.25 ? ((16*a-12)*a+4)*a : Math.sqrt(a);
        return a+(2*b-1)*(dd-a);
      }
      case 'darken':     return Math.min(a,b);
      case 'lighten':    return Math.max(a,b);
      default:           return b;                    // 'normal' — opaque ink
    }
  }
  /* Every (backdrop, source) byte pair, precomputed. A blend is three
     evaluations per pixel — near three million on a 900px render — and
     soft-light alone carries a square root. Both inputs are bytes, so the
     whole function is 65,536 answers: one 64KB table built once per mode,
     then a single array read where the arithmetic used to be. */
  const BLEND_LUTS = new Map();
  function blendLut(mode){
    if(!mode || mode==='normal') return null;
    const hit=BLEND_LUTS.get(mode); if(hit) return hit;
    const lut=new Uint8Array(65536);
    for(let base=0;base<256;base++){ const a=base/255;
      for(let src=0;src<256;src++){ const v=blendChannel(mode,a,src/255);
        lut[(base<<8)|src] = v<=0?0 : v>=1?255 : Math.round(v*255); } }
    BLEND_LUTS.set(mode,lut);
    return lut;
  }

  /* ============================================================
     BLEND-THROUGH — print the press over the REAL photo
     ============================================================
     Three decisions, all of them about the photograph under the ink:

       treatStrength  how far towards the print each pixel travels.
       treatWhere     which tonal end the print lands on, feathered on
                      the press's own luminance, so a duotone can sink
                      into just the shadows while faces stay true.
       treatBlend     WHAT the print is mixed towards. 'normal' is the
                      treated pixel itself — opaque ink, the arithmetic
                      this engine has always done. Any other mode
                      composites the print onto the photograph FIRST, so
                      a halftone multiplied over a picture keeps the
                      picture's own tone under the screen instead of
                      replacing it. That is what a screen printed over a
                      photograph actually does, and no amount of
                      strength gets you there — strength only fades.

     `compOrig` splits the two photographs. Normally the picture showing
     through is the same one the press read, so Adjust does two jobs at
     once: it decides what the treatment LOOKS like and it grades
     whatever is left showing. Turn comp on and the two separate — the
     press can read a crushed mono version while the photograph
     underneath stays a full-colour original. With a tonal mask that is
     the one thing the single-layer version cannot do at any setting:
     ink sunk into the shadows, faces still photographic.

     Ported from the app's Darkroom (src/lib/riso-photo.ts). Runs after
     the treatment, before the finish stack — grain, blur and the press
     artifacts still print over the blended result.
     ============================================================ */
  /* A REGION's weight per pixel (0..1): a disc about a point ('radial'), a
     stripe through it ('band'), or a sweep across the frame ('linear'),
     feathered by `soft`, flipped by `inv`. Coordinates are fractions of the
     frame from its centre, so a region reads the same at every size. Shared
     by How the ink sits (where the print shows) and Recompose (where the
     move happens). */
  function regionWeights(w,h,kind,rx,ry,rsize,rsoft,rangle,rinv){
    const rw=new Float32Array(w*h);
    const rcx=(w/2)*(1+(rx||0)), rcy=(h/2)*(1+(ry||0));
    const halfDiag=Math.hypot(w,h)/2, soft=Math.max(0,Math.min(1,rsoft!=null?rsoft:0.5));
    const size=rsize!=null?rsize:0.6, rad=((rangle||0)*Math.PI)/180;
    const dirX=Math.cos(rad), dirY=Math.sin(rad), inv=!!rinv;
    for(let y=0,p=0;y<h;y++){ for(let x=0;x<w;x++,p++){
      const dx=x+0.5-rcx, dy=y+0.5-rcy; let wgt;
      if(kind==='radial'){ const r=Math.max(1,size*halfDiag); wgt=1-smooth(r*(1-soft), r, Math.hypot(dx,dy)); }
      else if(kind==='band'){ const half=Math.max(1,size*(Math.min(w,h)/2)); const dist=Math.abs(dx*-dirY+dy*dirX); wgt=1-smooth(half*(1-soft), half, dist); }
      else { const sd=dx*dirX+dy*dirY; const fz=Math.max(1,soft*halfDiag); wgt=1-smooth(-fz, fz, sd); }
      rw[p]= inv? 1-wgt : wgt;
    } }
    return rw;
  }
  function blendThrough(cv,o){
    const s=o.treatStrength!=null?o.treatStrength:1, where=o.treatWhere||'all';
    const mode=o.treatBlend||'normal', comp=!!o.compOrig;
    /* Opaque ink at full strength everywhere covers the photograph completely:
       every pixel travels the whole way to the treated one, so the loop below
       would copy the treated buffer onto itself. That holds however the photo
       underneath is graded, which is why `compOrig` is deliberately NOT part of
       this test — comping over an original the print hides is a no-op, and
       paying for a second full render to prove it is not. */
    const regionKind = o.treatRegion||'none';
    if(s>=1 && where==='all' && mode==='normal' && regionKind==='none') return;
    const w=cv.width,h=cv.height,cx=cv.getContext('2d',{willReadFrequently:true});
    /* the REGION — a stencil over the print: a disc about a point, a stripe
       through it, or a sweep across the frame, feathered. Where the stencil
       is open the graded photograph shows. Coordinates are fractions of the
       frame from its centre so the same region reads the same at every size.
       Ported from the app's Darkroom (PhotoEdit.region). */
    const rw = regionKind!=='none'
      ? regionWeights(w,h,regionKind,o.regionX,o.regionY,o.regionSize,o.regionSoft,o.regionAngle,o.regionInvert)
      : null;
    const base=document.createElement('canvas'); base.width=w; base.height=h;
    /* the photo showing THROUGH the print — same framing, second exposure and
       soft focus the press saw, on its own grade when comp is on */
    untreated(base, comp ? Object.assign({}, o, {
      brightness:  o.underBright||0,
      contrast:    o.underContrast!=null?o.underContrast:1,
      saturation:  o.underSat!=null?o.underSat:1,
      hue:         o.underHue||0,
      temperature: o.underTemp||0
    }) : o);
    /* the mask reads the PRESS's luminance: where the ink lands is a property
       of what the press saw, not of how the photo underneath is graded */
    const L=lumBuffer(w,h,1);
    const bd=base.getContext('2d',{willReadFrequently:true}).getImageData(0,0,w,h).data;
    const out=cx.getImageData(0,0,w,h), d=out.data;
    const lut=blendLut(mode);
    for(let p=0,i=0;p<L.length;p++,i+=4){
      let mw=1;
      if(where==='shadows') mw=1-smooth(0.3,0.7,L[p]);
      else if(where==='highlights') mw=smooth(0.3,0.7,L[p]);
      const t=s*mw*(rw?rw[p]:1), u=1-t;
      /* d still holds the TREATED pixel until it is written — read it first.
         Written as t/u rather than the lerp form on purpose: this is exactly
         the arithmetic that shipped, so every poster already saved at a partial
         strength renders byte for byte as it did before the blend modes landed.
         The lerp rounds a hair differently on some inputs. */
      const r = lut? lut[(bd[i]  <<8)|d[i]  ] : d[i];
      const g = lut? lut[(bd[i+1]<<8)|d[i+1]] : d[i+1];
      const b = lut? lut[(bd[i+2]<<8)|d[i+2]] : d[i+2];
      d[i]  =r*t + bd[i]  *u;
      d[i+1]=g*t + bd[i+1]*u;
      d[i+2]=b*t + bd[i+2]*u;
      d[i+3]=d[i+3]*t + bd[i+3]*u;
    }
    cx.putImageData(out,0,0);
  }

  /* ============================================================
     FINISH PASSES — blur, grain and the press-artifact stack
     All sizes are design px relative to a 520-wide frame (like
     dot/offset), so previews and 2× exports match exactly.
     ============================================================ */
  /* gaussian-blur a canvas in place; the redraw is overscanned so edges stay
     opaque instead of fading to whatever sits behind the photo */
  function blurCanvas(cv, design){
    if(!design || design<=0) return;
    const w=cv.width, h=cv.height, cx=cv.getContext('2d');
    if(typeof cx.filter!=='string') return;            // no canvas filters — skip
    const b=design*(w/520); if(b<0.3) return;
    const t=document.createElement('canvas'); t.width=w; t.height=h;
    t.getContext('2d').drawImage(cv,0,0);
    const ov=Math.ceil(b*1.5)+2;
    cx.filter='blur('+b+'px)';
    cx.drawImage(t, -ov, -ov, w+2*ov, h+2*ov);
    cx.filter='none';
  }

  /* pad a snapshot with clamped (stretched) edges, so offset / rotated taps
     never expose the void beyond the frame */
  function clampPad(src,P){
    const w=src.width,h=src.height;
    const c=document.createElement('canvas'); c.width=w+2*P; c.height=h+2*P;
    const x=c.getContext('2d');
    x.drawImage(src,P,P);
    x.drawImage(src, 0,0,w,1,   P,0,w,P);       // edges…
    x.drawImage(src, 0,h-1,w,1, P,h+P,w,P);
    x.drawImage(src, 0,0,1,h,   0,P,P,h);
    x.drawImage(src, w-1,0,1,h, w+P,P,P,h);
    x.drawImage(src, 0,0,1,1,     0,0,P,P);     // …and corners
    x.drawImage(src, w-1,0,1,1,   w+P,0,P,P);
    x.drawImage(src, 0,h-1,1,1,   0,h+P,P,P);
    x.drawImage(src, w-1,h-1,1,1, w+P,h+P,P,P);
    return c;
  }

  /* ---- typed blur — one entry point for the soft-focus (under the press)
     and finish (over it) passes.
       spec: { amount, type, angle, x, y, pos, width }
       amount — design px on the 520 grid (DEGREES for 'spin')
       angle  — motion direction / tilt focus-plane axis
       x,y    — zoom & spin pivot, fraction of the frame from centre
       pos,width — where the 'tilt' focus band sits along its axis (0..1)
     Multi-tap types draw the snapshot N times at globalAlpha 1/(i+1) — a
     running average, so the result is the exact mean at full opacity. ---- */
  function applyBlur(cv, spec){
    if(!spec) return;
    const type=spec.type||'gauss', amt=spec.amount||0;
    if(amt<=0) return;
    if(type==='gauss'){ blurCanvas(cv, amt); return; }
    const w=cv.width, h=cv.height, cx=cv.getContext('2d');
    const px=amt*(w/520);
    const snap=document.createElement('canvas'); snap.width=w; snap.height=h;
    snap.getContext('2d').drawImage(cv,0,0);
    const pvx=w/2+(spec.x||0)*w, pvy=h/2+(spec.y||0)*h;

    if(type==='motion'){
      if(px<0.5) return;
      const a=(spec.angle||0)*Math.PI/180, ux=Math.cos(a), uy=Math.sin(a);
      const P=Math.ceil(px/2)+1, ext=clampPad(snap,P);
      const N=Math.max(8,Math.min(36,Math.round(px)));
      for(let i=0;i<N;i++){
        const t=(N===1?0:i/(N-1))-0.5;
        cx.globalAlpha=1/(i+1);
        cx.drawImage(ext, -P+ux*t*px, -P+uy*t*px);
      }
      cx.globalAlpha=1;
      return;
    }
    if(type==='zoom'){
      /* scale is a RATIO — it must come from the dimensionless amount, not px
         (=amt·w/520). Anchored so the frame edge streaks `amt` design-px, so
         preview (900) and export (2×) zoom identically. */
      const maxs=1+amt/260; if(maxs<=1.002) return;
      const N=18;
      for(let i=0;i<N;i++){
        const k=1+(i/(N-1))*(maxs-1);
        cx.globalAlpha=1/(i+1);
        cx.setTransform(k,0,0,k, pvx*(1-k), pvy*(1-k));
        cx.drawImage(snap,0,0);
      }
      cx.setTransform(1,0,0,1,0,0); cx.globalAlpha=1;
      return;
    }
    if(type==='spin'){
      const D=Math.min(60,amt)*Math.PI/180; if(D<0.004) return;   // amount is degrees
      const rmax=Math.max(Math.hypot(pvx,pvy), Math.hypot(w-pvx,pvy), Math.hypot(pvx,h-pvy), Math.hypot(w-pvx,h-pvy));
      const P=Math.ceil(rmax*D/2)+2, ext=clampPad(snap,P);
      const N=Math.max(10,Math.min(30,Math.round(D*57)));
      for(let i=0;i<N;i++){
        const th=((N===1?0:i/(N-1))-0.5)*D;
        cx.globalAlpha=1/(i+1);
        cx.setTransform(1,0,0,1,0,0);
        cx.translate(pvx,pvy); cx.rotate(th); cx.translate(-pvx,-pvy);
        cx.drawImage(ext,-P,-P);
      }
      cx.setTransform(1,0,0,1,0,0); cx.globalAlpha=1;
      return;
    }
    if(type==='lens'){
      if(px<0.5) return;
      const P=Math.ceil(px)+1, ext=clampPad(snap,P);
      const taps=[[0,0]];
      for(let k=0;k<6;k++){ const a=k*Math.PI/3;        taps.push([Math.cos(a)*px*0.55, Math.sin(a)*px*0.55]); }
      for(let k=0;k<12;k++){ const a=k*Math.PI/6+0.26; taps.push([Math.cos(a)*px,      Math.sin(a)*px]); }
      for(let i=0;i<taps.length;i++){
        cx.globalAlpha=1/(i+1);
        cx.drawImage(ext, -P+taps[i][0], -P+taps[i][1]);
      }
      cx.globalAlpha=1;
      return;
    }
    if(type==='tilt'){
      /* a blurred copy shown through a gradient mask — sharp inside the focus
         band, dreamy outside it */
      const B=document.createElement('canvas'); B.width=w; B.height=h;
      B.getContext('2d').drawImage(cv,0,0);
      blurCanvas(B, amt);
      const a=((spec.angle!=null?spec.angle:90))*Math.PI/180;
      const ux=Math.cos(a), uy=Math.sin(a);
      const span=(Math.abs(ux)*w+Math.abs(uy)*h)/2;
      const bx=B.getContext('2d');
      const g=bx.createLinearGradient(w/2-ux*span, h/2-uy*span, w/2+ux*span, h/2+uy*span);
      const pos=spec.pos!=null?spec.pos:0.5, half=(spec.width!=null?spec.width:0.3)/2;
      const soft=half*0.8+0.05;
      let last=0;
      const stop=(t,al)=>{ t=Math.max(last,Math.min(1,Math.max(0,t))); g.addColorStop(t,'rgba(0,0,0,'+al+')'); last=t; };
      stop(0, pos-half-soft<=0 ? 0 : 1);
      stop(pos-half-soft, 1); stop(pos-half, 0);
      stop(pos+half, 0); stop(pos+half+soft, 1);
      stop(1, pos+half+soft>=1 ? 0 : 1);
      bx.save(); bx.globalCompositeOperation='destination-in';
      bx.fillStyle=g; bx.fillRect(0,0,w,h); bx.restore();
      cx.drawImage(B,0,0);
      return;
    }
    blurCanvas(cv, amt);   // unknown type — fall back to gaussian
  }

  /* deterministic film grain — seeded so the pattern never dances between
     re-renders, and the noise tile depends only on grain size (not render
     width), so the export reuses the preview's exact pattern */
  function mulberry32(a){ return function(){ a|=0; a=a+0x6D2B79F5|0; var t=Math.imul(a^a>>>15,1|a); t=t+Math.imul(t^t>>>7,61|t)^t; return ((t^t>>>14)>>>0)/4294967296; }; }
  let _noise = {};
  function noiseTile(nw,nh,pull){
    const key=nw+'x'+nh+'p'+(pull|0);
    if(_noise[key]) return _noise[key];
    if(Object.keys(_noise).length>8) _noise={};
    const c=document.createElement('canvas'); c.width=nw; c.height=nh;
    const x=c.getContext('2d'), id=x.createImageData(nw,nh), d=id.data;
    const rnd=mulberry32(19770604+(pull|0)*97);
    for(let i=0;i<d.length;i+=4){
      const v=((rnd()+rnd()+rnd())/3)*255|0;   // triangular-ish — filmic, not salt & pepper
      d[i]=d[i+1]=d[i+2]=v; d[i+3]=255;
    }
    x.putImageData(id,0,0); _noise[key]=c; return c;
  }
  /* ---- the grain field ------------------------------------------------
     Rebuilt 24.11.26. The old grain was a noise tile 520/size cells wide,
     stretched over the canvas with smoothing on: fine on a 900px preview,
     but on a 2–4× export every cell became a soft 8–15px smudge, so the
     "grain" read as mottled blur rather than tooth.

     This is the Boolean model of real film grain: round particles, one
     per cell of a jittered lattice laid in DESIGN px (so the preview and
     the export hold the same particles, the export just draws them
     sharper), each with its own radius and its own density, light or
     dark. Two interleaved lattices at the grain size let particles
     overlap and crowd the way silver does, a finer one fills between
     them so the shapes are irregular, not polka dots; a coarser one is the
     clumping — how grains gather into the larger, irregular blotches that
     make film look like film and not like a noise filter. Every particle
     is splatted with a one-pixel antialiased edge (sub-pixel ones deposit
     their area), so it is crisp at any size and never shimmers.

     The field is zero-mean, normalised to σ = 1, and cached: dragging an
     amount or a character slider re-tones it without re-growing it. */
  function gHash(i,j,s){
    let h=(Math.imul(i|0,0x27d4eb2d) ^ Math.imul(j|0,0x165667b1) ^ Math.imul(s|0,0x2c1b3c6d))|0;
    h^=h>>>15; h=Math.imul(h,0x85ebca6b); h^=h>>>13; h=Math.imul(h,0xc2b2ae35); h^=h>>>16;
    return h>>>0;
  }
  function splatGrain(F,w,h,cellPx,seed,weight,off){
    const i0=Math.floor(-off)-1, i1=Math.ceil(w/cellPx-off)+1;
    const j0=Math.floor(-off)-1, j1=Math.ceil(h/cellPx-off)+1;
    for(let j=j0;j<=j1;j++){
      for(let i=i0;i<=i1;i++){
        const hs=gHash(i,j,seed);
        const jx=(hs&255)/256, jy=((hs>>>8)&255)/256, ur=((hs>>>16)&127)/128, uv=((hs>>>23)&127)/128;
        const cxp=(i+off+jx)*cellPx, cyp=(j+off+jy)*cellPx;
        const R=(0.3+0.38*ur)*cellPx;
        /* bimodal density — a grain is there or it is not, light or dark;
           a zero-mean triangle would spend half its particles on grey */
        const v=(hs>>>30 & 1 ? 1 : -1)*(0.5+0.5*uv)*weight;
        if(R<0.7){                                        // under a pixel: deposit its area, bilinear
          const a=Math.PI*R*R*v, fx=cxp-0.5, fy=cyp-0.5, ix=Math.floor(fx), iy=Math.floor(fy), tx=fx-ix, ty=fy-iy;
          if(ix>=0&&ix<w&&iy>=0&&iy<h)       F[iy*w+ix]      +=a*(1-tx)*(1-ty);
          if(ix+1>=0&&ix+1<w&&iy>=0&&iy<h)   F[iy*w+ix+1]    +=a*tx*(1-ty);
          if(ix>=0&&ix<w&&iy+1>=0&&iy+1<h)   F[(iy+1)*w+ix]  +=a*(1-tx)*ty;
          if(ix+1>=0&&ix+1<w&&iy+1>=0&&iy+1<h) F[(iy+1)*w+ix+1]+=a*tx*ty;
          continue;
        }
        const xa=Math.max(0,Math.floor(cxp-R-1)), xb=Math.min(w-1,Math.ceil(cxp+R+1));
        const ya=Math.max(0,Math.floor(cyp-R-1)), yb=Math.min(h-1,Math.ceil(cyp+R+1));
        for(let y=ya;y<=yb;y++){
          const dy=y+0.5-cyp, row=y*w;
          for(let x=xa;x<=xb;x++){
            const dx=x+0.5-cxp, c=R-Math.sqrt(dx*dx+dy*dy)+0.5;
            if(c<=0) continue;
            F[row+x]+= c>=1 ? v : c*v;
          }
        }
      }
    }
  }
  const _gField=[];
  function grainField(w,h,cellPx,clump,seed){
    cellPx=Math.max(0.35,cellPx); clump=Math.max(0,Math.min(1,clump||0));
    const key=w+'x'+h+':'+cellPx.toFixed(4)+':'+clump.toFixed(3)+':'+(seed|0);
    for(const e of _gField) if(e.key===key) return e.F;
    const F=new Float32Array(w*h);
    splatGrain(F,w,h,cellPx,seed*4+1,1,0);
    splatGrain(F,w,h,cellPx,seed*4+2,0.85,0.5);
    splatGrain(F,w,h,cellPx*0.55,seed*4+3,0.55,0.21);            // the fine silver between them
    if(clump>0) splatGrain(F,w,h,cellPx*2.7,seed*4+4,1.6*clump,0.25);
    /* σ = 1, measured on a sparse sample so it costs nothing */
    let s2=0,n=0; for(let p=0;p<F.length;p+=7){ s2+=F[p]*F[p]; n++; }
    const k=1/Math.max(1e-6,Math.sqrt(s2/Math.max(1,n)));
    for(let p=0;p<F.length;p++) F[p]*=k;
    _gField.unshift({ key, F }); if(_gField.length>2) _gField.length=2;
    return F;
  }

  /* amount 0..1, size = grain size in design px, inkKey colours the grain.
     Four characters, each a real way a print picks up grain:
       soft    — Film. Silver grain, light and dark, strongest in the
                 midtones the way an emulsion's is; shadows and paper
                 stay cleaner. Ink-coloured if an ink is picked.
       colour  — Colour film. The same grain, each channel its own, so
                 the flecks carry colour — a C-41 scan, not a riso.
       dirty   — Toner. Only ever darkens, in clumps: press and copier
                 muck, ink where no ink was asked for.
       stipple — Stippled. Hard specks in two colours — ink in the light
                 areas, paper in the dark — the threshold-and-grain look:
                 a two-tone print whose edges dissolve into dust.
     o (optional) is the render's options, for the stock and the mono drum
     the stipple specks print in, and the clumping dial. */
  function grain(cv, amount, size, inkKey, blend, pull, o){
    if(!amount || amount<=0.001) return;
    const w=cv.width, h=cv.height, cx=cv.getContext('2d',{willReadFrequently:true});
    const K=w/520, s=Math.max(0.25, size||2);
    const clump=o && o.grainClump!=null ? o.grainClump : 0.35;
    const F=grainField(w,h,s*K,clump,0x6A1+(pull|0));
    const id=cx.getImageData(0,0,w,h), d=id.data;
    const a=Math.min(1.5,amount), mode=blend||'soft';
    const ink=inkKey && PAL[inkKey] ? hex2rgb(PAL[inkKey]) : null;
    const N=w*h;
    if(mode==='stipple'){
      const darkC = ink || hex2rgb((o && o._ink) || PAL.ink);
      const lightC = hex2rgb((o && o._stock) || PAL.cream);
      const thr=2.5-1.9*Math.min(1,a);                  // σ above which a particle prints as a speck
      for(let p=0,i=0;p<N;p++,i+=4){
        const f=F[p]; if(f<thr && f>-thr) continue;
        const Y=(0.299*d[i]+0.587*d[i+1]+0.114*d[i+2])/255;
        let m, C;
        if(f>=thr){ m=Math.min(1,(f-thr)*3)*smooth(0.12,0.5,Y); C=darkC; }
        else { m=Math.min(1,(-f-thr)*3)*(1-smooth(0.5,0.88,Y)); C=lightC; }
        if(m<=0.003) continue;
        d[i]+=(C[0]-d[i])*m; d[i+1]+=(C[1]-d[i+1])*m; d[i+2]+=(C[2]-d[i+2])*m;
      }
    } else if(mode==='dirty'){
      const tone = ink ? [ink[0]/255, ink[1]/255, ink[2]/255] : [0.09,0.08,0.07];
      const k=a*0.62;
      for(let p=0,i=0;p<N;p++,i+=4){
        let t=(F[p]-0.35)*k; if(t<=0) continue; if(t>1) t=1;
        d[i]*=1-t*(1-tone[0]); d[i+1]*=1-t*(1-tone[1]); d[i+2]*=1-t*(1-tone[2]);
      }
    } else {
      const A=a*0.2*255, colour=mode==='colour';
      /* colour: each channel reads the same field at its own offset, fixed
         in design px so the preview and the export agree */
      const cp=s*K, oG=(Math.round(41.3*cp)%w)+Math.round(23.7*cp)*w, oB=(Math.round(17.9*cp)%w)+Math.round(57.1*cp)*w;
      for(let p=0,i=0;p<N;p++,i+=4){
        const Y=(0.299*d[i]+0.587*d[i+1]+0.114*d[i+2])/255;
        const wY=0.28+2.88*Y*(1-Y);                       // the emulsion: 1 in the mids, ~0.3 at the ends
        const n=F[p]*A*wY;
        if(colour){
          const g=F[(p+oG)%N]*A*wY, b=F[(p+oB)%N]*A*wY;
          d[i]+=n; d[i+1]+=0.45*n+0.55*g; d[i+2]+=0.45*n+0.55*b;
        } else if(ink){
          /* dark grains are flecks of the ink; light grains open to paper */
          if(n<0){ const t=Math.min(1,-n/255*1.8); d[i]+=(ink[0]-d[i])*t; d[i+1]+=(ink[1]-d[i+1])*t; d[i+2]+=(ink[2]-d[i+2])*t; }
          else { const t=n*0.6; d[i]+=t; d[i+1]+=t; d[i+2]+=t; }
        } else { d[i]+=n; d[i+1]+=n; d[i+2]+=n; }
      }
    }
    cx.putImageData(id,0,0);
  }

  /* ---- the rest of the finish stack ---- */
  /* post-press grade — brightness / contrast / saturation over the FINISHED
     print. Unlike the Adjust pass (which changes what the press *sees*) this
     pushes the ink as it landed, so a halftone or duotone can be punched or
     faded without re-screening it. Runs first in the stack, so the artifact
     passes below stay true to the paper. */
  function finishTone(cv,o){
    const b=o.finBright||0, c=o.finContrast!=null?o.finContrast:1, s=o.finSat!=null?o.finSat:1;
    if(Math.abs(b)<0.002 && Math.abs(c-1)<0.005 && Math.abs(s-1)<0.005) return;
    const w=cv.width,h=cv.height,cx=cv.getContext('2d');
    if(typeof cx.filter!=='string') return;            // no canvas filters — skip
    const t=document.createElement('canvas'); t.width=w; t.height=h;
    t.getContext('2d').drawImage(cv,0,0);
    cx.save();
    cx.clearRect(0,0,w,h);
    cx.filter='brightness('+(1+b)+') contrast('+c+') saturate('+s+')';
    cx.drawImage(t,0,0);
    cx.restore();
  }
  /* darken (edge-of-print) falloff; soft = how gradual the roll-off is */
  function vignette(cv, amount, soft){
    const w=cv.width,h=cv.height,cx=cv.getContext('2d');
    const s=soft!=null?soft:0.6;
    const r0=Math.min(w,h)*0.5*(1.15-s*0.75), r1=Math.hypot(w,h)*0.62;
    const g=cx.createRadialGradient(w/2,h/2,Math.max(1,r0), w/2,h/2,r1);
    g.addColorStop(0,'rgba(10,7,3,0)'); g.addColorStop(1,'rgba(10,7,3,'+Math.min(1,amount*0.85)+')');
    cx.save(); cx.fillStyle=g; cx.fillRect(0,0,w,h); cx.restore();
  }
  /* anisotropic tooth — one tile stretched along x (laid fibres), a finer one
     along y, both soft-light so it reads as stock, not dirt */
  function paperTexture(cv, amount){
    const w=cv.width,h=cv.height,cx=cv.getContext('2d');
    const a=Math.min(1,amount);
    cx.save(); cx.imageSmoothingEnabled=true;
    cx.globalCompositeOperation='soft-light';
    cx.globalAlpha=a*0.55; cx.drawImage(noiseTile(320,64),0,0,w,h);
    cx.globalAlpha=a*0.3;  cx.drawImage(noiseTile(72,280),0,0,w,h);
    cx.restore();
  }
  /* wet-ink swell: 'darken' taps dilate the dark ink (day) / 'lighten' the
     light ink (night), then the softest touch of blur */
  function inkBleed(cv,o){
    const w=cv.width,h=cv.height,cx=cv.getContext('2d');
    const r=Math.max(0.6,(o.inkBleed||0)*3*(w/520));
    const t=document.createElement('canvas'); t.width=w; t.height=h;
    t.getContext('2d').drawImage(cv,0,0);
    cx.save();
    cx.globalCompositeOperation = (o._dark!=null ? o._dark : o.paper==='night') ? 'lighten' : 'darken';
    for(let k=0;k<8;k++){ const a=k*Math.PI/4;
      cx.drawImage(t, Math.cos(a)*r, Math.sin(a)*r); }
    cx.restore();
    blurCanvas(cv, Math.min(1.2,(o.inkBleed||0)*0.9));
  }
  /* seeded specks + hairline scratches — the same dust every render */
  function dust(cv, amount, o){
    const w=cv.width,h=cv.height,cx=cv.getContext('2d'),k=w/520;
    const rnd=mulberry32(0xD057+(o.pull|0)*43);
    const papC=o._stock||PAPER[o.paper], inkC=o._stock? (o._dark? PAL.cream : PAL.ink) : INK[o.paper];
    const n=Math.round(amount*150), ns=Math.round(amount*9);
    cx.save();
    for(let i=0;i<n;i++){
      const x=rnd()*w, y=rnd()*h, r=(0.4+rnd()*1.3)*k;
      cx.globalAlpha=0.18+rnd()*0.5;
      cx.fillStyle= rnd()<0.7? inkC : papC;
      cx.beginPath(); cx.arc(x,y,r,0,7); cx.fill();
    }
    for(let i=0;i<ns;i++){
      const x=rnd()*w, y=rnd()*h, len=(18+rnd()*70)*k, a=rnd()*Math.PI;
      const mx=x+Math.cos(a)*len/2+(rnd()-0.5)*14*k, my=y+Math.sin(a)*len/2+(rnd()-0.5)*14*k;
      cx.globalAlpha=0.14+rnd()*0.3;
      cx.strokeStyle= rnd()<0.6? inkC : papC;
      cx.lineWidth=Math.max(0.5,(0.5+rnd()*0.5)*k);
      cx.beginPath(); cx.moveTo(x,y);
      cx.quadraticCurveTo(mx,my, x+Math.cos(a)*len, y+Math.sin(a)*len); cx.stroke();
    }
    cx.restore();
  }
  /* the whole finished print lands off-centre in its frame, exposing paper */
  function misprint(cv,o){
    const w=cv.width,h=cv.height,cx=cv.getContext('2d');
    const mag=(o.misprint||0)*(w/520); if(mag<0.5) return;
    const a=(o.misprintAngle!=null?o.misprintAngle:-35)*Math.PI/180;
    const t=document.createElement('canvas'); t.width=w; t.height=h;
    t.getContext('2d').drawImage(cv,0,0);
    cx.clearRect(0,0,w,h);
    if(!o.transparent){ cx.fillStyle=o._stock||PAPER[o.paper]; cx.fillRect(0,0,w,h); }
    cx.drawImage(t, Math.cos(a)*mag, Math.sin(a)*mag);
  }
  /* on a transparent logo the texture passes must stay ON the artwork — take
     an alpha snapshot now, clip back to it after */
  function alphaMaskGuard(cv){
    const m=document.createElement('canvas'); m.width=cv.width; m.height=cv.height;
    m.getContext('2d').drawImage(cv,0,0);
    return function(){
      const cx=cv.getContext('2d');
      cx.save(); cx.globalCompositeOperation='destination-in'; cx.drawImage(m,0,0); cx.restore();
    };
  }

  /* ============================================================
     RECOMPOSE — change WHERE the picture is, before the press
     ============================================================
     A treatment decides what the photograph becomes on paper. A move
     decides where each part of it ends up: cut into strips and slid,
     broken into pieces, dragged across the copier glass, repeated,
     reframed. It happens to the ORIGINAL (the framed photo plus the
     second exposure), inside drawCover, so every treatment prints the
     recomposed photo as one picture — a collage made before the print,
     not a print cut up after it.

       slice   strips at any angle, each slid along itself
       weave   strips taken in turn from the photo and the second exposure
       radial  rings turned about a centre, or wedges pushed in and out
       tiles   the frame cut into squares and laid back by hand
       shards  broken glass: fixed cracks, the picture moved inside each piece
       drag    the original pulled across the copier glass mid-scan
       echo    trail (the frame repeated along a line) or tunnel (nested)
       mirror  book (one half reflected) or quad (both axes)
       panels  one photo, several crops, each closer than the last

     Rules this keeps, the same as every pass here: sizes are DESIGN px on
     the 520-wide frame; every random choice comes from composeSeed (so the
     Studio's Shuffle is a new seed, and the same seed is the same collage
     in the preview and in every export); fields are sampled in design
     space. The press reads the photo several times per render (tone,
     colour, the blend-through backdrop), at the frame size and at fixed
     detection grids — each size is composed once and cached for the render.

     composeGrid { step, ox, oy } (design px) snaps strip, tile, ring and
     panel sizes to whole multiples of the poster's grid module and lines
     their edges up with its lines, so the cuts meet the type blocks
     placed on the same grid. The host computes it from the element's box.
     Gaps (a slice's gap, tile grout, shard cracks, panel gutters) print as
     paper, or as the mono drum's ink (composeGap:'ink'). */
  let COMPOSE = null;
  const COMPOSE_CACHE = new Map();
  const cmpMk=(w,h)=>{ const c=document.createElement('canvas'); c.width=w; c.height=h; return c; };
  const cmpCtx=(c)=>c.getContext('2d',{willReadFrequently:true});
  const cmpRnd=(o,salt)=>mulberry32(0xC0FFEE+((o.composeSeed|0)*7919)+salt);
  const cmpGap=(o)=> o.composeGap==='ink' ? [13,9,5,255] : [255,255,255,255];
  /* the poster grid in device px, or null */
  function cmpGrid(o,K){ const g=o.composeGrid; if(!g||!(g.step>0)) return null;
    return { step:g.step*K, ox:(g.ox||0)*K, oy:(g.oy||0)*K }; }
  const snapLen=(v,G)=> G ? Math.max(1,Math.round(v/G.step))*G.step : v;
  /* bilinear sample, mirrored at the edges so a slid strip never drags in a void */
  function cmpSampler(img){
    const w=img.width,h=img.height,d=img.data;
    const mir=(v,n)=>{ const p=2*(n-1); if(p<=0) return 0; v=v<0?-v:v; v=v%p; return v>n-1?p-v:v; };
    return function(x,y,out,o){
      x=mir(x,w); y=mir(y,h);
      const x0=x|0, y0=y|0, x1=x0<w-1?x0+1:x0, y1=y0<h-1?y0+1:y0, tx=x-x0, ty=y-y0;
      const a=(y0*w+x0)*4, b=(y0*w+x1)*4, c=(y1*w+x0)*4, e=(y1*w+x1)*4;
      for(let k=0;k<4;k++){ const top=d[a+k]+(d[b+k]-d[a+k])*tx, bot=d[c+k]+(d[e+k]-d[c+k])*tx; out[o+k]=top+(bot-top)*ty; }
    };
  }
  /* for each output pixel fn(x,y,xy) writes where to read into xy and returns
     true, or false for a gap */
  function cmpRemap(src, fn, gap){
    const w=src.width,h=src.height, S=cmpSampler(cmpCtx(src).getImageData(0,0,w,h));
    const dst=cmpMk(w,h), dx=cmpCtx(dst), out=dx.createImageData(w,h), d=out.data, xy=[0,0];
    for(let y=0,i=0;y<h;y++) for(let x=0;x<w;x++,i+=4){
      if(fn(x+0.5,y+0.5,xy)) S(xy[0]-0.5,xy[1]-0.5,d,i);
      else { d[i]=gap[0]; d[i+1]=gap[1]; d[i+2]=gap[2]; d[i+3]=gap[3]; }
    }
    dx.putImageData(out,0,0);
    return dst;
  }
  /* a piece's offset, -1..1, by index: seeded random, stairs, alternate, wave.
     A function of the index (not an array), so snapped cuts that start above
     the frame still get a value. */
  function cmpPattern(kind, i, n, o, salt){
    if(kind==='stairs'){ const t=n>1? i/(n-1) : 0; return Math.max(-1,Math.min(1,t*2-1)); }
    if(kind==='alternate') return (((i%2)+2)%2) ? 1 : -1;
    if(kind==='wave') return Math.sin((n>0? i/n : 0)*Math.PI*2);
    return mulberry32(0xC0FFEE+((o.composeSeed|0)*7919)+salt+(i+64)*374761)()*2-1;
  }

  /* SLICE. The flat path below is the move as it shipped (28.09.26), byte for
     byte; the features added 13.10.26 run in their own path and only when one
     is on:
       sliceUneven 0..1  — seeded strip widths, a hand-cut sheet (S1)
       sliceSpread px    — strips part from the frame's centre across the cut,
                           opening gaps (or overlapping, negative) (S2)
       sliceFrom/To 0..1 — only the band between two lines moves (S3)
       sliceWave px, sliceWaveLen px — curved cuts (S4) */
  function cmpSlice(src,o){
    const uneven=Math.max(0,Math.min(1,o.sliceUneven||0)), spread=o.sliceSpread||0, wave=o.sliceWave||0;
    const from=o.sliceFrom!=null?o.sliceFrom:0, to=o.sliceTo!=null?o.sliceTo:1;
    if(!uneven && !spread && !wave && from<=0 && to>=1) return cmpSliceFlat(src,o);
    const w=src.width,h=src.height,K=w/520, G=cmpGrid(o,K);
    const n=Math.max(2,(o.sliceCount|0)||12), amt=(o.sliceShift!=null?o.sliceShift:40)*K, gap=(o.sliceGap||0)*K;
    const deg=o.sliceAngle||0, a=deg*Math.PI/180, ca=Math.cos(a), sa=Math.sin(a);
    const ext=Math.abs(sa)*w+Math.abs(ca)*h, sw=snapLen(ext/n,G), cnt=Math.max(2,Math.round(ext/sw));
    const along = G && Math.abs(deg)<0.5 ? 'y' : G && Math.abs(Math.abs(deg)-90)<0.5 ? 'x' : null;
    const pat=o.slicePattern||'random', cx=w/2, cy=h/2;
    const sp=spread*K, wv=wave*K, wl=Math.max(20,o.sliceWaveLen!=null?o.sliceWaveLen:120)*K, ph=cmpRnd(o,61)()*Math.PI*2;
    /* strip edges along t (strip 0 starts at t=0, as in the flat path), wide
       enough to cover the frame however far the spread and the wave reach */
    const tLo = along==='y' ? -G.oy : along==='x' ? -G.ox : 0, tSpan = along==='y' ? h : along==='x' ? w : ext;
    const reach = Math.abs(sp)*(cnt+4) + Math.abs(wv) + 2*sw;
    const width = (i)=>{ let wi=sw*(1+uneven*0.85*cmpPattern('random',i,cnt,o,71)); if(G) wi=Math.max(1,Math.round(wi/G.step))*G.step; return Math.max(1,wi); };
    const B=[], I=[];
    let t=0, i=0; while(t>tLo-reach){ i--; t-=width(i); }
    while(t<tLo+tSpan+reach){ B.push(t); I.push(i); t+=width(i); i++; }
    B.push(t);
    const m=I.length;
    /* the spread fans the strips out from whichever one holds the frame's centre */
    const tc=tLo+tSpan/2; let c=0; while(c<m-1 && B[c+1]<=tc) c++;
    const S=new Float64Array(m); for(let k=0;k<m;k++) S[k]=B[k]+(k-c)*sp;
    return cmpRemap(src,(x,y,xy)=>{
      const dx=x-cx, dy=y-cy, u=ca*dx+sa*dy, v=-sa*dx+ca*dy;
      const tb=(v+ext/2)/ext;
      if(tb<from || tb>to){ xy[0]=x; xy[1]=y; return true; }
      let tt = along==='y' ? (y-G.oy) : along==='x' ? (x-G.ox) : (v+ext/2);
      if(wv) tt+=wv*Math.sin(u/wl*Math.PI*2+ph);
      let lo=0, hi=m-1; if(tt<S[0]) return false;
      while(lo<hi){ const mid=(lo+hi+1)>>1; if(S[mid]<=tt) lo=mid; else hi=mid-1; }
      const k=lo, wk=B[k+1]-B[k], f=tt-S[k];
      if(f>=wk) return false;                                   // between parted strips
      if(gap>0 && (f<gap/2 || wk-f<gap/2)) return false;
      const u2=u-cmpPattern(pat,I[k],cnt,o,11)*amt, v2=v-(k-c)*sp;
      xy[0]=ca*u2-sa*v2+cx; xy[1]=sa*u2+ca*v2+cy; return true;
    }, cmpGap(o));
  }
  function cmpSliceFlat(src,o){
    const w=src.width,h=src.height,K=w/520, G=cmpGrid(o,K);
    const n=Math.max(2,(o.sliceCount|0)||12), amt=(o.sliceShift!=null?o.sliceShift:40)*K, gap=(o.sliceGap||0)*K;
    const deg=o.sliceAngle||0, a=deg*Math.PI/180, ca=Math.cos(a), sa=Math.sin(a);
    const ext=Math.abs(sa)*w+Math.abs(ca)*h, sw=snapLen(ext/n,G), cnt=Math.max(2,Math.round(ext/sw));
    /* snapped horizontal / vertical strips take the grid's phase too */
    const along = G && Math.abs(deg)<0.5 ? 'y' : G && Math.abs(Math.abs(deg)-90)<0.5 ? 'x' : null;
    const pat=o.slicePattern||'random', cx=w/2, cy=h/2;
    return cmpRemap(src,(x,y,xy)=>{
      const dx=x-cx, dy=y-cy, u=ca*dx+sa*dy, v=-sa*dx+ca*dy;
      const t = along==='y' ? (y-G.oy) : along==='x' ? (x-G.ox) : (v+ext/2);
      const i=Math.floor(t/sw), f=t-i*sw;
      if(gap>0 && (f<gap/2 || sw-f<gap/2)) return false;
      const u2=u-cmpPattern(pat,i,cnt,o,11)*amt;
      xy[0]=ca*u2-sa*v+cx; xy[1]=sa*u2+ca*v+cy; return true;
    }, cmpGap(o));
  }
  /* A = the photo, B = the second exposure (or the photo's mirror image) */
  function cmpWeave(A,o,B){
    const w=A.width,h=A.height,K=w/520, G=cmpGrid(o,K);
    if(!B){ B=cmpMk(w,h); const bx=B.getContext('2d'); bx.translate(w,0); bx.scale(-1,1); bx.drawImage(A,0,0); }
    const n=Math.max(2,(o.weaveCount|0)||12), ratio=o.weaveRatio!=null?o.weaveRatio:0.5;
    const deg=o.weaveAngle!=null?o.weaveAngle:90, a=deg*Math.PI/180, ca=Math.cos(a), sa=Math.sin(a);
    const ext=Math.abs(sa)*w+Math.abs(ca)*h;
    const pw = G ? Math.max(2,2*Math.round(ext/n/(2*G.step)))*G.step : ext/n;   // a pair = an even number of modules
    const along = G && Math.abs(deg)<0.5 ? 'y' : G && Math.abs(Math.abs(deg)-90)<0.5 ? 'x' : null;
    const Ad=cmpCtx(A).getImageData(0,0,w,h).data, Bd=cmpCtx(B).getImageData(0,0,w,h).data;
    const dst=cmpMk(w,h), dx=cmpCtx(dst), out=dx.createImageData(w,h), d=out.data;
    for(let y=0,i=0;y<h;y++) for(let x=0;x<w;x++,i+=4){
      const t = along==='y' ? (y+0.5-G.oy) : along==='x' ? (x+0.5-G.ox) : (-sa*(x+0.5-w/2)+ca*(y+0.5-h/2)+ext/2);
      const q=t/pw-Math.floor(t/pw), S= q<ratio ? Ad : Bd;
      d[i]=S[i]; d[i+1]=S[i+1]; d[i+2]=S[i+2]; d[i+3]=S[i+3];
    }
    dx.putImageData(out,0,0);
    return dst;
  }
  function cmpRadial(src,o){
    const w=src.width,h=src.height,K=w/520, G=cmpGrid(o,K);
    const cx=w*(0.5+(o.radX||0)), cy=h*(0.5+(o.radY||0)), gap=(o.radGap||0)*K, pat=o.radPattern||'random';
    if(o.radMode==='wedges'){
      const m=Math.max(3,(o.wedgeCount|0)||14), amt=(o.wedgePush!=null?o.wedgePush:28)*K, seg=2*Math.PI/m;
      return cmpRemap(src,(x,y,xy)=>{
        const dx=x-cx, dy=y-cy, r=Math.sqrt(dx*dx+dy*dy);
        const th=Math.atan2(dy,dx)+Math.PI, i=Math.min(m-1,Math.floor(th/seg));
        if(gap>0){ const f=(th-i*seg)*r; if(f<gap/2 || (seg*r-f)<gap/2) return false; }
        const r2=r-cmpPattern(pat,i,m,o,23)*amt; if(r2<0) return false;
        const k=r2/(r||1); xy[0]=cx+dx*k; xy[1]=cy+dy*k; return true;
      }, cmpGap(o));
    }
    const rw=Math.max(4,snapLen((o.ringWidth||32)*K,G)), turn=(o.radTurn!=null?o.radTurn:26)*Math.PI/180;
    const n=Math.ceil(Math.hypot(Math.max(cx,w-cx),Math.max(cy,h-cy))/rw)+1;
    return cmpRemap(src,(x,y,xy)=>{
      const dx=x-cx, dy=y-cy, r=Math.sqrt(dx*dx+dy*dy), i=Math.floor(r/rw);
      if(gap>0){ const f=r-i*rw; if(f<gap/2 || rw-f<gap/2) return false; }
      const t=-cmpPattern(pat,i,n,o,31)*turn, c=Math.cos(t), s=Math.sin(t);
      xy[0]=cx+dx*c-dy*s; xy[1]=cy+dx*s+dy*c; return true;
    }, cmpGap(o));
  }
  function cmpTiles(src,o){
    const w=src.width,h=src.height,K=w/520, G=cmpGrid(o,K);
    const c=Math.max(8,snapLen((o.tileSize||72)*K,G)), move=(o.tileMove!=null?o.tileMove:6)*K, turn=o.tileTurn!=null?o.tileTurn:5;
    const grout=(o.tileGrout!=null?o.tileGrout:4)*K, shuffle=o.tileShuffle||0, rnd=cmpRnd(o,41);
    /* on the grid, the tiles start on a grid line; otherwise at the frame corner */
    const x0 = G ? G.ox-Math.ceil(G.ox/c)*c : 0, y0 = G ? G.oy-Math.ceil(G.oy/c)*c : 0;
    const cols=Math.ceil((w-x0)/c), rows=Math.ceil((h-y0)/c);
    const cells=[]; for(let j=0;j<rows;j++) for(let i=0;i<cols;i++) cells.push([i,j]);
    const from=cells.map(q=>q.slice());
    for(let k=0;k<cells.length;k++){ if(rnd()<shuffle){ const m=(rnd()*cells.length)|0; const t=from[k]; from[k]=from[m]; from[m]=t; } }
    const order=cells.map((_,k)=>k); for(let k=order.length-1;k>0;k--){ const m=(rnd()*(k+1))|0; const t=order[k]; order[k]=order[m]; order[m]=t; }
    const dst=cmpMk(w,h), x=dst.getContext('2d'), g=cmpGap(o);
    x.fillStyle='rgb('+g[0]+','+g[1]+','+g[2]+')'; x.fillRect(0,0,w,h);
    const s=Math.max(1,c-grout);
    for(const k of order){
      const i=cells[k][0], j=cells[k][1], si=from[k][0], sj=from[k][1];
      x.save();
      x.translate(x0+i*c+c/2+(rnd()*2-1)*move, y0+j*c+c/2+(rnd()*2-1)*move);
      x.rotate((rnd()*2-1)*turn*Math.PI/180);
      x.drawImage(src, x0+si*c+grout/2, y0+sj*c+grout/2, s, s, -s/2, -s/2, s, s);
      x.restore();
    }
    return dst;
  }
  function cmpShards(src,o){
    const w=src.width,h=src.height,K=w/520;
    const n=Math.max(4,(o.shardCount|0)||42), push=(o.shardPush!=null?o.shardPush:14)*K, turn=(o.shardTurn!=null?o.shardTurn:3)*Math.PI/180;
    const crack=(o.shardCrack!=null?o.shardCrack:1.6)*K;
    const ix=w*(0.5+(o.shardX||0)), iy=h*(0.5+(o.shardY||0)), rnd=cmpRnd(o,53);
    const S=[];
    for(let k=0;k<n;k++){
      let px,py;
      if(k<n*0.6){ const a=rnd()*Math.PI*2, r=Math.pow(rnd(),1.6)*Math.max(w,h)*0.55; px=ix+Math.cos(a)*r; py=iy+Math.sin(a)*r; }
      else { px=rnd()*w; py=rnd()*h; }
      const dx=px-ix, dy=py-iy, dd=Math.hypot(dx,dy)||1, p=push*(0.35+0.65*rnd())*Math.min(1,dd/(0.15*w)+0.25);
      const t=(rnd()*2-1)*turn;
      S.push({ x:px, y:py, ox:dx/dd*p+(rnd()*2-1)*push*0.3, oy:dy/dd*p+(rnd()*2-1)*push*0.3, c:Math.cos(-t), s:Math.sin(-t) });
    }
    /* 13.10.26 — off by default, and drawn from their OWN dice so the pieces
       above land exactly where they always did:
         shardMissing 0..1  — that share of pieces gone, the gap showing (H1)
         shardFall px       — pieces slide down, further toward the bottom (H2)
         shardZoom 0..0.4   — each piece magnifies, like thick glass (H4)
         shardCrackInk key  — the cracks print as a line in that ink, laid
                              over the print after the press (H3; the mask
                              rides on the result as _inkMask, see composeInk) */
    const missing=Math.max(0,Math.min(1,o.shardMissing||0)), fall=(o.shardFall||0)*K, zoom=Math.max(0,o.shardZoom||0);
    const inkCracks = !!(o.shardCrackInk && PAL[o.shardCrackInk]) && crack>0;
    if(missing || fall || zoom || inkCracks){
      const r2=cmpRnd(o,59);
      for(let k=0;k<n;k++){
        const s=S[k], a1=r2(), a2=r2(), a3=r2();
        s.gone = a1<missing;
        s.oy += fall*(0.25+0.75*Math.max(0,Math.min(1,s.y/h)))*(0.6+0.4*a2);
        s.z = 1+zoom*(0.5+0.5*a3);
      }
      const mask = inkCracks ? new Uint8Array(w*h) : null;
      const out = cmpRemap(src,(x,y,xy)=>{
        let b=0,d1=1e18,d2=1e18;
        for(let k=0;k<n;k++){ const s=S[k], ex=x-s.x, ey=y-s.y, d=ex*ex+ey*ey; if(d<d1){ d2=d1; d1=d; b=k; } else if(d<d2) d2=d; }
        if(crack>0 && Math.sqrt(d2)-Math.sqrt(d1)<crack){ if(mask) mask[(y|0)*w+(x|0)]=1; return false; }
        const s=S[b]; if(s.gone) return false;
        const rx=(x-s.x-s.ox)/s.z, ry=(y-s.y-s.oy)/s.z;
        xy[0]=s.x+rx*s.c-ry*s.s; xy[1]=s.y+rx*s.s+ry*s.c; return true;
      }, cmpGap(o));
      if(mask){ const fm=new Float32Array(w*h); for(let p=0;p<fm.length;p++) fm[p]=mask[p]; out._inkMask=fm; }
      return out;
    }
    return cmpRemap(src,(x,y,xy)=>{
      let b=0,d1=1e18,d2=1e18;
      for(let k=0;k<n;k++){ const s=S[k], ex=x-s.x, ey=y-s.y, d=ex*ex+ey*ey; if(d<d1){ d2=d1; d1=d; b=k; } else if(d<d2) d2=d; }
      if(crack>0 && Math.sqrt(d2)-Math.sqrt(d1)<crack) return false;
      const s=S[b], rx=x-s.x-s.ox, ry=y-s.y-s.oy;
      xy[0]=s.x+rx*s.c-ry*s.s; xy[1]=s.y+rx*s.s+ry*s.c; return true;
    }, cmpGap(o));
  }
  /* the scanner drag: from the drag line on, each row reads further back up
     the original (slow drag = streaks, fast = a stretched copy), the hand
     wobbles, and the exposure thins toward the end of the pull */
  /* DRAG, 13.10.26 additions (the flat path below is the move as shipped):
       dragTilt deg     — tilts the direction off its chip, so any angle (D1)
       dragStutter 0..1 — the head stops and restarts: held rows, hard bands (D2)
       dragSlip 0..1    — red, green and blue drag at different speeds (D3)
       dragEnd 0..1     — the drag stops at a second line; beyond it the photo
                          is untouched (D4)
     Positions are fractions of the photo's extent ALONG the drag, so the
     start and end lines sit where the canvas draws them at any tilt. */
  function cmpDrag(src,o){
    const tilt=o.dragTilt||0, stutter=Math.max(0,Math.min(1,o.dragStutter||0)), slip=Math.max(0,Math.min(1,o.dragSlip||0));
    const pos=o.dragPos!=null?o.dragPos:0.6, end=o.dragEnd!=null?o.dragEnd:1;
    if(!tilt && !stutter && !slip && end>=1) return cmpDragFlat(src,o);
    const w=src.width,h=src.height, dir=o.dragDir||'down';
    const rot0 = dir==='down'?0 : dir==='up'?180 : dir==='right'?90 : -90;
    const r=(rot0+tilt)*Math.PI/180, cr=Math.abs(Math.cos(r)), sr=Math.abs(Math.sin(r));
    const W=Math.max(1,Math.round(cr*w+sr*h)), Hh=Math.max(1,Math.round(sr*w+cr*h)), K=((rot0%180===0)?w:h)/520;
    /* the photo turned so the drag runs down the sheet. At a tilt the turned
       photo leaves empty corners, so a blown-up copy sits under it — a row
       dragged across a corner then carries picture, never a hole. */
    const a=cmpMk(W,Hh), ax=a.getContext('2d');
    ax.translate(W/2,Hh/2); ax.rotate(r);
    if(tilt){ const g=(W+Hh)/Math.min(w,h); ax.drawImage(src,-w*g/2,-h*g/2,w*g,h*g); }
    ax.drawImage(src,-w/2,-h/2);
    ax.setTransform(1,0,0,1,0,0);
    const y0=Math.round(Hh*Math.max(0,Math.min(1,pos))), y1=Math.max(y0+1,Math.round(Hh*Math.max(pos+0.02,Math.min(1,end))));
    const speed=o.dragSpeed!=null?o.dragSpeed:0.22, wob=(o.dragWobble!=null?o.dragWobble:0.4)*7*K;
    const seed=(o.composeSeed|0)*131;
    const nz=valueNoise(40, Math.ceil(Hh/K)+40, 30, 0xD2A6+seed), nz2=valueNoise(40, Math.ceil(Hh/K)+40, 55, 0x7A11+seed);
    /* the stutter: runs and holds of 6–40 design px; a hold stops the read
       head, a restart jolts the sheet sideways */
    const hold=new Uint8Array(Hh), jolt=new Float32Array(Hh);
    if(stutter){
      const rs=cmpRnd(o,67); let y=y0, j=0;
      while(y<y1){
        const len=Math.max(1,Math.round((6+rs()*34)*K)), held=rs()<stutter*0.7; j=(rs()*2-1)*wob*2.5*stutter;
        for(let q=y;q<Math.min(y1,y+len);q++){ hold[q]=held?1:0; jolt[q]=j; }
        y+=len;
      }
    }
    const pass=(mul)=>{
      const b=cmpMk(W,Hh), bx=b.getContext('2d'); bx.drawImage(a,0,0);
      let sy=y0;
      for(let y=y0;y<y1;y++){
        const dy=y/K;
        if(!hold[y]){ sy+=speed*mul*(0.15+1.1*nz2(3,dy)); if(sy>Hh-1) sy=Hh-1; }
        bx.drawImage(a, 0, Math.floor(sy), W, 1, (nz(5,dy)-0.5)*2*wob+jolt[y], y, W, 1);
      }
      return b;
    };
    let b;
    if(slip){
      /* each channel its own pass at its own speed, rejoined */
      const P=[pass(1-0.6*slip), pass(1), pass(1+0.6*slip)].map(c=>cmpCtx(c).getImageData(0,0,W,Hh).data);
      b=cmpMk(W,Hh); const bx=cmpCtx(b), im=bx.createImageData(W,Hh), d=im.data;
      for(let i=0;i<d.length;i+=4){ d[i]=P[0][i]; d[i+1]=P[1][i+1]; d[i+2]=P[2][i+2]; d[i+3]=Math.max(P[0][i+3],P[1][i+3],P[2][i+3]); }
      bx.putImageData(im,0,0);
    } else b=pass(1);
    const bx=b.getContext('2d');
    const fade=o.dragFade!=null?o.dragFade:0.35;
    if(fade>0){
      const g=bx.createLinearGradient(0,y0,0,y1); g.addColorStop(0,'rgba(255,255,255,0)'); g.addColorStop(1,'#ffffff');
      bx.globalAlpha=Math.min(1,fade); bx.fillStyle=g; bx.fillRect(0,y0,W,y1-y0); bx.globalAlpha=1;
    }
    const dst=cmpMk(w,h), dx=dst.getContext('2d');
    dx.translate(w/2,h/2); dx.rotate(-r); dx.drawImage(b,-W/2,-Hh/2);
    return dst;
  }
  function cmpDragFlat(src,o){
    const w=src.width,h=src.height, dir=o.dragDir||'down';
    const rot = dir==='down'?0 : dir==='up'?180 : dir==='right'?90 : -90;
    const W=(rot%180===0)?w:h, Hh=(rot%180===0)?h:w, K=W/520;
    const a=cmpMk(W,Hh), ax=a.getContext('2d');
    ax.translate(W/2,Hh/2); ax.rotate(rot*Math.PI/180); ax.drawImage(src,-w/2,-h/2);
    const b=cmpMk(W,Hh), bx=b.getContext('2d'); bx.drawImage(a,0,0);
    const y0=Math.round(Hh*(o.dragPos!=null?o.dragPos:0.6));
    const speed=o.dragSpeed!=null?o.dragSpeed:0.22, wob=(o.dragWobble!=null?o.dragWobble:0.4)*7*K;
    const seed=(o.composeSeed|0)*131;
    const nz=valueNoise(40, Math.ceil(Hh/K)+40, 30, 0xD2A6+seed), nz2=valueNoise(40, Math.ceil(Hh/K)+40, 55, 0x7A11+seed);
    let sy=y0;
    for(let y=y0;y<Hh;y++){
      const dy=y/K;
      sy+=speed*(0.15+1.1*nz2(3,dy)); if(sy>Hh-1) sy=Hh-1;
      bx.drawImage(a, 0, Math.floor(sy), W, 1, (nz(5,dy)-0.5)*2*wob, y, W, 1);
    }
    const fade=o.dragFade!=null?o.dragFade:0.35;
    if(fade>0 && y0<Hh){
      const g=bx.createLinearGradient(0,y0,0,Hh); g.addColorStop(0,'rgba(255,255,255,0)'); g.addColorStop(1,'#ffffff');
      bx.globalAlpha=Math.min(1,fade); bx.fillStyle=g; bx.fillRect(0,y0,W,Hh-y0); bx.globalAlpha=1;
    }
    const dst=cmpMk(w,h), dx=dst.getContext('2d');
    dx.translate(w/2,h/2); dx.rotate(-rot*Math.PI/180); dx.drawImage(b,-W/2,-Hh/2);
    return dst;
  }
  /* a tunnel frame's outline, bw×bh about the origin: the photo's own
     rectangle, an oval, an arch (a semicircle on a rectangle) or a diamond */
  function echoShapePath(x,shape,bw,bh){
    x.beginPath();
    if(shape==='circle') x.ellipse(0,0,bw/2,bh/2,0,0,Math.PI*2);
    else if(shape==='diamond'){ x.moveTo(0,-bh/2); x.lineTo(bw/2,0); x.lineTo(0,bh/2); x.lineTo(-bw/2,0); x.closePath(); }
    else if(shape==='arch'){ const r=Math.min(bw/2,bh/2); x.moveTo(-bw/2,bh/2); x.lineTo(-bw/2,-bh/2+r); x.ellipse(0,-bh/2+r,bw/2,r,0,Math.PI,0); x.lineTo(bw/2,bh/2); x.closePath(); }
    else x.rect(-bw/2,-bh/2,bw,bh);
  }
  function cmpEcho(src,o){
    const w=src.width,h=src.height,K=w/520;
    const n=Math.max(2,(o.echoCount|0)||4), a=(o.echoAngle||0)*Math.PI/180, step=(o.echoStep!=null?o.echoStep:36)*K;
    const dst=cmpMk(w,h), x=dst.getContext('2d');
    x.drawImage(src,0,0);
    /* 13.10.26 additions, each off by default (the original draws below stay
       byte for byte): echoGrow — each trail copy scaled by (1+grow)^k (E1);
       echoTurn — each trail copy turned k×turn degrees (E2); echoSpin — each
       tunnel step turned k×spin degrees (E3); echoShape — the tunnel's
       frames as an oval, an arch or a diamond instead of the photo's
       rectangle (E4). */
    const grow=o.echoGrow||0, turn=(o.echoTurn||0)*Math.PI/180, spin=(o.echoSpin||0)*Math.PI/180, shape=o.echoShape||'rect';
    if(o.echoMode==='tunnel' && (spin || shape!=='rect')){
      const sStep=o.echoScale!=null?o.echoScale:0.76, border=(o.echoBorder!=null?o.echoBorder:5)*K;
      const cx=w*(0.5+(o.echoX||0)), cy=h*(0.5+(o.echoY||0)), g=cmpGap(o);
      x.fillStyle='rgb('+g[0]+','+g[1]+','+g[2]+')';
      for(let k=1;k<n;k++){
        const s=Math.pow(sStep,k), bw=w*s, bh=h*s, mx=cx-cx*s+bw/2, my=cy-cy*s+bh/2;
        x.save(); x.translate(mx,my); if(spin) x.rotate(spin*k);
        echoShapePath(x,shape,bw+border*2,bh+border*2); x.fill();
        echoShapePath(x,shape,bw,bh); x.clip();
        x.drawImage(src,-bw/2,-bh/2,bw,bh);
        x.restore();
      }
      return dst;
    }
    if(o.echoMode!=='tunnel' && (grow || turn)){
      x.globalCompositeOperation = o.echoBlend==='darken' ? 'darken' : 'lighten';
      const fade=o.echoFade!=null?o.echoFade:0.78;
      for(let k=n-1;k>=1;k--){
        x.globalAlpha=Math.pow(fade,k);
        const s=Math.max(0.05,Math.pow(1+grow,k));
        x.save(); x.translate(w/2-Math.cos(a)*step*k, h/2-Math.sin(a)*step*k); x.rotate(turn*k); x.scale(s,s);
        x.drawImage(src,-w/2,-h/2); x.restore();
      }
      x.globalAlpha=1; x.globalCompositeOperation='source-over';
      return dst;
    }
    if(o.echoMode==='tunnel'){
      const sStep=o.echoScale!=null?o.echoScale:0.76, border=(o.echoBorder!=null?o.echoBorder:5)*K;
      const cx=w*(0.5+(o.echoX||0)), cy=h*(0.5+(o.echoY||0)), g=cmpGap(o);
      x.fillStyle='rgb('+g[0]+','+g[1]+','+g[2]+')';
      for(let k=1;k<n;k++){
        const s=Math.pow(sStep,k), fx=cx-cx*s, fy=cy-cy*s;
        x.fillRect(fx-border,fy-border,w*s+border*2,h*s+border*2);
        x.drawImage(src,fx,fy,w*s,h*s);
      }
      return dst;
    }
    x.globalCompositeOperation = o.echoBlend==='darken' ? 'darken' : 'lighten';
    const fade=o.echoFade!=null?o.echoFade:0.78;
    for(let k=n-1;k>=1;k--){ x.globalAlpha=Math.pow(fade,k); x.drawImage(src,-Math.cos(a)*step*k,-Math.sin(a)*step*k); }
    x.globalAlpha=1; x.globalCompositeOperation='source-over';
    return dst;
  }
  function cmpMirror(src,o){
    const w=src.width,h=src.height,K=w/520, G=cmpGrid(o,K);
    let cx=w*(0.5+(o.mirrorX||0)), cy=h*(0.5+(o.mirrorY||0));
    if(G){ cx=G.ox+Math.round((cx-G.ox)/G.step)*G.step; cy=G.oy+Math.round((cy-G.oy)/G.step)*G.step; }
    const flip=!!o.mirrorFlip, quad=o.mirrorMode==='quad';
    return cmpRemap(src,(x,y,xy)=>{
      let X=x, Y=y;
      if(flip ? X<cx : X>cx) X=2*cx-X;
      if(quad && (flip ? Y<cy : Y>cy)) Y=2*cy-Y;
      xy[0]=X; xy[1]=Y; return true;
    }, cmpGap(o));
  }
  function cmpPanels(src,o){
    const w=src.width,h=src.height,K=w/520, G=cmpGrid(o,K);
    const n=Math.max(2,(o.panelCount|0)||3), across=(o.panelDir||'across')==='across';
    const z=o.panelZoom!=null?o.panelZoom:1.8, gut=(o.panelGutter!=null?o.panelGutter:6)*K;
    const fx=w*(0.5+(o.panelX||0)), fy=h*(0.5+(o.panelY||0)), len=across?w:h;
    /* panel edges: an even split, or the grid lines nearest to it */
    const edges=[0]; for(let p=1;p<n;p++){ let b=p*len/n; if(G){ const off=across?G.ox:G.oy; b=off+Math.round((b-off)/G.step)*G.step; } edges.push(Math.max(edges[p-1]+1,Math.min(len-1,b))); } edges.push(len);
    return cmpRemap(src,(x,y,xy)=>{
      const along=across?x:y; let p=0; while(p<n-1 && along>=edges[p+1]) p++;
      if(gut>0 && ((p>0 && along-edges[p]<gut/2) || (p<n-1 && edges[p+1]-along<gut/2))) return false;
      const mid=(edges[p]+edges[p+1])/2, pcx=across?mid:w/2, pcy=across?h/2:mid, s=Math.pow(z,p);
      xy[0]=fx+(x-pcx)/s; xy[1]=fy+(y-pcy)/s; return true;
    }, cmpGap(o));
  }
  const COMPOSE_MOVES = { slice:cmpSlice, weave:cmpWeave, radial:cmpRadial, tiles:cmpTiles, shards:cmpShards,
                          drag:cmpDrag, echo:cmpEcho, mirror:cmpMirror, panels:cmpPanels };
  /* the framed photo at w×h, recomposed — once per size per render */
  function composedCover(w,h,fit){
    const key=w+'x'+h+'|'+(fit||'');
    const hit=COMPOSE_CACHE.get(key); if(hit) return hit;
    const o=COMPOSE, base=cmpMk(w,h);
    let out;
    if(o.compose==='weave'){
      /* weave replaces the second exposure's blend: the two photos alternate */
      drawOne(base.getContext('2d'),w,h,fit,SRC,TF);
      let B=null; if(SRC2){ B=cmpMk(w,h); drawOne(B.getContext('2d'),w,h,fit,SRC2,TF2); }
      out=cmpWeave(base,o,B);
    } else {
      drawCoverRaw(base.getContext('2d'),w,h,fit);
      out=COMPOSE_MOVES[o.compose](base,o);
    }
    /* where and how much (13.10.26): composeRegion keeps the move to a disc,
       a band or a sweep of the frame (X1, the How-the-ink-sits region
       grammar); composeMix lays the moved photo back over the original at
       that strength (X2). Both off = the move as it was. */
    const mix=o.composeMix!=null?Math.max(0,Math.min(1,o.composeMix)):1, reg=o.composeRegion||'none';
    if(mix<1 || reg!=='none') out=cmpBlendBack(base,out,mix,
      reg!=='none' ? regionWeights(w,h,reg,o.cmpRegX,o.cmpRegY,o.cmpRegSize,o.cmpRegSoft,o.cmpRegAngle,o.cmpRegInvert) : null);
    COMPOSE_CACHE.set(key,out);
    return out;
  }
  /* the moved photo laid back over the original, per pixel at mix × region */
  function cmpBlendBack(base,moved,mix,rw){
    const w=base.width,h=base.height;
    const A=cmpCtx(base).getImageData(0,0,w,h).data, M=cmpCtx(moved).getImageData(0,0,w,h).data;
    const dst=cmpMk(w,h), dx=cmpCtx(dst), out=dx.createImageData(w,h), d=out.data;
    const im=moved._inkMask, fm=im ? new Float32Array(w*h) : null;
    for(let p=0,i=0;p<w*h;p++,i+=4){
      const t=mix*(rw?rw[p]:1), u=1-t;
      d[i]=M[i]*t+A[i]*u; d[i+1]=M[i+1]*t+A[i+1]*u; d[i+2]=M[i+2]*t+A[i+2]*u; d[i+3]=M[i+3]*t+A[i+3]*u;
      if(fm) fm[p]=im[p]*t;
    }
    dx.putImageData(out,0,0);
    if(fm) dst._inkMask=fm;
    return dst;
  }
  /* a move's own ink (Shards' crack ink): its mask, at this canvas's size,
     printed over the finished print like the line plate */
  function composeInk(cv,o){
    const key=COMPOSE && COMPOSE.shardCrackInk; if(!key || !PAL[key] || COMPOSE.compose!=='shards' || !SRC) return;
    const w=cv.width,h=cv.height, m=composedCover(w,h)._inkMask; if(!m) return;
    const c=inkRGB(key), cx=cv.getContext('2d',{willReadFrequently:true}), im=cx.getImageData(0,0,w,h), d=im.data;
    for(let p=0,i=0;p<m.length;p++,i+=4){ const a=m[p]; if(!a) continue;
      d[i]+= (c[0]-d[i])*a; d[i+1]+= (c[1]-d[i+1])*a; d[i+2]+= (c[2]-d[i+2])*a; }
    cx.putImageData(im,0,0);
  }

  const RENDER_DEFAULTS = {
    treatStrength:1, treatWhere:'all', treatBlend:'normal',
    /* backfilled from the app's Darkroom, 08.09.26 */
    inkDensity:1, splitTone:false,
    treatRegion:'none', regionX:0, regionY:0, regionSize:0.6, regionSoft:0.5, regionAngle:0, regionInvert:false,
    /* comp over the original — the photo showing through gets its own grade */
    compOrig:false, underBright:0, underContrast:1, underSat:1, underHue:0, underTemp:0,
    ink:'pink', paper:'night', contrast:1.18, brightness:0, dot:9, bands:4, threshold:0.52,
    softness:0.12, angle:null, balance:0.5, shadowTint:0.18, invert:false, spread:1.25,
    shape:'circle', split:0.16, offset:null, blurUnder:0, blurOver:0, grain:0, grainSize:2,
    inkMode:'single', gradMode:'tone', gradAngle:90, gradA:null, gradB:null, screenOffset:30,
    field:'paper', fieldInk:null, fieldStrength:0.12, dotGain:1, jitter:0, pucker:0.35,
    spotLo:0.35, spotHi:0.65, spotSoft:0.08, spotInvert:false, spotBase:'duotone', transparent:false, fit:'cover', paperFill:null,
    /* deepened treatments */
    saturation:1, hue:0, temperature:0, toneSmooth:0,
    midInk:null, hiTint:0, hiInk:null,
    ink3:null, ghost:0, glyphChar:'R',
    bandInks:null, bandJitter:0,
    cutEdge:0, cutEdgeInk:null, cutSlip:0, cutSlipAngle:45,
    fieldTexture:0,
    spotMode:'tone', spotHue:340, spotHueRange:45, spot2:false, spot2Lo:0.7, spot2Hi:0.9, spot2Ink:null,
    /* new treatments */
    ditherMode:'bayer', ditherScale:3, ditherAngle:0,
    hatchSpacing:9, hatchWeight:1, hatchCross:false, hatchWobble:0.15,
    toner:0.55, copyNoise:0.35, streaks:0.25, generations:2,
    /* xerography (retrofit 22.09.26) */
    copyEdge:0.45, copyHollow:0.35, copySatellites:0.3, copyDrum:0.06, copyDrumPeriod:150,
    /* off-register + overprint: plates from a real separation */
    sep:false,
    /* option D: how much of the photograph's shadows the black plate carries on a night poster */
    nightPlate:1,
    contourWeight:2, contourFill:'tint', contourSmooth:2.2, contourTint:0.19,
    contourLine:'auto', contourInk:null, contourSlip:0, contourSlipAngle:45,
    contourEcho:0, contourEchoAngle:45, contourEchoInk:null,
    edgeDetail:0.3, edgeThick:2, edgeBackdrop:'paper', edgeSmooth:1.6, edgeClean:0,
    edgeInk:null, edgeWash:null, edgeEcho:0, edgeEchoAngle:45, edgeEchoInk:null,
    edgeSlip:0, edgeSlipAngle:45,
    cellSize:16, mosaicDepth:4, mosaicGap:0.08,
    mosaicShape:'square', mosaicBond:'grid', mosaicJitter:0, mosaicGrout:'paper',
    /* threshold (16, 24.11.26) */
    gtLevel:0.5, gtGrain:0.5, gtSize:1, gtClump:0.3,
    /* typed blur, both stages */
    blurUnderType:'gauss', blurUnderAngle:0, blurUnderX:0, blurUnderY:0, blurUnderPos:0.5, blurUnderWidth:0.3,
    blurOverType:'gauss', blurOverAngle:0, blurOverX:0, blurOverY:0, blurOverPos:0.5, blurOverWidth:0.3,
    /* finish stack */
    grainInk:null, grainBlend:'soft', grainClump:0.35,
    finBright:0, finContrast:1, finSat:1,
    vignette:0, vignetteSoft:0.6, paperTex:0, inkBleed:0, dust:0, misprint:0, misprintAngle:-35,
    /* second exposure */
    mix2:0, mix2Mode:'screen',
    /* the separation (15) — see sepOpts for the core names; null = the
       core's own default (riso-press.js DEFAULTS), which the paper decides
       for the inks, the stock, the GCR and the ink limit */
    inks:null, stock:null, opaque:null, invertSource:false,
    screen:'fm', sepShape:'chain', pitch:9, grainPitch:0.5, levels:0,
    sepGCR:null, sepBoost:1.15, tac:null,
    gain:0.8, linear:true, solidity:0.97, ceiling:0.98, floor:0.10, floodCap:0,
    drift:0, driftSeed:7, skew:0, stretch:0, duo:true,
    drumBand:0, bandPeriod:90, drumStreak:0, starve:0, wet:0.25,
    pull:0, pressRun:true, pressOff:false,
    fountainTo:null, fountainPlate:1, fountainAngle:0, fountainSoft:1,
    screens:null, pitches:null, proofPlate:null, proofGrey:false,
    /* linework — 'none' skips the plate, so every older photo reads as it did */
    lines:'none', lineDetail:0.3, lineClean:20, lineBands:5, lineSmooth:null, lineWeight:2, lineInk:null, lineFade:0,
    /* recompose — 'none' skips the stage entirely, so a photo without a move
       reads exactly as it always has */
    compose:'none', composeSeed:1, composeGap:'paper', composeGrid:null,
    /* the riso voice + the print-stage moves, 19.12.26 (riso-press.js VOICE_DEFAULTS) */
    ramp:null, nwCell:8, nwSoft:7, nwUnder:0.4, nwSplit:0, nwDots:'follow', nwKey:'sharp', nwUnderSrc:'ink',
    dlCell:14, dlSoft:9, dlLine:1.3, dlDetail:14, dlClean:5, dlShadow:0.2, dlDots:'tone',
    ctFlat:7, ctSteps:2, ctEdges:0.45, ctCell:6, ctBetween:'dot',
    /* the voice at play, 29.12.26 (riso-press.js PLAY_DEFAULTS) — all off */
    swing:0, ramp2:null, duet:'none', duetAngle:90, duetAt:0.5, gfx:'none', gfxSeed:1, gfxAct:'auto', gfxGrid:null, gfxText:null,
    jump:0, massFlat:'none', massInk:null, stepRepeat:1, plateOff:0, plateAngle:20,
    moveColour:'auto', stripeCount:26, stripeLevel:0.4, insetX:0.03, insetY:-0.08, insetSize:0.34, insetZoom:1.35,
    /* 13.10.26 — every one off by default (see each move) */
    composeMix:1, composeRegion:'none', cmpRegX:0, cmpRegY:0, cmpRegSize:0.6, cmpRegSoft:0.5, cmpRegAngle:0, cmpRegInvert:false,
    sliceUneven:0, sliceSpread:0, sliceFrom:0, sliceTo:1, sliceWave:0, sliceWaveLen:120,
    shardMissing:0, shardFall:0, shardZoom:0, shardCrackInk:null,
    dragTilt:0, dragStutter:0, dragSlip:0, dragEnd:1,
    echoGrow:0, echoTurn:0, echoSpin:0, echoShape:'rect',
    sliceCount:12, sliceShift:40, sliceAngle:0, slicePattern:'random', sliceGap:0,
    weaveCount:12, weaveRatio:0.5, weaveAngle:90,
    radMode:'rings', ringWidth:32, radTurn:26, wedgeCount:14, wedgePush:28, radPattern:'random', radGap:0, radX:0, radY:0,
    tileSize:72, tileMove:6, tileTurn:5, tileShuffle:0, tileGrout:4,
    shardCount:42, shardPush:14, shardTurn:3, shardCrack:1.6, shardX:0, shardY:0,
    dragDir:'down', dragPos:0.6, dragSpeed:0.22, dragWobble:0.4, dragFade:0.35,
    echoMode:'trail', echoCount:4, echoStep:36, echoAngle:0, echoBlend:'lighten', echoFade:0.78, echoScale:0.76, echoBorder:5, echoX:0, echoY:0,
    mirrorMode:'book', mirrorFlip:false, mirrorX:0, mirrorY:0,
    panelCount:3, panelDir:'across', panelZoom:1.8, panelGutter:6, panelX:0, panelY:0
  };

  function render(cv, name, opts){
    const o=Object.assign({}, RENDER_DEFAULTS, opts||{});
    /* elements saved before a control existed pass undefined — restore the
       default so old docs render, but keep meaningful nulls (auto inks etc.) */
    for(const kk in RENDER_DEFAULTS){ if(o[kk]==null && RENDER_DEFAULTS[kk]!=null) o[kk]=RENDER_DEFAULTS[kk]; }
    if(o.balance==null) o.balance=0.5; if(o.shadowTint==null) o.shadowTint=0.18;
    BRIGHT = o.brightness||0;
    PREBLUR = { amount:o.blurUnder||0, type:o.blurUnderType, angle:o.blurUnderAngle,
                x:o.blurUnderX, y:o.blurUnderY, pos:o.blurUnderPos, width:o.blurUnderWidth };
    MIX2 = { amount: SRC2? (o.mix2||0) : 0, mode:o.mix2Mode||'screen' };
    /* the move, if any — composed lazily by drawCover, once per size */
    COMPOSE = (o.compose && o.compose!=='none' && COMPOSE_MOVES[o.compose]) ? o : null;
    COMPOSE_CACHE.clear();
    o._stock = stockOf(name,o); o._dark = RP.isDark(o._stock);
    /* the mono drum follows the STOCK, not the theme: black on a light sheet, cream on a dark one (Print's white sheet has its own K) */
    o._ink = o.stock ? RP.inkOnStock(o.stock) : (o._dark ? PAL.cream : PAL.ink);
    cv.getContext('2d').clearRect(0,0,cv.width,cv.height);
    o._pressed=false; o._name=name;
    /* a print-stage move (bands, stripes, inset): Inset prints from the photo
       softened σ16; all three composite over the print afterwards */
    const pmove = (o.compose && PRINT_MOVES[o.compose] && name!=='none') ? PRINT_MOVES[o.compose] : null;
    COVER_FX = pmove && o.compose==='inset' ? { blur:16 } : null; FX_CACHE.clear();
    try { printStage(cv,name,o); } finally { COVER_FX=null; }
    if(pmove) pmove(cv,name,o);
    FX_CACHE.clear();
    /* ---- finish stack: everything below prints over the finished image ---- */
    applyBlur(cv, { amount:o.blurOver||0, type:o.blurOverType, angle:o.blurOverAngle,
                    x:o.blurOverX, y:o.blurOverY, pos:o.blurOverPos, width:o.blurOverWidth });
    const guard = o.transparent? alphaMaskGuard(cv) : null;
    finishTone(cv,o);
    /* the wear (bleed, grain, tooth, vignette, dust, misprint) is the press
       simulation's; the voice treatments take none of it */
    const wear = !VOICE[name];
    if(wear && o.inkBleed>0) inkBleed(cv,o);
    if(wear && o.grain>0) grain(cv, o.grain, o.grainSize!=null?o.grainSize:2, o.grainInk, o.grainBlend, o.pull, o);
    if(wear && o.paperTex>0) paperTexture(cv, o.paperTex);
    if(wear && o.vignette>0) vignette(cv, o.vignette, o.vignetteSoft);
    if(wear && o.dust>0) dust(cv, o.dust, o);
    if(guard) guard();
    if(wear && o.misprint>0) misprint(cv,o);
  }
  /* the print: the treatment, the press under it, how it sits on the photo,
     a move's ink and the line plate — everything before the finish stack.
     A print-stage move runs it a second time (Bands). */
  function printStage(cv,name,o){
    (TREATMENTS[name]||separation)(cv,o);
    if(name!=='none' && name!=='separation' && !o._pressed) pressThrough(cv,o);
    if(name!=='none') blendThrough(cv,o);
    /* the line plate, over any print — after the blend so a faded or
       multiplied print still takes crisp, opaque lines */
    if(COMPOSE && o.shardCrackInk) composeInk(cv,o);
    if(o.lines && o.lines!=='none') linework(cv,o);
  }

  /* ============================================================
     SYNTHETIC CLUB IMAGERY — tonal stand-ins until a photo is dropped
     ============================================================ */
  function sampleCanvas(kind,w,h){
    const c=document.createElement('canvas'); c.width=w; c.height=h; const x=c.getContext('2d');
    const g=x.createLinearGradient(0,0,0,h); g.addColorStop(0,'#1c1c26'); g.addColorStop(1,'#0a0a10');
    x.fillStyle=g; x.fillRect(0,0,w,h);
    const beam=(cxp,topw,col,a)=>{ x.save(); x.globalAlpha=a; const gg=x.createLinearGradient(cxp,0,cxp,h*0.95);
      gg.addColorStop(0,col); gg.addColorStop(1,'rgba(0,0,0,0)'); x.fillStyle=gg;
      x.beginPath(); x.moveTo(cxp-topw/2,0); x.lineTo(cxp+topw/2,0); x.lineTo(cxp+topw*2.4,h); x.lineTo(cxp-topw*2.4,h); x.closePath(); x.fill(); x.restore(); };
    const bokeh=(n,max)=>{ for(let i=0;i<n;i++){ const bx=Math.random()*w,by=Math.random()*h*0.7,r=4+Math.random()*max;
      const rg=x.createRadialGradient(bx,by,0,bx,by,r); const sh=Math.random(); rg.addColorStop(0,'rgba(255,'+(220-sh*120|0)+','+(180-sh*120|0)+','+(0.5+Math.random()*0.4)+')'); rg.addColorStop(1,'rgba(255,200,150,0)');
      x.fillStyle=rg; x.beginPath(); x.arc(bx,by,r,0,7); x.fill(); } };

    if(kind==='spotlight'){
      beam(w*0.42,w*0.16,'rgba(255,210,150,0.9)',0.7);
      beam(w*0.6,w*0.12,'rgba(150,200,255,0.8)',0.55);
      // DJ booth + figure silhouette
      x.fillStyle='#020203';
      x.fillRect(w*0.18,h*0.66,w*0.64,h*0.34);                    // booth
      x.beginPath(); x.ellipse(w*0.5,h*0.5,w*0.11,h*0.1,0,0,7); x.fill();   // head
      x.beginPath(); x.moveTo(w*0.3,h*0.7); x.quadraticCurveTo(w*0.5,h*0.5,w*0.7,h*0.7); x.lineTo(w*0.7,h*0.72); x.lineTo(w*0.3,h*0.72); x.closePath(); x.fill(); // shoulders
      // rim light
      x.save(); x.globalCompositeOperation='lighter'; x.strokeStyle='rgba(255,180,120,0.9)'; x.lineWidth=w*0.012;
      x.beginPath(); x.ellipse(w*0.5,h*0.5,w*0.11,h*0.1,0,Math.PI*1.05,Math.PI*1.9); x.stroke(); x.restore();
      bokeh(26,w*0.05);
    } else if(kind==='crowd'){
      beam(w*0.3,w*0.1,'rgba(120,200,255,0.8)',0.5);
      beam(w*0.7,w*0.1,'rgba(255,120,200,0.8)',0.5);
      const cg=x.createRadialGradient(w*0.5,h*0.2,0,w*0.5,h*0.2,w*0.7); cg.addColorStop(0,'rgba(255,230,180,0.55)'); cg.addColorStop(1,'rgba(0,0,0,0)');
      x.fillStyle=cg; x.fillRect(0,0,w,h);
      x.fillStyle='#020204';
      for(let i=0;i<14;i++){ const hx=w*(0.05+i*0.07)+(Math.random()*20-10), hy=h*(0.72+Math.random()*0.12), r=w*(0.035+Math.random()*0.02);
        x.beginPath(); x.arc(hx,hy,r,0,7); x.fill();
        x.beginPath(); x.moveTo(hx-r*1.6,h); x.quadraticCurveTo(hx,hy+r*0.6,hx+r*1.6,h); x.closePath(); x.fill(); }
      bokeh(40,w*0.045);
    } else { // portrait
      const rg=x.createRadialGradient(w*0.4,h*0.34,0,w*0.5,h*0.45,w*0.75); rg.addColorStop(0,'rgba(255,220,170,0.9)'); rg.addColorStop(0.5,'rgba(120,90,70,0.5)'); rg.addColorStop(1,'rgba(0,0,0,0.1)');
      x.fillStyle=rg; x.fillRect(0,0,w,h);
      // head & shoulders form with smooth tonal falloff
      const hg=x.createRadialGradient(w*0.42,h*0.4,w*0.02,w*0.5,h*0.46,w*0.4); hg.addColorStop(0,'#f2d3ad'); hg.addColorStop(0.55,'#7c5640'); hg.addColorStop(1,'#0a0707');
      x.fillStyle=hg;
      x.beginPath(); x.ellipse(w*0.5,h*0.42,w*0.2,h*0.24,0,0,7); x.fill();
      x.beginPath(); x.moveTo(w*0.2,h); x.quadraticCurveTo(w*0.5,h*0.56,w*0.8,h); x.closePath(); x.fill();
      x.save(); x.globalCompositeOperation='multiply'; const sh=x.createLinearGradient(w,0,0,0); sh.addColorStop(0,'rgba(0,0,0,0.85)'); sh.addColorStop(0.5,'rgba(0,0,0,0)'); x.fillStyle=sh; x.fillRect(0,0,w,h); x.restore();
      bokeh(10,w*0.06);
    }
    // global vignette
    const vg=x.createRadialGradient(w*0.5,h*0.45,w*0.2,w*0.5,h*0.5,w*0.75); vg.addColorStop(0,'rgba(0,0,0,0)'); vg.addColorStop(1,'rgba(0,0,0,0.7)');
    x.fillStyle=vg; x.fillRect(0,0,w,h);
    return c;
  }

  window.RISO = { PAL, PAPER, PARTNER, INK, setSource, setSource2, setTransform, setTransform2, loadImage, render, sampleCanvas, grain,
                  /* the press's revision, stamped on documents by the hosts */
                  REV: RP.REV,
                  /* the core, for hosts that want the plates themselves (a proof export) */
                  press: RP,
                  TREATMENTS: Object.keys(TREATMENTS),
                  /* the recompose moves, for a host's move picker — the source
                     moves, then the print-stage ones (bands, stripes, inset) */
                  COMPOSE_MOVES: Object.keys(COMPOSE_MOVES).concat(Object.keys(PRINT_MOVES)),
                  PRINT_MOVES: Object.keys(PRINT_MOVES),
                  /* the riso voice: which treatments, their ramps, and a move's
                     colour pairs for a host's swatches (Auto resolved per move) */
                  VOICE: Object.keys(VOICE), RAMPS: RP.RAMPS, GFX_LAYOUTS: RP.GFX_LAYOUTS, GFX_ACTS: RP.GFX_ACTS, deal: RP.deal,
                  moveColours(name, opts){ const o=Object.assign({}, RENDER_DEFAULTS, opts||{});
                    for(const kk in RENDER_DEFAULTS){ if(o[kk]==null && RENDER_DEFAULTS[kk]!=null) o[kk]=RENDER_DEFAULTS[kk]; }
                    o._stock=stockOf(name,o); o._dark=RP.isDark(o._stock); o._name=name; return moveScheme(name,o); },
                  /* the plates a treatment presses, for a host's Proof picker */
                  platesFor,
                  RENDER_DEFAULTS,
                  get source(){ return SRC; } };
})();

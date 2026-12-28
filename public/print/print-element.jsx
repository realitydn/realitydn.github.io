/* ============================================================
   REALITY PRINT STUDIO — Element renderer (screen / per type)
   Mirrors the vector PDF renderer in print-export.jsx, with the
   Year 2 silkscreen DNA: 2px ink borders, straight-down plane
   shadows, misregistration echo, geometric blocking, Thin display.
   Exports: PrintElement, WordmarkSVG
   ============================================================ */
import { PrintImg } from './print-store.js';
import {
  INK as PE_INK, WHITE as PE_WHITE, surfaceStyle as peSurf, resolveInk as peInk, LIFT as PE_LIFT,
  shadowCss, shadowSpec, textKeys, keyHex,
} from './print-paper.js';
import {
  dotFieldLayout as peDots, stripeLayout as peStripes, arcTextLayout as peArc, fitTextSize as peFit,
  blendCss as peBlend, risoOpts as peRiso, printZones, borderDash, listRowFont, listSplit, punchLayout, couponLayout, qrLayout,
} from './print-layout.js';
import {
  PALETTE as PE_PAL, ACCENTS as PE_ACC, partnerOf as pePartner, contrastInk,
  inkMarkLayout, inkMarkCells, INK_MARK_DAY_ACCENT, inkMarkHex, INK_MARK, INK_MARK_CELLS_PRINT,
  NEUTRALS, MONT, GROT, ALT,
} from '../studio-shared/brand.js';
import {
  burstRays as peBurst, ruleLayout as peRule, shapePath as peShape, roundedRectPath, starPath, iconLayout,
} from '../studio-shared/shapes.js';
import { buildQR as peQR, qrGeometry as peGeom } from '../studio-shared/qr.js';
import { WordmarkSVG } from '../studio-shared/wordmark.jsx';
import { EM } from '../studio-shared/util.js';
import { useSettled } from '../studio-shared/text-zones.js';
import { titleFx, FxTitle, fxPad } from '../studio-shared/title-fx.jsx';

const FAM_CSS = { mont:MONT, grot:GROT, alt:ALT };
function famCss(fam){ return FAM_CSS[fam] || FAM_CSS.mont; }

/* ---- THE TRACKING LADDER, print ------------------------------------------
   One ladder, two offsets (canon M6): the screen rungs plus print's +.01em,
   because ink spread closes counters. DEFAULTS above already carried the
   offset on the six presets the verifier checks; the components did not, and
   ran on .14 / .1 / .08 / .06 / .04 / .02 — six numbers against six rungs,
   none of them matching. Same drift the Poster Studio renderers had.
   `sign` is print-only: wayfinding type is read across a room, so it takes
   the signage rung (.09) with the print offset on top. */
const TRACK = { display:0.025, h1:0.035, h2:0.05, name:0.01, label:0.17, button:0.12, sign:0.10, fact:0 };
/* FACT type — Grotesk states facts, in every medium (M1). A printed menu is a
   NEAR surface (M2's register list names it), so facts here sit at 500 rather
   than the poster's far-register 700. Tabular figures are what make a price
   column line up under a dot leader. */
const FACT = (size, extra)=> Object.assign({
  fontFamily:FAM_CSS.grot, fontWeight:500, letterSpacing:0, fontSize:size,
  fontVariantNumeric:'tabular-nums', textTransform:'none'
}, extra||{});
const contrastFor = (hex)=> contrastInk(hex, NEUTRALS.print);
function peFill(key, accentHex){
  if(key==='ink') return PE_INK.rgb;
  if(key==='white') return PE_WHITE.rgb;
  if(PE_ACC.indexOf(key)>=0) return PE_PAL[key];
  return accentHex;
}
/* plane shadow via the shared spec (print-paper shadowSpec) — flat vector
   offset, preset K-tint or the custom dial set, identical in the PDF. */
function elShadow(el){ return shadowCss(shadowSpec(el)) || 'none'; }
function shadowColRgba(spec){
  if(!spec) return null;
  if(spec.color==='k') return `rgba(13,9,5,${spec.alpha})`;
  const hex = spec.color==='ink'?PE_INK.rgb : spec.color==='white'?PE_WHITE.rgb : (PE_PAL[spec.color]||PE_INK.rgb);
  return `rgba(${parseInt(hex.slice(1,3),16)},${parseInt(hex.slice(3,5),16)},${parseInt(hex.slice(5,7),16)},${spec.alpha})`;
}
function echoHex(el, docAccent){ const k = el.echoAccent && el.echoAccent!=='auto' ? el.echoAccent : pePartner(docAccent); return peFill(k, PE_PAL[docAccent]); }
/* one halftone dot as an SVG node — mirrors the PDF drawDot shapes */
function dotNode(shape, p, col, key){
  const r=p.d/2;
  if(shape==='square')  return <rect key={key} x={p.x-r} y={p.y-r} width={p.d} height={p.d} fill={col} />;
  if(shape==='diamond') return <rect key={key} x={p.x-r} y={p.y-r} width={p.d} height={p.d} fill={col} transform={`rotate(45 ${p.x} ${p.y})`} />;
  if(shape==='ring'){ const lw=Math.max(0.6,r*0.5); return <circle key={key} cx={p.x} cy={p.y} r={Math.max(0.3,r-lw/2)} fill="none" stroke={col} strokeWidth={lw} />; }
  if(shape==='plus'){ const t=Math.max(0.6,p.d*0.34); return <g key={key} fill={col}><rect x={p.x-r} y={p.y-t/2} width={p.d} height={t} /><rect x={p.x-t/2} y={p.y-r} width={t} height={p.d} /></g>; }
  return <circle key={key} cx={p.x} cy={p.y} r={r} fill={col} />;
}
/* die-cut bed corner radius (CSS) for a sticker shape */
function stickerRadius(el){
  const sh=el.shape||'circle', m=Math.min(el.w,el.h);
  if(sh==='circle')   return '50%';
  if(sh==='squircle') return Math.round(m*(el.radius!=null?el.radius:0.3))+'px';
  if(sh==='rounded')  return Math.round(m*(el.radius!=null?el.radius:0.22))+'px';
  return '0';
}

/* WordmarkSVG — the baked vector mark — is ../studio-shared/wordmark.jsx, the
   one component every Studio draws; re-exported for this Studio's modules. */
export { WordmarkSVG };

/* one QR shape descriptor → SVG node (mirrors the PDF drawQrShape). Coords are
   in MODULE units; the <svg> viewBox scales them to the box. Colour by role. */
function qrShapeSvg(s, i, cols){
  const fill = cols[s.role] || cols.data;
  if(!fill || fill==='transparent') return null;
  if(s.kind==='circle')    return <circle key={i} cx={s.cx} cy={s.cy} r={s.r} fill={fill} />;
  if(s.kind==='roundrect') return <path key={i} d={roundedRectPath(s.x, s.y, s.w, s.h, s.r)} fill={fill} />;
  /* square data module — a hair of overlap kills anti-alias seams between cells */
  return <rect key={i} x={s.x} y={s.y} width={s.w+0.03} height={s.h+0.03} fill={fill} />;
}
/* Stylized QR — screen SVG built from the shared geometry so it matches the PDF
   exactly. `eye`/`logoColor` arrive pre-resolved to hex (or fall back to dark).
   ghost = the misregistration echo pass: one flat colour, holes/logo dropped so
   only an offset silhouette shows behind the real code (which stays intact). */
function QRView({ data, ecl, dark, light, quiet, moduleStyle, eyeStyle, eye, logo, logoColor, bg, ghost }){
  const g = React.useMemo(()=> peGeom(data, { ecl, quiet, moduleStyle, eyeStyle, logo }),
    [data, ecl, quiet, moduleStyle, eyeStyle, logo]);
  const lite = light || PE_WHITE.rgb;
  if(!g) return <div style={{ width:'100%', height:'100%', background:lite, display:'flex', alignItems:'center', justifyContent:'center', color:dark, fontFamily:FAM_CSS.mont, fontWeight:700, fontSize:11 }}>QR</div>;
  const hole = ghost ? 'transparent' : lite;
  const cols = { data:dark, eye: ghost ? dark : (eye||dark), eyeHole:hole, logoBg:hole };
  const lc = logoColor || cols.eye;
  return (
    <svg viewBox={`0 0 ${g.tot} ${g.tot}`} width="100%" height="100%" preserveAspectRatio="xMidYMid meet"
         shapeRendering="geometricPrecision" style={{ display:'block', background: bg!=null?bg:lite }}>
      {g.shapes.map((s,i)=> qrShapeSvg(s, i, cols))}
      {!ghost && g.logo && g.logoKind!=='none' && <React.Fragment>
        <circle cx={g.logo.cx} cy={g.logo.cy} r={g.logo.s*0.42} fill={lc} />
        {g.logoKind==='star' && <path d={starPath(g.logo.cx, g.logo.cy, g.logo.s*0.30)} fill={lite} />}
      </React.Fragment>}
    </svg>
  );
}
function ArrowGlyph({ color }){
  return (
    <svg viewBox="0 0 100 100" width="100%" height="100%" preserveAspectRatio="xMidYMid meet" style={{ display:'block' }}>
      <g fill={color}><rect x="10" y="42" width="52" height="16" /><path d="M55 22 L90 50 L55 78 Z" /></g>
    </svg>
  );
}
const ARROW_ROT = { right:0, down:90, left:180, up:270 };

/* Which parts take a party effect (studio-shared/title-fx.jsx) — the display
   type. Horizontal only: the vertical set is stacked glyph by glyph, in both
   renderers, and the effects are laid out by line. */
const FX_TYPES = ['headline','numeral','bignum'];
function fxActive(el){ return FX_TYPES.indexOf(el.type)>=0 && el.titleFx && el.titleFx!=='none' && el.orient!=='v'; }
/* what the title sits on, in print: the box's fill, else the paper */
function fxGround(el, accentHex){
  const s = el.surface || 'none';
  return s==='solid' ? PE_INK.rgb : s==='accent' ? accentHex : PE_WHITE.rgb;
}

/* shared text block (optional misregistration echo, auto-fit, vertical set,
   a party effect on the display types) */
function TextBlock({ el, textCol, justify, hidden, accentHex, plateHex }){
  const isUpper = el.upper!==false && el.type!=='body';
  let fs = el.fontSize;
  if(el.fit){
    const lines=(el.text||'').split('\n').map(l=>isUpper?l.toUpperCase():l);
    /* a multi-line fit also stops at the box height — the width alone would set
       two short lines taller than the box (bottle-label names, 15.12.26) */
    const padV = (el.surface&&el.surface!=='none') ? 16 : 0, lead = el.leading!=null?el.leading:0.95;
    const capH = lines.length>1 ? (el.h-padV)/(lines.length*lead) : Infinity;
    fs = peFit(lines, el.fam, el.weight, el.w*0.94, Math.min(Math.max(el.h*1.3, el.fontSize), 320, capH, el.fitMax||Infinity), el.tracking||0);
  }
  const vertical = el.orient==='v';
  const style = {
    fontFamily:famCss(el.fam), fontWeight:el.weight, textTransform: isUpper ? 'uppercase':'none',
    fontSize:fs+'px', lineHeight: el.leading!=null?el.leading:(el.type==='body'?1.32:0.95),
    letterSpacing:(el.tracking!=null?el.tracking:0)+'em', textAlign:el.align, whiteSpace:'pre-wrap', width:'100%',
    writingMode: vertical?'vertical-rl':'horizontal-tb'
  };
  if(fxActive(el)){
    const fx = titleFx(el, { ground:fxGround(el, accentHex), accentHex:plateHex||accentHex, textCol, pair:NEUTRALS.print,
      lineHeight: el.leading!=null?el.leading:0.95 });
    if(fx) return (
      <div style={{ position:'relative', width:'100%', visibility:hidden?'hidden':undefined }}>
        <FxTitle fx={fx} base={Object.assign({}, style, { color:textCol })} text={el.text} fontSize={fs} />
      </div>
    );
  }
  return (
    <div style={{ position:'relative', width:'100%', display:'flex', justifyContent:justify, visibility:hidden?'hidden':undefined }}>
      {el.echo && <div aria-hidden="true" style={Object.assign({}, style, { position:'absolute', left:(el.echoDx||4), top:(el.echoDy||4), color:echoHex(el, el._docAccent), width:'100%' })}>{el.text}</div>}
      <div style={Object.assign({}, style, { position:'relative', color:textCol })}>{el.text}</div>
    </div>
  );
}

/* raster photo + riso effects — the only non-vector element. Renders the RISO
   engine to a <canvas> (mirrors Poster Studio's PhotoEl). Pixels resolve from
   PrintImg (in-memory cache → IndexedDB). No image yet → dashed prompt; one
   that couldn't be opened, or isn't there, says so in its frame, and one that
   couldn't be opened is drawn when storage answers again. */
function ImageEl({ el, docAccent, lift, els }){
  const ref = React.useRef(null);
  const [, bump] = React.useState(0);
  const [bad, setBad] = React.useState(null);     // { id, say }
  const zone = useSettled(els ? printZones(els, el, docAccent) : null, false);
  React.useEffect(()=>PrintImg.onHealth(w=>{ if(w==='back') bump(v=>v+1); }), []);
  React.useEffect(()=>{
    const cv=ref.current; if(!cv) return; let alive=true;
    const opts=peRiso(el, docAccent, zone);
    /* this effect runs on every render of the sheet; the print only needs
       making again when something it's made from changed */
    const sig=JSON.stringify([el.w,el.h,el.imgId,el.treatment,el.imgScale,el.imgX,el.imgY,el.imgRot,opts]);
    if(cv._sig===sig) return;
    cv._sig=null;
    const W=Math.min(Math.max(8,Math.round(el.w)),900), H=Math.max(1,Math.round(W*(el.h/Math.max(1,el.w))));
    cv.width=W; cv.height=H;
    if(!el.imgId || !window.RISO || !PrintImg){ cv.getContext('2d').clearRect(0,0,W,H); return; }
    const draw=(src)=>{ if(!alive||!src) return; window.RISO.setSource(src);
      if(window.RISO.setTransform) window.RISO.setTransform({ scale:el.imgScale, x:el.imgX, y:el.imgY, rot:el.imgRot });
      window.RISO.render(cv, el.treatment||'none', opts); cv._sig=sig; };
    const cached=PrintImg.peek(el.imgId);
    if(cached) draw(cached);
    else { const id=el.imgId, tell=(say)=>{ if(alive) setBad(b=> b && b.id===id && b.say===say ? b : { id, say }); };
      PrintImg.load(id).then(im=>{ if(!im) tell('This photo is missing. Upload it again.'); else if(alive){ draw(im); setBad(null); bump(v=>v+1); } },
        ()=>tell('This photo didn’t load')); }
    return ()=>{ alive=false; };
  });
  const frame = el.frame ? `${el.frameW||3}px solid ${PE_INK.rgb}` : 'none';
  return (
    <div style={{ position:'relative', width:'100%', height:'100%', overflow:'hidden', background:PE_WHITE.rgb, boxShadow:lift, border:frame, boxSizing:'border-box' }}>
      <canvas ref={ref} style={{ position:'absolute', inset:0, width:'100%', height:'100%', display:'block' }} />
      {bad && bad.id===el.imgId && !PrintImg.peek(el.imgId) && <div style={{ position:'absolute', inset:0, display:'flex', alignItems:'flex-start', justifyContent:'center', textAlign:'center', padding:10, color:PE_INK.rgb, fontFamily:FAM_CSS.grot, fontSize:13, lineHeight:1.3, border:'1.5px dashed #b9b1a0', boxSizing:'border-box' }}>{bad.say}</div>}
      {!el.imgId && <div style={{ position:'absolute', inset:0, display:'flex', flexDirection:'column', alignItems:'center', justifyContent:'center', gap:4, color:'#b9b1a0', fontFamily:FAM_CSS.mont, fontWeight:700, fontSize:11, letterSpacing:EM(TRACK.label), textTransform:'uppercase', border:'1.5px dashed #d9d2c2', boxSizing:'border-box' }}>
        <div style={{ fontSize:22, lineHeight:1 }}>⬆</div>Upload an image
      </div>}
    </div>
  );
}

/* Styled box border as an SVG overlay — strokes the SAME roundedRectPath the PDF
   exporter uses, with the shared borderDash, so a dashed/dotted/dash-dot border
   is WYSIWYG (dash phase lands identically at the corners). Sits in the position
   wrapper (not the overflow-hidden box) so the stroke isn't clipped. */
function borderOverlay(W, H, bw, color, pattern, radius){
  if(!(bw>0) || !color) return null;
  const bd = borderDash(pattern||'solid', bw), ins = bw/2;
  const d = roundedRectPath(ins, ins, Math.max(0,W-bw), Math.max(0,H-bw), Math.max(0,(radius||0)-ins));
  return (
    <svg style={{ position:'absolute', left:0, top:0, width:'100%', height:'100%', pointerEvents:'none', overflow:'visible' }}
         viewBox={`0 0 ${W} ${H}`} preserveAspectRatio="none">
      <path d={d} fill="none" stroke={color} strokeWidth={bw}
        strokeDasharray={bd.dash?bd.dash.join(' '):undefined} strokeLinecap={bd.cap} strokeLinejoin="miter" />
    </svg>
  );
}
function PrintElement({ el, els, docAccentHex, docAccent, selected, dragging, editing, onElPointerDown }){
  el = Object.assign({}, el, { _docAccent:docAccent });
  const accentHex = peFill(el.fill!=null?el.fill:'pink', docAccentHex);
  const surf = peSurf(el.surface||'none', accentHex);
  /* borders are painted by the shared SVG overlay (colour · pattern · radius);
     keep a transparent CSS border so the box model / spacing is unchanged. */
  const _surfaced = ['headline','numeral','bignum','kicker','pricelist','qr','coupon','badge','marquee','arrow'].indexOf(el.type)>=0 && el.surface && el.surface!=='none';
  const _borderW = _surfaced ? (el.border!=null?el.border:2) : (el.type==='block' ? (el.border||0) : 0);
  const _borderCol = (el.borderColor && el.borderColor!=='auto') ? peFill(el.borderColor, accentHex)
                     : (el.type==='block' ? PE_INK.rgb : (el.surface==='accent'?accentHex:PE_INK.rgb));
  if(_surfaced) surf.border = `${_borderW}px solid transparent`;
  /* Text colour — print-paper.js textKeys, the ONE resolution the PDF and the
     in-place editor read too, so the canvas stays a proof of the file. Auto
     is the readable neutral on a fill (the APCA rule), ink on paper (a
     kicker: its accent). Accent-coloured TEXT (a list heading or marker, a
     coupon heading) is a highlight on paper; on a fill it is text on a fill
     and takes the text colour — on its own Accent surface it would vanish. */
  const tk = textKeys(el, docAccent);
  const textCol = keyHex(tk.text);
  const accentText = keyHex(tk.accentText);
  const lift = elShadow(el);

  const wrap = {
    position:'absolute', left:0, top:0, width:el.w+'px', height:el.h+'px',
    transform:`translate(${el.x}px,${el.y}px) rotate(${el.rot||0}deg)`, transformOrigin:'center center',
    transition: dragging ? 'none' : 'transform .14s cubic-bezier(0.2,1.4,0.45,1)',
    cursor: dragging ? 'grabbing' : 'grab', userSelect:'none', touchAction:'none', boxSizing:'border-box'
  };
  const bm = peBlend(el.blend); if(bm) wrap.mixBlendMode = bm;
  const box = (extra)=>Object.assign({ width:'100%', height:'100%', boxSizing:'border-box', overflow:'hidden', borderRadius:(el.radius||0)+'px',
    display:'flex', flexDirection:'column', justifyContent:'center', boxShadow:lift }, surf, { color:textCol }, extra);

  let inner = null;
  const t = el.type;

  if(t==='headline'||t==='kicker'||t==='body'||t==='bignum'||t==='numeral'){
    const justify = el.align==='center'?'center':el.align==='right'?'flex-end':'flex-start';
    const surfaced = el.surface && el.surface!=='none';
    /* an effect's Auto ink is the element's own fill when it has one, else the sheet accent */
    const fxPlate = el.fill!=null ? accentHex : docAccentHex;
    let pad = surfaced ? '8px 12px' : '0';
    /* a party effect on a box grows the padding by its overhang, so the
       plates stay inside the border (the PDF does the same — print-fx.js) */
    if(surfaced && fxActive(el)){ const f = titleFx(el, { ground:fxGround(el, accentHex), accentHex:fxPlate, textCol, pair:NEUTRALS.print }); if(f) pad = fxPad('8px 12px', f, el.fontSize); }
    /* `editing`: the in-place editor (print-canvas.jsx) is typing these words
       over the box, in this same colour — hide the set copy (layout kept) so
       the two aren't read doubled, a few px apart */
    inner = <div style={box({ alignItems:justify, padding:pad })}><TextBlock el={el} textCol={textCol} justify={justify} hidden={editing} accentHex={accentHex} plateHex={fxPlate} /></div>;
  }
  else if(t==='pricelist'){
    const mode = el.listStyle || 'prices';
    const markerCol = peInk(el.markerColor||'auto', accentText);
    const headCol = peInk(el.headingColor||'auto', accentText);
    const glyph = el.marker || '•';
    const rs = listRowFont(el);
    const colsArr = listSplit(el.items, el.cols||1);
    let idx = 0;
    const renderRows = (arr)=> arr.map((it)=>{ const i=idx++;
      return <div key={i} style={{ display:'flex', alignItems:'baseline', gap:8, padding:(rs*0.3)+'px 0', color:textCol, fontFamily:FAM_CSS.mont, fontWeight:700, textTransform:el.upper===false?'none':'uppercase', fontSize:rs+'px', letterSpacing:EM(TRACK.name) }}>
        {mode==='bulleted' && <span style={{ flex:'none', color:markerCol, fontWeight:800 }}>{glyph}</span>}
        {mode==='numbered' && <span style={{ flex:'none', color:markerCol, fontWeight:800, minWidth:'1.5em' }}>{i+1}.</span>}
        <span style={{ flex: mode==='prices'?'none':'1 1 auto' }}>{it.l}</span>
        {mode==='prices' && el.dotLeader!==false && <span style={{ flex:'1 1 auto', borderBottom:`1.5px dotted ${textCol}`, opacity:.5, transform:'translateY(-3px)' }} />}
        {mode==='prices' && <span style={FACT(rs+'px', { flex:'none', fontWeight:700 })}>{it.p}</span>}
      </div>;
    });
    inner = <div style={box({ padding: el.surface&&el.surface!=='none'?'12px 14px':'4px 2px', justifyContent:'flex-start' })}>
      {el.heading ? <div style={{ fontFamily:FAM_CSS.mont, fontWeight:800, textTransform:el.upper===false?'none':'uppercase', letterSpacing:EM(TRACK.h2), fontSize:Math.min(el.fontSize||20,22)+'px', color:headCol, marginBottom:8, lineHeight:1 }}>{el.heading}</div> : null}
      {colsArr.length<=1
        ? renderRows(colsArr[0]||[])
        : <div style={{ display:'flex', gap:18, alignItems:'flex-start' }}>
            {colsArr.map((arr,c)=><div key={c} style={{ flex:'1 1 0', minWidth:0 }}>{renderRows(arr)}</div>)}
          </div>}
    </div>;
  }
  else if(t==='icon'){
    const col = peFill(el.ink!=null?el.ink:'ink', accentHex);
    const lay = iconLayout(el);
    const _sh = elShadow(el);
    const prim = (p,i,c)=>{
      const sp = p.stroke ? { fill:'none', stroke:c, strokeWidth:lay.sw, strokeLinejoin:'miter', strokeLinecap:'square' } : { fill:c, stroke:'none' };
      if(p.t==='rect')    return <rect key={i} x={p.x} y={p.y} width={p.w} height={p.h} {...sp} />;
      if(p.t==='line')    return <line key={i} x1={p.x1} y1={p.y1} x2={p.x2} y2={p.y2} {...sp} />;
      if(p.t==='ellipse') return <ellipse key={i} cx={p.cx} cy={p.cy} rx={p.rx} ry={p.ry} {...sp} />;
      if(p.t==='poly')    return <polygon key={i} points={p.pts.map(q=>q[0]+','+q[1]).join(' ')} {...sp} />;
      if(p.t==='path')    return <path key={i} d={p.d} {...sp} />;
      return null;
    };
    inner = <div style={{ width:'100%', height:'100%', filter:_sh!=='none'?`drop-shadow(${_sh})`:'none' }}>
      {lay && <svg viewBox={`0 0 ${el.w} ${el.h}`} width="100%" height="100%" preserveAspectRatio="none" style={{ display:'block', overflow:'visible' }}>
        {el.echo && <g transform={`translate(${el.echoDx||5} ${el.echoDy||5})`}>{lay.prims.map((p,i)=>prim(p,'e'+i,echoHex(el,docAccent)))}</g>}
        {lay.prims.map((p,i)=>prim(p,i,col))}
      </svg>}
    </div>;
  }
  else if(t==='punchgrid'){
    const col = peFill(el.ink!=null?el.ink:'ink', accentHex);
    const bonusCol = peFill(el.bonusFill||'pink', accentHex);
    const lay = punchLayout(el);
    const numSize = Math.max(6, lay.d*0.3);
    inner = <svg viewBox={`0 0 ${el.w} ${el.h}`} width="100%" height="100%" preserveAspectRatio="none" style={{ display:'block', overflow:'visible' }}>
      {lay.cells.map((c,i)=>{
        const last = c.n===lay.total, isBonus = el.bonus && last;
        const r = c.d/2 - lay.stroke/2;
        const cell = lay.shape==='square'
          ? <rect x={c.cx-r} y={c.cy-r} width={r*2} height={r*2} fill={isBonus?bonusCol:'none'} stroke={col} strokeWidth={lay.stroke} />
          : lay.shape==='star'
          ? <path d={starPath(c.cx, c.cy, r*1.05)} fill={isBonus?bonusCol:'none'} stroke={col} strokeWidth={lay.stroke} strokeLinejoin="miter" />
          : <circle cx={c.cx} cy={c.cy} r={r} fill={isBonus?bonusCol:'none'} stroke={col} strokeWidth={lay.stroke} />;
        return <g key={i}>
          {cell}
          {isBonus
            ? <text x={c.cx} y={c.cy} textAnchor="middle" dominantBaseline="central" style={{ fontFamily:FAM_CSS.mont, fontWeight:800, fontSize:(lay.d*0.42)+'px', fill:contrastFor(bonusCol) }}>{el.bonusLabel||'★'}</text>
            : (el.numbered && <text x={c.cx} y={c.cy} textAnchor="middle" dominantBaseline="central" style={{ fontFamily:FAM_CSS.mont, fontWeight:700, fontSize:numSize+'px', fill:col, opacity:.55 }}>{c.n}</text>)}
        </g>;
      })}
    </svg>;
  }
  else if(t==='qr'){
    const light = PE_WHITE.rgb;   /* QR modules always ride on white (paper) so they scan; `surface` frames it */
    /* …so the modules can never take the white: an Auto ink on a surface whose
       text is white (solid, or red/pink/blue/green/purple accent under the
       APCA rule) prints the code in K ink instead of white-on-white.
       Mirrored in print-export.jsx. */
    const qrDark = textCol===PE_WHITE.rgb ? PE_INK.rgb : textCol;
    const eyeCol = peInk(el.eye||'auto', qrDark);
    const logoCol = peInk(el.logoColor||'auto', eyeCol);
    /* code size, position and caption from the shared qrLayout the PDF draws.
       border:0 so it measures from the element's own corner (as the coupon). */
    const ql = qrLayout(el), qrSize = ql.size, cap = ql.cap;
    const echoCol = el.echo ? echoHex(el, docAccent) : null;
    const qStyle = { moduleStyle:el.moduleStyle, eyeStyle:el.eyeStyle, logo:el.logo };
    inner = <div style={box({ padding:0, border:0, position:'relative', overflow:'visible' })}>
      <div style={{ position:'absolute', left:ql.left, top:ql.top, width:qrSize, height:qrSize }}>
        {echoCol && <div style={{ position:'absolute', inset:0, transform:`translate(${el.echoDx||6}px, ${el.echoDy||6}px)` }}>
          <QRView data={el.data} ecl={el.ecl} dark={echoCol} light={light} quiet={el.quiet} {...qStyle} bg="transparent" ghost />
        </div>}
        <div style={{ position:'absolute', inset:0 }}>
          <QRView data={el.data} ecl={el.ecl} dark={qrDark} light={light} quiet={el.quiet} {...qStyle} eye={eyeCol} logoColor={logoCol} />
        </div>
      </div>
      {/* the left pad of one tracking step cancels CSS letter-spacing's trailing
          space, so the caption centres on its letters as the PDF measures them */}
      {cap ? <div style={{ position:'absolute', left:0, top:cap.boxTop, width:el.w, boxSizing:'border-box', paddingLeft:EM(TRACK.label),
        fontFamily:FAM_CSS.mont, fontWeight:700, letterSpacing:EM(TRACK.label), fontSize:cap.size+'px', lineHeight:cap.lineH+'px',
        color:textCol, textAlign:'center', whiteSpace:'pre' }}>{cap.text}</div> : null}
    </div>;
  }
  else if(t==='coupon'){
    /* geometry comes from the shared couponLayout so the PDF can place the same
       four blocks to the point. Absolute, not flex: the layout already did the
       space-between maths, and re-deriving it here is how the two drifted. */
    const lay = couponLayout(el);
    /* border:0 so the blocks measure from the element's own corner — the box's
       transparent border is only a box-model placeholder (the visible rule is
       the SVG overlay), and Chrome floors it to whole pixels, which would slide
       everything a fraction off the geometry the PDF draws. The inset it stood
       for is already in the layout's padding. */
    const at = (b)=>({ position:'absolute', left:b.left+'px', top:b.top+'px' });
    /* overflow visible: a coupon too small for its four blocks spills past the
       border in the PDF, so the studio has to show that spill rather than
       quietly clipping it and looking fine. */
    inner = <div style={box({ padding:0, border:0, position:'relative', overflow:'visible' })}>
      {lay.blocks.map(b=> b.kind==='chip'
        ? <div key={b.key} style={Object.assign(at(b), { fontFamily:FAM_CSS.mont, fontWeight:b.weight, fontSize:b.size+'px',
            lineHeight:(b.h-6)+'px', letterSpacing:b.tracking+'em', padding:'3px '+b.padX+'px',
            color:contrastFor(textCol), background:textCol, whiteSpace:'pre' })}>{b.text}</div>
        : <div key={b.key} style={Object.assign(at(b), { width:lay.maxW+'px', fontFamily:FAM_CSS[b.fam], fontWeight:b.weight,
            fontSize:b.size+'px', lineHeight:b.lineH+'px', letterSpacing:b.tracking+'em', whiteSpace:'pre',
            color:b.key==='heading'?accentText:textCol, opacity:b.opacity!=null?b.opacity:1 })}>{b.lines.join('\n')}</div>
      )}
    </div>;
  }
  else if(t==='block'){
    inner = <div style={{ position:'relative', width:'100%', height:'100%' }}>
      {el.echo && <div style={{ position:'absolute', left:(el.echoDx||8), top:(el.echoDy||8), width:'100%', height:'100%', background:echoHex(el,docAccent), borderRadius:(el.radius||0)+'px' }} />}
      <div style={{ position:'relative', width:'100%', height:'100%', background:accentHex, borderRadius:(el.radius||0)+'px', boxShadow:lift, boxSizing:'border-box' }} />
    </div>;
  }
  else if(t==='image'){
    inner = <ImageEl el={el} els={els} docAccent={docAccent} lift={lift} />;
  }
  else if(t==='slab'){
    /* SVG polygon (NOT clip-path + drop-shadow): a filtered/clipped layer
       rasterises and goes pixelated under rotation — vector polygons stay
       crisp at any angle, and match the PDF exporter's path exactly. */
    let sh = Math.tan((el.angle||0)*Math.PI/180)*el.h; sh=Math.max(-el.w*0.5,Math.min(el.w*0.5,sh));
    const a=Math.abs(sh);
    const pts = sh>=0 ? [[sh,0],[el.w,0],[el.w-sh,el.h],[0,el.h]]
                      : [[0,0],[el.w-a,0],[el.w,el.h],[a,el.h]];
    const toStr = (ox,oy)=> pts.map(p=>`${(p[0]+ox).toFixed(2)},${(p[1]+oy).toFixed(2)}`).join(' ');
    const sSpec = shadowSpec(el);
    inner = <svg viewBox={`0 0 ${el.w} ${el.h}`} width="100%" height="100%" preserveAspectRatio="none" style={{ display:'block', overflow:'visible' }}>
      {sSpec && <polygon points={toStr(sSpec.dx,sSpec.dy)} fill={shadowColRgba(sSpec)} />}
      {el.echo && <polygon points={toStr(el.echoDx||9, el.echoDy||9)} fill={echoHex(el,docAccent)} />}
      <polygon points={toStr(0,0)} fill={accentHex} />
    </svg>;
  }
  else if(t==='stripes'){
    const col = peFill(el.fill||'red', accentHex), bgSolid = el.bg && el.bg!=='none', bg = el.bg==='ink'?PE_INK.rgb:PE_WHITE.rgb;
    const lay = peStripes(el);   // clipped polygon bars — h/v/diag/diag2, matches the PDF
    const bands = (c,k)=> lay.bands.map((b,i)=> <polygon key={k+i} points={b.map(p=>`${p[0].toFixed(2)},${p[1].toFixed(2)}`).join(' ')} fill={c} />);
    inner = <div style={{ width:'100%', height:'100%', overflow:'hidden', boxShadow: bgSolid?lift:'none' }}>
      <svg viewBox={`0 0 ${el.w} ${el.h}`} width="100%" height="100%" preserveAspectRatio="none" style={{ display:'block' }}>
        {bgSolid && <rect x={0} y={0} width={el.w} height={el.h} fill={bg} />}
        {el.echo && <g transform={`translate(${el.echoDx||9} ${el.echoDy||9})`}>{bands(echoHex(el,docAccent),'e')}</g>}
        {bands(col,'')}
      </svg>
    </div>;
  }
  else if(t==='dotfield'){
    const col = peFill(el.fill||'amber', accentHex), bgSolid = el.bg && el.bg!=='none', bg = el.bg==='ink'?PE_INK.rgb:PE_WHITE.rgb;
    const lay = peDots(el);
    inner = <div style={{ width:'100%', height:'100%', background: bgSolid?bg:'transparent', overflow:'hidden', boxShadow: bgSolid?lift:'none' }}>
      <svg viewBox={`0 0 ${el.w} ${el.h}`} width="100%" height="100%" preserveAspectRatio="none" style={{ display:'block' }}>
        {el.echo && <g transform={`translate(${el.echoDx||8} ${el.echoDy||8})`}>{lay.dots.map((p,i)=> dotNode(lay.shape, p, echoHex(el,docAccent), 'e'+i))}</g>}
        {lay.dots.map((p,i)=> dotNode(lay.shape, p, col, i))}
      </svg>
    </div>;
  }
  else if(t==='sticker'){
    const bed = peFill(el.fill!=null?el.fill:'white', accentHex);
    const ringCol = peFill(el.ring!=null?el.ring:'ink', accentHex);
    const ringW = el.ringW!=null?el.ringW:4, rad = stickerRadius(el);
    inner = <div style={{ position:'relative', width:'100%', height:'100%' }}>
      {el.echo && <div aria-hidden="true" style={{ position:'absolute', left:(el.echoDx||7), top:(el.echoDy||7), width:'100%', height:'100%', background:echoHex(el,docAccent), borderRadius:rad }} />}
      <div style={{ position:'relative', width:'100%', height:'100%', background:bed, borderRadius:rad, border: ringW>0?`${ringW}px solid ${ringCol}`:'none', boxShadow:lift, boxSizing:'border-box' }} />
    </div>;
  }
  else if(t==='burst'){
    const col = peFill(el.fill||'amber', accentHex);
    const b = peBurst(el.w, el.h, el.rays||16, 0);
    const hub = el.hub!=null?el.hub:0, hubFill = peFill(el.hubFill||'white', accentHex);
    const wedges = (c,dx,dy,k)=> b.wedges.map((w,i)=> <path key={k+i} d={`M${w.cx+dx} ${w.cy+dy} L${w.p0[0]+dx} ${w.p0[1]+dy} L${w.p1[0]+dx} ${w.p1[1]+dy} Z`} fill={c} />);
    inner = <div style={{ width:'100%', height:'100%', overflow:'hidden' }}>
      <svg viewBox={`0 0 ${el.w} ${el.h}`} width="100%" height="100%" preserveAspectRatio="none" style={{ display:'block' }}>
        {el.echo && wedges(echoHex(el,docAccent), el.echoDx||7, el.echoDy||7, 'e')}
        {wedges(col, 0, 0, '')}
        {hub>0 && <circle cx={b.cx} cy={b.cy} r={b.R*hub} fill={hubFill} />}
      </svg>
    </div>;
  }
  else if(t==='shape'){
    const col = peFill(el.fill!=null?el.fill:'blue', accentHex);
    const strokeCol = peFill(el.strokeColor||'ink', accentHex), sw = el.stroke||0;
    const path = peShape(el.kind||'hexagon', el.w, el.h);
    const _sh = elShadow(el);
    const liftF = _sh!=='none' ? `drop-shadow(${_sh})` : 'none';
    const echoCol = echoHex(el, docAccent), edx=el.echoDx||7, edy=el.echoDy||7;
    const half = sw/2;
    inner = <div style={{ width:'100%', height:'100%', filter:liftF }}>
      <svg viewBox={`0 0 ${el.w} ${el.h}`} width="100%" height="100%" preserveAspectRatio="none" style={{ display:'block', overflow:'visible' }}>
        {el.echo && (path
          ? <path d={path} fill={echoCol} transform={`translate(${edx} ${edy})`} />
          : <ellipse cx={el.w/2+edx} cy={el.h/2+edy} rx={el.w/2} ry={el.h/2} fill={echoCol} />)}
        {path
          ? <path d={path} fill={col} stroke={sw>0?strokeCol:'none'} strokeWidth={sw} strokeLinejoin="round" />
          : <ellipse cx={el.w/2} cy={el.h/2} rx={Math.max(0.5,el.w/2-half)} ry={Math.max(0.5,el.h/2-half)} fill={col} stroke={sw>0?strokeCol:'none'} strokeWidth={sw} />}
      </svg>
    </div>;
  }
  else if(t==='arctext'){
    const col = peFill(el.fill||'ink', accentHex);
    const lay = peArc(el.text, el.w, el.h, { fontSize:el.fontSize, tracking:el.tracking, flip:el.flip, fam:el.fam, weight:el.weight, radiusAdj:el.radiusAdj, upper:el.upper });
    inner = <div style={{ width:'100%', height:'100%' }}>
      <svg viewBox={`0 0 ${el.w} ${el.h}`} width="100%" height="100%" preserveAspectRatio="none" style={{ display:'block', overflow:'visible' }}>
        {lay.glyphs.map((g,i)=>(
          <text key={i} transform={`translate(${g.x} ${g.y}) rotate(${g.deg})`} textAnchor="middle" dominantBaseline="central"
            style={{ fontFamily:famCss(el.fam), fontWeight:el.weight, fontSize:lay.fontSize+'px', fill:col }}>{g.ch}</text>
        ))}
      </svg>
    </div>;
  }
  else if(t==='rule'){
    const col = peFill(el.fill||'ink', accentHex);
    const lay = peRule(el);
    const echoCol = el.echo ? echoHex(el, docAccent) : null;
    const layNodes = (c, dx, dy) => (
      <g transform={(dx||dy)?`translate(${dx} ${dy})`:undefined}>
        {lay.strokes.map((s,i)=><polyline key={'s'+i} points={s.pts.map(p=>p[0]+','+p[1]).join(' ')} fill="none" stroke={c} strokeWidth={lay.w} strokeLinecap={lay.cap} strokeLinejoin="miter" />)}
        {lay.dots.map((d,i)=><circle key={'o'+i} cx={d.x} cy={d.y} r={d.r} fill={c} />)}
        {lay.fills.map((f,i)=><polygon key={'f'+i} points={f.pts.map(p=>p[0]+','+p[1]).join(' ')} fill={c} />)}
      </g>
    );
    inner = <svg viewBox={`0 0 ${el.w} ${el.h}`} width="100%" height="100%" preserveAspectRatio="none" style={{ display:'block', overflow:'visible' }}>
      {echoCol && layNodes(echoCol, el.echoDx||5, el.echoDy||5)}
      {layNodes(col, 0, 0)}
    </svg>;
  }
  else if(t==='inkmark'){
    /* The ink strip / ink square — canon rev 22.08.26 (brand.js INK_MARK).
       Flat cells on the shared inkMarkLayout module grid — the SAME geometry
       the PDF exporter draws — fitted undistorted into the box and centred.
       Stock cells are the PAPER: shown white here, skipped (unprinted) in the
       PDF. No radius, no lift, no echo, no blend — the mark stays flat. */
    const lay = inkMarkLayout(el.form||'strip-v');
    const cells = inkMarkCells(el.form||'strip-v', el.mode||'full');
    const dayAcc = (INK_MARK_DAY_ACCENT||{})[el.day||'fri'] || 'red';
    const m = Math.min(el.w/lay.cols, el.h/lay.rows);
    const ox = (el.w-lay.cols*m)/2, oy = (el.h-lay.rows*m)/2;
    const nameOf = (slot)=> slot[0]==='b' ? cells.bands[+slot.slice(1)] : cells.field[+slot.slice(1)];
    inner = <div style={{ position:'relative', width:'100%', height:'100%' }} aria-hidden="true">
      {lay.boxes.map(b=>(
        <div key={b.slot} style={{ position:'absolute',
          left:ox+b.x*m, top:oy+b.y*m, width:b.w*m, height:b.h*m,
          background:inkMarkHex(nameOf(b.slot), dayAcc, INK_MARK_CELLS_PRINT) }} />
      ))}
    </div>;
  }
  else if(t==='footer'){
    const ink = peFill(el.ink||'ink', accentHex);
    /* Ink mark on the footer — DEFAULT ON (absent prop = on): the footer is
       the print ticket, the brand carrier. Canon (ink-strip.json, poster
       exception): the footer QR carries the SQUARE — 4 modules matching the
       QR's rendered height (module = height/4), butted FLUSH on the QR's
       outer side; the QR's quiet zone is the gap, no rule between.
       square-anchored: ink takes the outer corner, stock stays inner —
       G2 holds with no ground, stock cells are the unprinted paper (the
       same white the QR block leaves). Without a QR, a short strip (majors)
       takes the trailing end at module ≈ band height/4, floors respected.
       Geometry mirrors print-export.jsx EXACTLY — change both or they drift. */
    const markOn = el.mark!=='off';
    /* markForm — 'auto' keeps the classic pairing (square rides the QR, short
       strip otherwise); 'square' / 'strip' (7×2) / 'strip-long' (9×2) force a
       form. markMode recolours (full/majors/ink); ABSENT keeps each form's
       classic ink (square full · strip majors) so saved sheets are unchanged.
       The square stays square-anchored — ink takes the outer corner in every
       mode, stock stays inner, so G2 holds with no ground on the paper. */
    const markForm = el.markForm||'auto';
    const squareMark = markForm==='square' || (markForm==='auto' && !!el.showQR);
    const markMode = el.markMode || (squareMark ? 'full' : 'majors');
    /* FULL 9x2 strip by default (24.08) — 'auto' and 'strip' both resolved to
       the 7x2 short form, so the footer only ever drew the truncated mark.
       Short is now the fallback a caller asks for by name. Mirrors the poster
       ticket and print-export.jsx — change all three or they drift. */
    /* The footer runs from a 105mm card to an A3 board, and all three of its
       parts are fixed-width — wordmark, text block, mark. Below A5 the
       wordmark alone was taking half the band, which pushed the address onto
       a third line here and, worse, straight under the mark in the PDF, where
       drawLineStr does not wrap. So all three scale with the band: the mark
       falls back to the 7x2 short strip on a narrow footer (exactly the case
       "too narrow to hold nine cells" was written for), the wordmark and type
       shrink with the width, and the address drops below ~105mm where it
       cannot be set legibly anyway. An explicit strip / strip-long always
       wins — this only decides what 'auto' does. */
    const fw = el.w;
    const wmH = Math.min(el.h-12, 28, Math.max(13, fw*0.055));
    const fts = Math.max(7, Math.min(10, fw/40));
    const showAddr = !!el.addr && fw >= 300;
    const stripForm = markForm==='strip' ? 'strip-short-h'
                    : markForm==='strip-long' ? 'strip-h'
                    : (fw >= 430 ? 'strip-h' : 'strip-short-h');
    const stripCells = stripForm==='strip-h' ? 9 : 7;
    const stripFloor = INK_MARK.floors[stripForm==='strip-h' ? 'strip' : 'short'];
    const mk = (form, mode, m)=>{
      const lay = inkMarkLayout(form), cells = inkMarkCells(form, mode);
      const nameOf = (slot)=> slot[0]==='b' ? cells.bands[+slot.slice(1)] : cells.field[+slot.slice(1)];
      return <div aria-hidden="true" style={{ position:'relative', flex:'none', width:lay.cols*m, height:lay.rows*m }}>
        {lay.boxes.map(b=>(<div key={b.slot} style={{ position:'absolute', left:b.x*m, top:b.y*m, width:b.w*m, height:b.h*m,
          background:inkMarkHex(nameOf(b.slot), 'red', INK_MARK_CELLS_PRINT) }} />))}
      </div>;
    };
    const qs = Math.min(el.h-6, 56);
    const stripM = Math.max(stripFloor,
      Math.min(Math.round(el.h/4), Math.floor((el.h-6)/2), Math.floor(el.w*(el.showQR ? 0.20 : (stripForm==='strip-h'?0.34:0.28))/stripCells)));
    const sqM = Math.max(INK_MARK.floors.square, Math.floor((el.h-6)/4));
    inner = <div style={{ width:'100%', height:'100%', display:'flex', alignItems:'center', gap:14, paddingTop: el.rule!==false?6:0, borderTop: el.rule!==false?`2.5px solid ${PE_INK.rgb}`:'none', boxSizing:'border-box', boxShadow:lift }}>
      <WordmarkSVG height={wmH} color={ink} />
      {/* nowrap: the address is one line or it is not shown. Letting it wrap
          is what made the A5 standee's footer three lines deep. */}
      <div style={{ flex:'1 1 auto', minWidth:0, fontFamily:FAM_CSS.mont, fontWeight:700, textTransform:'uppercase', letterSpacing:EM(TRACK.button), fontSize:fts+'px', color:ink, lineHeight:1.4, whiteSpace:'nowrap' }}>
        <div>{el.site}</div>{showAddr ? <div style={FACT(fts+'px', { fontWeight:500, opacity:.72 })}>{el.addr}</div> : null}
      </div>
      {el.showQR ? <div style={{ flex:'none', display:'flex', alignItems:'center', gap: (markOn && !squareMark) ? 10 : 0 }}>
        {markOn && !squareMark ? mk(stripForm, markMode, stripM) : null}
        <div style={{ width:qs, height:qs }}><QRView data={el.qrData||'https://realitydn.com'} ecl="M" dark={PE_INK.rgb} light={PE_WHITE.rgb} quiet={true} /></div>
        {markOn && squareMark ? mk('square-anchored', markMode, qs/4) : null}
      </div> : (markOn ? (squareMark ? mk('square-anchored', markMode, sqM) : mk(stripForm, markMode, stripM)) : null)}
    </div>;
  }
  else if(t==='wordmark'){
    inner = <div style={box({ alignItems:'center', padding:0, boxShadow:'none' })}><WordmarkSVG height={Math.min(el.h, el.w*0.16)} color={peFill(el.ink||'ink', accentHex)} /></div>;
  }
  else if(t==='badge'){
    inner = <div style={Object.assign(box({ alignItems:'center', justifyContent:'center', gap:2, padding:'8px 6px' }))}>
      {el.top ? <div style={{ fontFamily:FAM_CSS.mont, fontWeight:700, textTransform:'uppercase', letterSpacing:EM(TRACK.label), fontSize:Math.min(el.w*0.11,14)+'px', color:textCol }}>{el.top}</div> : null}
      {el.big ? <div style={{ fontFamily:FAM_CSS.mont, fontWeight:800, textTransform:'uppercase', fontSize:Math.min(el.w*0.30,42)+'px', lineHeight:.9, color:textCol }}>{el.big}</div> : null}
      {el.sub ? <div style={{ fontFamily:FAM_CSS.mont, fontWeight:700, textTransform:'uppercase', letterSpacing:EM(TRACK.label), fontSize:Math.min(el.w*0.085,11)+'px', color:textCol }}>{el.sub}</div> : null}
    </div>;
  }
  else if(t==='seal'){
    const col = peFill(el.fill||'ink', accentHex), R=Math.min(el.w,el.h);
    inner = <div style={{ position:'relative', width:'100%', height:'100%', borderRadius:'50%', border:`2px solid ${col}`, display:'flex', alignItems:'center', justifyContent:'center', boxShadow:lift, boxSizing:'border-box' }}>
      <div style={{ position:'absolute', inset:'6px', borderRadius:'50%', border:`1px solid ${col}` }} />
      <div style={{ fontFamily:FAM_CSS.mont, fontWeight:800, fontSize:Math.min(R*0.42,46)+'px', color:col, lineHeight:1 }}>{el.big||'★'}</div>
      {el.top ? <div style={{ position:'absolute', top:R*0.14, left:0, right:0, textAlign:'center', fontFamily:FAM_CSS.mont, fontWeight:700, textTransform:'uppercase', letterSpacing:EM(TRACK.label), fontSize:Math.min(R*0.10,11)+'px', color:col }}>{el.top}</div> : null}
      {el.sub ? <div style={{ position:'absolute', bottom:R*0.14, left:0, right:0, textAlign:'center', fontFamily:FAM_CSS.mont, fontWeight:700, textTransform:'uppercase', letterSpacing:EM(TRACK.label), fontSize:Math.min(R*0.09,10)+'px', color:col }}>{el.sub}</div> : null}
    </div>;
  }
  else if(t==='marquee'){
    const sep = ' '+(el.sep||'★')+' ', unit = (el.text||'Reality').toUpperCase()+sep;
    const reps = Math.max(3, Math.ceil(el.w/Math.max(40,(el.fontSize||15)*6)));
    /* strip pinned LEFT (alignItems on the column cross-axis) so the screen
       matches the PDF, which draws the repeat from x=6. */
    inner = <div style={box({ alignItems:'flex-start', justifyContent:'center', padding:'0 6px' })}>
      <div style={{ fontFamily:FAM_CSS.mont, fontWeight:800, textTransform:'uppercase', letterSpacing:EM(TRACK.label), fontSize:(el.fontSize||15)+'px', color:textCol, whiteSpace:'nowrap', overflow:'hidden', maxWidth:'100%' }}>{unit.repeat(reps)}</div>
    </div>;
  }
  else if(t==='arrow'){
    inner = <div style={box({ flexDirection:'column', alignItems:'center', gap:4, padding:0, boxShadow:'none' })}>
      {/* the glyph is the sign — it takes the label's colour, so an Auto arrow
          reads on a fill the way its label does (mirrored in print-export) */}
      <div style={{ flex:'1 1 auto', width:'100%', minHeight:0, transform:`rotate(${ARROW_ROT[el.dir||'right']}deg)` }}><ArrowGlyph color={textCol} /></div>
      {el.label ? <div style={{ fontFamily:FAM_CSS.mont, fontWeight:800, textTransform:'uppercase', letterSpacing:EM(TRACK.sign), fontSize:(el.fontSize||18)+'px', color:textCol }}>{el.label}</div> : null}
    </div>;
  }
  else if(t==='contact'){
    inner = <div style={box({ alignItems: el.align==='center'?'center':el.align==='right'?'flex-end':'flex-start', padding:0, boxShadow:'none' })}>
      <div style={{ fontFamily:FAM_CSS.mont, fontWeight:700, textTransform:'uppercase', letterSpacing:EM(TRACK.button), fontSize:(el.fontSize||11)+'px', color:textCol, textAlign:el.align, lineHeight:1.5 }}>
        {el.site}{el.addr ? <span style={FACT((el.fontSize||11)+'px', { display:'block', fontWeight:500, opacity:.72 })}>{el.addr}</span> : null}
      </div>
    </div>;
  }

  const borderNode = _borderW>0 ? borderOverlay(el.w, el.h, _borderW, _borderCol, el.borderPattern||'solid', el.radius||0) : null;
  return <div data-elid={el.id} style={wrap} onPointerDown={(e)=>onElPointerDown(e, el)}>{inner}{borderNode}</div>;
}

export { PrintElement };

/* ============================================================
   REALITY POSTER STUDIO — the umbrella tag ("Reality Hits presents:")
   A date that belongs to one of the umbrella series below starts its poster
   with a small tag over the title, reading as the lead-in to its name.
   (Donald 23.12.26, for Karaoke, Hitster and Hitster Bingo.)

   Pure on purpose — no React, no DOM, no imports — so scripts/selftest.mjs
   runs it as it ships. The queue (hooks/useQueue.js) hands it the Studio's own
   makeElement / FORMATS / resolveElements as `kit`.
   ============================================================ */

/* Umbrella series slug (app.realitydn.com/series/<slug>) → the tag: its words,
   and the logo that goes before them if it has one (drawn by
   elements/umbrella-logo.jsx). Another umbrella is one more line here. */
const UMBRELLA_TAGS = {
  'reality-hits': { words:'Reality Hits presents:', logo:'reality-hits' },
};
const logoOf = slug => (slug && Object.prototype.hasOwnProperty.call(UMBRELLA_TAGS, slug) && UMBRELLA_TAGS[slug].logo) || null;
/* the logo's width and the space after it, in ems of the tag's type */
const LOGO_SIZE = 1.3, LOGO_GAP = 0.4;

/* The umbrella a feed event sits under, or null. Read off the series PAGE's
   slug, never a title: special editions are called "Ho Ho Ho-Ke!", and a series
   can be renamed. seriesUrl covers a date filed straight under the umbrella. */
function umbrellaOf(ev){
  const urls = [ev && ev.parentSeriesUrl, ev && ev.seriesUrl];
  for(const u of urls){
    const m = /\/series\/([^/?#]+)/.exec(u || '');
    if(m && Object.prototype.hasOwnProperty.call(UMBRELLA_TAGS, m[1])) return m[1];
  }
  return null;
}

/* Is it on the poster already? By its marker (so re-worded still counts), or
   because somebody typed the same words into any text on the poster. */
const lettersOf = s => String(s).toLowerCase().replace(/[^\p{L}\p{N}]+/gu, ' ').trim();
function hasUmbrellaTag(elements, slug){
  const words = ' '+lettersOf(UMBRELLA_TAGS[slug].words)+' ';
  return (elements||[]).some(el=> !!el && (el.presents===slug
    || Object.keys(el).some(k=> typeof el[k]==='string' && el[k].length<2000 && (' '+lettersOf(el[k])+' ').indexOf(words)>=0)));
}

/* ---- where it goes ---------------------------------------------------------
   Straight above the title, on the title's own line and tilt, as near as it
   fits. Boxes are rotated rectangles { cx, cy, w, h, rot }. */
const SIZES = [ { w:405, h:68, fontSize:32 }, { w:338, h:56, fontSize:26 }, { w:292, h:50, fontSize:22 } ];
const GAP = 16, EDGE = 20;                                     // to its neighbours · to the frame
/* what the tag may lie on: pictures and flat ink. Everything else is read. */
const GROUND = { photo:1, block:1, shape:1, rule:1, burst:1, icon:1 };
const FACTS = { title:1, when:1, cost:1 };

const rad = d => (d||0)*Math.PI/180;
function corners(b){
  const c = Math.cos(rad(b.rot)), s = Math.sin(rad(b.rot)), x = b.w/2, y = b.h/2;
  return [[-x,-y],[x,-y],[x,y],[-x,y]].map(([u,v])=>[b.cx+u*c-v*s, b.cy+u*s+v*c]);
}
/* separating axes, with `gap` of clear space demanded between the two */
function touches(a, b, gap){
  const A = corners(a), B = corners(b);
  return [a.rot, (a.rot||0)+90, b.rot, (b.rot||0)+90].every(d=>{
    const x = Math.cos(rad(d)), y = Math.sin(rad(d));
    const pa = A.map(p=>p[0]*x+p[1]*y), pb = B.map(p=>p[0]*x+p[1]*y);
    return Math.max(...pa)+gap > Math.min(...pb)+0.01 && Math.max(...pb)+gap > Math.min(...pa)+0.01;
  });
}
const boxOf = el => ({ cx:el.x+el.w/2, cy:el.y+el.h/2, w:el.w, h:el.h, rot:el.rot||0 });

/* The title's real extent. Its box says little: a bare title is centred in it,
   and one set too big runs out of the top and the bottom. So count the lines.
   `measure(text, px, weight, tracking)` is the browser's; without it (tests, or
   the font not in yet) a width on the wide side for Montserrat capitals. */
const guess = (text, px, weight, tracking) => text.length*px*(0.74+tracking);
function lineCount(text, avail, width){
  let lines = 0, widest = 0;
  String(text).split('\n').forEach(par=>{
    let cur = '';
    par.split(/\s+/).filter(Boolean).forEach(word=>{
      const next = cur ? cur+' '+word : word;
      if(cur && width(next)>avail){ lines++; widest = Math.max(widest, width(cur)); cur = word; }
      else cur = next;
    });
    lines++; widest = Math.max(widest, width(cur));
  });
  return { lines, widest };
}
function titleBox(el, measure){
  const box = boxOf(el);
  if(el.orient==='v' || !String(el.text||'').trim()) return box;
  const m = measure || guess, up = s=>String(s).toUpperCase();
  const card = !!el.surface && el.surface!=='none';
  const inset = el.textInset!=null ? el.textInset : (card ? 26 : 0);
  const avail = Math.max(40, el.w - inset - (card ? 26 : 0));
  const fs = el.fontSize||100, track = el.letterSpacing!=null ? el.letterSpacing : 0.015;
  let lh = el.lineHeight!=null ? el.lineHeight : 0.84;
  if(/[^\x00-\x7f]/.test(el.text)) lh = Math.max(lh, 1.08);     // Vietnamese capitals carry their marks above
  const t = lineCount(el.text, avail, s=>m(up(s), fs, el.weight||800, track));
  let h = t.lines*fs*lh, w = t.widest;
  if(el.subtitle && String(el.subtitle).trim()){
    const ss = (el.subSize!=null ? el.subSize : 30)*(el._boost||1);
    const s = lineCount(el.subtitle, avail, x=>m(up(x), ss, el.subWeight||600, el.subTracking!=null ? el.subTracking : 0.025));
    h += s.lines*ss*1.15 + fs*(({ tight:0.04, snug:0.16, roomy:0.36 })[el.subLayout]||0.16);
    w = Math.max(w, s.widest);
    if(el.subLayout==='split') h = Math.max(h, el.h);
  }
  /* an effect prints past the letters (title-fx.jsx); Tiles and Tape set taller
     lines, and Repeat fills the whole box */
  if(el.titleFx && el.titleFx!=='none'){
    if(el.titleFx==='tiles' || el.titleFx==='tape') h = Math.max(h, t.lines*fs*1.6);
    h += fs*0.3; w += fs*0.3;
    if(el.titleFx==='repeat') h = Math.max(h, el.h);
  }
  if(card) return Object.assign(box, { h:Math.max(el.h, h), inset });
  const dx = el.align==='center' ? 0 : el.align==='right' ? (el.w-inset-w/2)-el.w/2 : (inset+w/2)-el.w/2;
  const r = rad(box.rot);
  return { cx:box.cx+dx*Math.cos(r), cy:box.cy+dx*Math.sin(r), w, h, rot:box.rot };
}

/* What a tag has to fit among on one format's resolved elements: the title's
   extent, and whether a box is on the sheet and clear — of everything there is
   to read, or (`facts`) of only the title and the chips. */
function around(els, frame, k, measure){
  const shown = (els||[]).filter(e=>e && !e.hidden && !GROUND[e.type]);
  const title = shown.filter(e=>e.type==='title').sort((a,b)=>(b.fontSize||0)-(a.fontSize||0))[0] || null;
  const T = title ? titleBox(title, measure) : { cx:frame.w/2, cy:frame.h*0.3, w:900*k, h:1, rot:0 };
  const block = shown.map(e=>({ fact:!!FACTS[e.type], b:e===title ? T : e.type==='title' ? titleBox(e, measure) : boxOf(e) }));
  const inside = b => corners(b).every(p=>p[0]>=EDGE-0.5 && p[0]<=frame.w-EDGE+0.5 && p[1]>=EDGE-0.5 && p[1]<=frame.h-EDGE+0.5);
  const free = (b, facts) => inside(b) && !block.some(o=>(!facts || o.fact) && touches(b, o.b, GAP*k-1));
  return { title, T, free };
}

/* The best spot on one format → { x, y, w, h, rot, fontSize }. `k` is that
   format's scale (the Story boost); `logo`, whether the tag carries one. */
function placeTag(els, frame, k, measure, logo){
  const { title, T, free } = around(els, frame, k, measure);
  const align = (title && title.align) || 'left';
  /* a card run out to the sheet's edge: line up with its words, not its rim */
  const inset = T.inset && !T.rot && (align==='right' ? T.cx+T.w/2>frame.w-EDGE : T.cx-T.w/2<EDGE) ? T.inset : 0;
  const sizes = SIZES.map((s,i)=>({ w:(s.w+(logo ? s.fontSize*(LOGO_SIZE+LOGO_GAP) : 0))*k, h:s.h*k, fontSize:s.fontSize*k, cost:i*60 }));
  const out = (b, s) => ({ x:Math.round(b.cx-b.w/2), y:Math.round(b.cy-b.h/2), w:Math.round(s.w), h:Math.round(s.h), rot:b.rot, fontSize:Math.round(s.fontSize) });

  /* a list that must stay clear, then — on a sheet too full for that — only
     the title and the chips */
  for(const facts of [false, true]){
    let best = null;
    const offer = (b, s, cost) => { if((!best || cost<best.cost) && free(b, facts)) best = { cost, at:out(b, s) }; };
    /* 1 · on the title's line, sliding up (past a chip row if there is one) */
    const rot = Math.abs(T.rot)<=35 ? T.rot : 0, c = Math.cos(rad(rot)), sn = Math.sin(rad(rot));
    for(const s of sizes){
      const edge = align==='center' ? 0 : align==='right' ? T.w/2-inset-s.w/2 : s.w/2-T.w/2+inset;
      for(let up = 0; up<=frame.h; up += 10) for(let side = -600; side<=600; side += 20){
        const cost = up + Math.abs(side)*0.6 + s.cost;
        if(best && cost>=best.cost) continue;
        const u = edge+side, v = -(T.h/2 + GAP*k + s.h/2 + up);
        offer({ cx:T.cx+u*c-v*sn, cy:T.cy+u*sn+v*c, w:s.w, h:s.h, rot }, s, cost);
      }
    }
    if(best) return best.at;
    /* 2 · anywhere free, nearest the title */
    for(const s of sizes) for(let y = EDGE+s.h/2; y<=frame.h-EDGE-s.h/2; y += 15) for(let x = EDGE+s.w/2; x<=frame.w-EDGE-s.w/2; x += 15)
      offer({ cx:x, cy:y, w:s.w, h:s.h, rot:0 }, s, Math.abs(y-T.cy)+Math.abs(x-T.cx)*0.6+s.cost);
    if(best) return best.at;
  }
  const s = sizes[sizes.length-1];
  return out({ cx:EDGE+s.w/2, cy:EDGE+s.h/2, w:s.w, h:s.h, rot:0 }, s);
}

/* A tag from before its umbrella had a logo: make room for it. The box grows
   away from the edge its title lines up on, else from its middle, else from the
   other edge; with no room for any of those it is placed afresh. */
function widenTag(tag, els, frame, k, measure){
  const { title, free } = around(els, frame, k, measure);
  const dw = Math.round((tag.fontSize||32)*(LOGO_SIZE+LOGO_GAP)), b = boxOf(tag), r = rad(b.rot);
  const sides = title && title.align==='right' ? [-1, 0, 1] : title && title.align==='center' ? [0, 1, -1] : [1, 0, -1];
  for(const s of sides){
    const g = { cx:b.cx+s*dw/2*Math.cos(r), cy:b.cy+s*dw/2*Math.sin(r), w:b.w+dw, h:b.h, rot:b.rot };
    if(free(g, true)) return { x:Math.round(g.cx-g.w/2), y:Math.round(g.cy-g.h/2), w:Math.round(g.w), h:tag.h, rot:b.rot, fontSize:tag.fontSize };
  }
  return placeTag(els, frame, k, measure, true);
}
/* Give each format its own spot for `tag` where the Master's won't do.
   want(resolved tag, the other resolved elements, frame, scale) → layout. */
function perFormat(poster, elements, overrides, tag, kit, want){
  const doc = Object.assign({}, poster, { elements, overrides }), next = Object.assign({}, overrides);
  Object.keys(kit.formats).forEach(f=>{
    const r = kit.resolve(doc, f), mine = r.find(e=>e.id===tag.id);
    const w = want(mine, r.filter(e=>e!==mine), kit.formats[f], mine._boost||1, f);
    if(['x','y','w','h','rot','fontSize'].every(p=>Math.abs((w[p]||0)-(mine[p]||0))<=(p==='x'||p==='y' ? 12 : 2))) return;
    next[f] = Object.assign({}, next[f], { [tag.id]:Object.assign({}, (next[f]||{})[tag.id], w) });
  });
  return next;
}

/* Add the tag to a poster being started from `ev`. `poster` is { elements,
   overrides, masterFormat, storyBoost, storyScale }; `offered` is the umbrella
   the poster's last save was already given a tag for (eventRef.presents) — if
   it isn't there now, somebody took it off, and off it stays.
   Its logo likewise: a tag with no `logo` at all was saved before there was one
   and gets it; 'none' is somebody's Off and stays.
   Nothing already on the poster moves: the tag is appended, and each format
   where the Master's spot wouldn't do gets a spot of its own. Returns
   { elements, overrides, presents } — `presents` goes on the new eventRef. */
function addUmbrellaTag(poster, ev, offered, kit){
  const slug = umbrellaOf(ev);
  const same = { elements:poster.elements, overrides:poster.overrides||{}, presents:slug };
  if(!slug) return same;
  const mf = poster.masterFormat || '4x5', logo = logoOf(slug);
  const old = logo && poster.elements.find(e=>e && e.presents===slug && e.type==='tagline');
  if(old && old.logo===undefined){
    /* where the old one sat in each format, before the Master's box grows */
    const was = {}, plain = Object.assign({}, poster, { overrides:same.overrides });
    Object.keys(kit.formats).forEach(f=>{ was[f] = kit.resolve(plain, f).find(e=>e.id===old.id); });
    const grown = Object.assign({}, old, { logo }, widenTag(old, poster.elements.filter(e=>e!==old), kit.formats[mf], 1, kit.measure));
    const elements = poster.elements.map(e=>e===old ? grown : e);
    return Object.assign(same, { elements, overrides:perFormat(poster, elements, same.overrides, old, kit,
      (mine, rest, frame, k, f)=>widenTag(was[f], rest, frame, k, kit.measure)) });
  }
  if(offered===slug || hasUmbrellaTag(poster.elements, slug)) return same;
  const at = placeTag(poster.elements, kit.formats[mf], 1, kit.measure, !!logo);
  const tag = Object.assign(kit.make('tagline', at.x, at.y), at,
    { text:UMBRELLA_TAGS[slug].words, presents:slug, weight:700, surface:'paper', align:'center', textInset:null }, logo ? { logo } : null);
  const elements = poster.elements.concat([tag]);
  return { elements, presents:slug, overrides:perFormat(poster, elements, same.overrides, tag, kit,
    (mine, rest, frame, k)=>placeTag(rest, frame, k, kit.measure, !!logo)) };
}

export { UMBRELLA_TAGS, LOGO_SIZE, LOGO_GAP, logoOf, umbrellaOf, hasUmbrellaTag, placeTag, titleBox, touches, boxOf, addUmbrellaTag };

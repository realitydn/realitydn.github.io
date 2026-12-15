/* ============================================================
   REALITY PRINT STUDIO — bottle labels (15.12.26)
   ------------------------------------------------------------
   Labels for the bar's pre-batch cocktail, syrup and infusion
   bottles: the square stainless-clasp swing-tops, 1 L / 500 ml /
   250 ml. The house rule is "label every bottle with the name and
   the date it was made; no label, it's thrown away; oldest to the
   front", and the weekly syrup shelf audit reads these.

   Staff-facing, at a cold bar mid-service, so:
     · the English name is the biggest thing and reads from ~1 m;
       the Vietnamese name sits under it;
     · the KIND is a band across the top, in words AND colour —
       batch purple · syrup amber · infusion green (minors in their
       menu-section lane; text by the APCA rule: white on purple and
       green, K ink on amber);
     · a printed POUR (one drink's measure) on batches;
     · two write-on boxes, MADE and INITIALS, sized for a marker;
     · a white edge all round, so a crooked cut never shows a band.

   One layout function, `bottleLabel(item)`, lays a label out from
   its bottle size (print-paper.js SIZES lb1l/lb500/lb250 — change
   the millimetres there once the bottles are measured). It builds
   the Bottle labels templates (a new syrup = open "Syrup · 500 ml",
   type the name, Gang on A4) and the whole set (BOTTLE_LABEL_SET →
   PrintExport.labelSheets → A4 sheets with cut marks).

   Names are the drinks book's (REALITYApp data/drinks, origin/main
   15.12.26): syrups.seed.json + specs.seed.json components. A long
   name breaks onto two lines with a \n — the Studio's name box
   does the same when you press Enter.
   ============================================================ */
import { SIZES, PT_PER_MM } from './print-paper.js';

const KINDS = {
  batch:    { fill:'purple', ink:'white', en:'Batch',    vi:'Pha sẵn' },
  syrup:    { fill:'amber',  ink:'ink',   en:'Syrup',    vi:'Siro' },
  infusion: { fill:'green',  ink:'white', en:'Infusion', vi:'Ngâm' },
};

/* Rough Montserrat ExtraBold advance widths in em — only for sizing the
   name's BOX; the type itself is fitted by the renderers (fit:true), which
   measure the real face. */
function emWidth(str, tracking){
  let w = 0;
  for(const ch of str){
    if(ch===' ') w += 0.28;
    else if('ilj.,:;\'!|'.includes(ch)) w += 0.3;
    else if('trf-'.includes(ch)) w += 0.43;
    else if('mw'.includes(ch)) w += 0.93;
    else if('MW'.includes(ch)) w += 0.98;
    else if(ch>='A' && ch<='Z') w += 0.76;
    else if(ch>='0' && ch<='9') w += 0.66;
    else w += 0.63;
    w += tracking;
  }
  return w;
}
const clamp = (v,a,b)=> Math.max(a, Math.min(b, v));
const r1 = v=> Math.round(v*10)/10;

/* item: { kind, size, name, vi, pour, blank } → { size, orient, accent, els }
   (the terse template shape print-templates.js buildTemplate expands). */
function bottleLabel(item){
  const k = KINDS[item.kind] || KINDS.syrup;
  const [wmm, hmm] = (SIZES[item.size] || SIZES.lb500).mm;
  const P = PT_PER_MM, W = wmm*P, H = hmm*P;
  const m = 3*P, iw = W - m*2;                       // the white edge, all round
  const gap = clamp(0.024*H, 2*P, 3*P);
  const els = [];
  const fieldFs = r1(clamp(0.024*H, 6.5, 8));         // the small labels on the write-on boxes
  const pad = clamp(0.016*H, 3.5, 5.5);
  const fieldLabel = (x, y, w, en, vi)=>{
    els.push({ type:'kicker', x:x+pad, y:y+pad, w:w-pad*2, h:r1(fieldFs*1.2), p:{ text:en, fontSize:fieldFs, ink:'ink', fill:'ink', tracking:0.1, leading:1 } });
    if(vi) els.push({ type:'body', x:x+pad, y:r1(y+pad+fieldFs*1.2), w:w-pad*2, h:r1(fieldFs*1.3), p:{ text:vi, fam:'mont', weight:500, fontSize:fieldFs, ink:'ink', leading:1.1 } });
  };
  const box = (x, y, w, h)=> els.push({ type:'block', x, y, w:r1(w), h:r1(h), p:{ fill:'white', border:1.5 } });

  /* 1 · the kind band */
  const bandH = r1(clamp(0.105*H, 7.5*P, 11.5*P));
  const bandFs = Math.round(bandH*0.38*2)/2, bandPad = r1(bandH*0.34);
  els.push({ type:'block', x:m, y:m, w:r1(iw), h:bandH, p:{ fill:k.fill, border:0 } });
  els.push({ type:'kicker', x:r1(m+bandPad), y:m, w:r1(iw-bandPad*2), h:bandH, p:{ text:k.en+' · '+k.vi, fontSize:bandFs, weight:800, ink:k.ink, fill:k.fill, leading:1 } });

  /* 2 · the wordmark, bottom left, on bare stock */
  /* the wordmark path is 512 × 84 with the letters at ~73–439, drawn centred
     at height min(h, 0.16w): size the box so the LETTERS start on the margin */
  const wmS = iw*0.3/365, wmH = r1(84*wmS), wmY = r1(H-m-wmH);
  els.push({ type:'wordmark', x:r1(m-80*wmS), y:wmY, w:r1(525*wmS), h:wmH, p:{ ink:'ink' } });

  /* 3 · MADE + INITIALS, side by side, above the wordmark */
  const fH = r1(clamp(0.15*H, 12*P, 16*P)), fY = r1(wmY-gap-fH);
  const byW = r1(iw*0.44), madeW = r1(iw-byW-gap);
  box(m, fY, madeW, fH);           fieldLabel(m, fY, madeW, 'Made', 'Ngày làm');
  box(m+madeW+gap, fY, byW, fH);   fieldLabel(m+madeW+gap, fY, byW, 'Initials', 'Người làm');

  /* 4 · POUR (batches): a ruled row, label left, the measure right */
  let zoneBot = fY - gap;
  if(item.kind==='batch'){
    const rowH = r1(clamp(0.1*H, 8*P, 11*P)), rowY = r1(zoneBot-rowH);
    els.push({ type:'block', x:m, y:rowY, w:r1(iw), h:1.5, p:{ fill:'ink', border:0 } });
    const lblW = r1(iw*0.4);
    els.push({ type:'kicker', x:m, y:rowY+1.5, w:lblW, h:r1(fieldFs*1.2+1), p:{ text:'Pour', fontSize:fieldFs, ink:'ink', fill:'ink', tracking:0.1, leading:1 } });
    els.push({ type:'body', x:m, y:r1(rowY+1.5+fieldFs*1.3), w:lblW, h:r1(fieldFs*1.3), p:{ text:'Rót', fam:'mont', weight:500, fontSize:fieldFs, ink:'ink', leading:1.1 } });
    const valFs = Math.round(rowH*0.78);
    if(item.blank){
      const bw = r1(iw*0.5), bx = r1(m+iw-bw), by = r1(rowY+gap*0.6), bh = r1(rowH-gap*0.6);
      box(bx, by, bw, bh);
      els.push({ type:'body', x:bx+pad, y:by, w:bw-pad*2, h:bh, p:{ text:'ml', fam:'grot', weight:500, fontSize:Math.round(valFs*0.5), ink:'ink', align:'right', leading:1 } });
    } else {
      els.push({ type:'headline', x:r1(m+lblW), y:rowY+1.5, w:r1(iw-lblW), h:r1(rowH-1.5), p:{ text:(item.pour||'')+' ml', fam:'grot', weight:500, fontSize:valFs, upper:false, align:'right', ink:'ink', fill:'ink', tracking:0, leading:1 } });
    }
    zoneBot = rowY - gap;
  }

  /* 5 · the name (EN, biggest) and the Vietnamese under it, centred in what's left */
  const zoneTop = m + bandH + gap, zoneH = zoneBot - zoneTop;
  const viFs = r1(clamp(0.036*H, 8, 12)), viH = r1(viFs*1.3), viGap = r1(gap*0.6);
  if(item.blank){
    box(m, zoneTop, iw, zoneH);
    fieldLabel(m, zoneTop, iw, 'Name', 'Tên');
  } else {
    const lines = String(item.name||'').split('\n'), n = lines.length, lead = 0.92, tr = 0.025;
    const maxEm = Math.max.apply(null, lines.map(l=> emWidth(l, tr)));
    const sizeCap = Math.min(0.17*H, (zoneH - viGap - viH)/(n*lead*1.1));   // the ceiling — fitMax
    const est = Math.min(sizeCap, iw*0.96/Math.max(1, maxEm));
    const nameH = r1(n*lead*est + est*0.2);
    const groupH = nameH + viGap + viH, gy = r1(zoneTop + (zoneH-groupH)/2);
    els.push({ type:'headline', x:m, y:gy, w:r1(iw), h:nameH, p:{ text:item.name, fontSize:Math.round(est), fitMax:r1(sizeCap), fit:true, weight:800, upper:false, align:'left', leading:lead, ink:'ink', fill:'ink' } });
    els.push({ type:'body', x:m, y:r1(gy+nameH+viGap), w:r1(iw), h:viH, p:{ text:item.vi||'', fam:'mont', weight:500, fontSize:viFs, ink:'ink', leading:1.1 } });
  }
  return { size:item.size, orient:'portrait', accent:k.fill, els };
}

/* THE SET (15.12.26) — two labels per item, plus spares, for ~14 × 1 L,
   16 × 500 ml and 2 × 250 ml bottles. Counts are chosen to fill whole A4
   sheets: four sheets of 4 × 1 L (+ two 250 ml turned into the strip under
   them) and three of 9 × 500 ml. Pours are one drink's measure. */
const BOTTLE_LABEL_SET = [
  /* batches · 1 L */
  { kind:'batch', size:'lb1l', name:'Negroni',               vi:'Mẻ pha sẵn Negroni',        pour:100, n:2 },
  { kind:'batch', size:'lb1l', name:'Old-\nFashioned',       vi:'Mẻ pha sẵn Old-Fashioned',  pour:90,  n:2 },
  { kind:'batch', size:'lb1l', name:'Long Island\nIced Tea', vi:'Mẻ pha sẵn Long Island',    pour:85,  n:2 },
  { kind:'batch', size:'lb1l', name:'Virtual\nReality',      vi:'Mẻ pha sẵn Virtual Reality', pour:100, n:2 },
  { kind:'batch', size:'lb1l', name:'Le Botanique',          vi:'Mẻ pha sẵn Le Botanique',   pour:100, n:2 },
  { kind:'batch', size:'lb1l', name:'Clockwork\nOrange',     vi:'Mẻ ngâm quế',               pour:60,  n:2 },
  /* infusion · 1 L */
  { kind:'infusion', size:'lb1l', name:'Lime-pepper\ntequila', vi:'Tequila ngâm chanh tiêu', n:2 },
  /* blanks · 1 L (write the name and pour) */
  { kind:'batch', size:'lb1l', blank:true, n:2 },
  /* 250 ml — they ride the strip under the 1 L labels */
  { kind:'syrup', size:'lb250', name:'Rose', vi:'Siro hoa hồng', n:4 },
  { kind:'syrup', size:'lb250', blank:true, n:4 },
  /* syrups · 500 ml */
  { kind:'syrup', size:'lb500', name:'Simple',     vi:'Siro đường',      n:2 },
  { kind:'syrup', size:'lb500', name:'Honey',      vi:'Siro mật ong',    n:2 },
  { kind:'syrup', size:'lb500', name:'Coconut',    vi:'Siro dừa',        n:2 },
  { kind:'syrup', size:'lb500', name:'Pomelo',     vi:'Siro bưởi',       n:2 },
  { kind:'syrup', size:'lb500', name:'Mango\npassion fruit', vi:'Siro xoài chanh dây', n:2 },
  { kind:'syrup', size:'lb500', name:'Cinnamon',   vi:'Siro quế',        n:2 },
  { kind:'syrup', size:'lb500', name:'Lavender',   vi:'Siro oải hương',  n:2 },
  { kind:'syrup', size:'lb500', name:'Lemon',      vi:'Siro chanh',      n:2 },
  { kind:'syrup', size:'lb500', name:'Orgeat',     vi:'Siro hạnh nhân (orgeat)', n:2 },
  { kind:'syrup', size:'lb500', name:'Aloe vera',  vi:'Siro nha đam',    n:2 },
  { kind:'syrup', size:'lb500', name:'Grenadine',  vi:'Siro lựu (grenadine)', n:2 },
  { kind:'syrup', size:'lb500', blank:true, n:5 },
];

/* The Bottle labels templates: one of each kind and size, plus the blanks. */
const BOTTLE_LABEL_TEMPLATES = [
  { id:'bl-batch-1l',    name:'Batch · 1 L',       item:{ kind:'batch',    size:'lb1l',  name:'Negroni', vi:'Mẻ pha sẵn Negroni', pour:100 } },
  { id:'bl-infusion-1l', name:'Infusion · 1 L',    item:{ kind:'infusion', size:'lb1l',  name:'Lime-pepper\ntequila', vi:'Tequila ngâm chanh tiêu' } },
  { id:'bl-syrup-500',   name:'Syrup · 500 ml',    item:{ kind:'syrup',    size:'lb500', name:'Simple', vi:'Siro đường' } },
  { id:'bl-syrup-250',   name:'Syrup · 250 ml',    item:{ kind:'syrup',    size:'lb250', name:'Rose', vi:'Siro hoa hồng' } },
  { id:'bl-blank-1l',    name:'Blank batch · 1 L', item:{ kind:'batch',    size:'lb1l',  blank:true } },
  { id:'bl-blank-inf-1l',name:'Blank infusion · 1 L', item:{ kind:'infusion', size:'lb1l', blank:true } },
  { id:'bl-blank-500',   name:'Blank syrup · 500 ml', item:{ kind:'syrup', size:'lb500', blank:true } },
  { id:'bl-blank-250',   name:'Blank syrup · 250 ml', item:{ kind:'syrup', size:'lb250', blank:true } },
].map(t=> Object.assign({ id:t.id, name:t.name, group:'Bottle labels' }, bottleLabel(t.item)));

/* the set, one entry per label, in sheet order */
function bottleLabelSetItems(set){
  const out = [];
  (set||BOTTLE_LABEL_SET).forEach(it=>{ for(let i=0;i<(it.n||1);i++) out.push(it); });
  return out;
}

export { KINDS as BOTTLE_KINDS, bottleLabel, BOTTLE_LABEL_SET, BOTTLE_LABEL_TEMPLATES, bottleLabelSetItems };

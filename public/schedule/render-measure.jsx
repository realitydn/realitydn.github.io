/* ============================================================
   REALITY SCHEDULE STUDIO — render · read back what a card drew
   The fit kernel (render-fit.jsx) estimates and then bumps density
   until the content box stops overflowing — but past the floor a card
   still clips, silently, under overflow:hidden. This reads the REAL
   DOM of a rendered card and says what came out:

     settleCard(node)   resolves once the card's fit has stopped moving
     measureCard(node)  → { fit, events, days }

   Used by the export (warn before a clipped WhatsApp card leaves the
   Studio) and by auto mode (app-auto.jsx — window.__scheduleAuto for the
   headless runner). Pure DOM reads; no React, no state.

   What the card exposes for this (render-wa.jsx, render-parts.jsx):
     [data-card]         the card root, with data-fit-level / -den / -font
     [data-ev-date]      one EventRow, with its date, times, the title it
                         DREW (short or full), rooms and marks
     [data-clip]         a grid cell's "+ MORE" badge
     [data-fit-box]      the box a card's event list must stay inside — the
                         daily story's lists overflow VISIBLY (over the
                         footer), so a row past its box counts as cut too
   ============================================================ */
import { GEOM } from './render-config.jsx';

const DENSITY_NAMES = ['full', 'compact', 'minimal'];

/* The ancestors (up to and including the card root) that clip their content. */
function clippers(el, root){
  const out = [];
  for(let p = el.parentElement; p; p = p.parentElement){
    const cs = getComputedStyle(p);
    if(cs.overflowY !== 'visible' || cs.overflow !== 'visible') out.push(p);
    if(p === root) break;
  }
  return out;
}
/* A row counts as drawn only when it sits wholly inside every clipping box
   above it, and inside its event box — a row half under a column's bottom
   edge, or printed over a footer, is a row nobody can read. */
function rowDrawn(el, root){
  const r = el.getBoundingClientRect();
  if(r.height < 1) return false;
  const boxes = clippers(el, root);
  const fb = el.closest('[data-fit-box]');
  if(fb && root.contains(fb)) boxes.push(fb);
  for(let i=0;i<boxes.length;i++){
    const c = boxes[i].getBoundingClientRect();
    if(r.top < c.top - 1 || r.bottom > c.bottom + 1) return false;
  }
  return true;
}
/* The deepest any clipping box inside the card is overflowing, in CSS px —
   and how far any row runs past its event box. A title's own clamp/ellipsis
   (inside a row) is not counted here; that is truncatedTitles. */
function maxOverflow(root){
  let worst = 0;
  const all = [root].concat(Array.prototype.slice.call(root.querySelectorAll('*')));
  for(let i=0;i<all.length;i++){
    const el = all[i];
    if(el !== root && el.closest('[data-ev-date]')) continue;
    if(el.hasAttribute('data-fit-box')){
      const b = el.getBoundingClientRect().bottom;
      el.querySelectorAll('[data-ev-date]').forEach(r=>{ const o = r.getBoundingClientRect().bottom - b; if(o > worst) worst = o; });
    }
    const cs = getComputedStyle(el);
    if(cs.overflowY === 'visible' && cs.overflow === 'visible') continue;
    const over = el.scrollHeight - el.clientHeight;
    if(over > worst) worst = over;
  }
  return worst;
}
const splitList = s => s ? String(s).split(',').filter(Boolean) : [];

/* Titles cut by their own clamp or ellipsis (the FB cover's two-line names,
   its crop mode). The row is there; the name isn't whole. */
function truncatedTitles(root){
  let n = 0;
  root.querySelectorAll('[data-ev-date]').forEach(row=>{
    const els = [row].concat(Array.prototype.slice.call(row.querySelectorAll('*')));
    if(els.some(el=>{
      const cs = getComputedStyle(el);
      if(cs.overflow === 'visible' && cs.overflowX === 'visible' && cs.overflowY === 'visible') return false;
      return el.scrollHeight > el.clientHeight + 1 || el.scrollWidth > el.clientWidth + 1;
    })) n++;
  });
  return n;
}

/* node: a card root, or anything holding one. A card without data-card (the
   daily story and the FB cover) is measured from opts: { root, fit:{ fontPx,
   step, floorStep } } — their size ladders live in their own kits. */
function measureCard(node, opts){
  opts = opts || {};
  const root = opts.root || ((node && node.matches && node.matches('[data-card]')) ? node
    : (node && node.querySelector && node.querySelector('[data-card]')));
  if(!root) throw new Error('no rendered card to measure');
  const channel = root.getAttribute('data-card');
  const given = opts.fit || null;
  const level = given ? given.step : (+root.getAttribute('data-fit-level') || 0);
  const den = +root.getAttribute('data-fit-den') || 0;
  const g = GEOM[channel] || (given ? { font:new Array((given.floorStep|0)+1) } : null);
  const rows = Array.prototype.slice.call(root.querySelectorAll('[data-ev-date]'));
  const events = [];
  let cutRows = 0;
  rows.forEach(el=>{
    if(!rowDrawn(el, root)){ cutRows++; return; }
    const end = el.getAttribute('data-ev-end') || null;
    events.push({
      date: el.getAttribute('data-ev-date'),
      time: el.getAttribute('data-ev-start'),
      end,
      title: el.getAttribute('data-ev-title'),
      rooms: splitList(el.getAttribute('data-ev-rooms')),
      marks: splitList(el.getAttribute('data-ev-marks')),
      emphasis: el.getAttribute('data-ev-emphasis') || 'none',
    });
  });
  const days = Array.prototype.slice.call(root.querySelectorAll('[data-day]')).map(el=>({
    date: el.getAttribute('data-day'),
    status: el.getAttribute('data-day-status') || 'open',
    note: el.getAttribute('data-day-note') || null,
  }));
  /* a day continued across the column break is two [data-day] blocks — one entry */
  const seen = {};
  const dayList = days.filter(d=>{ if(seen[d.date]) return false; seen[d.date]=1; return true; });
  const overflowPx = Math.max(0, Math.round(maxOverflow(root)));
  const moreBadge = !!root.querySelector('[data-clip]');
  const clipped = cutRows > 0 || overflowPx > 3;
  const fit = {
    fontPx: +(+(given ? given.fontPx : root.getAttribute('data-fit-font')) || 0).toFixed(2),
    step: level,
    floorStep: g ? g.font.length-1 : null,
    atFloor: g ? level >= g.font.length-1 : false,
    shortTitles: given ? !!given.shortTitles : level >= 3,
    density: DENSITY_NAMES[den] || 'full',
    clipped,
    moreBadge,
    overflowPx,
    cutRows,
    truncatedTitles: truncatedTitles(root),
    fits: !clipped && !moreBadge,
  };
  return { fit, events, days: dayList };
}

/* One frame's worth of fit state — when two reads ~300ms apart agree, the
   overflow bump (render-fit.jsx useOverflowBump) has stopped stepping. */
function fitSignature(node){
  const root = node && (node.matches && node.matches('[data-card]') ? node : (node.querySelector('[data-card]') || node));
  if(!root) return 'none';
  return [root.getAttribute('data-fit-level'), root.getAttribute('data-fit-den'),
    root.querySelectorAll('[data-clip]').length, Math.round(maxOverflow(root)),
    root.querySelectorAll('[data-ev-date]').length].join('|');
}
async function settleCard(node, { quietMs = 300, maxMs = 6000 } = {}){
  const t0 = Date.now();
  const frame = () => new Promise(r=>requestAnimationFrame(()=>setTimeout(r, 0)));
  if(document.fonts && document.fonts.ready) await document.fonts.ready;
  let sig = fitSignature(node), since = Date.now();
  while(Date.now() - t0 < maxMs){
    await frame();
    await new Promise(r=>setTimeout(r, 50));
    const s = fitSignature(node);
    if(s !== sig){ sig = s; since = Date.now(); continue; }
    if(Date.now() - since >= quietMs) return true;
  }
  return false;
}

/* The one-line version for a confirm() or a status line. */
function fitProblem(fit){
  if(!fit || fit.fits) return null;
  const bits = [];
  if(fit.cutRows) bits.push(fit.cutRows + ' row' + (fit.cutRows===1?'':'s') + ' cut off');
  else if(fit.clipped) bits.push('content cut off by ' + fit.overflowPx + 'px');
  if(fit.moreBadge) bits.push('“+ MORE” showing');
  return bits.join(', ');
}

export { measureCard, settleCard, fitProblem };

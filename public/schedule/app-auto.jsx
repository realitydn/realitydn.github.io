/* ============================================================
   REALITY SCHEDULE STUDIO — app · auto mode (headless render)
   /schedule/?auto=1&channel=wa&start=YYYY-MM-DD&days=N

   For a Puppeteer runner (REALITYApp's WhatsApp schedule routine): no
   editor, just the card, rendered from a given doc, measured, and
   handed back through window.__scheduleAuto. The contract lives in
   SCHEDULE-STUDIO-SPEC.md ("Auto mode") — keep the two in step; the
   app side is built against exactly that shape.

     doc   window.__SCHEDULE_AUTO_DOC__ when set before load (a working
           doc as the cloud stores it at schedule/working — the bare doc,
           or { json: doc }, or a JSON string of either), its range
           replaced by start/days. Otherwise a fresh doc for that range.
           Either way the public feed is merged in, exactly as the editor
           does on open (applyFeedToDoc: your short titles, hides,
           deletions and CLOSED days survive; new feed rows arrive).
           ?seed=stress starts from the June stress week instead (tests).
     never IndexedDB, never the saved doc in localStorage, never the
           cloud: the feed is fetched here directly (no token is read),
           so an auto run can't disturb anyone's saved schedule. (The
           shared control kit still reads its UI-hint key on import —
           a read of a preference, nothing written.)
     fail  a bad URL, an unreachable feed, a font that didn't load, a
           render that threw or a run past AUTO_TIMEOUT_MS → status
           'error'. Never a half-rendered 'ready'.

   The card sits at 0,0 at its native 1080×1350 and nothing else is on
   the page: no "AUTO" marker exists anywhere to end up in a capture.
   ============================================================ */
import { RCloud } from '../studio-shared/cloud.js';
import { applyFeedToDoc, buildDocFromFeed, feedWindow, LOCATIONS, newDoc, normalizeDoc, starterDoc,
  suid } from './schedule-data.jsx';
import { channelById, PartCanvas } from './schedule-render.jsx';
import { measureCard, settleCard } from './render-measure.jsx';

const AUTO_VERSION = 1;
const AUTO_CHANNELS = ['wa'];
const FEED_TIMEOUT_MS = 20000;
const FONT_TIMEOUT_MS = 15000;
const AUTO_TIMEOUT_MS = 60000;
/* the faces the card draws with; sample text pulls the Vietnamese subset too */
const FONT_FACES = ['500 20px "Space Grotesk"', '600 20px "Space Grotesk"',
  '500 20px Montserrat', '600 20px Montserrat', '700 20px Montserrat'];
const FONT_FAMILIES = ['Space Grotesk', 'Montserrat'];
const FONT_SAMPLE = 'REALITY 0123456789 Đà Nẵng ẵệổữ — +$*';

function isIsoDate(s){
  if(!/^\d{4}-\d{2}-\d{2}$/.test(s || '')) return false;
  const d = new Date(s + 'T00:00:00Z');
  return !isNaN(d) && d.toISOString().slice(0, 10) === s;
}

/* null when this isn't an auto-mode URL; otherwise the parsed params, with
   .error set when they're unusable (the page then reports status 'error'). */
function autoParams(search){
  let q;
  try{ q = new URLSearchParams(search == null ? window.location.search : search); }catch(e){ return null; }
  if(q.get('auto') !== '1') return null;
  const channel = q.get('channel') || 'wa';
  const start = q.get('start') || '';
  const daysRaw = q.get('days');
  const days = daysRaw == null || daysRaw === '' ? 7 : Number(daysRaw);
  const p = { channel, start, days, seed:q.get('seed') || null, error:null };
  if(AUTO_CHANNELS.indexOf(channel) < 0) p.error = 'channel "' + channel + '" is not supported in auto mode (only: ' + AUTO_CHANNELS.join(', ') + ')';
  else if(!isIsoDate(start)) p.error = 'start must be a real date, YYYY-MM-DD (got "' + start + '")';
  else if(!(Number.isInteger(days) && days >= 1 && days <= 10)) p.error = 'days must be a whole number 1–10 (got "' + daysRaw + '")';
  return p;
}

/* window.__SCHEDULE_AUTO_DOC__ → a raw doc, or null when none was given. */
function injectedDoc(){
  let d = window.__SCHEDULE_AUTO_DOC__;
  if(d == null) return null;
  if(typeof d === 'string') d = JSON.parse(d);
  if(d && !Array.isArray(d.events) && d.json != null) d = typeof d.json === 'string' ? JSON.parse(d.json) : d.json;
  if(d && !Array.isArray(d.events) && d.doc != null) d = d.doc;
  if(!d || typeof d !== 'object' || !Array.isArray(d.events))
    throw new Error('__SCHEDULE_AUTO_DOC__ is not a Schedule Studio doc (no events list)');
  return d;
}

function withTimeout(promise, ms, what){
  let t;
  return Promise.race([promise, new Promise((_, rej)=>{ t = setTimeout(()=>rej(new Error(what + ' timed out after ' + ms + 'ms')), ms); })])
    .finally(()=>clearTimeout(t));
}

/* The public feed, straight from the hub — not RCloud.fetchFeed, which reads
   (and may drop) the stored sign-in token on the way. Same window and the
   same row builder as the editor's pull (app-feed.jsx fetchFeedRows). */
async function fetchFeedRows(range){
  const w = feedWindow(range);
  const base = (RCloud && RCloud.hub) ? RCloud.hub() : 'https://app.realitydn.com';
  const url = base + '/api/feed/v1/events.json?from=' + encodeURIComponent(w.from) + '&to=' + encodeURIComponent(w.to);
  const ctrl = typeof AbortController === 'function' ? new AbortController() : null;
  const t = setTimeout(()=>{ if(ctrl) ctrl.abort(); }, FEED_TIMEOUT_MS);
  let res;
  try{
    res = await fetch(url, { credentials:'omit', mode:'cors', cache:'no-store', signal:ctrl ? ctrl.signal : undefined });
  }catch(e){
    throw new Error('the REALITY feed could not be reached (' + ((e && e.name === 'AbortError') ? 'timed out' : (e && e.message) || e) + ')');
  }finally{ clearTimeout(t); }
  if(!res.ok) throw new Error('the REALITY feed answered HTTP ' + res.status);
  let fd;
  try{ fd = await res.json(); }catch(e){ throw new Error('the REALITY feed sent something that is not JSON'); }
  if(!fd || !Array.isArray(fd.events)) throw new Error('the REALITY feed has no events list');
  const built = buildDocFromFeed(fd, { locations:LOCATIONS, range, makeId:suid });
  return { rows:built.events, errors:built.errors, total:fd.events.length };
}

/* Every face the card uses, loaded and confirmed — a capture in a fallback
   face is the half-rendered card the contract forbids. */
async function loadFonts(){
  if(!document.fonts || !document.fonts.load) throw new Error('this browser has no font loading API');
  await withTimeout(Promise.all(FONT_FACES.map(f=>document.fonts.load(f, FONT_SAMPLE))), FONT_TIMEOUT_MS, 'loading fonts');
  await withTimeout(document.fonts.ready, FONT_TIMEOUT_MS, 'loading fonts');
  const loaded = fam => Array.from(document.fonts).some(ff=>ff.family.replace(/["']/g, '') === fam && ff.status === 'loaded');
  const missing = FONT_FAMILIES.filter(f=>!loaded(f));
  if(missing.length) throw new Error('fonts did not load: ' + missing.join(', '));
}

/* html-to-image embeds the page's fonts into each capture by refetching them.
   Done once and checked: if the brand faces didn't make it into the CSS, the
   PNG would quietly fall back to a system face. */
let embedCSS = null;
async function fontEmbedCSS(node){
  if(embedCSS) return embedCSS;
  const css = await window.htmlToImage.getFontEmbedCSS(node);
  const ok = FONT_FAMILIES.every(f=>css.indexOf(f) >= 0) && /;base64,/.test(css);
  if(!ok) throw new Error('the brand fonts could not be embedded in the PNG');
  embedCSS = css;
  return css;
}

function publish(state){
  window.__scheduleAuto = state;
  try{ window.dispatchEvent(new CustomEvent('schedule-auto', { detail:{ status:state.status } })); }catch(e){}
}
function failState(range, err, extra){
  const error = String((err && err.message) || err || 'unknown error');
  console.error('[schedule auto]', error);
  return Object.assign({ version:AUTO_VERSION, status:'error', error, range, fit:null, events:[], days:[],
    exportPng:()=>Promise.reject(new Error('auto mode failed: ' + error)) }, extra || {});
}

/* A render that throws must still end in status 'error'. */
class AutoBoundary extends React.Component{
  constructor(p){ super(p); this.state = { err:null }; }
  static getDerivedStateFromError(err){ return { err }; }
  componentDidCatch(err){ this.props.onError(err); }
  render(){ return this.state.err ? null : this.props.children; }
}

function AutoApp({ params }){
  const range = { start:params.start, days:params.days };
  const ch = channelById(params.channel) || channelById('wa');
  const [view, setView] = React.useState(null);   // { doc, pass }
  const cardRef = React.useRef(null);
  const committed = React.useRef(null);
  const doneRef = React.useRef(false);
  React.useEffect(()=>{ const r = committed.current; committed.current = null; if(r) r(); }, [view]);
  const show = v => new Promise(res=>{ committed.current = res; setView(v); });
  const fail = (err, extra) => { if(doneRef.current) return; doneRef.current = true; publish(failState(range, err, extra)); };

  React.useEffect(()=>{
    document.documentElement.setAttribute('data-schedule-auto', '1');
    publish({ version:AUTO_VERSION, status:'loading', error:null, range, fit:null, events:[], days:[],
      exportPng:()=>Promise.reject(new Error('auto mode is still loading')) });
    const onErr = e => fail((e && (e.error || e.reason)) || 'uncaught error');
    window.addEventListener('error', onErr);
    window.addEventListener('unhandledrejection', onErr);
    const timer = setTimeout(()=>fail('auto mode did not finish within ' + AUTO_TIMEOUT_MS + 'ms'), AUTO_TIMEOUT_MS);
    (async ()=>{
      if(params.error) throw new Error(params.error);
      const given = injectedDoc();
      const base = given || (params.seed === 'stress' ? starterDoc() : newDoc(range.start));
      let doc = normalizeDoc(Object.assign({}, base, { range:{ start:range.start, days:range.days } }));
      const feed = await fetchFeedRows(range);
      const warnings = feed.errors.slice();
      if(!feed.total){
        if(!given && params.seed !== 'stress') throw new Error('the REALITY feed returned no events for ' + range.start + ' (+' + (range.days - 1) + ' days)');
        warnings.push('the feed returned no events; the card shows the given doc as it is');
      }else{
        doc = applyFeedToDoc(doc, feed.rows).doc;
      }
      await loadFonts();
      /* Two passes: the first lays out and lets any subset the titles need
         (a glyph the sample didn't cover) arrive; the second remounts with every
         face in, so the fit ladder starts again from fonts that won't change
         under it — the overflow bump only ever steps down, never back up. */
      await show({ doc, pass:1 });
      await withTimeout(document.fonts.ready, FONT_TIMEOUT_MS, 'loading fonts');
      await show({ doc, pass:2 });
      const settled = await settleCard(cardRef.current);
      if(!settled) warnings.push('the fit was still moving after 6s; measured anyway');
      const m = measureCard(cardRef.current);
      const node = cardRef.current.querySelector('[data-card]');
      await fontEmbedCSS(node);
      if(doneRef.current) return;
      doneRef.current = true;
      clearTimeout(timer);
      publish({
        version:AUTO_VERSION, status:'ready', error:null,
        range, channel:params.channel,
        title:(doc.header && doc.header.title) || '',
        look:(doc.style && doc.style.look) || 'ledger', theme:(doc.style && doc.style.theme) || 'day',
        size:{ w:ch.w, h:ch.h },
        fit:m.fit, events:m.events, days:m.days,
        feed:{ total:feed.total, rows:feed.rows.length },
        source:given ? 'injected' : (params.seed === 'stress' ? 'seed:stress' : 'fresh'),
        warnings,
        /* the doc as it was drawn: given doc → range → feed merge (a plain copy) */
        doc:JSON.parse(JSON.stringify(doc)),
        exportPng: async (opts)=>{
          const scale = Math.max(0.25, Math.min(4, Number(opts && opts.scale) || 2));
          await document.fonts.ready;
          return window.htmlToImage.toPng(node, { width:ch.w, height:ch.h, pixelRatio:scale,
            backgroundColor:ch.bg, fontEmbedCSS:await fontEmbedCSS(node) });
        },
      });
    })().catch(err=>{ clearTimeout(timer); fail(err); });
    return ()=>{ clearTimeout(timer); window.removeEventListener('error', onErr); window.removeEventListener('unhandledrejection', onErr); };
  }, []);

  return (
    <div ref={cardRef} style={{ position:'absolute', left:0, top:0, width:ch.w, height:ch.h }}>
      {view &&
        <AutoBoundary onError={err=>fail(err)}>
          <PartCanvas key={view.pass} doc={view.doc} channelId={params.channel} partIndex={0} />
        </AutoBoundary>}
    </div>
  );
}

export { autoParams, AutoApp };

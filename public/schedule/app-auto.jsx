/* ============================================================
   REALITY SCHEDULE STUDIO — app · auto mode (headless render)
   /schedule/?auto=1&channel=wa&start=YYYY-MM-DD&days=N       (N 1–10)
   /schedule/?auto=1&channel=daily&start=YYYY-MM-DD&days=N    (N 1–14)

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

   wa     the card sits at 0,0 at its native 1080×1350 and nothing else is
          on the page: no "AUTO" marker exists anywhere to end up in a capture.
   daily  every open day's 9:16 story and FB cover, the same components the
          editor's daily export captures, each at native size down the page;
          exportDay(date, kind) returns the very bytes pushDigestCards sends
          for that date (story downsampled to 1080×1920, cover as captured).
   ============================================================ */
import { RCloud } from '../studio-shared/cloud.js';
import { applyFeedToDoc, buildDocFromFeed, dayInfo, eventsOn, feedWindow, LOCATIONS, newDoc, normalizeDoc,
  rangeDates, starterDoc, suid } from './schedule-data.jsx';
import { channelById, COVER_LAD, coverInfo, DAILY_LAD, dailySizing, PartCanvas, partSize } from './schedule-render.jsx';
import { fitProblem, measureCard, settleCard } from './render-measure.jsx';
import { dataUrlToBlob, toCoverBlob, toStoryBlob } from './app-export.jsx';

const AUTO_VERSION = 1;
const AUTO_CHANNELS = ['wa', 'daily'];
const MAX_DAYS = { wa:10, daily:14 };
const DAILY_KINDS = ['story', 'cover'];
const FEED_TIMEOUT_MS = 20000;
const FONT_TIMEOUT_MS = 15000;
const AUTO_TIMEOUT_MS = 60000;
/* the faces the card draws with; sample text pulls the Vietnamese subset too */
const FONT_FACES = ['500 20px "Space Grotesk"', '600 20px "Space Grotesk"',
  '500 20px Montserrat', '600 20px Montserrat', '700 20px Montserrat'];
/* the daily cards set the day's name in Montserrat 800 */
const DAILY_FACES = ['800 20px Montserrat'];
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
  else if(!(Number.isInteger(days) && days >= 1 && days <= MAX_DAYS[channel])) p.error = 'days must be a whole number 1–' + MAX_DAYS[channel] + ' (got "' + daysRaw + '")';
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
    throw new Error('the Reality feed could not be reached (' + ((e && e.name === 'AbortError') ? 'timed out' : (e && e.message) || e) + ')');
  }finally{ clearTimeout(t); }
  if(!res.ok) throw new Error('the Reality feed answered HTTP ' + res.status);
  let fd;
  try{ fd = await res.json(); }catch(e){ throw new Error('the Reality feed sent something that is not JSON'); }
  if(!fd || !Array.isArray(fd.events)) throw new Error('the Reality feed has no events list');
  const built = buildDocFromFeed(fd, { locations:LOCATIONS, range, makeId:suid });
  return { rows:built.events, errors:built.errors, total:fd.events.length, raw:fd.events };
}

/* Every face the card uses, loaded and confirmed — a capture in a fallback
   face is the half-rendered card the contract forbids. */
async function loadFonts(extra){
  if(!document.fonts || !document.fonts.load) throw new Error('this browser has no font loading API');
  await withTimeout(Promise.all(FONT_FACES.concat(extra || []).map(f=>document.fonts.load(f, FONT_SAMPLE))), FONT_TIMEOUT_MS, 'loading fonts');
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

/* ---- daily: what each day drew, and what was taken off it ---- */
const marksOf = ev => ['prereg', 'fee', 'donation'].filter(k=>ev.flags && ev.flags[k]);
function dayEvent(ev, cancelled, reason){
  return { id:ev.notionId || ev.id, rowId:ev.id, seriesId:ev.seriesId || null, title:ev.title,
    titleShort:ev.titleShort || null, start:ev.start, end:ev.end || null, rooms:(ev.locations || []).slice(),
    marks:marksOf(ev), emphasis:ev.emphasis || 'none', cancelled, cancelReason:reason || null };
}
/* Cancelled events are NOT drawn — the hand export never drew them: the feed
   maps only published instances, and the merge drops a synced row the feed no
   longer has. They are listed (cancelled:true) so a runner can see what left:
   a feed instance on that date whose status isn't 'published', or a synced row
   the given doc had on that date that the feed no longer carries (and that
   wasn't deleted here on purpose). */
function cancelledOn(date, given, merged, rawFeed){
  const out = [], seen = {};
  const live = {}; merged.events.forEach(e=>{ if(e.notionId) live[e.notionId] = 1; });
  (rawFeed || []).forEach(fe=>{
    if(!fe || !fe.status || fe.status === 'published') return;
    const d = String(fe.startsAt || '').slice(0, 10);
    if(d !== date || seen[fe.id]) return;
    seen[fe.id] = 1;
    out.push({ id:fe.id, rowId:null, seriesId:fe.seriesId || null, title:fe.title_en || fe.title_vi || '',
      titleShort:null, start:String(fe.startsAt).slice(11, 16), end:null, rooms:[], marks:[], emphasis:'none',
      cancelled:true, cancelReason:'status:' + fe.status });
  });
  if(given){
    const tomb = {}; (given.feedDeleted || []).forEach(t=>{ if(t && t.key) tomb[t.key] = 1; });
    given.events.forEach(e=>{
      if(!e.notionId || e.date !== date || live[e.notionId] || seen[e.notionId]) return;
      if(tomb['e:' + e.notionId] || (e.seriesId && tomb['s:' + e.seriesId])) return;
      seen[e.notionId] = 1;
      out.push(dayEvent(e, true, 'gone from the feed'));
    });
  }
  return out;
}
/* The size each card's own ladder picked — the same calls the cards make. */
function storyFit(doc, date){
  const D = dailySizing(doc, 'story', date), lad = DAILY_LAD.story;
  return { fontPx:D.font, step:D.idx, floorStep:lad.length - 1, shortTitles:false };
}
function coverFitInfo(doc, date){
  const ci = coverInfo(doc, date), i = COVER_LAD.indexOf(ci.px);
  /* the cover's ladder runs small → large; step counts down from the largest, like the others */
  return { fontPx:ci.px, step:i < 0 ? 0 : COVER_LAD.length - 1 - i, floorStep:COVER_LAD.length - 1,
    shortTitles:!!(doc.cover && doc.cover.titles === 'short') };
}
function blobToDataUrl(blob){
  return new Promise((res, rej)=>{ const r = new FileReader(); r.onload = ()=>res(String(r.result)); r.onerror = rej; r.readAsDataURL(blob); });
}

function publish(state){
  window.__scheduleAuto = state;
  try{ window.dispatchEvent(new CustomEvent('schedule-auto', { detail:{ status:state.status } })); }catch(e){}
}
function failState(range, err, extra){
  const error = String((err && err.message) || err || 'unknown error');
  console.error('[schedule auto]', error);
  const no = ()=>Promise.reject(new Error('auto mode failed: ' + error));
  return Object.assign({ version:AUTO_VERSION, status:'error', error, range, fit:null, events:[], days:[],
    exportPng:no, exportDay:no }, extra || {});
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

  /* the FB cover measures itself (CoverFitCtx) — its verdict joins ours */
  const coverOver = React.useRef({});
  const timerRef = React.useRef(null);
  async function publishDaily({ doc, given, givenDoc, feed, warnings }){
    const dates = rangeDates(range);
    const wrap = (date, kind) => cardRef.current.querySelector('[data-auto-day="' + date + '"][data-auto-kind="' + kind + '"]');
    for(const date of dates){
      for(const kind of DAILY_KINDS){
        const w = wrap(date, kind);
        if(w && !(await settleCard(w, { quietMs:150, maxMs:3000 }))) warnings.push(date + ' ' + kind + ': the fit was still moving; measured anyway');
      }
    }
    const days = dates.map(date=>{
      const info = dayInfo(doc, date);
      const closed = info.status === 'closed';
      const drawn = closed ? [] : eventsOn(doc, date, 'daily').map(ev=>dayEvent(ev, false));
      const out = { date, status:closed ? 'closed' : 'open', note:closed ? (info.note || 'CLOSED') : null,
        events:drawn.concat(cancelledOn(date, givenDoc, doc, feed.raw)), story:null, cover:null };
      if(closed) return out;      /* the hand export makes no card for a closed day */
      DAILY_KINDS.forEach(kind=>{
        const w = wrap(date, kind);
        const m = measureCard(w, { root:w.firstElementChild, fit:kind === 'story' ? storyFit(doc, date) : coverFitInfo(doc, date) });
        const fit = m.fit;
        if(kind === 'cover' && coverOver.current[date]){ fit.clipped = true; fit.fits = false; }
        const sz = partSize('daily', kind);
        out[kind] = { fit, problem:fitProblem(fit), size:{ w:sz.w, h:sz.h },
          cut:out.events.filter(e=>!e.cancelled && !m.events.some(r=>r.date === date && r.time === e.start && r.title === (kind === 'cover' && fit.shortTitles && e.titleShort ? e.titleShort : e.title))).map(e=>e.id) };
      });
      return out;
    });
    const anyNode = cardRef.current.querySelector('[data-auto-day]');
    if(anyNode) await fontEmbedCSS(anyNode.firstElementChild);
    if(doneRef.current) return;
    doneRef.current = true;
    clearTimeout(timerRef.current);
    const dch = channelById('daily');
    publish({
      version:AUTO_VERSION, status:'ready', error:null,
      range, channel:'daily',
      card:(doc.daily && doc.daily.card) || 'classic', cover:(doc.cover && doc.cover.layout) || 'banner',
      theme:(doc.style && doc.style.theme) || 'day',
      days,
      feed:{ total:feed.total, rows:feed.rows.length },
      source:given ? 'injected' : (params.seed === 'stress' ? 'seed:stress' : 'fresh'),
      warnings,
      doc:JSON.parse(JSON.stringify(doc)),
      /* exportDay(date, 'story'|'cover') → the PNG data URL pushDigestCards
         would send for that date: captured at 2× exactly as the editor's
         export captures it, then the story downsampled to its own 1080×1920
         (toStoryBlob) and the cover kept at capture size unless it outgrows
         the hub's ceiling (toCoverBlob). { scale:n } → the raw capture at n×. */
      exportDay: async (date, kind, opts)=>{
        if(DAILY_KINDS.indexOf(kind) < 0) throw new Error('kind must be story or cover (got "' + kind + '")');
        const day = days.filter(d=>d.date === date)[0];
        if(!day) throw new Error(date + ' is not in this run (' + range.start + ' +' + (range.days - 1) + ' days)');
        if(day.status === 'closed') throw new Error(date + ' is closed — the export makes no card for it');
        const node = wrap(date, kind).firstElementChild, sz = partSize('daily', kind);
        await document.fonts.ready;
        const raw = opts && opts.scale != null;
        const url = await window.htmlToImage.toPng(node, { width:sz.w, height:sz.h,
          pixelRatio:raw ? Math.max(0.25, Math.min(4, Number(opts.scale) || 2)) : (dch.px || 2),
          backgroundColor:dch.bg, fontEmbedCSS:await fontEmbedCSS(node) });
        if(raw) return url;
        return blobToDataUrl(await (kind === 'cover' ? toCoverBlob(url) : toStoryBlob(url)));
      },
    });
  }

  React.useEffect(()=>{
    document.documentElement.setAttribute('data-schedule-auto', '1');
    publish(Object.assign({ version:AUTO_VERSION, status:'loading', error:null, range, fit:null, events:[], days:[] },
      params.channel === 'daily'
        ? { exportDay:()=>Promise.reject(new Error('auto mode is still loading')) }
        : { exportPng:()=>Promise.reject(new Error('auto mode is still loading')) }));
    const onErr = e => fail((e && (e.error || e.reason)) || 'uncaught error');
    window.addEventListener('error', onErr);
    window.addEventListener('unhandledrejection', onErr);
    const timer = setTimeout(()=>fail('auto mode did not finish within ' + AUTO_TIMEOUT_MS + 'ms'), AUTO_TIMEOUT_MS);
    timerRef.current = timer;
    (async ()=>{
      if(params.error) throw new Error(params.error);
      const given = injectedDoc();
      const base = given || (params.seed === 'stress' ? starterDoc() : newDoc(range.start));
      let doc = normalizeDoc(Object.assign({}, base, { range:{ start:range.start, days:range.days } }));
      /* normalizeDoc caps a range at 10 days (the weekly surfaces); a daily run
         may ask for 14, and only the dates matter to it */
      if(params.channel === 'daily') doc = Object.assign({}, doc, { range:{ start:range.start, days:range.days } });
      const givenDoc = given ? doc : null;
      const feed = await fetchFeedRows(range);
      const warnings = feed.errors.slice();
      if(!feed.total){
        if(!given && params.seed !== 'stress') throw new Error('the Reality feed returned no events for ' + range.start + ' (+' + (range.days - 1) + ' days)');
        warnings.push('the feed returned no events; the card shows the given doc as it is');
      }else{
        doc = applyFeedToDoc(doc, feed.rows).doc;
      }
      await loadFonts(params.channel === 'daily' ? DAILY_FACES : null);
      /* Two passes: the first lays out and lets any subset the titles need
         (a glyph the sample didn't cover) arrive; the second remounts with every
         face in, so the fit ladder starts again from fonts that won't change
         under it — the overflow bump only ever steps down, never back up. */
      await show({ doc, pass:1 });
      await withTimeout(document.fonts.ready, FONT_TIMEOUT_MS, 'loading fonts');
      await show({ doc, pass:2 });
      if(params.channel === 'daily'){
        await publishDaily({ doc, given, givenDoc, feed, warnings });
        return;
      }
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

  if(params.channel === 'daily'){
    /* one row per date: the story, then the cover beside it. Closed days get
       no cards (the export skips them too). */
    const dates = view ? rangeDates(range).filter(d=>dayInfo(view.doc, d).status !== 'closed') : [];
    const st = partSize('daily', 'story'), cv = partSize('daily', 'cover');
    return (
      <div ref={cardRef} style={{ position:'absolute', left:0, top:0, width:st.w + 40 + cv.w }}>
        {view &&
          <AutoBoundary onError={err=>fail(err)}>
            {dates.map((date, i)=>(
              <React.Fragment key={date + ':' + view.pass}>
                <div data-auto-day={date} data-auto-kind="story"
                  style={{ position:'absolute', left:0, top:i*(st.h + 40), width:st.w, height:st.h }}>
                  <PartCanvas doc={view.doc} channelId="daily" dailyDate={date} dailyVariant="story" />
                </div>
                <div data-auto-day={date} data-auto-kind="cover"
                  style={{ position:'absolute', left:st.w + 40, top:i*(st.h + 40), width:cv.w, height:cv.h }}>
                  <PartCanvas doc={view.doc} channelId="daily" dailyDate={date} dailyVariant="cover"
                    onFitReport={r=>{ coverOver.current[date] = !!(r && r.over); }} />
                </div>
              </React.Fragment>
            ))}
          </AutoBoundary>}
      </div>
    );
  }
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

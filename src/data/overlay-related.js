// overlay-related — what the event overlay offers NEXT (Donald 7.10.26: the
// popup should "create curiosity and further engagement rather than
// delivering a piece of otherwise disconnected value"). Pure functions over
// the feed the page already holds (useFeed), so they cost no fetch and are
// pinned by scripts/selftest.mjs.
//
//   seriesNext(events, ev)  → the series' following dates ("Every Wed · next")
//   alsoComingUp(events, ev) → more of the same KIND (category), one per
//                              series, soonest first — never this event's own
//                              series (that's the line above)
//   seriesLinks(events, ev, lang) → the series' own app page, and its parent
//                              series' page when it has one (19.12.26)

import { categoryOf } from './event-category.js';
import { pickTitle } from './feed-helpers.js';

const t = (ev) => Date.parse(ev && ev.startsAt);

const str = (...vals) => vals.find((v) => typeof v === 'string' && v.trim()) || '';
const httpUrl = (v) => {
  if (typeof v !== 'string' || !v) return '';
  try {
    const u = new URL(v);
    return u.protocol === 'https:' || u.protocol === 'http:' ? u.toString() : '';
  } catch {
    return '';
  }
};

// The series' name. The feed's own series title when it sends one (read
// defensively: seriesTitle_en/_vi or seriesTitle); until then, the title its
// dates carry most often — a themed date ("Ho Ho Ho-Ke! - Christmas Karaoke")
// is outvoted by the routine ones ("Karaoke!"). A tie goes to the later date.
function seriesName(events, ev, lang) {
  const own = lang === 'VN'
    ? str(ev.seriesTitle_vi, ev.seriesTitle_en, ev.seriesTitle)
    : str(ev.seriesTitle_en, ev.seriesTitle, ev.seriesTitle_vi);
  if (own) return own;
  const dates = (events || []).filter((x) => x && x.seriesId === ev.seriesId);
  if (!dates.some((x) => x.id === ev.id)) dates.push(ev);
  const votes = new Map();
  for (const x of dates) {
    const name = pickTitle(x, lang);
    if (!name) continue;
    const v = votes.get(name) || { n: 0, at: -Infinity };
    v.n += 1;
    v.at = Math.max(v.at, Number.isFinite(t(x)) ? t(x) : -Infinity);
    votes.set(name, v);
  }
  let best = '';
  let bv = null;
  for (const [name, v] of votes) {
    if (!bv || v.n > bv.n || (v.n === bv.n && v.at > bv.at)) {
      best = name;
      bv = v;
    }
  }
  return best;
}

// seriesLinks(events, ev, lang) → null, or { series: {name, url},
// parent: {name, url} | null }. Only for a date the feed gives a seriesUrl;
// the parent only when the feed sends both its URL and its name
// (parentSeriesUrl / parentSeriesTitle, null when there's no public parent).
export function seriesLinks(events, ev, lang = 'EN') {
  if (!ev || !ev.seriesId) return null;
  const url = httpUrl(ev.seriesUrl);
  if (!url) return null;
  const name = seriesName(events, ev, lang);
  if (!name) return null;
  const pUrl = httpUrl(ev.parentSeriesUrl);
  const pName = lang === 'VN'
    ? str(ev.parentSeriesTitle_vi, ev.parentSeriesTitle_en, ev.parentSeriesTitle)
    : str(ev.parentSeriesTitle_en, ev.parentSeriesTitle, ev.parentSeriesTitle_vi);
  const parent = pUrl && pName && pUrl !== url ? { name: pName, url: pUrl } : null;
  return { series: { name, url }, parent };
}

export function seriesNext(events, ev, n = 3) {
  if (!ev || !ev.seriesId) return [];
  const from = t(ev);
  return (events || [])
    .filter((x) => x && x.id !== ev.id && x.seriesId === ev.seriesId && t(x) > from)
    .sort((a, b) => t(a) - t(b))
    .slice(0, n);
}

export function alsoComingUp(events, ev, n = 3) {
  if (!ev) return [];
  const cat = categoryOf(ev);
  if (!cat || cat === 'other') return [];
  const seen = new Set();
  const out = [];
  const sorted = (events || [])
    .filter((x) => x && x.id !== ev.id && Number.isFinite(t(x)))
    .sort((a, b) => t(a) - t(b));
  for (const x of sorted) {
    if (ev.seriesId && x.seriesId === ev.seriesId) continue;
    if (categoryOf(x) !== cat) continue;
    const key = x.seriesId || x.id;
    if (seen.has(key)) continue;
    seen.add(key);
    out.push(x);
    if (out.length >= n) break;
  }
  return out;
}

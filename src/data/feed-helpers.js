// feed-helpers.js — pure, dependency-free helpers for consuming the Events Feed.
//
// These are kept separate from useFeed.js / the React components so they can be
// imported and unit-tested by scripts/selftest.mjs without a DOM or a test runner
// (Events Platform build plan §5.4 #9: no test framework — dependency-free .mjs).
//
// Đà Nẵng is UTC+7 year-round (no DST), so 'Asia/Ho_Chi_Minh' / +07:00 is safe to
// pin everywhere. The feed emits ISO strings already carrying +07:00, but we parse
// defensively via Intl so a Z-offset or a different machine TZ can't shift dates.

import { dayText, houseDatesIn } from './dates.js';

const ICT = 'Asia/Ho_Chi_Minh';
const WEEKDAY_NUM = { Mon: 1, Tue: 2, Wed: 3, Thu: 4, Fri: 5, Sat: 6, Sun: 7 };

// weekdayFromISO(iso) → 1..7 (Mon=1 … Sun=7) for the instant, evaluated in ICT.
// Returns null for falsy/invalid input. Used to drive the today-first carousel order
// and is the midnight-boundary-sensitive function the self-test pins.
export function weekdayFromISO(iso) {
  if (!iso) return null;
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return null;
  const abbr = new Intl.DateTimeFormat('en-US', { timeZone: ICT, weekday: 'short' }).format(d);
  return WEEKDAY_NUM[abbr] || null;
}

// Today's weekday (1..7, Mon=1) in ICT — "today" is where the events happen, so a
// local visitor and a traveller abroad see the same order.
export function vnToday(now = new Date()) {
  const abbr = new Intl.DateTimeFormat('en-US', { timeZone: ICT, weekday: 'short' }).format(now);
  return WEEKDAY_NUM[abbr] || 1;
}

// orderByDay(list) — stable sort so today's weekday leads and the week rolls forward
// (e.g. Tue → Wed → … → Mon). Items carry `day` (1..7); undated items fall to the end
// keeping their relative order. `now` is injectable for deterministic tests.
export function orderByDay(list, now = new Date()) {
  const today = vnToday(now);
  return list
    .map((e, i) => ({ e, i }))
    .sort((a, b) => {
      const ra = a.e.day ? (a.e.day - today + 7) % 7 : 99;
      const rb = b.e.day ? (b.e.day - today + 7) % 7 : 99;
      return ra - rb || a.i - b.i; // stable: preserve input order within a day
    })
    .map((x) => x.e);
}

// pickPoster(posters) — the designed 4:5, or null (the card skips its art). The
// text-less feed slice is retired (6.10.26): a 4:1 strip blown up into a poster
// frame reads as a close-up crop, so it never stands in for the poster.
export function pickPoster(posters) {
  if (!posters) return null;
  return posters.poster4x5 || null;
}

// dedupeSeries(events) — collapse multiple instances of one recurring series
// (same non-null seriesId) to the soonest by startsAt; one-offs (seriesId == null)
// always pass through. Input order is otherwise preserved (first-seen wins, then
// replaced only by an earlier instance).
export function dedupeSeries(events) {
  const out = [];
  const seriesIndex = new Map(); // seriesId → index in `out`
  for (const ev of events) {
    const sid = ev.seriesId;
    if (sid == null) {
      out.push(ev);
      continue;
    }
    if (!seriesIndex.has(sid)) {
      seriesIndex.set(sid, out.length);
      out.push(ev);
    } else {
      const idx = seriesIndex.get(sid);
      const existing = out[idx];
      if (toMs(ev.startsAt) < toMs(existing.startsAt)) out[idx] = ev;
    }
  }
  return out;
}

function toMs(iso) {
  const t = iso ? new Date(iso).getTime() : NaN;
  return Number.isNaN(t) ? Infinity : t;
}

// fmtTime(iso) — 'HH:MM' (24h) in ICT. Returns '' for invalid input.
export function fmtTime(iso) {
  if (!iso) return '';
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return '';
  return new Intl.DateTimeFormat('en-GB', {
    timeZone: ICT, hour: '2-digit', minute: '2-digit', hour12: false,
  }).format(d);
}

// dateKey(iso) — 'YYYY-MM-DD' in ICT, for grouping the agenda by day.
export function dateKey(iso) {
  if (!iso) return '';
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return '';
  // en-CA gives YYYY-MM-DD.
  return new Intl.DateTimeFormat('en-CA', {
    timeZone: ICT, year: 'numeric', month: '2-digit', day: '2-digit',
  }).format(d);
}

// fmtDayHeading(iso, lang) — a human day heading like "Sat 28.6" (EN) for the
// agenda group header, rendered in ICT. lang is a LANGS code (data/languages.js):
// the weekday localizes, the date is the house d.m (30.9.26: day-first,
// dot-separated, no leading zeros), month first in KO and JA (dates.js).
const HEADING_LOCALES = {
  EN: 'en-GB', VN: 'vi-VN', RU: 'ru-RU', UK: 'uk-UA', KO: 'ko-KR', JA: 'ja-JP',
};
export function fmtDayHeading(iso, lang = 'EN') {
  if (!iso) return '';
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return '';
  const locale = HEADING_LOCALES[lang] || 'en-GB';
  const wd = new Intl.DateTimeFormat(locale, { timeZone: ICT, weekday: 'short' }).format(d);
  let day = '';
  let month = '';
  for (const p of new Intl.DateTimeFormat('en-GB', { timeZone: ICT, day: 'numeric', month: 'numeric' }).formatToParts(d)) {
    if (p.type === 'day') day = p.value;
    else if (p.type === 'month') month = p.value;
  }
  return dayText(day, month, wd, lang);
}

// pickTitle / pickLocName — every event is authored in EN + VI; Russian,
// Ukrainian, Korean and Japanese are optional additive fields beside them
// (title_ru, description_ja, qualifier_uk, location.name_ko — 31.12.26). One
// that is absent or empty reads the EN field.
export const FEED_SUFFIX = { VN: 'vi', RU: 'ru', UK: 'uk', KO: 'ko', JA: 'ja' };
// The field in the page's own language, or undefined (EN, absent). A house
// date inside Korean or Japanese text is said month first (dates.js).
export const ownField = (obj, field, lang) =>
  (FEED_SUFFIX[lang] ? houseDatesIn(obj[`${field}_${FEED_SUFFIX[lang]}`], lang) : undefined);

// The first of these that is a non-empty STRING. A feed field of another
// type (an object where a title should be) is skipped: rendered, it threw
// React error #31 and blanked every page, since the bar reads the events feed
// on every page (2.12.26).
const text = (...vals) => vals.find((v) => typeof v === 'string' && v) || '';

export function pickTitle(ev, lang) {
  if (!ev) return '';
  return text(ownField(ev, 'title', lang), ev.title_en, ev.title_vi);
}

export function pickDescription(ev, lang) {
  if (!ev) return '';
  return text(ownField(ev, 'description', lang), ev.description_en, ev.description_vi);
}

// Name + qualifier split (feed additive fields qualifier_en/_vi, hub mig 0054):
// the type line under the name. Same fallback as the hub's renderers: each
// language reads its own field and borrows EN when it's missing. Empty = the name renders alone, exactly as before the field existed.
export function pickQualifier(ev, lang) {
  if (!ev) return '';
  return text(ownField(ev, 'qualifier', lang), ev.qualifier_en);
}

// The rooms in the languages the feed has no column for, for a feed that doesn't name them itself.
// The webapp's own words (its src/lib/room-names.ts, ROOM_I18N), keyed by the
// feed's location code: a new room falls back to its English name.
export const ROOM_NAMES = {
  '1L': { RU: 'Лаунж, 1 этаж', UK: 'Лаунж, 1 поверх', KO: '1층 라운지', JA: '1階ラウンジ' },
  '2L': { RU: 'Лаунж, 2 этаж', UK: 'Лаунж, 2 поверх', KO: '2층 라운지', JA: '2階ラウンジ' },
  '2E': { RU: 'Ивент-зал, 2 этаж', UK: 'Івент-зала, 2 поверх', KO: '2층 이벤트 공간', JA: '2階イベントスペース' },
  '3P': { RU: 'Терраса, 3 этаж', UK: 'Тераса, 3 поверх', KO: '3층 테라스', JA: '3階テラス' },
  'Entire Space': { RU: 'Всё пространство', UK: 'Увесь простір', KO: '전체 공간', JA: '全館' },
};

// The room as the feed writes it, venue first ("Reality, 2nd Floor Lounge");
// a name from ROOM_NAMES keeps that "Reality, " so every reader of this treats
// all languages alike (some strip it).
export function pickLocName(loc, lang) {
  if (!loc) return '';
  const own = text(ownField(loc, 'name', lang));
  if (own) return own;
  const room = ROOM_NAMES[loc.code] && ROOM_NAMES[loc.code][lang];
  if (room) return `${(/^Reality,\s*/i.exec(text(loc.name_en)) || [''])[0]}${room}`;
  return text(loc.name_en, loc.name_vi);
}

// needsRsvp(ev) — a LIMITED-SPOT event (feed additive field `rsvpCapacity`,
// number | null): non-null means the event needs an RSVP with a free REALITY
// account, made on its app page (sourceUrl). A missing field reads exactly
// like null (older hub / older snapshot), so an ordinary event — "just show
// up" — renders as it always did. A numeric string is accepted defensively;
// anything else (true, '', NaN) is not a capacity.
export function needsRsvp(ev) {
  if (!ev) return false;
  const c = ev.rsvpCapacity;
  if (typeof c === 'number') return Number.isFinite(c);
  if (typeof c === 'string' && c.trim() !== '') return Number.isFinite(Number(c));
  return false;
}

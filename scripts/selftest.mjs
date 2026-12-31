/**
 * selftest.mjs — dependency-free unit checks for the Events Feed consumer.
 *
 * No test runner is installed in any repo (Events Platform build plan §5.4 #9);
 * we use a plain .mjs script with a tiny assert harness. Run with:
 *     node scripts/selftest.mjs
 * Exits 0 when all checks pass, 1 (with a summary) on any failure — suitable as a
 * pre-commit gate.
 *
 * Covers the WP7 acceptance #6 surface: weekdayFromISO (DST-free ICT + midnight
 * boundary), orderByDay (today-first wraparound), series de-dup (one card per
 * seriesId, soonest wins), and poster fallback (feed → poster4x5 → skip).
 */
import {
  weekdayFromISO,
  orderByDay,
  dedupeSeries,
  pickPoster,
  pickTitle,
  pickLocName,
  fmtTime,
  dateKey,
  fmtDayHeading,
  needsRsvp,
} from '../src/data/feed-helpers.js';
import {
  dayClassFromISO,
  fmtDM,
  fmtDayDate,
  splitFeedSite,
  cfStr,
  costLabel,
  priceKind,
  dmParts,
  whenKey,
  catLabel,
  ticketLabel,
  isTodayICT,
  nextDealToday,
  weekdayName,
  weeklyIds,
} from '../src/data/cal-feed.js';
import { eventCategory, categoryOf, isNeutralCategory, isDealEvent, normalizeCategory } from '../src/data/event-category.js';
import { seriesNext, alsoComingUp, seriesLinks } from '../src/data/overlay-related.js';

let passed = 0;
const failures = [];

function check(name, cond) {
  if (cond) {
    passed++;
  } else {
    failures.push(name);
    console.error(`  ✗ ${name}`);
  }
}
function eq(name, actual, expected) {
  check(`${name} (got ${JSON.stringify(actual)}, want ${JSON.stringify(expected)})`, actual === expected);
}

// ── weekdayFromISO: DST-free ICT (UTC+7 year-round) ──────────────────────────
// 2026-06-28 is a Sunday. 19:00 +07:00 is comfortably Sunday in ICT.
eq('weekdayFromISO Sun 19:00 +07', weekdayFromISO('2026-06-28T19:00:00+07:00'), 7);
// 2026-06-29 is a Monday.
eq('weekdayFromISO Mon 10:00 +07', weekdayFromISO('2026-06-29T10:00:00+07:00'), 1);
// Midnight boundary: 2026-06-29T00:30+07:00 is still Monday in ICT, but as UTC it's
// 2026-06-28T17:30Z (Sunday). Evaluated in ICT it must read Monday (=1), proving we
// pin the venue TZ and don't leak the machine/UTC weekday.
eq('weekdayFromISO midnight-boundary ICT', weekdayFromISO('2026-06-29T00:30:00+07:00'), 1);
// Same wall instant expressed as a UTC Z string must yield the same ICT weekday.
eq('weekdayFromISO Z-equivalent', weekdayFromISO('2026-06-28T17:30:00Z'), 1);
// Invalid / empty inputs are tolerated.
eq('weekdayFromISO null', weekdayFromISO(null), null);
eq('weekdayFromISO garbage', weekdayFromISO('not-a-date'), null);

// ── orderByDay: today-first wraparound ───────────────────────────────────────
// Pretend "now" is a Wednesday (day 3). Days should sort Wed(3),Thu(4)...Tue(2),
// undated last.
const wed = new Date('2026-07-01T12:00:00+07:00'); // 2026-07-01 is a Wednesday
const ordered = orderByDay(
  [
    { id: 'mon', day: 1 },
    { id: 'thu', day: 4 },
    { id: 'wed', day: 3 },
    { id: 'tue', day: 2 },
    { id: 'undated', day: null },
  ],
  wed,
).map((x) => x.id);
eq('orderByDay leads with today (Wed)', ordered[0], 'wed');
eq('orderByDay then Thu', ordered[1], 'thu');
eq('orderByDay wraps to Mon before Tue', ordered.indexOf('mon') < ordered.indexOf('tue'), true);
eq('orderByDay undated last', ordered[ordered.length - 1], 'undated');

// Stable within a day: two items on the same day keep input order.
const stable = orderByDay(
  [
    { id: 'a', day: 3 },
    { id: 'b', day: 3 },
  ],
  wed,
).map((x) => x.id);
eq('orderByDay stable same-day order', JSON.stringify(stable), JSON.stringify(['a', 'b']));

// ── series de-dup: one card per seriesId, soonest wins ───────────────────────
const deduped = dedupeSeries([
  { id: 'q-week2', seriesId: 'ser_quiz', startsAt: '2026-07-08T19:00:00+07:00' },
  { id: 'q-week1', seriesId: 'ser_quiz', startsAt: '2026-07-01T19:00:00+07:00' }, // sooner
  { id: 'oneoff-a', seriesId: null, startsAt: '2026-07-02T18:00:00+07:00' },
  { id: 'oneoff-b', seriesId: null, startsAt: '2026-07-03T18:00:00+07:00' },
  { id: 'film-week1', seriesId: 'ser_film', startsAt: '2026-07-04T20:00:00+07:00' },
]);
eq('dedupe collapses series to 4 items', deduped.length, 4);
const quiz = deduped.find((e) => e.seriesId === 'ser_quiz');
eq('dedupe keeps soonest series instance', quiz && quiz.id, 'q-week1');
eq('dedupe keeps both one-offs', deduped.filter((e) => e.seriesId === null).length, 2);
eq('dedupe keeps distinct series', deduped.filter((e) => e.seriesId === 'ser_film').length, 1);

// ── poster: the designed 4:5 or null(skip) — the feed slice is retired ───────
eq('poster is the 4x5', pickPoster({ feed: 'f.jpg', poster4x5: '4x5.jpg' }), '4x5.jpg');
eq('a lone feed slice is no poster', pickPoster({ feed: 'f.jpg', poster4x5: null }), null);
eq('poster null when both absent', pickPoster({ feed: null, poster4x5: null }), null);
eq('poster null when posters missing', pickPoster(null), null);

// ── lang mapping: 'EN' | 'VN' (NOT en/vi) ────────────────────────────────────
const ev = { title_en: 'Pub Quiz', title_vi: 'Đêm Đố Vui' };
eq('pickTitle EN', pickTitle(ev, 'EN'), 'Pub Quiz');
eq('pickTitle VN → _vi', pickTitle(ev, 'VN'), 'Đêm Đố Vui');
eq('pickTitle VN falls back to EN when _vi absent', pickTitle({ title_en: 'Only EN' }, 'VN'), 'Only EN');
const loc = { name_en: 'Event Space', name_vi: 'Không gian sự kiện' };
eq('pickLocName VN → _vi', pickLocName(loc, 'VN'), 'Không gian sự kiện');

// ── time/date formatting in ICT ──────────────────────────────────────────────
eq('fmtTime 19:00 +07', fmtTime('2026-06-28T19:00:00+07:00'), '19:00');
eq('fmtTime crosses midnight Z→ICT', fmtTime('2026-06-28T17:30:00Z'), '00:30');
eq('dateKey ICT day', dateKey('2026-06-29T00:30:00+07:00'), '2026-06-29');

// ── cal-feed: the feed-widget helpers (day colours, d.m labels, split) ───────
// 2026-06-28 is a Sunday; d.m with NO leading zeros is house style (30.9.26 —
// never month-first, never zero-padded).
eq('dayClassFromISO Sunday', dayClassFromISO('2026-06-28T19:00:00+07:00'), 'd-sun');
// Midnight boundary: Sunday 17:30Z = Monday 00:30 ICT → Monday's green, not Sunday's.
eq('dayClassFromISO midnight-boundary ICT', dayClassFromISO('2026-06-28T17:30:00Z'), 'd-mon');
eq('dayClassFromISO garbage → default', dayClassFromISO('not-a-date'), 'd-thu');
eq('fmtDM d.m unpadded', fmtDM('2026-07-07T20:00:00+07:00'), '7.7');
eq('fmtDM two-digit day', fmtDM('2026-09-30T20:00:00+07:00'), '30.9');
eq('fmtDM two-digit month', fmtDM('2026-10-12T20:00:00+07:00'), '12.10');
// Midnight boundary: 30.6 17:30Z is 1.7 00:30 in ICT — the ICT date, unpadded.
eq('fmtDM midnight-boundary ICT', fmtDM('2026-06-30T17:30:00Z'), '1.7');
eq('fmtDM garbage → empty', fmtDM('not-a-date'), '');
eq('fmtDayDate EN', fmtDayDate('2026-07-07T20:00:00+07:00', 'EN'), 'TUE 7.7');
eq('fmtDayDate VN numeric weekday', fmtDayDate('2026-07-07T20:00:00+07:00', 'VN'), 'Thứ 3 7.7');
eq('fmtDayDate RU own weekday (no English leak)', fmtDayDate('2026-12-19T20:00:00+07:00', 'RU'), 'СБ 19.12');
eq('fmtDayDate UK own weekday', fmtDayDate('2026-12-20T20:00:00+07:00', 'UK'), 'НД 20.12');
eq('fmtDayDate KO own weekday', fmtDayDate('2026-12-19T20:00:00+07:00', 'KO'), '12월 19일 (토)');
eq('fmtDayDate JA own weekday', fmtDayDate('2026-12-19T20:00:00+07:00', 'JA'), '12月19日（土）');
eq('fmtDayHeading EN house d.m', fmtDayHeading('2026-06-28T19:00:00+07:00', 'EN'), 'Sun 28.6');
eq('fmtDayHeading unpadded', fmtDayHeading('2026-07-02T19:00:00+07:00', 'EN'), 'Thu 2.7');
// splitFeedSite: with "now" = Wed 2026-07-01 noon ICT, Wed+Thu are soon, Friday
// is later, and soon leads with the next-to-start regardless of input order.
const wedNoon = Date.parse('2026-07-01T12:00:00+07:00');
const split = splitFeedSite(
  [
    { id: 'fri', startsAt: '2026-07-03T19:00:00+07:00' },
    { id: 'thu', startsAt: '2026-07-02T19:00:00+07:00' },
    { id: 'wed', startsAt: '2026-07-01T19:00:00+07:00' },
    { id: 'undated', startsAt: null },
  ],
  wedNoon,
);
eq('splitFeedSite soon = today+tomorrow', split.soon.map((e) => e.id).join(','), 'wed,thu');
eq('splitFeedSite later sorted, undated last', split.later.map((e) => e.id).join(','), 'fri,undated');
// costLabel: a priced event prints its price; cost:null is a free event.
eq('costLabel priced', costLabel({ cost: '100k' }, 'EN'), '100k');
eq('costLabel free EN', costLabel({ cost: null }, 'EN'), 'Free');
eq('costLabel free VN', costLabel({ cost: null }, 'VN'), 'Miễn phí');
// Price follows the app's Cost field + Donation-based box (event-cost.ts costKind).
eq('priceKind free', priceKind({ cost: null, tags: [] }), 'free');
eq('priceKind price', priceKind({ cost: '50k' }), 'entry');
eq('priceKind donation box', priceKind({ cost: 'Donation-based' }), 'donation');
eq('priceKind donation note', priceKind({ cost: 'tùy tâm, gợi ý 50k' }), 'donation-note');
eq('priceKind donation tag, no cost', priceKind({ cost: null, tags: ['Donation-based'] }), 'donation');
eq('priceKind fee tag, no cost', priceKind({ cost: null, tags: ['fee'] }), 'fee');
eq('priceKind donation beats fee', priceKind({ cost: null, tags: ['fee', 'donation'] }), 'donation');
eq('priceKind cost beats tags', priceKind({ cost: '50k', tags: ['donation'] }), 'entry');
eq('priceKind feed without tags', priceKind({ cost: '' }), 'free');
eq('priceKind donations-drive tag is not donation', priceKind({ cost: null, tags: ['donations-drive-night'] }), 'free');
eq('costLabel donation EN', costLabel({ cost: 'Donation-based' }, 'EN'), 'Donation-based');
eq('costLabel donation VN', costLabel({ cost: 'Donation-based' }, 'VN'), 'Ủng hộ tùy tâm');
eq('costLabel donation JA', costLabel({ cost: 'Donation-based' }, 'JA'), 'ドネーション制');
eq('costLabel donation note as typed', costLabel({ cost: 'Pay what you like' }, 'VN'), 'Pay what you like');
eq('costLabel fee tag VN', costLabel({ cost: null, tags: ['fee'] }, 'VN'), 'Có phí tham gia');
for (const l of ['EN', 'VN', 'RU', 'UK', 'KO', 'JA']) {
  check(`cfStr ${l} has donation + entryFee`, !!cfStr(l).donation && !!cfStr(l).entryFee);
}
eq('cfStr unknown lang falls back to EN', cfStr('DE').upNext, 'Up next');

// ── Night v2 "Cream Tickets": event category — six groups (6.10.26) ────────
// Derived from the EN title (src/data/event-category.js — a port of the hub's
// rule table; the pins below are real series names), unless the feed carries
// a category. social (Games + Social) red · arts (Arts, Film, Music) blue ·
// language (Talk Events) pink · wellness amber · tech/other neutral.
for (const [title, want] of [
  ['REALITY Pub Quiz', 'social'],
  ['Karaoke!', 'arts'],
  ['Happy Hour: Buy 1 Get 1 Cocktails', 'social'],
  ['Philosophy Café', 'language'],
  ['Teen Hangout', 'social'],
  ['Film Club', 'arts'],
  ['AI & Us: Understanding Our Changing World', 'tech'],
  ['Awareness Itself: Intro to Nondual Meditation', 'wellness'],
  ['Storyteller: Learn how great stories are built from the inside out', 'arts'],
  ['Farewell Party for Mai', 'social'],
  ['Weekly Creative Workshop', 'arts'],
  ['BODY DOUBLING: STOP PROCRASTINATING, START TOGETHER', 'tech'],
  ['WALKABOUT PRESENCE – PHASE II: Presentation Skills & Audience Engagement', 'language'],
  ['Journaling for Self Exploration & Acceptance', 'wellness'],
  ['Blood on the Clocktower', 'social'],
  ['PowerPoint Karaoke', 'social'],
  ['Hitster: The Music Party Game', 'social'],
  ['Reality Hitopia Party', 'social'],
  ['The Hitopia House of Horrifying Hits', 'social'],
  ['No Mic Open Mic: Rooftop Acoustic Jam', 'arts'],
  ['Modern Jive Dancing for Beginners', 'arts'],
  ['Mid-Autumn Festival', 'social'],
  ['Charaoke - Singing to Support the Elderly Loving Home', 'arts'],
  ['ALBUM LISTENING PARTY: DOM VENICE', 'arts'],
  ['Hadestown Proshot Watch Party', 'arts'],
  ['Coffee + Conversation', 'language'],
]) eq(`eventCategory "${title}"`, eventCategory(title), want);
eq('eventCategory empty → other', eventCategory('', ''), 'other');
eq('eventCategory folds accents (nhậu → party → social)', eventCategory('Nhậu Night'), 'social');
eq('categoryOf reads the EN title', categoryOf({ title_en: 'REALITY Pub Quiz', title_vi: 'Đố vui REALITY' }), 'social');
eq('categoryOf prefers a feed category', categoryOf({ category: 'language', title_en: 'Film Club' }), 'language');
eq('categoryOf takes the new keys from the feed', categoryOf({ category: 'wellness', title_en: 'Karaoke!' }), 'wellness');
eq('categoryOf folds an older feed key (music → arts)', categoryOf({ category: 'music', title_en: 'Chess Night' }), 'arts');
eq('categoryOf folds drinks → social', categoryOf({ category: 'drinks', title_en: 'x' }), 'social');
eq('categoryOf ignores an unknown feed category', categoryOf({ category: 'sport', title_en: 'Karaoke!' }), 'arts');
eq('normalizeCategory junk → null', normalizeCategory('Games'), null);
check('tech + other are neutral, arts + language are not',
  isNeutralCategory('tech') && isNeutralCategory('other')
  && !isNeutralCategory('arts') && !isNeutralCategory('language'));
check('isDealEvent: a Happy Hour is a deal, a quiz is not',
  isDealEvent({ title_en: 'Happy Hour: Buy 1 Get 1 Cocktails' }) && !isDealEvent({ title_en: 'REALITY Pub Quiz' }));
eq("catLabel EN (Donald's names, pluses)", catLabel('social', 'EN'), 'Games + Social');
eq('catLabel EN arts', catLabel('arts', 'EN'), 'Arts, Film, Music');
eq('catLabel EN language', catLabel('language', 'EN'), 'Talk Events');
eq('catLabel VN', catLabel('social', 'VN'), 'Trò chơi + Giao lưu');
eq('catLabel in RU + UK', [catLabel('arts', 'RU'), catLabel('arts', 'UK')].join('|'), 'Искусство, кино, музыка|Мистецтво, кіно, музика');
eq('catLabel deal (the menu ticket)', catLabel('deal', 'EN'), 'Drinks + Deals');
eq('catLabel other → no label', catLabel('other', 'EN'), '');
eq('catLabel unknown → no label', catLabel('nope', 'VN'), '');
eq('ticketLabel when EN', ticketLabel('when', 'EN'), 'When');
eq('ticketLabel in RU + UK', [ticketLabel('where', 'RU'), ticketLabel('when', 'UK')].join('|'), 'Где|Коли');
eq('ticketLabel where KO is its own', ticketLabel('where', 'KO'), '장소');
eq('catLabel JA is its own', catLabel('language', 'JA'), 'トークイベント');
eq('ticketLabel entry reuses the site line (EN)', ticketLabel('entry', 'EN'), 'Entry');
eq('ticketLabel entry reuses the site line (VN)', ticketLabel('entry', 'VN'), 'Vé vào');
eq('ticketLabel entry reuses the site line (JA)', ticketLabel('entry', 'JA'), '入場料');
// The menu's deal ticket: the NEXT deal (a Happy Hour), only when it is today (ICT).
{
  const hh = (id, s, e) => ({ id, title_en: 'Happy Hour: Buy 1 Get 1 Cocktails', startsAt: s, endsAt: e });
  const quiz = { id: 'quiz', title_en: 'REALITY Pub Quiz', startsAt: '2026-07-01T19:00:00+07:00' };
  const today = hh('today', '2026-07-01T17:00:00+07:00', '2026-07-01T21:00:00+07:00');
  const nextWeek = hh('next', '2026-07-08T17:00:00+07:00', '2026-07-08T21:00:00+07:00');
  eq("nextDealToday: today's happy hour", (nextDealToday([quiz, nextWeek, today], isDealEvent, wedNoon) || {}).id, 'today');
  eq('nextDealToday: next one is another day → none', nextDealToday([quiz, nextWeek], isDealEvent, wedNoon), null);
  eq("nextDealToday: today's has ended → none", nextDealToday([today, nextWeek], isDealEvent, Date.parse('2026-07-01T22:00:00+07:00')), null);
  check('isTodayICT across the ICT midnight', isTodayICT('2026-07-01T16:30:00Z', wedNoon) && !isTodayICT('2026-07-01T17:30:00Z', wedNoon));
}

// ── Night v2 ticket dates + the hero pick ────────────────────────────────────
// The list-ticket date block: the house d.m split, never zero-padded.
eq('dmParts 6.10', JSON.stringify(dmParts('2026-10-06T19:00:00+07:00')), JSON.stringify({ d: '6', m: '10' }));
eq('dmParts garbage', JSON.stringify(dmParts('nope')), JSON.stringify({ d: '', m: '' }));
// whenKey: "now" = Wed 1.7 noon ICT; today splits on 17:00.
eq('whenKey tonight', whenKey('2026-07-01T20:00:00+07:00', wedNoon), 'tonight');
eq('whenKey today (daytime)', whenKey('2026-07-01T14:00:00+07:00', wedNoon), 'today');
eq('whenKey tomorrow', whenKey('2026-07-02T10:00:00+07:00', wedNoon), 'tomorrow');
eq('whenKey later → none', whenKey('2026-07-03T19:00:00+07:00', wedNoon), '');
eq('whenKey ICT midnight boundary', whenKey('2026-07-01T17:30:00Z', wedNoon), 'tomorrow');
// weeklyIds: "Every Tue" only when the feed shows the series a week apart;
// weekdayName speaks each language's own weekday.
{
  const s = (id, seriesId, startsAt) => ({ id, seriesId, startsAt });
  const w = weeklyIds([
    s('w1', 'A', '2026-10-06T12:30:00+07:00'),
    s('w2', 'A', '2026-10-13T12:30:00+07:00'),
    s('f1', 'B', '2026-10-06T19:00:00+07:00'),
    s('f2', 'B', '2026-10-20T19:00:00+07:00'),
    s('m1', 'C', '2026-10-06T19:00:00+07:00'),
    s('x1', null, '2026-10-06T19:00:00+07:00'),
    s('t1', 'D', '2026-10-07T18:00:00+07:00'),
    s('t2', 'D', '2026-10-14T19:30:00+07:00'),
  ]);
  eq('weeklyIds: a 7-day series is weekly', w.has('w1') && w.has('w2'), true);
  eq('weeklyIds: a fortnightly series is not', w.has('f1') || w.has('f2'), false);
  eq('weeklyIds: a lone instance or no series is not', w.has('m1') || w.has('x1'), false);
  eq('weeklyIds: a 90-min time shift still reads weekly', w.has('t1') && w.has('t2'), true);
  eq('weekdayName EN', weekdayName('2026-10-06T12:30:00+07:00', 'EN'), 'Tue');
  eq('weekdayName VN', weekdayName('2026-10-06T12:30:00+07:00', 'VN'), 'Thứ 3');
  eq('weekdayName JA', weekdayName('2026-10-06T12:30:00+07:00', 'JA'), '火');
  eq('weekdayName ICT midnight boundary (Mon 23:30 ICT)', weekdayName('2026-10-05T16:30:00Z', 'EN'), 'Mon');
}

// ── RSVP: limited-spot events (feed additive field rsvpCapacity) ─────────────
// non-null = needs an RSVP with a free REALITY account; a MISSING field reads
// exactly like null (the field isn't live everywhere yet), so an ordinary
// event renders as before.
eq('needsRsvp capacity 10', needsRsvp({ rsvpCapacity: 10 }), true);
eq('needsRsvp capacity 0 (non-null)', needsRsvp({ rsvpCapacity: 0 }), true);
eq('needsRsvp null', needsRsvp({ rsvpCapacity: null }), false);
eq('needsRsvp field missing', needsRsvp({ id: 'x' }), false);
eq('needsRsvp numeric string', needsRsvp({ rsvpCapacity: '12' }), true);
eq('needsRsvp junk (true / "" / NaN)', needsRsvp({ rsvpCapacity: true }) || needsRsvp({ rsvpCapacity: '' }) || needsRsvp({ rsvpCapacity: NaN }), false);
eq('needsRsvp no event', needsRsvp(null), false);
// The sentence is Donald's, verbatim in EN; every language carries its own
// sentence, short label and door (no silent English on /vn/ … /ja/).
eq('rsvpRequired EN verbatim', cfStr('EN').rsvpRequired, 'This event requires RSVP with a free Reality account.');
eq('rsvpRequired VN verbatim', cfStr('VN').rsvpRequired, 'Sự kiện này cần RSVP bằng tài khoản Reality miễn phí.');
eq('rsvpShort EN', cfStr('EN').rsvpShort, 'RSVP required');
for (const code of ['VN', 'RU', 'UK', 'KO', 'JA']) {
  for (const k of ['rsvpRequired', 'rsvpShort', 'rsvpInApp']) {
    const v = cfStr(code)[k];
    check(`cfStr ${code}.${k} is its own string`, typeof v === 'string' && v.trim() !== '' && v !== cfStr('EN')[k]);
  }
}

// ── event overlay: what it offers next (overlay-related.js, 7.10.26) ─────────
{
  const at = (d, h = 19) => `2026-10-${String(d).padStart(2, '0')}T${String(h).padStart(2, '0')}:30:00+07:00`;
  const talk = (id, d, series = null, title = 'Talk night') => ({ id, seriesId: series, startsAt: at(d), title_en: title, category: 'language' });
  const evs = [
    talk('t7', 7, 'S-talk', 'Vietnam Talk'),
    talk('t14', 14, 'S-talk', 'Vietnam Talk'),
    talk('t21', 21, 'S-talk', 'Vietnam Talk'),
    talk('t28', 28, 'S-talk', 'Vietnam Talk'),
    talk('t31', 31, 'S-talk', 'Vietnam Talk'),
    talk('c8', 8, 'S-coffee', 'Coffee + Conversation'),
    talk('c15', 15, 'S-coffee', 'Coffee + Conversation'),
    talk('x9', 9, null, 'A one-off talk'),
    talk('l10', 10, 'S-lang', 'Language Exchange'),
    talk('l17', 17, 'S-lang', 'Language Exchange'),
    { id: 'q8', seriesId: 'S-quiz', startsAt: at(8), title_en: 'Pub Quiz', category: 'social' },
  ];
  const me = evs[0];
  eq('seriesNext: the next three dates of the series, in order', seriesNext(evs, me).map((e) => e.id).join(','), 't14,t21,t28');
  eq('seriesNext: never the event itself or an earlier date', seriesNext(evs, evs[2]).map((e) => e.id).join(','), 't28,t31');
  eq('seriesNext: a one-off has none', seriesNext(evs, evs[7]).length, 0);
  eq('alsoComingUp: same kind, one per series, soonest first, never its own series',
    alsoComingUp(evs, me).map((e) => e.id).join(','), 'c8,x9,l10');
  eq('alsoComingUp: never another kind', alsoComingUp(evs, me).some((e) => e.category === 'social'), false);
  eq('alsoComingUp: no list for an uncategorised event', alsoComingUp(evs, { id: 'o', startsAt: at(7), title_en: 'Mystery', category: 'other' }).length, 0);
  eq('alsoComingUp: empty feed', alsoComingUp([], me).length, 0);
  // seriesLinks (19.12.26): the series' app page, and its parent's when the feed sends one.
  const SU = 'https://app.realitydn.com/series/karaoke';
  const k = (id, d, title, extra = {}) => ({ id, seriesId: 'S-k', seriesUrl: SU, startsAt: at(d), title_en: title, title_vi: 'Karaoke!', ...extra });
  const ks = [k('k1', 3, 'Ho Ho Ho-Ke! - Christmas Karaoke'), k('k2', 10, 'Karaoke!'), k('k3', 17, 'Karaoke!')];
  eq('seriesLinks: name is the title its dates carry most, not a themed date', seriesLinks(ks, ks[0], 'EN').series.name, 'Karaoke!');
  eq('seriesLinks: links the seriesUrl', seriesLinks(ks, ks[0], 'EN').series.url, SU);
  eq('seriesLinks: VN reads title_vi', seriesLinks(ks, ks[0], 'VN').series.name, 'Karaoke!');
  eq('seriesLinks: no parent fields = no parent', seriesLinks(ks, ks[1], 'EN').parent, null);
  eq('seriesLinks: the feed series title wins when sent', seriesLinks(ks, { ...ks[0], seriesTitle: 'Karaoke Night' }, 'EN').series.name, 'Karaoke Night');
  const withParent = { ...ks[1], parentSeriesTitle: 'Reality Hits', parentSeriesUrl: 'https://app.realitydn.com/series/reality-hits' };
  eq('seriesLinks: parent when both fields are sent', JSON.stringify(seriesLinks(ks, withParent, 'EN').parent), JSON.stringify({ name: 'Reality Hits', url: 'https://app.realitydn.com/series/reality-hits' }));
  eq('seriesLinks: null parent fields = no parent', seriesLinks(ks, { ...ks[1], parentSeriesTitle: null, parentSeriesUrl: null }, 'EN').parent, null);
  eq('seriesLinks: a parent URL with no name is skipped', seriesLinks(ks, { ...ks[1], parentSeriesUrl: 'https://app.realitydn.com/series/x' }, 'EN').parent, null);
  eq('seriesLinks: none without a seriesUrl', seriesLinks(evs, me, 'EN'), null);
  eq('seriesLinks: none for a one-off', seriesLinks(evs, evs[7], 'EN'), null);
  eq('seriesLinks: a non-URL seriesUrl is ignored', seriesLinks(ks, { ...ks[1], seriesUrl: 'javascript:alert(1)' }, 'EN'), null);
  for (const code of ['VN', 'RU', 'UK', 'KO', 'JA']) {
    for (const k of ['readMore', 'readLess', 'nextDates', 'moreDates', 'alsoComingUp', 'partOf', 'appKicker', 'appFacts', 'openApp']) {
      const v = cfStr(code)[k];
      check(`cfStr ${code}.${k} is its own string`, typeof v === 'string' && v.trim() !== '' && v !== cfStr('EN')[k]);
    }
    check(`cfStr ${code}.appFacts carries {n}`, cfStr(code).appFacts.includes('{n}'));
    check(`cfStr ${code}.partOf carries {series}`, cfStr(code).partOf.includes('{series}'));
  }
  check('cfStr EN.appFacts carries {n}', cfStr('EN').appFacts.includes('{n}'));
}

// ── locale parity: every catalogue mirrors locales/en.js ─────────────────────
// Same key paths, same value types, same array lengths — so a string added to
// EN and forgotten elsewhere fails here, not as silent English on /ja/. Loaded
// through the site's own lazy loader (translations.js), which also proves each
// language chunk resolves and none fell back to EN.
{
  const { STR, LANGS, loadAllLocales } = {
    ...(await import('../src/data/translations.js')),
    ...(await import('../src/data/languages.js')),
  };
  await loadAllLocales();
  const shape = (v, p = '', out = []) => {
    if (Array.isArray(v)) { out.push(`${p}[]#${v.length}`); v.forEach((x, i) => shape(x, `${p}[${i}]`, out)); }
    else if (v && typeof v === 'object') for (const k of Object.keys(v)) shape(v[k], `${p}.${k}`, out);
    else out.push(`${p}:${typeof v}`);
    return out;
  };
  const en = new Set(shape(STR.EN));
  for (const { code } of LANGS) {
    if (code === 'EN') continue;
    check(`locale ${code} loaded (not the EN fallback)`, !!STR[code] && STR[code] !== STR.EN);
    const got = new Set(shape(STR[code] || {}));
    const missing = [...en].filter((k) => !got.has(k));
    const extra = [...got].filter((k) => !en.has(k));
    check(`locale ${code} mirrors EN (missing: ${missing.slice(0, 5).join(' ') || '-'}; extra: ${extra.slice(0, 5).join(' ') || '-'})`,
      missing.length === 0 && extra.length === 0);
  }
}

// ── Poster Studio: the umbrella tag (public/studio/umbrella-tag.js) ──────────
// "Reality Hits presents:" on a poster started from a Reality Hits date
// (Donald 23.12.26). The Studio's own parts are stood in for here; the "queue"
// studio suite drives the real app.
{
  const U = await import('../public/studio/umbrella-tag.js');
  const HITS = { title_en: 'Ho Ho Ho-Ke!', seriesUrl: 'https://app.realitydn.com/series/karaoke', parentSeriesUrl: 'https://app.realitydn.com/series/reality-hits', parentSeriesTitle: 'Reality Hits' };
  const FILM = { title_en: 'Film Club', parentSeriesUrl: 'https://app.realitydn.com/series/da-nang-film-forum', parentSeriesTitle: 'Đà Nẵng Film Forum' };
  eq('umbrella: read off the parent series page', U.umbrellaOf(HITS), 'reality-hits');
  eq('umbrella: a date filed straight under it', U.umbrellaOf({ seriesUrl: HITS.parentSeriesUrl }), 'reality-hits');
  eq('umbrella: none for the Film Forum', U.umbrellaOf(FILM), null);
  eq('umbrella: never from a title', U.umbrellaOf({ title_en: 'Reality Hits Karaoke', parentSeriesTitle: 'Reality Hits' }), null);
  eq('umbrella: nor from an object key', U.umbrellaOf({ parentSeriesUrl: 'https://app.realitydn.com/series/constructor' }), null);
  eq('umbrella: the words, exactly', U.UMBRELLA_TAGS['reality-hits'].words, 'Reality Hits presents:');

  const formats = { '4x5': { w: 1080, h: 1350 }, '1x1': { w: 1080, h: 1080 } };
  const kit = {
    formats, measure: null, make: (type, x, y) => ({ id: 'tag', type, x, y, rot: 0 }),
    resolve: (doc, f) => doc.elements.map((e) => ({ ...e, y: f === '1x1' ? e.y - 135 : e.y, ...((doc.overrides[f] || {})[e.id]) })),
  };
  const poster = (over) => ({ masterFormat: '4x5', overrides: {}, elements: [
    { id: 'p', type: 'photo', x: 0, y: 0, w: 1080, h: 1350 },
    { id: 'w', type: 'when', x: 90, y: 270, w: 450, h: 90, text: 'Thu · 21:00' },
    { id: 't', type: 'title', x: 90, y: 405, w: 900, h: 360, text: 'Karaoke!', fontSize: 120, weight: 700, align: 'left', surface: 'none', ...over },
  ] });
  const add = (p, ev = HITS, offered = null) => U.addUmbrellaTag(p, ev, offered, kit);
  const tagsOf = (r) => r.elements.filter((e) => e.presents);

  const p = poster(), r = add(p), tag = tagsOf(r)[0];
  check('tag: added, an ordinary Tagline', tagsOf(r).length === 1 && tag.type === 'tagline' && tag.text === 'Reality Hits presents:' && r.presents === 'reality-hits');
  check('tag: nothing else on the poster moved', JSON.stringify(r.elements.slice(0, 3)) === JSON.stringify(poster().elements));
  check('tag: between the chips and the title', tag.y >= 360 && tag.y + tag.h <= 535 && tag.x === 90);
  check('tag: no spot of its own needed where the Master’s will do', !Object.keys(r.overrides).length);
  check('no tag: a Film Forum date, a date with no umbrella', !tagsOf(add(poster(), FILM)).length && !tagsOf(add(poster(), { title_en: 'Chess' })).length);
  check('no second tag: the marker, even re-worded', add({ ...p, elements: r.elements.map((e) => (e.presents ? { ...e, text: 'Pat presents' } : e)) }).elements.length === 4);
  check('no second tag: the words typed by hand', add({ ...p, elements: p.elements.concat([{ id: 'x', type: 'info', x: 0, y: 0, w: 10, h: 10, text: 'REALITY  HITS\npresents' }]) }).elements.length === 4);
  check('deleted stays deleted: offered before, not there now', !tagsOf(add(poster(), HITS, 'reality-hits')).length && add(poster(), HITS, 'reality-hits').presents === 'reality-hits');
  // a title that overflows its box, one tilted, one hard against the top of the square
  const clear = (res, f) => {
    const els = kit.resolve({ elements: res.elements, overrides: res.overrides }, f), t = els.find((e) => e.presents);
    return els.filter((e) => e.type === 'title' || e.type === 'when').every((e) => !U.touches(U.boxOf(t), e.type === 'title' ? U.titleBox(e, null) : U.boxOf(e), 0));
  };
  for (const [name, over] of [['long title', { text: 'The Ultimate Old-School Hitopia Extravaganza', fontSize: 144, h: 200 }], ['tilted title', { rot: -15 }], ['title at the very top', { y: 100 }], ['solid card', { surface: 'solid', x: 0, w: 1080 }]]) {
    const q = add(poster(over));
    check(`tag: clear of the title and chips in 4:5 and 1:1 — ${name}`, clear(q, '4x5') && clear(q, '1x1'));
  }
  // the logo in it (23.12.26): on by default, Off stays off, an older tag gets it
  eq('logo: the Reality Hits tag carries its disc', tag.logo, 'reality-hits');
  const older = r.elements.map((e) => { const o = { ...e }; if (o.presents) { delete o.logo; o.x = 200; o.y = 380; o.w = 405; } return o; });
  const up = add({ ...p, elements: older }, HITS, 'reality-hits'), upTag = tagsOf(up)[0];
  check('logo: an older tag gets it, wider, where it was', tagsOf(up).length === 1 && upTag.logo === 'reality-hits' && upTag.x === 200 && upTag.y === 380 && upTag.w > 440);
  check('logo: … and nothing else moved', JSON.stringify(up.elements.slice(0, 3)) === JSON.stringify(p.elements));
  const off = r.elements.map((e) => (e.presents ? { ...e, logo: 'none' } : e));
  check('logo: Off stays off', JSON.stringify(add({ ...p, elements: off }, HITS, 'reality-hits').elements) === JSON.stringify(off));
  check('tag: lies along a tilted title', tagsOf(add(poster({ rot: -15 })))[0].rot === -15);
}

// ── Poster Studio cloud sync: the decisions (public/studio/cloud-sync.js) ────
// The audit of 28.10.26: a stale draft overwrote the cloud's, edits to a
// template never came down, failed pushes were invisible. The rules that fix
// them are plain functions, imported here exactly as they ship.
{
  const S = await import('../public/studio/cloud-sync.js');
  const H = 3600000, MIN = 60000, T0 = Date.parse('2026-10-28T10:00:00+07:00');
  const row = (id, at) => ({ doc_id: 'tpl:' + id, updated_at: at });

  // planPull — the hub stamps updated_at with ITS clock, so a late push must not
  // read as an edit, and an edit elsewhere must.
  const local = [{ id: 'a', savedAt: T0 }, { id: 'b', savedAt: T0 }, { id: 'c', savedAt: T0 }, { id: 'd', savedAt: T0 }];
  const docs = [
    { doc_id: 'working', updated_at: T0 + 9 * H },   // the draft is not a template
    row('a', T0 + 5 * H),                              // synced at +5h, unchanged since
    row('b', T0 + 6 * H),                              // synced at +5h, the hub moved on: an edit elsewhere
    row('c', T0 + 2 * MIN),                            // no record, landed 2 min after the save: its own push
    row('d', T0 + 26 * H),                             // no record, landed a day later: look once
    row('e', T0 + 1 * H),                              // not on this disk
  ];
  const plan = S.planPull(docs, local, { a: T0 + 5 * H, b: T0 + 5 * H });
  eq('planPull fetches changed / check / missing, newest first', plan.fetch.map((w) => w.id + ':' + w.why).join(' '), 'd:check b:changed e:missing');
  eq('planPull adopts an in-step template with no record', JSON.stringify(plan.adopt), JSON.stringify({ c: T0 + 2 * MIN }));
  eq('planPull: nothing to do when the records match', S.planPull([row('a', T0 + 5 * H)], local, { a: T0 + 5 * H }).fetch.length, 0);
  eq('planPull: a record that is not a number is no record (never a silent skip)', S.planPull([row('d', T0 + 26 * H)], local, { d: { at: T0 } }).fetch.map((w) => w.why).join(), 'check');

  // isNewerCopy — the copy's own stamp decides, never the hub's clock
  check('isNewerCopy: a later save replaces', S.isNewerCopy({ savedAt: T0 }, { savedAt: T0 + H }));
  check('isNewerCopy: an older copy never replaces a newer local one', !S.isNewerCopy({ savedAt: T0 + H }, { savedAt: T0 }));
  check('isNewerCopy: the same save is kept as it is', !S.isNewerCopy({ savedAt: T0 }, { savedAt: T0 }));
  check('isNewerCopy: an archive elsewhere (changedAt) counts as a change', S.isNewerCopy({ savedAt: T0 }, { savedAt: T0, changedAt: T0 + MIN, archived: true }));
  eq('tplStamp = the later of savedAt / changedAt', S.tplStamp({ savedAt: T0, changedAt: T0 + 5 }), T0 + 5);

  // keepLocalPhotos — an edit elsewhere keeps this disk's full-size photos
  const full = 'ref:sha256:' + 'a'.repeat(64), slim = 'data:image/jpeg;base64,SLIM860', fresh = 'data:image/jpeg;base64,NEWPHOTO';
  const mine = { id: 'x', savedAt: T0, doc: { elements: [{ id: 'p1', src: full }, { id: 't1', text: 'Bartender wanted' }] } };
  const theirs = { id: 'x', savedAt: T0 + H, doc: { elements: [{ id: 'p1', src: slim }, { id: 'p2', src: fresh }, { id: 't1', text: 'Bartenders wanted' }] } };
  const k = await S.keepLocalPhotos(mine, theirs, async (r) => (r === full ? slim : r));
  eq('keepLocalPhotos: the 860px cut goes back to the full-size reference', k.tpl.doc.elements[0].src, full);
  eq('keepLocalPhotos: a photo replaced elsewhere comes in as sent', k.tpl.doc.elements[1].src, fresh);
  eq('keepLocalPhotos: the edit itself comes through', k.tpl.doc.elements[2].text, 'Bartenders wanted');
  eq('keepLocalPhotos: counts what it kept', k.kept, 1);
  eq('keepLocalPhotos: a slimOf that throws changes nothing', (await S.keepLocalPhotos(mine, theirs, async () => { throw new Error('x'); })).tpl, theirs);

  // classifyPush — why a push didn't land
  eq('classifyPush: success', S.classifyPush({ ok: true, updatedAt: 1 }), null);
  eq('classifyPush: success (bare true)', S.classifyPush(true), null);
  eq('classifyPush: 413', S.classifyPush({ ok: false, status: 413, tooBig: true, bytes: 6e6 }).why, 'tooBig');
  eq('classifyPush: 401', S.classifyPush({ ok: false, status: 401 }).why, 'signedOut');
  eq('classifyPush: timeout', S.classifyPush({ ok: false, status: 0, timedOut: true }).why, 'timeout');
  eq('classifyPush: never answered', S.classifyPush({ ok: false, status: 0 }).why, 'offline');
  eq('classifyPush: 502', S.classifyPush({ ok: false, status: 502 }).why, 'server');

  // draftIsNewer — savedAt vs savedAt, not "newer than this tab"
  check('draftIsNewer: a draft saved elsewhere BEFORE this tab opened, after the local edit, is offered',
    S.draftIsNewer({ savedAt: T0 + H }, T0 + H, T0));
  check('draftIsNewer: an older cloud draft is not', !S.draftIsNewer({ savedAt: T0 }, T0 + 9 * H, T0 + H));
  check('draftIsNewer: this tab\'s own draft coming back is not', !S.draftIsNewer({ savedAt: T0 }, T0 + 5, T0));
  check('draftIsNewer: an old-build draft (no savedAt) falls back to updated_at', S.draftIsNewer({}, new Date(T0 + H).toISOString(), T0));

  // makeDraftGate — the stale-push guard
  {
    const g = S.makeDraftGate(T0);
    check('gate: the boot doc is not an edit', !g.changed(T0 + 1) && !g.dirty);
    check('gate: nothing goes up before the check has finished', !g.take());
    g.checked();
    check('gate: nothing goes up without an edit (the stale laptop case)', !g.take());
    g.changed(T0 + MIN);
    eq('gate: an edit stamps the draft', g.at, T0 + MIN);
    check('gate: an edit goes up once', g.take() && !g.take());
    g.done(false);
    check('gate: a push that failed goes again', g.take());
    g.done(true);
    g.changed(T0 + 2 * MIN); g.reset();
    check('gate: signed out / in again → held until the next check', !g.take());
    g.checked(); g.keepLocal();
    check('gate: "Load it?" cancelled → the cloud draft is not overwritten', !g.take());
    g.adopt(T0 + H);
    check('gate: loading the cloud draft is not an edit', !g.changed(T0 + H + 1) && !g.take());
    eq('gate: the loaded draft keeps its own stamp', g.at, T0 + H);
    const g2 = S.makeDraftGate(T0 + H); g2.changed(T0 + H); g2.ahead(); g2.checked();
    check('gate: a hub draft older than this one → this one goes up, no edit needed', g2.take());
  }

  // makeDraftGate — one push at a time (19.12.26: four 1.35 MB drafts queued on the line)
  {
    const g = S.makeDraftGate(T0); g.changed(T0); g.checked();
    g.changed(T0 + 1);
    check('one push: the first edit goes up', g.take() && g.sending);
    g.changed(T0 + 2); g.changed(T0 + 3); g.changed(T0 + 4);
    check('one push: edits while it is going up do not start another', !g.take() && g.dirty);
    eq('one push: the edits move the stamp the next push carries', g.at, T0 + 4);
    check('one push: when it lands, the latest goes up once', g.done(true) === true && g.take() && !g.take());
    check('one push: landing with nothing new sends nothing', g.done(true) === false && !g.take());
    g.changed(T0 + 5); g.take();
    check('one push: a failed push is not re-sent by itself (no loop on a dead line)', g.done(false) === false && !g.sending);
    check('one push: …but the next edit or Retry sends it', g.take());
    g.done(true);
    g.changed(T0 + 6); g.take(); g.changed(T0 + 7); g.reset();
    check('one push: signed out mid-push → nothing more goes up until the next check', g.done(true) === false && !g.take());
    check('warnOnLeave: a draft push in flight', S.warnOnLeave({ sending: true }, { pushing: 0 }));
    check('warnOnLeave: templates going up', S.warnOnLeave({ sending: false }, { pushing: 2 }));
    check('warnOnLeave: nothing in flight → the tab closes without asking', !S.warnOnLeave({ sending: false }, { pushing: 0 }) && !S.warnOnLeave(null, null));
  }

  // shouldPullOnReturn — the other machine's edits show up without a reload
  check('pull on return: signed in, never looked', S.shouldPullOnReturn(true, 0, T0));
  check('pull on return: not within 2 min of the last look', !S.shouldPullOnReturn(true, T0, T0 + MIN));
  check('pull on return: after 2 min', S.shouldPullOnReturn(true, T0, T0 + 2 * MIN));
  check('pull on return: never signed out', !S.shouldPullOnReturn(false, 0, T0 + H));

  // planPull carries the size (the download's time budget) and a name (the chip's)
  {
    const p = S.planPull([{ doc_id: 'tpl:z', updated_at: T0, bytes: 2400000, title: 'Quiz night' }, { doc_id: 'tpl:y', updated_at: T0 }], [], {});
    eq('planPull: the listing\'s bytes ride along', p.fetch.find((w) => w.id === 'z').bytes, 2400000);
    eq('planPull: …and its title', p.fetch.find((w) => w.id === 'z').name, 'Quiz night');
    check('planPull: no bytes listed → none invented', !('bytes' in p.fetch.find((w) => w.id === 'y')));
  }

  // photos by hash (19.12.26) — up once each, docs carry refs
  {
    const H1 = 'a'.repeat(64), H2 = 'b'.repeat(64), H3 = 'c'.repeat(64);
    const R = (h) => 'ref:sha256:' + h;
    const mk = (over) => {
      const calls = { check: [], upload: [] };
      const deps = Object.assign({
        known: new Set(),
        check: async (hs) => { calls.check.push(hs.slice()); return { ok: true, missing: hs.filter((h) => h !== H1) }; },
        getBlob: async (ref) => ({ size: 10, ref }),
        upload: async (h) => { calls.upload.push(h); return { ok: true }; },
      }, over || {});
      return { deps, calls };
    };
    let t = mk();
    let r = await S.syncPhotosUp([R(H1), R(H2), R(H2), R(H3), 'data:image/png;base64,x'], t.deps);
    check('photos up: only what the hub is missing goes up, each once', r.ok && r.uploaded === 2 && t.calls.upload.join() === [H2, H3].join());
    check('photos up: one check for the lot', t.calls.check.length === 1 && t.calls.check[0].length === 3);
    r = await S.syncPhotosUp([R(H1), R(H2), R(H3)], t.deps);
    check('photos up: what is known on the hub is not asked again', r.ok && t.calls.check.length === 1 && t.calls.upload.length === 2);
    t = mk({ check: async () => ({ ok: false, status: 404, absent: true }) });
    r = await S.syncPhotosUp([R(H2)], t.deps);
    check('photos up: no endpoint (404) → the old inline way', !r.ok && r.absent && r.why === 'absent' && t.calls.upload.length === 0);
    t = mk({ check: async () => ({ ok: false, status: 0, timedOut: true }) });
    check('photos up: a check that timed out → inline, not "absent"', !(await S.syncPhotosUp([R(H2)], t.deps)).absent);
    t = mk({ upload: async (h) => (h === H3 ? { ok: false, status: 500 } : { ok: true }) });
    r = await S.syncPhotosUp([R(H2), R(H3)], t.deps);
    check('photos up: an upload that fails → this doc goes inline', !r.ok && r.why === 'upload' && r.status === 500);
    check('photos up: …the photo that did land is remembered', t.deps.known.has(H2) && !t.deps.known.has(H3));
    t = mk({ getBlob: async () => null });
    r = await S.syncPhotosUp([R(H2)], t.deps);
    check('photos up: a photo this disk lacks is not invented (the ref goes up, as before)', r.ok && r.lost === 1 && t.calls.upload.length === 0);
    t = mk({ getBlob: async () => { throw Object.assign(new Error('x'), { name: 'PhotoStoreStalled' }); } });
    r = await S.syncPhotosUp([R(H2)], t.deps);
    check('photos up: a photo this disk has but can\'t open → not sent as lost', !r.ok && r.why === 'storage' && !t.deps.known.has(H2));
    check('photos up: no refs → nothing asked', (await S.syncPhotosUp(['data:x'], mk().deps)).ok);
    t = mk({ check: async () => { throw new Error('x'); } });
    check('photos up: never throws', (await S.syncPhotosUp([R(H2)], t.deps)).ok === false);

    // down: fetch what this disk lacks, keep only what hashes right
    const stored = [];
    const down = await S.fetchPhotosDown([R(H1), R(H2), R(H3), R(H3)], {
      has: async (ref) => ref === R(H1),
      fetch: async (h) => (h === H3 ? { ok: false, status: 404, missing: true } : { ok: true, blob: { h } }),
      store: async (blob, h) => { stored.push(h); return R(h); },
    });
    check('photos down: fetches only what is missing here', down.fetched === 1 && stored.join() === H2);
    check('photos down: a photo the hub lacks is reported, not stored', down.missing.join() === R(H3));
    const bad = await S.fetchPhotosDown([R(H2)], { has: async () => false, fetch: async () => ({ ok: true, blob: {} }), store: async () => null });
    check('photos down: bytes that don\'t match the hash are refused', bad.missing.length === 1 && bad.fetched === 0);

    // a template that came down without all its photos
    const mineT = { id: 'x', savedAt: T0 }, newer = { id: 'x', savedAt: T0 + H };
    eq('takeCopy: not here → kept, even with photos missing', S.takeCopy(null, newer, 2), 'add');
    eq('takeCopy: newer, every photo here → replace', S.takeCopy(mineT, newer, 0), 'replace');
    eq('takeCopy: newer but photos missing → hold (never a broken copy over a good one)', S.takeCopy(mineT, newer, 1), 'hold');
    eq('takeCopy: not newer → skip', S.takeCopy(newer, mineT, 0), 'skip');
    check('cloudState: photos that didn\'t come down are named', /its photos couldn’t be fetched/.test(S.cloudState({ signedIn: true, mins: 300 }, { failed: [], pullFailed: [{ id: 'x', name: 'X', why: 'photos' }] }, null).tip));
  }

  // cloudState — a template that didn't come down is said, with Retry
  {
    const si = { signedIn: true, email: 'donald@x', soon: false, mins: 300, lapsed: null };
    const st = S.cloudState(si, { failed: [], pullFailed: [{ id: 'q', name: 'Quiz night', why: 'timeout' }] }, null);
    check('cloudState: a failed download → "Sync failed" with Retry', st && st.label === 'Sync failed' && st.act === 'retry');
    check('cloudState: …naming it and why', /“Quiz night” didn’t come down from the cloud \(it timed out\)/.test(st.tip) && /Retry fetches it again/.test(st.tip));
    const both = S.cloudState(si, { failed: [{ id: 'a', why: 'server', name: 'A' }], pullFailed: [{ id: 'q', name: 'Q', why: 'offline' }] }, null);
    check('cloudState: up and down failures in one chip', /didn’t reach the cloud/.test(both.tip) && /didn’t come down/.test(both.tip) && /Retry tries both/.test(both.tip));
  }

  // cloudState — the topbar's chip, the worst first
  const signedIn = { signedIn: true, email: 'donald@x', soon: false, mins: 300, lapsed: null };
  eq('cloudState: all well → no chip', S.cloudState(signedIn, { failed: [] }, null), null);
  eq('cloudState: never signed in → no chip', S.cloudState({ signedIn: false, lapsed: null }, { failed: [] }, null), null);
  const lapsedSt = S.cloudState({ signedIn: false, lapsed: { email: 'donald@x', reason: 'expired' } }, { failed: [{ id: 'a', why: 'timeout', name: 'A' }] }, null);
  eq('cloudState: expired sign-in → "Signed out", one click back in', lapsedSt.label + ' / ' + lapsedSt.act, 'Signed out / signin');
  const big = { id: 'b', why: 'tooBig', name: 'Bartender call', bytes: 6200000 };
  eq('cloudState: a failed push beats too-big', S.cloudState(signedIn, { failed: [big, { id: 'a', why: 'server', status: 502, name: 'A' }] }, null).act, 'retry');
  const bigSt = S.cloudState(signedIn, { failed: [big] }, null);
  eq('cloudState: too big names the template', bigSt.label, 'Not in cloud: “Bartender call”');
  check('cloudState: too big offers no retry (it would be refused again)', bigSt.act === null && /6\.2M/.test(bigSt.tip));
  eq('cloudState: a failed draft push → retry', S.cloudState(signedIn, { failed: [] }, { why: 'timeout' }).act, 'retry');
  eq('cloudState: the last 15 minutes', S.cloudState(Object.assign({}, signedIn, { soon: true, mins: 9 }), { failed: [] }, null).label, 'Sign-in ends in 9 min');
}

// ── the shared cloud client: sign-in that runs out (public/studio-shared/cloud.js)
// A browser-less page: window, localStorage and fetch faked just enough. The
// 12-hour token used to expire in silence; now every way it goes is announced.
{
  const store = new Map(), winListeners = {};
  const prevWindow = globalThis.window, prevLS = globalThis.localStorage, prevFetch = globalThis.fetch;
  globalThis.localStorage = { getItem: (k) => (store.has(k) ? store.get(k) : null), setItem: (k, v) => store.set(k, String(v)), removeItem: (k) => store.delete(k) };
  globalThis.window = {
    location: { search: '', origin: 'https://realitydn.com', hostname: 'realitydn.com' },
    addEventListener: (t, fn) => { (winListeners[t] = winListeners[t] || []).push(fn); },
    removeEventListener: () => {},
  };
  let fetches = 0, respond = () => ({ status: 200, body: '{"doc":null}' });
  globalThis.fetch = async (url, init) => {
    fetches++;
    const r = await respond(url, init);
    return { status: r.status, ok: r.status >= 200 && r.status < 300, text: async () => r.body || '' };
  };
  const tick = () => new Promise((r) => setTimeout(r, 5));
  const KEY = 'reality-hub-token-v1';
  const setTok = (token, msLeft) => store.set(KEY, JSON.stringify({ token, email: 'donald@x', expiresAt: Date.now() + msLeft }));
  try {
    const { RCloud } = await import('../public/studio-shared/cloud.js');
    const heard = [];
    RCloud.onAuth((why) => heard.push(why));

    setTok('t1', 2 * 3600000);
    let a = RCloud.authInfo();
    check('auth: a fresh token is signed in, not ending soon', a.signedIn && !a.soon && a.lapsed === null && a.email === 'donald@x');
    setTok('t1', 10 * 60000);
    check('auth: 10 minutes left → soon', RCloud.authInfo().soon);

    setTok('t1', -1000);
    a = RCloud.authInfo();
    await tick();
    check('auth: an expired token reads signed out', !a.signedIn && !store.has(KEY));
    eq('auth: …and says whose sign-in ran out', a.lapsed && a.lapsed.reason + ':' + a.lapsed.email, 'expired:donald@x');
    check('auth: …and tells the Studio (onAuth)', heard.includes('expired'));

    setTok('t2', 3600000);
    respond = () => ({ status: 401, body: '{"error":"unauthorized"}' });
    await RCloud.getDoc('poster', 'working');
    await tick();
    check('auth: a 401 drops the token', !RCloud.isSignedIn());
    eq('auth: …as "rejected"', RCloud.authInfo().lapsed && RCloud.authInfo().lapsed.reason, 'rejected');
    check('auth: …and tells the Studio', heard.includes('rejected'));

    setTok('t3', 3600000);
    respond = () => { setTok('t4', 3600000); return { status: 401, body: '' }; };   // signed in again mid-request
    await RCloud.getDoc('poster', 'working');
    check('auth: an old request\'s 401 never wipes a newer sign-in', JSON.parse(store.get(KEY)).token === 't4');

    RCloud.signOut();
    eq('auth: a deliberate sign-out is not a lapse', RCloud.authInfo().lapsed, null);

    // another tab read the expired token first and removed it
    const old = JSON.stringify({ token: 't5', email: 'june@x', expiresAt: Date.now() - 1 });
    (winListeners.storage || []).forEach((fn) => fn({ key: KEY, oldValue: old, newValue: null }));
    eq('auth: another tab\'s expiry is this tab\'s too', RCloud.authInfo().lapsed && RCloud.authInfo().lapsed.email, 'june@x');

    // putDoc's failure detail (Poster) vs plain null (Schedule)
    setTok('t6', 3600000);
    fetches = 0;
    const huge = 'x'.repeat(5000001);
    const r1 = await RCloud.putDoc('poster', 'tpl:big', 'Big', huge, 1, { detail: true });
    check('putDoc: over the hub cap → tooBig, and nothing is uploaded', r1 && r1.tooBig && r1.status === 413 && fetches === 0);
    respond = () => ({ status: 502, body: '' });
    eq('putDoc: a failure without detail is still null (Schedule reads that)', await RCloud.putDoc('schedule', 'working', '', '{}', 1), null);
    eq('putDoc: with detail, the status', (await RCloud.putDoc('poster', 'working', '', '{}', 1, { detail: true })).status, 502);
    respond = () => ({ status: 200, body: '{"ok":true,"updatedAt":123}' });
    eq('putDoc: success hands back the hub\'s updatedAt', (await RCloud.putDoc('poster', 'working', '', '{}', 1, { detail: true })).updatedAt, 123);

    // getDoc: a download's time budget follows its size (the flat 20s timed out big templates)
    eq('download budget: 1 MB at 8 KB/s + 45s', RCloud.downloadBudgetMs(1000000), 170000);
    eq('download budget: capped at 5 min', RCloud.downloadBudgetMs(9000000), 300000);
    eq('download budget: size unknown → 2 MB\'s worth', RCloud.downloadBudgetMs(), RCloud.downloadBudgetMs(2000000));
    eq('download budget: 0 bytes is a size, not unknown', RCloud.downloadBudgetMs(0), 45000);
    {
      // the budget reaches fetch: a hung GET with a tiny budget is abandoned, a big one isn't
      const realST = globalThis.setTimeout; const timers = [];
      globalThis.setTimeout = (fn, ms, ...a) => { timers.push(ms); return realST(fn, Math.min(ms, 1), ...a); };
      respond = () => ({ status: 200, body: '{"doc":{"doc_id":"tpl:x","json":"{}","updated_at":5}}' });
      try {
        timers.length = 0; await RCloud.getDoc('poster', 'tpl:x', { bytes: 1000000 });
        check('getDoc: the listed size sets the time limit', timers.includes(170000));
        timers.length = 0; await RCloud.getDoc('poster', 'working', { big: true });
        check('getDoc: big → the unknown-size budget', timers.includes(295000));
        timers.length = 0; await RCloud.getDoc('schedule', 'working');
        check('getDoc: no opts → the flat 20s (Schedule unchanged)', timers.includes(20000));
      } finally { globalThis.setTimeout = realST; }
    }
    respond = () => ({ status: 502, body: '' });
    eq('getDoc: without detail a failure is null (Schedule reads that)', await RCloud.getDoc('poster', 'tpl:x'), null);
    const gd = await RCloud.getDoc('poster', 'tpl:x', { detail: true });
    check('getDoc: with detail, the status', gd && gd.ok === false && gd.status === 502);
    respond = () => ({ status: 200, body: '{"doc":null}' });
    check('getDoc: with detail, an empty answer is "missing"', (await RCloud.getDoc('poster', 'tpl:x', { detail: true })).missing === true);

    // the photo endpoint (REALITYApp /api/studio/photos)
    const HX = 'd'.repeat(64);
    let seen = [];
    respond = (url, init) => { seen.push([init.method, url.replace(/^https:\/\/app\.realitydn\.com/, ''), init.body]); return { status: 200, body: JSON.stringify({ missing: JSON.parse(init.body).hashes.filter((h) => h === HX) }) }; };
    const many = Array.from({ length: 501 }, (_, i) => i.toString(16).padStart(64, '0'));
    const ck = await RCloud.checkPhotos(many.concat([HX, 'not-a-hash']));
    check('checkPhotos: batches of 500, bad hashes dropped', seen.length === 2 && JSON.parse(seen[0][2]).hashes.length === 500 && JSON.parse(seen[1][2]).hashes.length === 2);
    check('checkPhotos: → the missing ones', ck.ok && ck.missing.join() === HX && seen[0][1] === '/api/studio/photos/check' && seen[0][0] === 'POST');
    respond = () => ({ status: 404, body: '' });
    const ab = await RCloud.checkPhotos([HX]);
    check('checkPhotos: 404 → absent (an app without the endpoint)', !ab.ok && ab.absent);
    respond = () => ({ status: 503, body: '' });
    check('checkPhotos: 503 (no R2) → absent', (await RCloud.checkPhotos([HX])).absent);
    respond = () => ({ status: 500, body: '' });
    check('checkPhotos: 500 → a failure, not absent', !(await RCloud.checkPhotos([HX])).absent);
    seen = [];
    respond = (url, init) => { seen.push([init.method, url, init.headers['Content-Type'], init.headers.Authorization]); return { status: 200, body: JSON.stringify({ ok: true, hash: HX, bytes: 3, type: 'image/jpeg' }) }; };
    const pp = await RCloud.putPhoto(HX, { size: 3, type: 'image/jpeg' });
    check('putPhoto: PUT /api/studio/photos/{hash}, the image type, the token', pp.ok && seen[0][0] === 'PUT' && /\/api\/studio\/photos\/d{64}$/.test(seen[0][1]) && seen[0][2] === 'image/jpeg' && seen[0][3] === 'Bearer t6');
    respond = () => ({ status: 400, body: '{"error":"hash mismatch"}' });
    check('putPhoto: a refusal says its status', (await RCloud.putPhoto(HX, { size: 3, type: 'image/jpeg' })).status === 400);
    check('putPhoto: a bad hash is never sent', (await RCloud.putPhoto('nope', { size: 3 })).ok === false);
    respond = () => ({ status: 404, body: '' });
    check('getPhoto: 404 → missing', (await RCloud.getPhoto(HX)).missing === true);
  } finally {
    globalThis.window = prevWindow; globalThis.localStorage = prevLS; globalThis.fetch = prevFetch;
  }
}

// ── the deck home page (23.11.26): rooms in use, open now, the stand-ins ─────
// The pure helpers behind three cards. "Now" is always passed in, so these
// never depend on when the test runs.
{
  const { buildingNow, roomsOf, eventEndMs, ROOM_CODES, ROOM_HAS, roomHas } = await import('../src/data/deck/building.js');
  const { openNow, ictClock } = await import('../src/data/deck/open-hours.js');
  const { fundraisersView, rowText, vnd, vndShort, FUNDRAISER_STANDINS } = await import('../src/data/deck/fundraisers.js');
  const { usableRecord, readFundraisersFeed } = await import('./fundraisers-feed.mjs');
  // The figures on "Events we've held": the pure half (event-stats.js). The
  // page's own event-audit.js reads the weekly file through a Vite plugin.
  const { SNAPSHOT, usable, chooseStats, auditFrom, dmy } = await import('../src/data/deck/event-stats.js');
  const AUDIT = auditFrom(SNAPSHOT);

  const at = (hhmm, day = 26) => `2026-11-${day}T${hhmm}:00+07:00`;
  const loc = (...codes) => codes.map((code) => ({ code }));
  const evs = [
    { id: 'botc', title_en: 'Blood on the Clocktower', startsAt: at('18:30'), endsAt: at('22:00'), locations: loc('3P') },
    { id: 'geo', title_en: 'GeoGuessr', startsAt: at('19:00'), endsAt: at('21:00'), locations: loc('2E') },
    { id: 'kar', title_en: 'Karaoke!', startsAt: at('21:00'), endsAt: null, locations: loc('2E') },
    { id: 'hh', title_en: 'Happy Hour: Buy 1 Get 1 Cocktails', startsAt: at('17:00'), endsAt: at('21:00'), locations: [] },
    { id: 'done', title_en: 'Coffee + Conversation', startsAt: at('11:00'), endsAt: at('12:30'), locations: loc('1L') },
    { id: 'tmrw', title_en: 'Film Club', startsAt: at('18:30', 27), endsAt: at('21:00', 27), locations: loc('2E') },
  ];
  const isDeal = (ev) => /happy hour/i.test(ev.title_en);
  const now = Date.parse(at('20:40'));
  const b = buildingNow(evs, { now, isDeal });
  eq('building: two rooms on at 20:40', b.onCount, 2);
  eq('building: 3P holds the event that is running', b.rooms['3P'].now && b.rooms['3P'].now.id, 'botc');
  eq('building: 2E now', b.rooms['2E'].now && b.rooms['2E'].now.id, 'geo');
  eq('building: 2E next (tonight, not tomorrow)', b.rooms['2E'].next && b.rooms['2E'].next.id, 'kar');
  eq('building: an ended event leaves its room free', b.rooms['1L'].now, null);
  eq('building: a drinks deal is the bar\'s, never a room', b.deal && b.deal.id, 'hh');
  check('building: the deal is not in the programme', !b.nowEvents.some((e) => e.id === 'hh'));
  eq('building: next to start anywhere', b.next && b.next.id, 'kar');
  eq('building: no end time → two hours', eventEndMs(evs[2]) - Date.parse(evs[2].startsAt), 2 * 3600e3);
  eq('building: an event with no end is on inside its two hours', buildingNow(evs, { now: Date.parse(at('22:30')), isDeal }).rooms['2E'].now.id, 'kar');
  eq('building: nothing on at 09:00', buildingNow(evs, { now: Date.parse(at('09:00')), isDeal }).onCount, 0);
  eq('building: "Entire Space" lights every room', roomsOf({ locations: loc('Entire Space') }).length, ROOM_CODES.length);
  eq('building: several rooms at once', roomsOf({ locations: loc('1L', '2L', '2E', '3P') }).join(), '1L,2L,2E,3P');
  eq('building: an unknown room is no room', roomsOf({ locations: loc('Da Nang') }).length, 0);
  eq('building: falls back to the single location', roomsOf({ location: { code: '2L' } }).join(), '2L');
  eq('building: empty feed', buildingNow([], { now }).onCount, 0);
  // what a free room has in it (the pool table, the board games)
  check('building: every "what is in it" line belongs to a real room', Object.keys(ROOM_HAS).every((c) => ROOM_CODES.includes(c)));
  check('building: every such line has its English', Object.values(ROOM_HAS).every((l) => typeof l.EN === 'string' && l.EN.trim()));
  eq('building: the patio has the pool table', roomHas('3P'), ROOM_HAS['3P'].EN);
  eq('building: the line in Vietnamese', roomHas('2E', 'VN'), ROOM_HAS['2E'].VN);
  eq('building: a language with no line falls back to English', roomHas('2E', 'XX'), ROOM_HAS['2E'].EN);
  eq('building: a room with no line says nothing', roomHas('1L', 'VN'), '');

  // The "Our menu" card: the drinks it rolls through (menu-picks.js) are
  // named by hand, so a regenerated menu.js can leave a row behind.
  {
    const { PICKS, locate, pickDrinks } = await import('../src/components/deck/menu-picks.js');
    const { MENU: FULL } = await import('../src/data/menu.js');
    eq('menu card: every pick is still on the menu (fix the row in menu-picks.js)', PICKS.filter((p) => !locate(FULL, p)).map((p) => p[1]).join(', '), '');
    const drinks = pickDrinks(FULL);
    check('menu card: every drink has a name and says its kind', drinks.length === PICKS.length && drinks.every((d) => d.name && d.kind));
    eq('menu card: a cocktail takes its chapter as its kind', (drinks.find((d) => d.name === 'Mojito') || {}).kind, 'Cocktails');
    eq('menu card: any other drink takes its section', (drinks.find((d) => d.name === 'Salt Coffee') || {}).kind, 'Phin Coffee');
    check('menu card: it is the whole menu, not only cocktails', new Set(drinks.map((d) => d.kind)).size >= 6
      && drinks.filter((d) => d.kind === 'Cocktails').length <= drinks.length / 3);
    eq('menu card: a drink that has left the menu is skipped', locate(FULL, ['cafe', 'No Such Drink']), null);
  }

  // Open daily 11:00–02:00, in Đà Nẵng time whatever the machine's zone.
  const ict = (hhmm, day = 26) => Date.parse(at(hhmm, day));
  check('open: 10:59 is closed, opens 11:00', !openNow(ict('10:59')).open && openNow(ict('10:59')).until === '11:00');
  check('open: 11:00 is open till 02:00', openNow(ict('11:00')).open && openNow(ict('11:00')).until === '02:00');
  check('open: 01:59 is still open', openNow(ict('01:59')).open);
  check('open: 02:00 is closed', !openNow(ict('02:00')).open);
  eq('open: the clock is ICT (04:30Z = 11:30)', ictClock(Date.parse('2026-11-26T04:30:00Z')).hhmm, '11:30');

  // Fundraisers: the feed the browser read, else the feed the build read,
  // else the stand-ins (the owner's exact figures, 26.11.26).
  const none = fundraisersView({ totalVnd: 0, count: 0, fundraisers: [] });
  check('fundraisers: an empty feed shows the stand-ins, marked not live', !none.live && none.rows === FUNDRAISER_STANDINS);
  eq('fundraisers: no feed at all is the same', fundraisersView(null).live, false);
  eq('fundraisers: the stand-in total is the owner\'s total, to the đồng', none.totalVnd, 73098833);
  eq('fundraisers: the three stand-in amounts', FUNDRAISER_STANDINS.map((r) => r.amountVnd).join(), '12277000,10294000,50527833');
  eq('fundraisers: the stand-ins are newest first, like the feed', FUNDRAISER_STANDINS.map((r) => r.heldOn).join(), '2026-09-17,2026-08-20,2025-11-15');
  check('fundraisers: no stand-in is marked as rounded any more', FUNDRAISER_STANDINS.every((r) => !('approx' in r)) && !('totalApprox' in none));
  check('fundraisers: every stand-in has its date, its recipient and an exact amount', FUNDRAISER_STANDINS.every((r) => /^\d{4}-\d{2}-\d{2}$/.test(r.heldOn) && r.recipient && Number.isInteger(r.amountVnd)));
  eq('fundraisers: the opened card prints the total in full', vnd(none.totalVnd), '73.098.833₫');
  eq('fundraisers: the small card prints whole millions', vndShort(none.totalVnd), '73M₫');
  const flood = FUNDRAISER_STANDINS[2];
  eq('fundraisers: a title in Vietnamese', rowText(flood, 'title', 'VN'), 'Tiệc gây quỹ cứu trợ lũ lụt');
  eq('fundraisers: a confirmed Vietnamese recipient name', rowText(flood, 'recipient', 'VN'), 'Ủy ban Mặt trận Tổ quốc Việt Nam');
  eq('fundraisers: an unconfirmed one stays English in Vietnamese', rowText(FUNDRAISER_STANDINS[0], 'recipient', 'VN'), FUNDRAISER_STANDINS[0].recipient);
  eq('fundraisers: a title in Korean', rowText(flood, 'title', 'KO'), '수해 복구 모금 파티');
  eq('fundraisers: a recipient has no Japanese of its own, so English', rowText(flood, 'recipient', 'JA'), flood.recipient);
  check('fundraisers: a stand-in has its title in RU + UK', /наводнения/.test(rowText(flood, 'title', 'RU')) && /повені/.test(rowText(flood, 'title', 'UK')));
  eq('fundraisers: a language without its own text reads the English', rowText(flood, 'recipient', 'RU'), 'Vietnam Fatherland Front Committee');
  eq('fundraisers: a row with no summary prints none', rowText(flood, 'summary', 'VN'), '');
  const feedDoc = { totalVnd: 10250000, count: 1, page: 'https://app.realitydn.com/fundraisers', fundraisers: [{ title: 'Charaoke', heldOn: '2026-09-17', recipient: 'X', amountVnd: 10250000 }] };
  const some = fundraisersView(feedDoc);
  check('fundraisers: one row in the feed switches to the feed', some.live && some.rows.length === 1 && some.totalVnd === 10250000);
  const builtDoc = { totalVnd: 3, page: 'p', fundraisers: [{ title: 'Old', heldOn: '2025-01-01', amountVnd: 1 }, { title: 'New', heldOn: '2026-01-01', amountVnd: 2 }] };
  const fromBuild = fundraisersView(null, builtDoc);
  check('fundraisers: with no answer in the browser, the record read at build is shown', fromBuild.live && fromBuild.totalVnd === 3);
  eq('fundraisers: rows come out newest first whatever order they arrive in', fromBuild.rows.map((r) => r.title).join(), 'New,Old');
  eq('fundraisers: an empty answer in the browser keeps the build\'s record', fundraisersView({ fundraisers: [] }, builtDoc).totalVnd, 3);
  eq('fundraisers: a record in the browser wins over the build\'s', fundraisersView(feedDoc, builtDoc).totalVnd, 10250000);
  // the build-time reader (scripts/fundraisers-feed.mjs) never throws
  eq('fundraisers reader: an empty feed is "use the stand-ins"', usableRecord({ fundraisers: [] }), null);
  eq('fundraisers reader: not a feed document', usableRecord('<html>'), null);
  eq('fundraisers reader: a row without an amount is dropped', usableRecord({ fundraisers: [{ title: 'A' }, { title: 'B', amountVnd: 5 }] }).count, 1);
  check('fundraisers reader: the same record always builds the same bundle (no timestamp)', !('generatedAt' in usableRecord({ generatedAt: 'x', version: 1, fundraisers: [{ title: 'B', amountVnd: 5 }] })));
  const fakeFetch = (answer) => async () => answer();
  eq('fundraisers reader: a failed request is null, not an error', (await readFundraisersFeed({ fetchImpl: fakeFetch(() => { throw new Error('down'); }) })).record, null);
  eq('fundraisers reader: an HTTP error is null', (await readFundraisersFeed({ fetchImpl: fakeFetch(() => ({ ok: false, status: 503 })) })).record, null);
  eq('fundraisers reader: a good answer is the record', (await readFundraisersFeed({ fetchImpl: fakeFetch(() => ({ ok: true, json: async () => feedDoc })) })).record.totalVnd, 10250000);
  eq('money: house style', vnd(150000), '150.000₫');
  eq('money: millions round DOWN', vndShort(72900000), '72M₫');
  eq('money: under a million prints in full', vndShort(450000), '450.000₫');

  // The weekly file, when this checkout has it, must be one the card can use.
  {
    const { existsSync, readFileSync } = await import('node:fs');
    const file = new URL('../public/event-report/stats.json', import.meta.url);
    if (existsSync(file)) {
      const stats = JSON.parse(readFileSync(file, 'utf8'));
      check('audit: public/event-report/stats.json has every field the card reads', usable(stats));
      check('audit: the weekly file is not older than the bundled snapshot', stats.asOf >= SNAPSHOT.asOf);
    }
  }
  check('audit: the bundled snapshot is itself a usable stats.json', usable(SNAPSHOT));
  eq('audit: no file → the snapshot', chooseStats(null), SNAPSHOT);
  eq('audit: a file missing a field → the snapshot', chooseStats({ ...SNAPSHOT, asOf: '2027-01-01', growth: undefined }), SNAPSHOT);
  eq('audit: a file older than the snapshot → the snapshot', chooseStats({ ...SNAPSHOT, asOf: '2026-10-03' }), SNAPSHOT);
  {
    const newer = { ...SNAPSHOT, asOf: '2026-12-01', totals: { ...SNAPSHOT.totals, events: 1890 }, extra: 'a field added later' };
    eq('audit: a newer file is used, extra fields and all', auditFrom(chooseStats(newer)).total, 1890);
  }
  eq('audit: the chart has a date for every count', AUDIT.trendDates.length, AUDIT.trend30.length);
  eq('audit: the last count ends on the day the count was taken', AUDIT.trendDates[AUDIT.trendDates.length - 1], AUDIT.asOf);

  // The audit snapshot must agree with itself.
  eq('audit: the three-month average is its three months ÷ the weeks in 90 days',
    Math.round((AUDIT.last90.reduce((a, n) => a + n, 0) / (90 / 7)) * 10) / 10, AUDIT.perWeek90);
  eq('audit: the newest month of the three is the last point of the trend', AUDIT.last90[0], AUDIT.trend30[AUDIT.trend30.length - 1]);
  check('audit: most-run is in order', AUDIT.mostRun.every((m, i, a) => i === 0 || a[i - 1].runs >= m.runs));
  check('audit: no point of the trend is above its stated peak', Math.max(...AUDIT.trend30) <= AUDIT.trendPeak.value);
  eq('audit: d.m.yy, no leading zeros', dmy('2026-10-03'), '3.10.26');
  eq('audit: d.m.yy two-digit', dmy('2025-05-26'), '26.5.25');

  // Now playing (25.11.26): a track shows only when the feed has just said
  // one is playing. Every other answer is "show nothing".
  const { nowPlayingView, NOW_PLAYING_URL, FRESH_MS } = await import('../src/data/deck/now-playing.js');
  const t0 = Date.parse('2026-11-25T13:05:30Z');
  const playing = {
    version: 1, generatedAt: '2026-11-25T13:05:12Z', playing: true,
    track: { title: ' Harvest Moon ', artists: ['Neil Young', ''], url: 'https://example.com/track/abc' },
  };
  eq('now playing: the app\'s feed', NOW_PLAYING_URL, 'https://app.realitydn.com/api/feed/v1/now-playing.json');
  const np = nowPlayingView(playing, t0);
  check('now playing: a fresh playing track shows, trimmed', !!np && np.title === 'Harvest Moon' && np.artist === 'Neil Young');
  eq('now playing: title and artists only, never a link', Object.keys(np).sort().join(), 'artist,title');
  // the feed's own shape: an offset, not Z (00:03:26+07:00 is 17:03:26Z the day before)
  const live = { version: 1, generatedAt: '2026-11-26T00:03:26+07:00', playing: true, track: { title: 'A New Kind Of Love - Demo', artists: ['Frou Frou', 'Imogen Heap', 'Guy Sigsworth'] } };
  eq('now playing: generatedAt with an offset is read as a full ISO time', (nowPlayingView(live, Date.parse('2026-11-25T17:04:00Z')) || {}).artist, 'Frou Frou, Imogen Heap, Guy Sigsworth');
  eq('now playing: … and is stale three minutes on', nowPlayingView(live, Date.parse('2026-11-25T17:06:27Z')), null);
  eq('now playing: the feed\'s "nothing" answer shows nothing', nowPlayingView({ version: 1, generatedAt: live.generatedAt, playing: false, track: null }, Date.parse('2026-11-25T17:04:00Z')), null);
  eq('now playing: paused shows nothing', nowPlayingView({ ...playing, playing: false }, t0), null);
  eq('now playing: "playing" must be exactly true', nowPlayingView({ ...playing, playing: 'true' }, t0), null);
  eq('now playing: no track shows nothing', nowPlayingView({ ...playing, track: null }, t0), null);
  eq('now playing: a track with no title shows nothing', nowPlayingView({ ...playing, track: { title: '  ' } }, t0), null);
  eq('now playing: a stale document shows nothing', nowPlayingView(playing, t0 + FRESH_MS + 60000), null);
  eq('now playing: no timestamp shows nothing', nowPlayingView({ ...playing, generatedAt: undefined }, t0), null);
  eq('now playing: no document shows nothing', nowPlayingView(null, t0), null);

  // The deck's order and copy (25.11.26).
  const en = (await import('../src/data/locales/en.js')).default;
  eq('deck: three steps', en.deck.first.steps.length, 3);
  check('deck: the answer keeps its two links', en.deck.first.joinC.includes('{calendar}') && en.deck.first.joinC.includes('{whatsapp}'));
  // the words only, not the key names
  const words = (v) => (typeof v === 'string' ? [v] : v && typeof v === 'object' ? Object.values(v).flatMap(words) : []);
  const saysApp = words([en.deck, en.getApp, en.eventOverlay, en.faq]).filter((s) => /\bapp\b/i.test(s));
  check(`deck: the home page says "webapp", never "the app" ${JSON.stringify(saysApp)}`, saysApp.length === 0);
}

// ── the site's own counting (lib/track.js), 1.12.26 ─────────────────────────
// The list of beacons, the link sorter and the on/off rule are pure; the
// sender is run here against a fake browser to see what leaves, and when.
{
  const T = await import('../src/lib/track.js');
  const { readFileSync, readdirSync, statSync } = await import('node:fs');
  const srcDir = new URL('../src/', import.meta.url);
  const read = (rel) => readFileSync(new URL(rel, srcDir), 'utf8');

  // the list
  const deckIds = [...read('components/deck/deck.js').matchAll(/\{ key: '[a-z]+',\s+id: '([a-z]+)'/g)].map((m) => m[1]);
  eq('track: the nine card keys are deck.js\'s ids, in its order', T.CARDS.join(), deckIds.join());
  eq('track: nine cards', T.CARDS.length, 9);
  eq('track: the six languages', T.LANG_CODES.join(), 'en,vi,ru,uk,ko,ja');
  eq('track: a page view is exactly these four fields', JSON.stringify(T.beaconFor('view', 'page', 'en')), '{"kind":"view","surface":"site","target":"page","lang":"en"}');
  check('track: every page, card and tap on the list is sendable',
    Object.values(T.PAGES).every((t) => T.beaconFor('view', t, 'vi'))
    && T.CARDS.every((k) => T.beaconFor('view', 'card:' + k, 'ko'))
    && T.TAPS.every((t) => T.beaconFor('click', t, 'ja')));
  check('track: every known webapp medium is sendable', T.MEDIUMS.every((m) => T.beaconFor('click', 'webapp:' + m, 'en')));
  eq('track: a target that is not on the list is not sent', T.beaconFor('click', 'newsletter', 'en'), null);
  eq('track: a card that is not in the deck is not sent', T.beaconFor('view', 'card:nope', 'en'), null);
  eq('track: a tap is not a view', T.beaconFor('view', 'whatsapp', 'en'), null);
  eq('track: a view is not a tap', T.beaconFor('click', 'page', 'en'), null);
  eq('track: an unknown kind is not sent', T.beaconFor('hover', 'page', 'en'), null);
  eq('track: an unknown language is not sent', T.beaconFor('view', 'page', 'xx'), null);
  eq('track: a medium cannot carry free text', T.beaconFor('click', 'webapp:Hello there <b>', 'en'), null);
  eq('track: only webapp takes a suffix', T.beaconFor('click', 'whatsapp:header', 'en'), null);
  // a proposal says which kind of event it is for (the Host card's choice, 1.12.26)
  eq('track: the three kinds of proposal', T.PROPOSAL_KINDS.join(), 'public,private,art');
  check('track: a proposal opened or sent carries its kind', T.PROPOSAL_KINDS.every((k) => T.beaconFor('click', 'proposal_open:' + k, 'en') && T.beaconFor('click', 'proposal_sent:' + k, 'vi')));
  eq('track: a kind that is not one of the three is not sent', T.beaconFor('click', 'proposal_open:wedding', 'en'), null);
  eq('track: the kind is the Host card\'s own list', [...read('components/deck/sections/HostCard.jsx').matchAll(/const KINDS = \[([^\]]+)\]/g)].map((m) => m[1].replace(/['\s]/g, '')).join(), T.PROPOSAL_KINDS.join());
  // the Host card's strings, in every language
  {
    const langs = ['en', 'vi', 'ru', 'uk', 'ko', 'ja'];
    const hosts = await Promise.all(langs.map(async (l) => (await import('../src/data/locales/' + l + '.js')).default.deck.host));
    check('host card: every language names the three kinds, their action and their rules', hosts.every((h) => T.PROPOSAL_KINDS.every((k) => h.kinds[k].name && h.kinds[k].price && h.kinds[k].for && h.propose[k] && h.rules[k])));
    check('host card: the private kind\'s price line has a place for the figure', hosts.every((h) => h.kinds.private.price.includes('{price}')));
    check('host card: the form\'s header words and both "answers are saved" lines are there', hosts.every((h) => h.proposing && h.kept.event && h.kept.art));
  }

  // pages and languages
  eq('track: the home page', T.pageTarget('/'), 'page');
  eq('track: the home page in Vietnamese', T.pageTarget('/vn/'), 'page');
  eq('track: the guidelines', T.pageTarget('/ru/event-guidelines/'), 'page:guidelines');
  eq('track: the host guide', T.pageTarget('/host-guide'), 'page:host-guide');
  eq('track: a page that is not on the list (404) is not counted', T.pageTarget('/no-such-page'), null);
  eq('track: /vn/ is "vi"', T.langOf('/vn/'), 'vi');
  eq('track: / is "en"', T.langOf('/'), 'en');
  eq('track: /uk/event-guidelines/ is "uk"', T.langOf('/uk/event-guidelines/'), 'uk');

  // links
  const L = (href) => T.linkTarget(href, 'https://realitydn.com');
  eq('track link: the webapp with its medium', L('https://app.realitydn.com/?utm_source=website&utm_medium=header'), 'webapp:header');
  eq('track link: the webapp with no medium', L('https://app.realitydn.com/events/abc'), 'webapp');
  eq('track link: an event page in the webapp keeps its medium', L('https://app.realitydn.com/events/abc?utm_source=website&utm_medium=event_overlay'), 'webapp:event_overlay');
  eq('track link: a medium that is not plain is dropped, the tap still counts', L('https://app.realitydn.com/?utm_medium=a%20b%3Cscript%3E'), 'webapp');
  eq('track link: the fundraising record', L('https://app.realitydn.com/fundraisers'), 'fundraiser');
  eq('track link: one fundraiser', L('https://app.realitydn.com/fundraisers/charaoke'), 'fundraiser');
  eq('track link: the calendar file is not counted', L('https://app.realitydn.com/api/feed/v1/events.ics'), null);
  eq('track link: WhatsApp', L('https://chat.whatsapp.com/KxJVFwOv89A22qSLfO98nO'), 'whatsapp');
  eq('track link: Instagram', L('https://www.instagram.com/reality.dn/'), 'instagram');
  eq('track link: Facebook', L('https://www.facebook.com/realitybarcafedanang/'), 'facebook');
  eq('track link: email', L('mailto:reality.dn@gmail.com'), 'email');
  eq('track link: directions', L('https://maps.google.com/?cid=9022999249739857995'), 'directions');
  eq('track link: the menu PDF', L('https://realitydn.com/menu-drinks-vi.pdf'), 'menu_pdf');
  eq('track link: the event report', L('/event-report/vn/'), 'event_report');
  eq('track link: an in-page jump is not counted', L('#menus'), null);
  eq('track link: the guidelines page is a page view, not a tap', L('/event-guidelines/'), null);
  eq('track link: a look-alike host is not the webapp', L('https://app.realitydn.com.example.org/?utm_medium=header'), null);
  eq('track link: a look-alike of Instagram is not Instagram', L('https://notinstagram.com/x'), null);
  eq('track link: some other site', L('https://example.org/'), null);
  eq('track link: javascript: is nothing', L('javascript:void(0)'), null);
  check('track link: every link target is on the list', [
    'https://app.realitydn.com/?utm_medium=footer', 'https://app.realitydn.com/fundraisers', 'https://chat.whatsapp.com/x',
    'https://instagram.com/x', 'https://facebook.com/x', 'mailto:a@b.c', 'https://maps.google.com/?cid=1', '/menu-drinks-en.pdf', '/event-report/',
  ].every((h) => T.beaconFor('click', L(h), 'en')));

  // every utm_medium the site's own links carry is in MEDIUMS
  const walk = (dir) => readdirSync(new URL(dir, srcDir)).flatMap((n) => {
    const rel = dir + n;
    if (statSync(new URL(rel, srcDir)).isDirectory()) return n === 'lab' ? [] : walk(rel + '/');
    return /\.jsx?$/.test(n) ? [rel] : [];
  });
  // the webapp's own language addresses (/ko, /ja, /vi) count as the plain ones
  for (const p of ['/ko', '/ja', '/vi']) {
    eq(`track link: ${p} home`, L(`https://app.realitydn.com${p}?utm_source=website&utm_medium=header`), 'webapp:header');
    eq(`track link: ${p} event`, L(`https://app.realitydn.com${p}/events/abc?utm_medium=event_overlay`), 'webapp:event_overlay');
    eq(`track link: ${p} fundraisers`, [L(`https://app.realitydn.com${p}/fundraisers`), L(`https://app.realitydn.com${p}/fundraisers/charaoke`)].join(), 'fundraiser,fundraiser');
  }
  eq('track link: a path that only starts like a prefix', L('https://app.realitydn.com/korea/fundraisers'), 'webapp');

  // webapp-url.js: which address a page links to
  {
    const { webappUrl, eventPageUrl, plainWebappPath } = await import('../src/lib/webapp-url.js');
    const A = 'https://app.realitydn.com';
    const Q = '?utm_source=website&utm_medium=header';
    for (const [lang, p] of [['VN', '/vi'], ['KO', '/ko'], ['JA', '/ja']]) {
      eq(`webapp url: ${lang} home, no trailing slash`, webappUrl(`${A}/${Q}`, lang), A + p + Q);
      eq(`webapp url: ${lang} home without a query`, [webappUrl(`${A}/`, lang), webappUrl(A, lang)].join(), [A + p, A + p].join());
      for (const path of ['/about', '/menu', '/fundraisers', '/fundraisers/charaoke', '/events/b3909d5a-1fe0-4212-89e0-aa656d0b942e', '/series/pub-quiz', '/hosts/thien']) {
        eq(`webapp url: ${lang} ${path}`, webappUrl(A + path + Q, lang), A + p + path + Q);
      }
      for (const path of ['/api/feed/v1/events.ics', '/api/analytics/collect', '/signin', '/profile', '/me', '/staff/events/1', '/events', '/events/x/edit', '/events/x.ics', '/ko', '/vi/events/x', '/vn/menu']) {
        eq(`webapp url: ${lang} leaves ${path}`, webappUrl(A + path, lang), A + path);
      }
      for (const other of ['https://example.org/menu', 'https://app.realitydn.com.example.org/menu', 'https://chat.whatsapp.com/x', '/menu', '', null, undefined]) {
        eq(`webapp url: ${lang} leaves ${other}`, webappUrl(other, lang), other);
      }
      eq(`webapp url: ${lang} event with no sourceUrl`, eventPageUrl({ id: 'x' }, lang), `${A}${p}/events/x`);
      eq(`webapp url: ${lang} back to plain`, [p, `${p}/fundraisers`].map(plainWebappPath).join(), '/,/fundraisers');
    }
    for (const lang of ['EN', 'RU', 'UK', undefined]) {
      check(`webapp url: ${lang} is untouched`, [`${A}/${Q}`, `${A}/events/x`, `${A}/fundraisers`].every((u) => webappUrl(u, lang) === u));
    }
    // no webapp link in a component or page skips the helper
    const raw = [...walk('components/'), ...walk('pages/')].flatMap((rel) => read(rel).split('\n')
      .filter((line) => !/^\s*(\/\/|\*)/.test(line) && !/webappUrl\(/.test(line)
        && (/URLS\.APP\b/.test(line) || /href=.*app\.realitydn\.com/.test(line) || /href=\{[^}]*\b(sourceUrl|seriesUrl)\b/.test(line)))
      .map((line) => `${rel}: ${line.trim()}`));
    eq('webapp url: every link in the source goes through it', raw.join(' | '), '');
  }

  const used = new Set();
  for (const rel of walk('components/')) {
    const text = read(rel);
    for (const m of text.matchAll(/utm_medium=([a-z0-9_]+)/g)) used.add(m[1]);
    for (const m of text.matchAll(/\b(?:appUrl|utm)\('([a-z0-9_]+)'\)/g)) used.add(m[1]);
    for (const m of text.matchAll(/\bappHref\([^,()]+,\s*'([a-z0-9_]+)',\s*lang\)/g)) used.add(m[1]);
    for (const m of text.matchAll(/medium = '([a-z0-9_]+)'/g)) used.add(m[1]);
  }
  eq('track: every utm_medium in the source is in MEDIUMS (add it there)', [...used].filter((m) => !T.MEDIUMS.includes(m)).join(), '');
  eq('track: MEDIUMS names nothing the source no longer uses', T.MEDIUMS.filter((m) => !used.has(m)).join(), '');

  // on / off
  const live = { hostname: 'realitydn.com', prerender: false, webdriver: false, dnt: false, gpc: false };
  check('track: on at realitydn.com', T.trackingAllowed(live));
  check('track: off on localhost', !T.trackingAllowed({ ...live, hostname: 'localhost' }));
  check('track: off on 127.0.0.1', !T.trackingAllowed({ ...live, hostname: '127.0.0.1' }));
  check('track: off on a pages.dev preview', !T.trackingAllowed({ ...live, hostname: 'realitydn.pages.dev' }));
  check('track: off in the prerender', !T.trackingAllowed({ ...live, prerender: true }));
  check('track: off under an automated browser', !T.trackingAllowed({ ...live, webdriver: true }));
  check('track: off under Do Not Track', !T.trackingAllowed({ ...live, dnt: true }));
  check('track: off under Global Privacy Control', !T.trackingAllowed({ ...live, gpc: true }));
  check('track: off with nothing known', !T.trackingAllowed());

  // the sender, against a fake browser
  const prevWindow = globalThis.window;
  const prevFetch = globalThis.fetch;
  const prevNav = Object.getOwnPropertyDescriptor(globalThis, 'navigator');
  const run = async (tag, { win = {}, nav = {} }, act) => {
    const calls = [];
    globalThis.window = { location: { hostname: 'realitydn.com', pathname: '/vn/', search: '', origin: 'https://realitydn.com' }, ...win };
    Object.defineProperty(globalThis, 'navigator', { value: { webdriver: false, ...nav }, configurable: true, writable: true });
    globalThis.fetch = (url, opt) => { calls.push({ url, opt }); return Promise.resolve({ ok: true }); };
    const M = await import('../src/lib/track.js?case=' + tag);
    act(M);
    return calls;
  };
  try {
    const sent = await run('live', {}, (M) => {
      M.trackPage('/vn/'); M.trackPage('/vn/'); M.view('card:menus'); M.view('card:menus');
      M.tap('whatsapp'); M.tap('whatsapp'); M.tap('webapp:header'); M.tap('not_on_the_list'); M.view('card:nope');
    });
    eq('track send: a view once per load, a tap every time, nothing off the list', sent.map((c) => JSON.parse(c.opt.body).target).join(), 'page,card:menus,whatsapp,whatsapp,webapp:header');
    const first = sent[0] || { opt: {} };
    eq('track send: to the webapp\'s collector', first.url, 'https://app.realitydn.com/api/analytics/collect');
    eq('track send: the body', first.opt.body, '{"kind":"view","surface":"site","target":"page","lang":"vi"}');
    check('track send: POST, no cookies, survives leaving the page, no preflight',
      first.opt.method === 'POST' && first.opt.credentials === 'omit' && first.opt.keepalive === true && first.opt.mode === 'no-cors'
      && /^text\/plain/.test(first.opt.headers['Content-Type']));
    const all = (M) => { M.trackPage('/'); M.view('card:events'); M.tap('whatsapp'); M.tap('proposal_sent'); };
    eq('track send: nothing in the prerender', (await run('prerender', { win: { __PRERENDER__: true } }, all)).length, 0);
    eq('track send: nothing on localhost', (await run('localhost', { win: { location: { hostname: 'localhost', pathname: '/', search: '' } } }, all)).length, 0);
    eq('track send: nothing under an automated browser', (await run('webdriver', { nav: { webdriver: true } }, all)).length, 0);
    eq('track send: nothing under Do Not Track', (await run('dnt', { nav: { doNotTrack: '1' } }, all)).length, 0);
    eq('track send: nothing under Global Privacy Control', (await run('gpc', { nav: { globalPrivacyControl: true } }, all)).length, 0);
    eq('track send: a dev-only ?track= address means nothing outside a dev server', (await run('devhook', { win: { location: { hostname: 'localhost', pathname: '/', search: '?track=https://example.org/c' } } }, all)).length, 0);
    const flood = await run('flood', {}, (M) => { for (let i = 0; i < 500; i++) M.tap('whatsapp'); });
    check('track send: a runaway loop is capped', flood.length > 0 && flood.length <= 100);
    const throws = await run('throws', {}, (M) => { globalThis.fetch = () => { throw new Error('blocked'); }; M.tap('whatsapp'); M.trackPage('/'); });
    eq('track send: a failing request never reaches the page', throws.length, 0);
  } finally {
    globalThis.window = prevWindow; globalThis.fetch = prevFetch;
    if (prevNav) Object.defineProperty(globalThis, 'navigator', prevNav); else delete globalThis.navigator;
  }
}

// ── the top bar on the event report (scripts/site-bar.mjs), 1.12.26 ─────────
{
  const B = await import('./site-bar.mjs');
  const { readFileSync, existsSync } = await import('node:fs');
  const header = '<header class="mh"><div class="mh-in"><span class="mh-lang"><!--site-bar:lang--></span><span class="mh-lg"><!--site-bar:theme--></span></div><div id="mobile-nav" class="mh-sheet" hidden><div class="mh-cards"><a href="/#events" class="mh-btn">x</a></div><!--site-bar:theme--></div></header>';
  const page = '<!doctype html><html lang="vi" data-theme="light"><head><title>t</title></head><body>\n<div class="wrap">report</div>\n</body></html>';
  const strings = await B.barStrings('VN');
  check('site bar: the Vietnamese words are there', strings.playing && strings.open && strings.till.includes('{time}') && strings.theme && strings.theme.night);
  const out = B.injectBar(page, { header, code: 'VN', strings, cssHref: '/site-bar/bar.css?v=1', jsHref: '/site-bar/bar.js?v=1' });
  check('site bar: the page is marked, so the report hides its own header', /<html class="has-site-bar" lang="vi"/.test(out));
  check('site bar: one stylesheet, one script', (out.match(/\/site-bar\/bar\.css/g) || []).length === 1 && (out.match(/\/site-bar\/bar\.js/g) || []).length === 1);
  check('site bar: the bar comes first in <body>, the cards in its menu', /<body>\n<header class="mh" data-site-bar="[^"]+">[\s\S]*class="mh-cards"[\s\S]*<\/header>\n\n<div class="wrap">/.test(out));
  check('site bar: no placeholder is left', !out.includes('<!--site-bar:'));
  eq('site bar: both Night switches are plain ones', (out.match(/data-site-theme/g) || []).length, 2);
  check('site bar: the language list is the report\'s two, Vietnamese marked', out.includes('href="/event-report/" hreflang="en"') && /href="\/event-report\/vn\/" hreflang="vi" lang="vi" aria-current="page"/.test(out));
  eq('site bar: a page that has it already is left alone', B.injectBar(out, { header, code: 'VN', strings, cssHref: 'a', jsHref: 'b' }), out);
  eq('site bar: a page without a <body> is left alone', B.injectBar('<p>x</p>', { header, code: 'EN', strings, cssHref: 'a', jsHref: 'b' }), '<p>x</p>');
  check('site bar: the words go in as data, escaped', !/data-site-bar="[^"]*"[^>]*"playing"/.test(out) && out.includes('&quot;playing&quot;'));
  // The stylesheet the report gets is the bar's own file: it must not lean on
  // a token only the site defines (the report has the brand's tokens only).
  const css = readFileSync(new URL('../src/components/masthead.css', import.meta.url), 'utf8');
  eq('site bar: masthead.css uses no site-only token', (css.match(/var\(--(lead|tkt-edge|kc|kon|action)\b/g) || []).join(), '');
  // Donald 1.12.26: the bar stays at the top at every scroll, and says how
  // tall it is for whatever lands under it.
  check('top bar: it sticks to the top', /\.mh \{[^}]*position: sticky; top: 0;/.test(css));
  check('top bar: its height is a token (--mh-h) at both sizes, and the home page\'s phone bar', (css.match(/--mh-h: \d+px;/g) || []).length === 3);
  // 16.12.26: on the home page below 1024px the live row is under the bar, in
  // the page, so what stays at the top is the 67px bar alone
  check('top bar: the home page\'s phone bar is 67px, its live row outside it', /:root:has\(\.mh-home\) \{ --mh-h: 67px; \}/.test(css)
    && /\{home \? row : null\}/.test(readFileSync(new URL('../src/components/Header.jsx', import.meta.url), 'utf8')));
  check('top bar: the card strip is gone', !existsSync(new URL('../src/components/deck/DeckHand.jsx', import.meta.url)) && !/dk-hand/.test(css));
  check('site bar: the script the report loads is in public/', existsSync(new URL('../public/site-bar/bar.js', import.meta.url)));
  // Donald 1.12.26: the song is a sign of life, but it does not crowd a
  // phone's bar the whole time. It is a second line under what is on, from
  // 761px only, and below that neither the site nor the report asks for it.
  const hdr = readFileSync(new URL('../src/components/Header.jsx', import.meta.url), 'utf8');
  const barJs = readFileSync(new URL('../public/site-bar/bar.js', import.meta.url), 'utf8');
  check('top bar: the song is hidden on a phone, a second line from 761px', /\.mh-song \{ display: none;/.test(css) && /@media \(min-width: 761px\) \{ \.mh-song \{ display: block; \} \}/.test(css));
  check('top bar: the song comes after what is on, in both bars', /\{now\}\s*\{track \?/.test(hdr) && /box\.appendChild\(song\)/.test(barJs));
  check('top bar: below 761px neither bar asks for the song', /SONG_MQ = '\(min-width: 761px\)'/.test(hdr) && barJs.includes("matchMedia('(min-width: 761px)')"));
}

// ── the photos in the opened cards: light cuts, fetched in turn (1.12.26) ────
{
  const { readFileSync, existsSync } = await import('node:fs');
  const { GALLERY } = await import('../src/data/events.js');
  const { cutsOf } = await import('../src/data/photo-cuts.js');
  const { warmProps } = await import('../src/lib/warm.js');
  // a JPEG's width, from its frame header
  const jpegWidth = (buf) => {
    for (let i = 2; i + 9 < buf.length;) {
      if (buf[i] !== 0xff) return 0;
      const m = buf[i + 1];
      if (m >= 0xc0 && m <= 0xcf && ![0xc4, 0xc8, 0xcc].includes(m)) return buf.readUInt16BE(i + 7);
      i += 2 + buf.readUInt16BE(i + 2);
    }
    return 0;
  };
  const pub = (p) => new URL(`../public${p}`, import.meta.url);
  const cuts = GALLERY.map((g) => cutsOf(g.src));
  const files = cuts.flatMap((c) => (c ? c.srcSet.split(', ').map((s) => s.split(' ')) : []));
  check('photo cuts: every gallery photo has its two cuts', cuts.every(Boolean) && files.length === GALLERY.length * 2);
  check('photo cuts: every cut is on disk', files.every(([p]) => existsSync(pub(p))));
  check('photo cuts: each width in srcSet is the file\'s own', files.every(([p, w]) => existsSync(pub(p)) && jpegWidth(readFileSync(pub(p))) === parseInt(w, 10)));
  check('photo cuts: none is wider than 800', files.every(([, w]) => parseInt(w, 10) <= 800));
  eq('photo cuts: hero.jpg is gallery photo a', cutsOf('/images/hero.jpg') && cutsOf('/images/hero.jpg').src, '/images/gallery/cut/a-400.jpg');
  eq('photo cuts: a photo with none is drawn from its original', cutsOf('/images/other.jpg'), null);
  const cold = warmProps(false, { src: 'a.jpg', srcSet: 'a.jpg 400w', sizes: '50vw' });
  check('warm: before its turn a photo has no address', !cold.src && !cold.srcSet && cold.sizes === '50vw');
  const hot = warmProps(true, { src: 'a.jpg', srcSet: 'a.jpg 400w', sizes: '50vw' });
  eq('warm: on its turn, sizes and loading are set before the address', Object.keys(hot).join(), 'sizes,loading,srcSet,src');
  eq('warm: on its turn it is fetched at once', hot.loading, 'eager');
  // the four opened cards with photos ask for their turn; none keeps a bare lazy photo
  const read = (p) => readFileSync(new URL(`../src/${p}`, import.meta.url), 'utf8');
  const withPhotos = ['components/deck/sections/BuildingSection.jsx', 'components/deck/sections/FirstSection.jsx', 'components/GallerySection.jsx', 'components/deck/sections/VisitCardSection.jsx'];
  check('warm: the cards with photos wait for their turn', withPhotos.every((p) => /useWarm\(/.test(read(p)) && /warmProps\(/.test(read(p)) && !/loading="lazy"/.test(read(p))));
}

// ── pre-launch fixes (2.12.26): one check or more for each ───────────────────
{
  const { readFileSync } = await import('node:fs');
  const src = (p) => readFileSync(new URL(`../${p}`, import.meta.url), 'utf8');
  // 1 · desktop menu: the card gets its new height before the page is read
  check('fix 1: a menu tab gives its card the new --seam-h before reading the panel', /showTab\(tab\)\) return;[\s\S]{0,600}setProperty\('--seam-h'[\s\S]{0,300}getComputedStyle\(side\)/.test(src('src/components/MenuSection.jsx')));
  // 2 · the private form ignores the links field it does not show
  check('fix 2: the private proposal form drops the hidden links field\'s error', /const PRIVATE_SPEC = \{[\s\S]{0,400}validate: \(step, d\) => \{\s*const \{ publicLinks, \.\.\.rest \} = validate\(step, d\);\s*return rest;/.test(src('src/components/EventProposalForm.jsx')));
  // 3 · a stray "%" in the address
  // (useHashLanding imports the deck's fold module, which plain node cannot
  // load: its decode is checked in the source; the browser check loads /#100%)
  check('fix 3: the landing\'s decode of the #hash is caught', /try \{ raw = decodeURIComponent\(hash\.replace\(\/\^#\/, ''\)\); \} catch \{ return null; \}/.test(src('src/hooks/useHashLanding.js')));
  check('fix 3: the seam\'s hash fix catches a malformed #hash',/try \{ id = decodeURIComponent\(window\.location\.hash/.test(src('src/components/deck/seam/stage.js')));
  // 4 · Safari 13: media queries with addListener only
  const { onMediaChange } = await import('../src/lib/media.js');
  const calls = [];
  const oldMq = { addListener: (f) => calls.push(['add', f]), removeListener: (f) => calls.push(['remove', f]) };
  const off = onMediaChange(oldMq, () => {});
  off();
  eq('fix 4: an old media query is listened to with addListener, and let go', calls.map((c) => c[0]).join(), 'add,remove');
  const deckFiles = ['src/components/deck/Expand.jsx', 'src/components/deck/wide.js', 'src/components/deck/ambient.js'];
  check('fix 4: no bare mq.addEventListener left in the deck', deckFiles.every((p) => !/\bmq\.addEventListener\(/.test(src(p))));
  // 5 · a feed field of the wrong type
  const FH = await import('../src/data/feed-helpers.js');
  const bad = { en: 'x' };
  eq('fix 5: an object for a title is skipped for the next string', FH.pickTitle({ title_en: bad, title_vi: 'Tên' }, 'EN'), 'Tên');
  eq('fix 5: only objects: an empty title, not an object', FH.pickTitle({ title_en: bad, title_vi: bad }, 'VN'), '');
  check('fix 5: description, qualifier and room name give strings only', FH.pickDescription({ description_en: bad }, 'EN') === '' && FH.pickQualifier({ qualifier_en: bad }, 'EN') === '' && FH.pickLocName({ name_en: bad, name_vi: 'Phòng' }, 'EN') === 'Phòng');
  const { fundraisersView } = await import('../src/data/deck/fundraisers.js');
  const fv = fundraisersView({ fundraisers: [{ title: bad, recipient: bad, heldOn: '2026-11-01', amountVnd: 5 }, null, 'x'] });
  check('fix 5: a fundraiser row\'s text fields of the wrong type become null; junk rows go', fv.rows.length === 1 && fv.rows[0].title === null && fv.rows[0].recipient === null && fv.rows[0].heldOn === '2026-11-01');
  // 6 · On the walls
  const inside = src('src/components/deck/sections/InsideSection.jsx');
  check('fix 6: Inside shows no gap box and no lone "On the walls" heading', !/import \{[^}]*\bGap\b/.test(inside) && !/S\('gapWalls'\)/.test(inside) && !/S\('walls'\)/.test(inside) && /href="#host"/.test(inside));
  // 7 · the event pop-up says webapp
  const { cfStr } = await import('../src/data/cal-feed.js');
  const WORD = { EN: 'webapp', VN: 'webapp', RU: 'веб-прилож', UK: 'вебзастос', KO: '웹앱', JA: 'ウェブアプリ' };
  check('fix 7: the pop-up\'s three webapp lines say the webapp, in all six languages', Object.entries(WORD).every(([l, w]) => ['rsvpInApp', 'appKicker', 'openApp'].every((k) => cfStr(l)[k].toLowerCase().includes(w))));
  // 8 · event report: long series names wrap
  const rcss = src('scripts/event-report/assets/report.css');
  check('fix 8: the report\'s series names wrap a long word', /\.tp-name\{[^}]*overflow-wrap:anywhere/.test(rcss) && /\.ag li\{[^}]*overflow-wrap:anywhere/.test(rcss));
  check('fix 8: the built report pages carry it', ['public/event-report/index.html', 'public/event-report/vn/index.html'].every((p) => /\.tp-name\{[^}]*overflow-wrap:anywhere/.test(src(p))));
  // 9 · the lightbox fits its plate
  check('fix 9: the lightbox has one column no wider than its plate', /\.lbx \{[^}]*grid-template-columns: minmax\(0, 1fr\)/.test(src('src/index.css')));
  // 10 · closing a dialog keeps the reader where they were
  check('fix 10: closing a dialog holds the page where it was through the browser\'s fragment scroll', /const y = window\.scrollY;[\s\S]{0,400}const hold = \(\) =>[\s\S]{0,400}addEventListener\('scroll', hold/.test(src('src/hooks/useDialog.js')));
  // 11 · card 08's chips (16.12.26: the names were cut to "WEBA…"; from
  // 761px the card shows the four icons under its title instead)
  check('fix 11: from 761px card 08 shows its four icons, the names hidden', /@media \(min-width: 761px\) \{[\s\S]*?\.dk-chips > span > span \{ display: none; \}[\s\S]*?\n\}/.test(src('src/deck.css')));
  // ONE FACT A FACE (16.12.26): nothing on a face is cut short. No ellipsis
  // and no line clamp in the faces' rules (deck.css up to "6. An opened
  // card") and no clamp class on a face.
  {
    const css = src('src/deck.css');
    const faces = css.slice(0, css.indexOf('/* ── 6. An opened card'));
    check('faces: no ellipsis or line clamp in the faces\' rules', !/text-overflow:\s*ellipsis|line-clamp/.test(faces.replace(/^\.dk-clamp[23] \{[^}]*\}$/gm, '')));
    const { readdirSync, readFileSync } = await import('node:fs');
    const dir = new URL('../src/components/deck/faces/', import.meta.url);
    const clamped = readdirSync(dir).filter((f) => /dk-clamp/.test(readFileSync(new URL(f, dir), 'utf8')));
    check(`faces: no face uses a clamp class ${clamped.join(' ')}`, clamped.length === 0);
    check('faces: no face has a second label in its head', !/meta=/.test(readdirSync(dir).map((f) => readFileSync(new URL(f, dir), 'utf8')).join('')));
  }
  // WHO COMES (16.12.26): the home page's search words name locals with
  // expats and nomads, never "expat bar" alone; the hero's second line links
  // its two series words in every language; JSON-LD says what the meta says.
  {
    const html = src('index.html');
    const desc = 'Bar, café + event space in Da Nang where locals, expats, digital nomads and travellers meet: language exchange, quiz, open mic and meetups most nights.';
    check('search: the shell\'s description, og and twitter tags and the BarOrPub JSON-LD all say the same sentence', html.split(desc).length - 1 === 4);
    check('search: no "expat bar" on its own anywhere in the shell', !/expat bar/i.test(html));
    const locs = ['en', 'vi', 'ru', 'uk', 'ko', 'ja'].map((l) => src(`src/data/locales/${l}.js`));
    check('search: every language links language exchange and quiz in the hero\'s second line', locs.every((s) => /"heroMeet": "[^"]*\]\(lx\)[^"]*\]\(quiz\)/.test(s)));
  }
  // CARD 01 NEVER LOOKS EMPTY (16.12.26): the bar is "on" while we're open,
  // and with no event to name a standing fact stands in. No "nothing on" line
  // on the face or the opened card, and no empty-list message under Up next.
  {
    const say = src('src/components/deck/useBuilding.js');
    check('01: open with nothing on says the bar is open', /hours\.open\s*\?\s*fill\(A\('barOpen'\)/.test(say));
    check('01: the face and opened card fall back to a standing fact, never "nothing on"',
      !/nothingOn/.test(src('src/components/deck/faces/BuildingFace.jsx') + src('src/components/deck/sections/BuildingSection.jsx'))
      && /say\.next \|\| say\.always/.test(src('src/components/deck/faces/BuildingFace.jsx'))
      && /say\.next \|\| say\.always/.test(src('src/components/deck/sections/BuildingSection.jsx')));
    check('01: Up next with no events shows the bar, not an empty message', !/C\('empty'\)/.test(src('src/components/deck/sections/BuildingSection.jsx')) && /dk-pick-bar/.test(src('src/components/deck/sections/BuildingSection.jsx')));
    check('01: the bar is lit while we are open', /\.dk-mb i\.open \{ background: var\(--blue\)/.test(src('src/deck.css')));
  }
  // 10 · focus comes back after the browser's own reset to <body>
  check('fix 10: closing a dialog puts focus back again if the browser left it on <body>', /document\.activeElement === document\.body && document\.contains\(trigger\)\) trigger\.focus\(\{ preventScroll: true \}\)/.test(src('src/hooks/useDialog.js')));
  // 12 · a fold tapped while the next card rises stays under the finger
  const stage = src('src/components/deck/seam/stage.js');
  check('fix 12: keepStill also holds a card past its rest, until the next card covers it', /past <= 0\.5 \|\| past >= st\.gap\[i\] \+ frame/.test(stage) && !/past > st\.gap\[i\] \+ 0\.5/.test(stage));
  check('fix 12: the card is put back where the old height held it', /const was = secs\[i\]\.getBoundingClientRect\(\)\.top;[\s\S]{0,120}st\.measure\(\);\s*st\.read\(\);\s*const by = st\.top\[i\] - was;/.test(stage));
}

// ── Print Studio: work kept while storage was stuck, put back (print-held.js), 28.12.26 ──
{
  const { reconcile, sig } = await import('../public/print/print-held.js');
  const D = (t, n = 1) => ({ title: t, size: 'a5', orient: 'portrait', accent: 'pink', withBleed: true, elements: Array.from({ length: n }, (_, i) => ({ id: 'e' + i, text: t })) });
  const T = (id, t) => ({ id, name: t, savedAt: 1, doc: D(t) });
  const H = (doc, base, more) => Object.assign({ at: 1, doc, base: base.map(sig), tpls: null, tplBase: [] }, more);
  const day = +new Date(2026, 11, 28);
  let r = reconcile({ doc: D('A'), tpls: [T('1', 'one')] }, [H(D('B'), [D('A')])], null, day);
  check('held: follows on from the stored sheet → replaces it, nothing put aside', r.doc.title === 'B' && r.tpls.length === 1 && !r.kept.length);
  r = reconcile({ doc: D('A'), tpls: [T('1', 'one')] }, [H(D('B'), [])], null, day);
  check('held: never saw the stored sheet → that one goes to My templates, whole', r.doc.title === 'B' && r.tpls.length === 2 && sig(r.tpls[0].doc) === sig(D('A')) && r.kept[0] === 'A · 28.12.26');
  r = reconcile({ doc: D('B'), tpls: null }, [H(D('B'), [D('A')])], null, day);
  check('held: already in → no change', r.doc.title === 'B' && r.tpls === null && !r.kept.length);
  r = reconcile({ doc: null, tpls: null }, [], { doc: D('L'), tpls: [T('1', 'one')] }, day);
  check('held: the old localStorage copies move in when nothing is stored', r.doc.title === 'L' && r.tpls.length === 1);
  r = reconcile({ doc: D('A'), tpls: [T('1', 'one'), T('2', 'two'), T('3', 'theirs')] }, [H(null, [], { tpls: [T('1', 'one'), T('9', 'new')], tplBase: ['1', '2'] })], null, day);
  check('held: templates merge by id; deleted here stays deleted, unseen stays', r.tpls.map((t) => t.name).join() === 'one,new,theirs');
  r = reconcile({ doc: null, tpls: [T('1', 'theirs')] }, [H(null, [], { tpls: [T('1', 'mine')] })], null, day);
  check('held: two templates under one id both stay', r.tpls.map((t) => t.name).join() === 'mine,theirs' && r.tpls[0].id !== r.tpls[1].id);
  // whatever is stored and held, in any order: every sheet nobody carried on from is still somewhere
  let seed = 7, lost = 0; const rnd = (n) => (seed = (seed * 48271) % 2147483647) % n;
  for (let i = 0; i < 4000; i++) {
    const docs = Array.from({ length: 5 }, (_, k) => D('S' + k)), stored = rnd(4) ? docs[rnd(5)] : null, legacy = rnd(3) ? null : { doc: docs[rnd(5)], tpls: null };
    const helds = Array.from({ length: rnd(4) }, () => H(docs[rnd(5)], rnd(2) ? [docs[rnd(5)]] : [], { at: rnd(9) }));
    const out = reconcile({ doc: stored, tpls: rnd(2) ? [T('x', 'X')] : null }, helds, legacy, day);
    const have = [out.doc].concat((out.tpls || []).map((t) => t.doc)).filter(Boolean).map((d) => d.title);
    const followed = helds.flatMap((h) => h.base);
    [stored, legacy && legacy.doc, ...helds.map((h) => h.doc)].filter(Boolean).forEach((d) => { if (!have.includes(d.title) && !followed.includes(sig(d))) lost++; });
  }
  check('held: 4000 mixes of stored, held and old copies lose nothing', lost === 0);
}

// ── Korean + Japanese in the feed (31.12.26) ─────────────────────────────────
// Optional _ko / _ja fields beside the _en / _vi ones: used when they hold
// text, and English when absent, empty or of the wrong type.
{
  const FH = await import('../src/data/feed-helpers.js');
  const OR = await import('../src/data/overlay-related.js');
  const FR = await import('../src/data/deck/fundraisers.js');
  const DT = await import('../src/data/dates.js');
  const LX = await import('../src/data/guides/language-exchange.js');
  const CP = await import('../src/data/guides/language-exchange-copy.js');
  const { LANGS } = await import('../src/data/languages.js');
  const full = {
    title_en: 'Quiz', title_vi: 'Đố vui', title_ko: '퀴즈', title_ja: 'クイズ',
    description_en: 'd', description_ko: '설명', description_ja: '説明',
    qualifier_en: 'q', qualifier_ko: '부제', qualifier_ja: '副題',
  };
  eq('ko/ja: title', [FH.pickTitle(full, 'KO'), FH.pickTitle(full, 'JA')].join(), '퀴즈,クイズ');
  eq('ko/ja: description', [FH.pickDescription(full, 'KO'), FH.pickDescription(full, 'JA')].join(), '설명,説明');
  eq('ko/ja: qualifier', [FH.pickQualifier(full, 'KO'), FH.pickQualifier(full, 'JA')].join(), '부제,副題');
  eq('ko/ja: the others do not read them', ['EN', 'VN', 'RU', 'UK'].map((l) => FH.pickTitle(full, l)).join(), 'Quiz,Đố vui,Quiz,Quiz');
  for (const v of [undefined, null, '', { a: 1 }]) {
    eq(`ko/ja: a title of ${JSON.stringify(v)} reads the English`, FH.pickTitle({ title_en: 'Quiz', title_vi: 'Đố vui', title_ko: v }, 'KO'), 'Quiz');
  }
  const room = { code: '2L', name_en: 'Reality, 2nd Floor Lounge', name_vi: 'Reality, Sảnh tầng 2' };
  eq('ko/ja: a room the feed has no name for', [FH.pickLocName(room, 'KO'), FH.pickLocName(room, 'JA')].join('|'), 'Reality, 2층 라운지|Reality, 2階ラウンジ');
  eq('ko/ja: the feed\'s own room name wins', FH.pickLocName({ ...room, name_ko: 'Reality, 라운지' }, 'KO'), 'Reality, 라운지');
  eq('ko/ja: an unknown room stays English', FH.pickLocName({ code: '9X', name_en: 'Reality, Roof' }, 'KO'), 'Reality, Roof');
  eq('ko/ja: other languages keep their room', ['EN', 'VN', 'RU', 'UK'].map((l) => FH.pickLocName(room, l)).join('|'), 'Reality, 2nd Floor Lounge|Reality, Sảnh tầng 2|Reality, Лаунж, 2 этаж|Reality, Лаунж, 2 поверх');
  // Russian + Ukrainian, the same contract.
  const ruk = { title_en: 'Quiz', title_ru: 'Квиз', title_uk: 'Квіз', description_en: 'd', description_ru: 'о', description_uk: null, qualifier_en: 'q', qualifier_uk: 'п' };
  eq('ru/uk: title', [FH.pickTitle(ruk, 'RU'), FH.pickTitle(ruk, 'UK'), FH.pickTitle(ruk, 'KO')].join(), 'Квиз,Квіз,Quiz');
  eq('ru/uk: null and absent read the English', [FH.pickDescription(ruk, 'RU'), FH.pickDescription(ruk, 'UK'), FH.pickQualifier(ruk, 'RU'), FH.pickQualifier(ruk, 'UK')].join(), 'о,d,q,п');
  eq('ru/uk: the feed\'s own room name wins', FH.pickLocName({ ...room, name_ru: 'Зал' }, 'RU'), 'Зал');
  // The language an event is held in.
  const CFN = await import('../src/data/cal-feed.js');
  const note = (pl, l) => CFN.primaryLanguageNote(pl === undefined ? {} : { primary_language: pl }, l);
  const six = ['EN', 'VN', 'RU', 'UK', 'KO', 'JA'];
  eq('held in: an English night', six.map((l) => note('en', l)).join(' | '), ' | Ngôn ngữ chính của sự kiện này là tiếng Anh. | Основной язык этого события — английский. | Основна мова цієї події — англійська. | 이 이벤트는 주로 영어로 진행돼요. | このイベントの主な言語は英語です。');
  eq('held in: a Russian night, on the English and its own page', [note('ru', 'EN'), note('ru', 'RU')].join(' | '), 'The primary language of this event is Russian. | Основной язык этого события — русский.');
  for (const v of [undefined, null, '', 5, { a: 1 }, 'zzzzzzzzzz', '??', 'constructor']) check(`held in: ${JSON.stringify(v)} shows nothing`, six.every((l) => note(v, l) === ''));
  check('held in: every page names every one of the six', six.every((l) => ['vi', 'ru', 'uk', 'ko', 'ja'].every((c) => note(c, l) && !note(c, l).includes('{'))));
  eq('held in: another language, and a regional code', [note('fr', 'EN'), note('fr', 'VN'), note('en-US', 'EN'), note('vi-VN', 'EN')].join(' | '), 'The primary language of this event is French. | Ngôn ngữ chính của sự kiện này là tiếng Pháp. |  | The primary language of this event is Vietnamese.');
  const e = { id: 'a', seriesId: 's', seriesUrl: 'https://app.realitydn.com/series/s', startsAt: '2027-01-08T20:30:00+07:00', title_en: 'S',
    seriesTitle_en: 'S', seriesTitle_ja: 'シリーズ', parentSeriesTitle: 'P', parentSeriesTitle_ko: '부모', parentSeriesUrl: 'https://app.realitydn.com/series/p' };
  eq('ko/ja: the series name', [OR.seriesLinks([e], e, 'JA').series.name, OR.seriesLinks([e], e, 'KO').series.name].join(), 'シリーズ,S');
  eq('ko/ja: the parent series name', [OR.seriesLinks([e], e, 'KO').parent.name, OR.seriesLinks([e], e, 'JA').parent.name].join(), '부모,P');
  const fv = FR.fundraisersView({ fundraisers: [{ title: 'T', title_ko: '제목', summary: 's', summary_ja: { a: 1 }, heldOn: '2026-11-01', amountVnd: 5 }] });
  eq('ko/ja: a fundraiser from the feed', [FR.rowText(fv.rows[0], 'title', 'KO'), FR.rowText(fv.rows[0], 'title', 'JA'), FR.rowText(fv.rows[0], 'summary', 'JA')].join(), '제목,T,s');

  // prices: "50k" written out in RU, UK, KO and JA (the webapp's priceIn)
  {
    const six = (cost) => ['EN', 'VN', 'RU', 'UK', 'KO', 'JA'].map((l) => costLabel({ cost }, l)).join(' | ');
    eq('price: 50k', six('50k'), '50k | 50k | 50\u00a0000\u00a0донгов | 50\u00a0000\u00a0донгів | 50,000동 | 50,000ドン');
    eq('price: 120k', six(' 120K '), '120K | 120K | 120\u00a0000\u00a0донгов | 120\u00a0000\u00a0донгів | 120,000동 | 120,000ドン');
    eq('price: a million', costLabel({ cost: '1500k' }, 'KO'), '1,500,000동');
    eq('price: donation-based', six('Donation-based'), 'Donation-based | Ủng hộ tùy tâm | На донатах | За донати | 기부제 | ドネーション制');
    eq('price: inside a note', costLabel({ cost: '50k at the door, 40k early' }, 'JA'), '50,000ドン at the door, 40,000ドン early');
    for (const c of ['One drink', '1.6 tr', '50.000đ', '50kg', '2,50k', 'Pay what you like']) eq(`price: ${c} as typed`, six(c), Array(6).fill(c).join(' | '));
    eq('price: the guide says it the same', ['EN', 'VN', 'KO', 'JA'].map((l) => CP.priceText({ price: { kind: 'entry', text: '50k' } }, l)).join(' | '), '50k | 50k | 50,000동 | 50,000ドン');
  }

  // dates: month first in KO and JA, day first everywhere else
  const six6 = (f) => ['EN', 'VN', 'RU', 'UK', 'KO', 'JA'].map(f).join(' | ');
  const NIGHT = '2027-01-08T20:30:00+07:00';
  eq('date: a day', six6((l) => fmtDayDate(NIGHT, l)), 'FRI 8.1 | Thứ 6 8.1 | ПТ 8.1 | ПТ 8.1 | 1월 8일 (금) | 1月8日（金）');
  eq('date: tight', six6((l) => fmtDM(NIGHT, l)), '8.1 | 8.1 | 8.1 | 8.1 | 1/8 | 1/8');
  eq('date: with its year', six6((l) => DT.dmy('2027-01-01', l)), '1.1.27 | 1.1.27 | 1.1.27 | 1.1.27 | 2027년 1월 1일 | 2027年1月1日');
  eq('date: with its year, tight', six6((l) => DT.tightDmy('2027-01-08', l)), '8.1.27 | 8.1.27 | 8.1.27 | 8.1.27 | 2027/1/8 | 2027/1/8');
  eq('date: along a chart', six6((l) => DT.chartDate('2026-07-01', l)), '1.7.26 | 1.7.26 | 1.7.26 | 1.7.26 | 2026년 7월 | 2026年7月');
  eq('date: garbage is empty', six6((l) => DT.dmy('nope', l) + fmtDayDate('nope', l) + fmtDM('nope', l) + DT.chartDate('', l)), ' |  |  |  |  | ');
  eq('date: the day turns over in Đà Nẵng, not UTC', [fmtDayDate('2027-01-31T17:30:00Z', 'KO'), fmtDM('2027-01-31T17:30:00Z', 'JA')].join(), '2월 1일 (월),2/1');
  eq('date: inside feed text', [
    DT.houseDatesIn('주방세제를 4.12.26에 전달', 'KO'), DT.houseDatesIn('4.12.26に届けました', 'JA'), DT.houseDatesIn('on 4.12.26', 'EN'),
    DT.houseDatesIn('7.434.000₫, 5.4%, 1.2.3.4, 45.12.26', 'KO'), DT.houseDatesIn(undefined, 'KO'),
  ].join(' | '), '주방세제를 2026년 12월 4일에 전달 | 2026年12月4日に届けました | on 4.12.26 | 7.434.000₫, 5.4%, 1.2.3.4, 45.12.26 | ');
  eq('date: found whole in a sentence', ['다음: 퀴즈, 1월 8일 (금) 19:30', '2025년 5월 26일 이후', '次は1月8日（金）19:30から', '2027年1月1日更新。'].map((x) => x.split(DT.CJK_DATE)[1]).join(' | '), '1월 8일 (금) | 2025년 5월 26일 | 1月8日（金） | 2027年1月1日');

  // The language exchange guide, in its four languages, from a small calendar.
  const at = (d, hm) => `2027-01-${String(d).padStart(2, '0')}T${hm}:00+07:00`;
  const mk = (slug, d, a, b, extra = {}) => ({ id: `${slug}${d}`, seriesId: slug, seriesUrl: `https://app.realitydn.com/series/${slug}`, sourceUrl: 'https://app.realitydn.com/events/x',
    startsAt: at(d, a), endsAt: at(d, b), title_en: slug, category: 'language', location: room, host: 'H', cost: null, ...extra });
  const cal = [
    ...[8, 15, 22].map((d) => mk('ta-tay-vietnamese-foreigner-social', d, '20:30', '23:59')),
    ...[9, 16, 23].map((d) => mk('speak-easy-english-club', d, '13:00', '14:30', { cost: 'Donation-based' })),
    ...[5, 19].map((d) => mk('talk-circle', d, '20:00', '22:00')),
  ];
  const now = Date.parse(at(1, '12:00'));
  const g = LX.buildLanguageExchange(cal, now);
  const langs = Object.keys(LX.LX_PATHS);
  eq('guide: four languages', langs.join(), 'EN,VN,KO,JA');
  for (const l of langs) {
    const prefix = LANGS.find((x) => x.code === l).prefix;
    check(`guide ${l}: its address is under its own prefix and ends in a slash`, LX.LX_PATHS[l].startsWith(`${prefix}/`) && LX.LX_PATHS[l].endsWith('/'));
    const rows = LX.rowsFor(g, l);
    eq(`guide ${l}: rows`, rows.length, 3);
    check(`guide ${l}: every row has its words`, rows.every((r) => r.name[l] && r.what[l] && r.speaks[l] && r.room[l]));
    for (const rs of [rows, []]) {
      const all = [...CP.lede(rs, l), ...CP.faq(rs, l).flatMap((x) => [x.q, x.a]), ...rs.map((r) => `${CP.whenText(r, l)} ${CP.priceText(r, l)} ${CP.chipDate(r.dates[0].startsAt, l)}`)].join(' ');
      check(`guide ${l}: no hole in the text (${rs.length} rows)`, all.length > 200 && !/undefined|null|\[object|NaN/.test(all));
    }
    eq(`guide ${l}: a date chip`, CP.chipDate('2027-01-08T20:30:00+07:00', l), { EN: 'FRI 8.1', VN: 'Thứ 6 8.1', KO: '1월 8일 (금)', JA: '1月8日（金）' }[l]);
    eq(`guide ${l}: the updated line`, /1\.1\.27/.test(CP.COPY[l].asOf(CP.dmy('2027-01-01', l))), l === 'EN' || l === 'VN');
    const keys = (o) => Object.keys(o).sort().join();
    if (l !== 'EN' && l !== 'VN') eq(`guide ${l}: same words as the Vietnamese page`, keys(CP.COPY[l]), keys(CP.COPY.VN));
  }
  const ko = LX.rowsFor(g, 'KO');
  eq('guide KO: when', ko.map((r) => CP.whenText(r, 'KO')).join(' | '), '매주 금요일 20:30부터 | 매주 토요일 13:00–14:30 | 격주 화요일 20:00–22:00');
  eq('guide JA: when', LX.rowsFor(g, 'JA').map((r) => CP.whenText(r, 'JA')).join(' | '), '毎週金曜 20:30から | 毎週土曜 13:00〜14:30 | 隔週火曜 20:00〜22:00');
  // Never suggest a Korean or Japanese night the calendar doesn't have.
  const ask = (rows, l) => CP.faq(rows, l).find((x) => /한국어 모임|日本語の会/.test(x.q)).a;
  check('guide: no Korean or Japanese night is claimed', ask(ko, 'KO').startsWith('지금 일정에는 한국어 모임이 없어요') && ask(LX.rowsFor(g, 'JA'), 'JA').startsWith('いまの予定に日本語の会はありません'));
  const kc = LX.buildLanguageExchange([...cal, ...[7, 14].map((d) => mk('korean-club', d, '19:00', '20:00', { title_en: 'Korean Club', title_ko: '한국어 클럽' }))], now);
  check('guide: a Korean club in the feed is named, in Korean', ask(LX.rowsFor(kc, 'KO'), 'KO').startsWith('네. 한국어 클럽'));
}

// ── summary ──────────────────────────────────────────────────────────────────
if (failures.length) {
  console.error(`\nselftest: ${failures.length} FAILED, ${passed} passed`);
  process.exit(1);
}
console.log(`selftest: all ${passed} checks passed ✓`);
process.exit(0);

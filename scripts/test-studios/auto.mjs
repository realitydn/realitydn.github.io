// AUTO MODE — Schedule Studio's headless render (/schedule/?auto=1…), the
// contract REALITYApp's WhatsApp routine drives (SCHEDULE-STUDIO-SPEC.md,
// "Auto mode"). Everything the runner relies on, checked the way it uses it:
// open the URL, wait for window.__scheduleAuto to leave 'loading', read the
// fit and the events, call exportPng.
//
//   normal    a fresh doc filled from the feed (a stub hub on localhost —
//             ?hub= is honoured there): ready, fits, every feed event listed
//   stress    ?seed=stress — the June stress week. At 4:5 it FITS (step 3,
//             short titles in use); the fit must say so, short titles and all
//   overflow  the stress doc injected in Grid → "+ MORE"; and injected with
//             every event doubled → clipped, rows cut, cut rows NOT listed
//   injected  a dense feed week, then that doc injected back with a hand-set
//             short title, a row hidden on WhatsApp, a deleted row and a
//             CLOSED day — all four in `events` / `days` and in the PNG
//   errors    a bad URL, a dead feed → status 'error', never 'ready'
//   storage   no auto page writes localStorage, opens IndexedDB, reads the
//             saved doc or the sign-in token, or asks the hub for anything
//             but the feed
//   editor    the normal editor warns before exporting a clipped WA card
//   daily     channel=daily: every open day's story + FB cover. The stress
//             week's captures must match the EXPORTS suite's hand-export
//             goldens (the same cards Export → Everything pushes — compared,
//             never rewritten here); exportDay's default is the push size;
//             feed events listed per day, a cancelled and a vanished feed
//             event listed cancelled and not drawn; closed days get no card
//
// The PNGs (normal, injected) are golden-checked at half size like the
// exports suite. Local only, like exports (text raster moves between OSes).

import fs from 'node:fs';
import http from 'node:http';
import os from 'node:os';
import path from 'node:path';
import { checkGolden, imageFromPng, PORTS, preparePage, startStudioServer, tolerancePlan } from './lib/common.mjs';

export const TOL = { tol: 16, minMatch: 0.995 };
const HUB_PORT = PORTS.harness + 5;
const HUB = `http://localhost:${HUB_PORT}`;

// ---------------------------------------------------------------- the stub feed

const NORMAL_WEEK = '2026-06-15';   // light week: 12 events
const DENSE_WEEK = '2026-06-22';    // the stress week's 30 events, a fortnight on

let fid = 0;
function feedEvent(date, time, title, locs, extra) {
  fid++;
  return Object.assign({
    id: 'occ-' + fid, seriesId: 'ser-' + fid, status: 'published',
    startsAt: date + 'T' + time + ':00+07:00', title_en: title,
    location: locs[0] ? { code: locs[0] } : null, locations: locs.map((code) => ({ code })),
    tags: [], cost: null, rsvpCapacity: null,
  }, extra || {});
}
const day = (base, n) => { const d = new Date(base + 'T00:00:00Z'); d.setUTCDate(d.getUTCDate() + n); return d.toISOString().slice(0, 10); };
const N = (n) => day(NORMAL_WEEK, n), D = (n) => day(DENSE_WEEK, n);

const FEED = [
  feedEvent(N(0), '19:00', 'Board Game Night', ['1L', '2E']),
  feedEvent(N(0), '17:00', 'Happy Hour', ['1L']),
  feedEvent(N(1), '13:30', 'French Social Club', ['2E']),
  feedEvent(N(1), '19:00', 'Chess Club', ['2E']),
  feedEvent(N(2), '18:30', 'Short Films Talk', ['2E'], { cost: '50k' }),
  feedEvent(N(3), '11:00', 'Coffee + Conversation', ['2L']),
  feedEvent(N(3), '21:00', 'Karaoke', ['2E']),
  feedEvent(N(4), '18:30', 'Film Club', ['2E']),
  feedEvent(N(4), '20:00', 'Language Mixer', ['2L'], { rsvpCapacity: 30 }),
  feedEvent(N(5), '13:00', 'Women of REALITY', ['2L']),
  feedEvent(N(5), '19:30', 'Open Mic', ['3P'], { cost: 'Donation-based' }),
  feedEvent(N(6), '16:00', 'Art Skill Sharing', ['2E']),
  // the dense week
  ...[
    [0, '17:00', 'How to DJ', ['2E']], [0, '17:00', 'Happy Hour: Buy1Get1 Cocktails', []],
    [0, '19:00', 'Board Game Night', ['1L', '2L', '2E', '3P']],
    [1, '13:30', 'French Social Club', ['2E']], [1, '14:00', 'Awareness Itself: Intro Nondual Meditation', ['2L']],
    [1, '17:00', 'FIRE Meetup (Financial Independence, Retire Early)', ['2E']], [1, '19:00', 'Đà Nẵng Nomad Chess Club', ['2E']],
    [1, '20:00', 'Talk Circle: Playfulness + Attraction', ['2L']],
    [2, '14:30', 'Vietnam Talk: Culture + Language', ['2E']], [2, '16:30', 'PULSE Sessions 2: Ambition Without Losing Yourself', ['2L']],
    [2, '17:00', 'Workshop: Stop Chasing Virality!', ['2E']], [2, '18:30', 'Short Films Talk: Screenings + Discussion', ['2E']],
    [2, '20:30', 'Speed Friending, 4th Edition', ['2E']],
    [3, '11:00', 'Coffee + Conversation: Starting Over', ['2L']], [3, '11:30', 'Mandarin Fun Club', ['2E']],
    [3, '13:30', 'Nutrition: Getting Strong: Protein + Exercise', ['2E']], [3, '15:00', 'Teen Hangout', ['1L']],
    [3, '17:00', 'AI Meetup', ['2E']], [3, '18:00', 'Spill It w/Dr. Steph: Desire, Intimacy', ['2L']],
    [3, '19:00', 'GeoGuessr Battle Night', ['2E']], [3, '19:30', 'Grounded: A Men’s Wellness Talk', ['3P']],
    [3, '21:00', 'Karaoke', ['2E']],
    [4, '16:00', 'Create in Community: Art Skill Sharing', ['2E']], [4, '18:30', 'Film Club: Sicario (2015)', ['2E']],
    [4, '19:00', 'No Mic Open Mic: Rooftop Acoustic Jam', ['3P']], [4, '20:00', 'Language Mixer: Money Talks', ['2L']],
    [5, '11:00', 'Cẩm Nang Lần Đầu Đến Úc', ['2E']], [5, '13:00', 'Women of REALITY', ['2L']],
    [5, '17:00', 'Đà Nẵng Film Forum Filmmakers Meetup', ['2E']],
    [6, '19:30', 'small things, mostly: Travel Photo Sharing Event', ['2E']],
    // a heavier week than June's: still on short titles after the injected
    // case takes two rows off it
    [0, '20:30', 'Pub Quiz: General Knowledge Night', ['2E']], [1, '21:00', 'Live Jazz on the Rooftop', ['3P']],
    [2, '11:00', 'Spanish Conversation Exchange', ['2L']], [4, '21:30', 'Late Night Vinyl Session', ['1L']],
    [5, '20:30', 'Salsa Social for Beginners', ['3P']], [6, '11:00', 'Sunday Book Swap + Brunch', ['1L']],
    [0, '11:00', 'Morning Run Club + Coffee Afterwards', ['1L']], [1, '11:00', 'Watercolour Basics: Painting Light', ['2L']],
    [2, '19:30', 'Improv Comedy Workshop for Nervous People', ['3P']], [3, '16:00', 'Startup Founders Breakfast Roundtable', ['2L']],
    [4, '14:00', 'Korean Language Exchange: Beginner Table', ['2L']], [5, '15:00', 'Kids Craft Corner: Paper Lanterns', ['1L']],
  ].map(([d, t, title, locs]) => feedEvent(D(d), t, title, locs)),
];

/** A stub hub: the feed (filtered by from/to like the real one), a log of every
 *  request, and a switch to make it fail. */
function startStubHub() {
  const state = { requests: [], fail: false, status: {}, drop: {} };
  const server = http.createServer((req, res) => {
    const u = new URL(req.url, HUB);
    state.requests.push(u.pathname);
    const head = { 'Content-Type': 'application/json', 'Access-Control-Allow-Origin': '*', 'Cache-Control': 'no-store' };
    if (u.pathname !== '/api/feed/v1/events.json') { res.writeHead(404, head); return res.end('{}'); }
    if (state.fail) { res.writeHead(503, head); return res.end('{"error":"dormant"}'); }
    const from = u.searchParams.get('from') || '0000', to = u.searchParams.get('to') || '9999';
    const events = FEED.filter((e) => { const d = e.startsAt.slice(0, 10); return d >= from && d <= to && !state.drop[e.id]; })
      .map((e) => (state.status[e.id] ? { ...e, status: state.status[e.id] } : e));
    res.writeHead(200, head);
    res.end(JSON.stringify({ version: 1, events }));
  });
  return new Promise((r) => server.listen(HUB_PORT, '127.0.0.1', () => r({
    state, stop: () => new Promise((rr) => { server.close(rr); server.closeAllConnections(); }),
  })));
}

// ---------------------------------------------------------------- the page

/** Counts every storage touch an auto page makes (installed before any script). */
function storageSpy() {
  const log = (window.__storageLog = []);
  const P = Storage.prototype;
  for (const k of ['getItem', 'setItem', 'removeItem', 'clear', 'key']) {
    const orig = P[k];
    P[k] = function (...a) { log.push({ op: k, key: a[0], area: this === window.sessionStorage ? 'session' : 'local' }); return orig.apply(this, a); };
  }
  if (window.indexedDB) {
    const open = window.indexedDB.open.bind(window.indexedDB);
    window.indexedDB.open = (name, v) => { log.push({ op: 'idb.open', key: name }); return open(name, v); };
  }
}

async function runAuto(browser, srv, query, injected, channel = 'wa') {
  const { page, log } = await preparePage(browser, { viewport: { width: 1440, height: 900 } });
  await page.evaluateOnNewDocument(storageSpy);
  if (injected) await page.evaluateOnNewDocument((d) => { window.__SCHEDULE_AUTO_DOC__ = d; }, injected);
  await page.goto(srv.url + '?auto=1&channel=' + channel + '&hub=' + encodeURIComponent(HUB) + '&' + query, { waitUntil: 'load', timeout: 30000 });
  await page.waitForFunction(() => window.__scheduleAuto && window.__scheduleAuto.status !== 'loading', { timeout: 70000, polling: 100 });
  const st = await page.evaluate(() => {
    const a = window.__scheduleAuto;
    const card = document.querySelector('[data-card]');
    const auto = document.querySelector('[data-schedule-auto] #root > div, #root > div');
    return { ...a, exportPng: typeof a.exportPng, exportDay: typeof a.exportDay,
      rowsOnPage: [...document.querySelectorAll('[data-auto-day] [data-ev-date]')].map((r) => r.closest('[data-auto-day]').getAttribute('data-auto-day') + ' ' + r.closest('[data-auto-day]').getAttribute('data-auto-kind') + ' ' + r.getAttribute('data-ev-start') + ' ' + r.getAttribute('data-ev-title')),
      storage: window.__storageLog,
      // nothing but the card may be on the page: no AUTO marker, no editor
      pageText: document.body.innerText.trim(),
      cardText: card ? card.innerText.trim() : (document.querySelector('[data-auto-day]') ? document.body.innerText.trim() : null) };
  });
  return { page, log, st };
}

function check(name, problems, extra) {
  return { name: 'auto: ' + name, status: problems.length ? 'fail' : 'pass', pass: !problems.length,
    note: problems.length ? problems.join('\n') : extra };
}

function storageProblems(st) {
  const bad = [];
  for (const s of st.storage || []) {
    if (s.op === 'idb.open') bad.push('opened IndexedDB "' + s.key + '"');
    else if (s.op !== 'getItem' && s.op !== 'key') bad.push(s.area + 'Storage.' + s.op + '(' + (s.key || '') + ')');
    else if (/schedule-doc|hub-token/.test(String(s.key))) bad.push('read ' + s.key);
  }
  if (st.pageText !== st.cardText) bad.push('the page shows more than the card (editor UI or a marker)');
  return bad;
}

const fmtFit = (f) => f ? `${f.fontPx}px step ${f.step} · ${f.density}${f.clipped ? ' · clipped ' + f.cutRows + ' rows/' + f.overflowPx + 'px' : ''}${f.moreBadge ? ' · +MORE' : ''}` : 'no fit';

/** The stress week with every event twice — past the floor in any layout. */
function doubledDoc(doc) {
  const d = JSON.parse(JSON.stringify(doc));
  d.events = d.events.concat(d.events.map((e) => ({ ...e, id: e.id + 'x', title: e.title + ' (again)', titleShort: null })));
  return d;
}

/** 2×2 box average — the exports suite's halving, so goldens compare. */
function halve(img) {
  const w = img.width >> 1, h = img.height >> 1, s = img.data, W = img.width;
  const out = Buffer.alloc(w * h * 4);
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
    const a = ((y * 2) * W + x * 2) * 4, b = a + 4, c = a + W * 4, d = c + 4, o = (y * w + x) * 4;
    for (let k = 0; k < 4; k++) out[o + k] = (s[a + k] + s[b + k] + s[c + k] + s[d + k] + 2) >> 2;
  }
  return { width: w, height: h, data: out };
}

const dayImage = async (page, date, kind, opts) =>
  imageFromPng(await page.evaluate((d, k, o) => window.__scheduleAuto.exportDay(d, k, o), date, kind, opts || undefined));

async function pngImage(page, scale) {
  const png = await page.evaluate((s) => window.__scheduleAuto.exportPng({ scale: s }), scale);
  return imageFromPng(png);
}

// ---------------------------------------------------------------- cases

export async function run({ browser, update, filter, loose }) {
  const results = [];
  const plan = await tolerancePlan(browser, 'schedule-auto', TOL, loose);
  const srv = await startStudioServer('schedule');
  const hub = await startStubHub();
  const want = (n) => !filter || filter.test('auto: ' + n);
  try {
    // ---- normal: a fresh doc from the feed
    if (want('normal')) {
      hub.state.requests.length = 0;
      const { page, st } = await runAuto(browser, srv, `start=${NORMAL_WEEK}&days=7`);
      const bad = [];
      if (st.status !== 'ready') bad.push('status ' + st.status + ': ' + st.error);
      else {
        if (st.range.start !== NORMAL_WEEK || st.range.days !== 7) bad.push('range ' + JSON.stringify(st.range));
        if (!st.fit.fits || st.fit.clipped || st.fit.moreBadge) bad.push('a 12-event week should fit: ' + fmtFit(st.fit));
        const titles = st.events.map((e) => e.date + ' ' + e.time + ' ' + e.title).sort();
        const expect = FEED.filter((e) => e.startsAt.slice(0, 10) >= NORMAL_WEEK && e.startsAt.slice(0, 10) <= N(6))
          .map((e) => e.startsAt.slice(0, 10) + ' ' + e.startsAt.slice(11, 16) + ' ' + e.title_en).sort();
        if (titles.join('\n') !== expect.join('\n')) bad.push('events differ from the feed:\n  got  ' + titles.join(' | ') + '\n  want ' + expect.join(' | '));
        const sf = st.events.find((e) => e.title === 'Short Films Talk');
        if (!sf || sf.marks.join() !== 'fee' || sf.rooms.join() !== '2E') bad.push('Short Films Talk marks/rooms: ' + JSON.stringify(sf));
        const lm = st.events.find((e) => e.title === 'Language Mixer');
        if (!lm || lm.marks.join() !== 'prereg') bad.push('Language Mixer marks: ' + JSON.stringify(lm));
        if (st.exportPng !== 'function') bad.push('exportPng is not a function');
        const big = await pngImage(page, 2);
        if (big.width !== 2160 || big.height !== 2700) bad.push('exportPng({scale:2}) is ' + big.width + '×' + big.height + ', want 2160×2700');
        results.push(checkGolden({ suite: 'schedule-auto', name: 'auto-normal', image: await pngImage(page, 0.5), update, ...plan.tol }));
      }
      bad.push(...storageProblems(st));
      const other = hub.state.requests.filter((p) => p !== '/api/feed/v1/events.json');
      if (other.length) bad.push('asked the hub for ' + other.join(', '));
      results.push(check('normal', bad, fmtFit(st.fit) + ' · ' + st.events.length + ' events'));
      await page.close();
    }

    // ---- stress: ?seed=stress fits at 4:5, on short titles
    let stressDoc = null;
    if (want('stress') || want('overflow') || want('editor')) {
      const { page, st } = await runAuto(browser, srv, 'start=2026-06-08&days=7&seed=stress');
      const bad = [];
      if (st.status !== 'ready') bad.push('status ' + st.status + ': ' + st.error);
      else {
        stressDoc = st.doc;
        if (st.fit.step < 3 || !st.fit.shortTitles) bad.push('the stress week should need short titles: ' + fmtFit(st.fit));
        if (!st.events.some((e) => e.title === 'FIRE Meetup')) bad.push('short title "FIRE Meetup" not drawn');
        if (st.events.some((e) => /^FIRE Meetup \(/.test(e.title))) bad.push('the long FIRE Meetup title was drawn at step ' + st.fit.step);
        const sun = st.days.find((d) => d.date === '2026-06-14');
        if (!sun || sun.status !== 'closed' || sun.note !== 'CLOSED FOR STAFF TRIP') bad.push('Sunday 14.6 should be CLOSED FOR STAFF TRIP: ' + JSON.stringify(sun));
      }
      bad.push(...storageProblems(st));
      if (want('stress')) results.push(check('stress', bad, fmtFit(st.fit) + ' · ' + st.events.length + ' events'));
      await page.close();
    }

    // ---- overflow: past the floor, it must SAY so
    if (want('overflow') && stressDoc) {
      const doubled = doubledDoc(stressDoc);
      const grid = JSON.parse(JSON.stringify(doubled));
      grid.style.look = 'grid';
      let r = await runAuto(browser, srv, 'start=2026-06-08&days=7', grid);
      let bad = [];
      if (r.st.status !== 'ready') bad.push('status ' + r.st.status + ': ' + r.st.error);
      else if (!r.st.fit.moreBadge || r.st.fit.fits) bad.push('Grid on the doubled stress week should show "+ MORE": ' + fmtFit(r.st.fit));
      results.push(check('overflow grid', bad, fmtFit(r.st.fit)));
      await r.page.close();

      r = await runAuto(browser, srv, 'start=2026-06-08&days=7', doubled);
      bad = [];
      if (r.st.status !== 'ready') bad.push('status ' + r.st.status + ': ' + r.st.error);
      else {
        const f = r.st.fit;
        if (!f.clipped || f.fits || !f.atFloor) bad.push('60 events should clip at the floor: ' + fmtFit(f));
        if (!(f.cutRows > 0)) bad.push('no rows reported cut');
        // every row listed must be one that was drawn: drawn + cut = all rows on the card
        const rows = await r.page.evaluate(() => document.querySelectorAll('[data-ev-date]').length);
        if (r.st.events.length + f.cutRows !== rows) bad.push(`events ${r.st.events.length} + cut ${f.cutRows} != rows ${rows}`);
      }
      results.push(check('overflow ledger', bad, fmtFit(r.st.fit) + ' · ' + r.st.events.length + ' drawn'));
      await r.page.close();
    }

    // ---- injected: the hand edits survive the feed merge and reach the card
    if (want('injected')) {
      const base = await runAuto(browser, srv, `start=${DENSE_WEEK}&days=7`);
      const bad = [];
      if (base.st.status !== 'ready') bad.push('fresh dense week: status ' + base.st.status + ': ' + base.st.error);
      await base.page.close();
      if (!bad.length) {
        const doc = JSON.parse(JSON.stringify(base.st.doc));
        const find = (t) => doc.events.find((e) => e.title === t);
        const shortOn = find('PULSE Sessions 2: Ambition Without Losing Yourself');
        shortOn.titleShort = 'PULSE 2: Ambition';
        find('Karaoke').hide = ['wa'];
        const del = find('Teen Hangout');
        doc.events = doc.events.filter((e) => e !== del);
        doc.feedDeleted = [{ key: 's:' + del.seriesId, title: del.title }];
        doc.days[D(6)] = { status: 'closed', note: 'CLOSED — PRIVATE EVENT' };
        doc.header.title = 'THIS WEEK';
        // as the cloud keeps it, an older range — the URL's start/days win
        doc.range = { start: '2026-06-01', days: 3 };
        const { page, st } = await runAuto(browser, srv, `start=${DENSE_WEEK}&days=7`, { json: doc });
        if (st.status !== 'ready') bad.push('status ' + st.status + ': ' + st.error);
        else {
          if (st.source !== 'injected') bad.push('source ' + st.source);
          if (st.range.start !== DENSE_WEEK || st.range.days !== 7) bad.push('range not overridden: ' + JSON.stringify(st.range));
          if (st.title !== 'THIS WEEK') bad.push('title ' + st.title);
          if (!st.fit.shortTitles) bad.push('dense week should be on short titles: ' + fmtFit(st.fit));
          if (!st.events.some((e) => e.title === 'PULSE 2: Ambition')) bad.push('hand-set short title not drawn');
          if (st.events.some((e) => /^Karaoke/.test(e.title))) bad.push('row hidden on WhatsApp was drawn');
          if (st.events.some((e) => /^Teen Hangout/.test(e.title))) bad.push('deleted row came back from the feed');
          const sun = st.days.find((d) => d.date === D(6));
          if (!sun || sun.status !== 'closed' || sun.note !== 'CLOSED — PRIVATE EVENT') bad.push('closed day: ' + JSON.stringify(sun));
          if (st.events.some((e) => e.date === D(6))) bad.push('an event was drawn on the closed day');
          if (!st.fit.fits) bad.push('should fit: ' + fmtFit(st.fit));
          results.push(checkGolden({ suite: 'schedule-auto', name: 'auto-injected', image: await pngImage(page, 0.5), update, ...plan.tol }));
        }
        bad.push(...storageProblems(st));
        results.push(check('injected', bad, fmtFit(st.fit) + ' · ' + st.events.length + ' events'));
        await page.close();
      } else results.push(check('injected', bad));
    }

    // ---- errors: never a half-rendered 'ready'
    if (want('errors')) {
      const bad = [];
      for (const [q, expect] of [
        ['start=2026-02-30&days=7', /start must be a real date/],
        [`start=${NORMAL_WEEK}&days=11`, /days must be/],
      ]) {
        const r = await runAuto(browser, srv, q).catch((e) => ({ st: { status: 'crash', error: String(e) } }));
        if (r.st.status !== 'error' || !expect.test(r.st.error)) bad.push(q + ' → ' + r.st.status + ': ' + r.st.error);
        if (r.page) await r.page.close();
      }
      { // runAuto always asks for channel=wa; an unsupported channel by hand
        const { page } = await preparePage(browser, { viewport: { width: 1440, height: 900 } });
        await page.goto(srv.url + '?auto=1&channel=feed&start=' + NORMAL_WEEK + '&days=7&hub=' + encodeURIComponent(HUB), { waitUntil: 'load' });
        await page.waitForFunction(() => window.__scheduleAuto && window.__scheduleAuto.status !== 'loading', { timeout: 30000 });
        const st = await page.evaluate(() => ({ status: window.__scheduleAuto.status, error: window.__scheduleAuto.error }));
        if (st.status !== 'error' || !/not supported/.test(st.error)) bad.push('channel=feed → ' + st.status + ': ' + st.error);
        await page.close();
      }
      hub.state.fail = true;
      const r = await runAuto(browser, srv, `start=${NORMAL_WEEK}&days=7`);
      hub.state.fail = false;
      if (r.st.status !== 'error' || !/HTTP 503/.test(r.st.error)) bad.push('dead feed → ' + r.st.status + ': ' + r.st.error);
      if (r.st.fit !== null || r.st.events.length) bad.push('an error state carried a fit or events');
      const rej = await r.page.evaluate(() => window.__scheduleAuto.exportPng().then(() => 'resolved', (e) => 'rejected: ' + e.message));
      if (!/^rejected/.test(rej)) bad.push('exportPng on an error state ' + rej);
      await r.page.close();
      results.push(check('errors', bad));
    }

    // ---- daily: the same cards the hand export pushes, per day
    if (want('daily')) {
      // (a) the stress week against the exports suite's hand-export goldens
      let r = await runAuto(browser, srv, 'start=2026-06-08&days=7&seed=stress', null, 'daily');
      let bad = [];
      const handPlan = await tolerancePlan(browser, 'schedule', TOL, loose);
      if (r.st.status !== 'ready') bad.push('status ' + r.st.status + ': ' + r.st.error);
      else {
        if (r.st.channel !== 'daily' || r.st.exportDay !== 'function') bad.push('channel ' + r.st.channel + ', exportDay ' + r.st.exportDay);
        if (r.st.days.length !== 7) bad.push(r.st.days.length + ' days, want 7');
        const sun = r.st.days.find((d) => d.date === '2026-06-14');
        if (!sun || sun.status !== 'closed' || sun.story || sun.cover) bad.push('closed Sunday should have no cards: ' + JSON.stringify(sun && { ...sun, events: undefined }));
        const rej = await r.page.evaluate(() => window.__scheduleAuto.exportDay('2026-06-14', 'story').then(() => 'resolved', (e) => 'rejected: ' + e.message));
        if (!/closed/.test(rej)) bad.push('exportDay on the closed day ' + rej);
        for (const d of r.st.days.filter((x) => x.status === 'open')) {
          for (const kind of ['story', 'cover']) {
            const c = d[kind];
            if (!c || !c.fit) { bad.push(d.date + ' ' + kind + ': no fit'); continue; }
            if (!c.fit.fits) bad.push(d.date + ' ' + kind + ' does not fit: ' + fmtFit(c.fit) + ' (' + c.problem + ')');
            const g = checkGolden({ suite: 'schedule', name: 'schedule-daily-' + d.date + '-' + kind,
              image: halve(await dayImage(r.page, d.date, kind, { scale: 1 })), update: false, ...handPlan.tol });
            if (!g.pass) bad.push('auto ' + d.date + ' ' + kind + ' ≠ the hand export: ' + g.note);
          }
          const drawn = d.events.filter((e) => !e.cancelled);
          const rows = r.st.rowsOnPage.filter((x) => x.startsWith(d.date + ' story '));
          if (rows.length !== drawn.length) bad.push(d.date + ': ' + drawn.length + ' events listed, ' + rows.length + ' rows on the story');
        }
        const story = await dayImage(r.page, '2026-06-08', 'story');
        if (story.width !== 1080 || story.height !== 1920) bad.push('exportDay story is ' + story.width + '×' + story.height + ', want 1080×1920 (the push size)');
        const cover = await dayImage(r.page, '2026-06-08', 'cover');
        if (cover.width !== 1702 || cover.height !== 630) bad.push('exportDay cover is ' + cover.width + '×' + cover.height + ', want 1702×630 (the push size)');
      }
      bad.push(...storageProblems(r.st));
      const fits = r.st.days ? r.st.days.filter((d) => d.story).map((d) => d.date.slice(8) + ' ' + d.story.fit.fontPx + '/' + d.cover.fit.fontPx).join(', ') : '';
      results.push(check('daily stress = hand export', bad, fits));
      await r.page.close();

      // (b) from the feed; then that doc injected back after the feed lost one
      // event and cancelled another
      hub.state.requests.length = 0;
      r = await runAuto(browser, srv, `start=${NORMAL_WEEK}&days=14`, null, 'daily');
      bad = [];
      if (r.st.status !== 'ready') bad.push('status ' + r.st.status + ': ' + r.st.error);
      else {
        if (r.st.days.length !== 14) bad.push(r.st.days.length + ' days, want 14');
        const got = r.st.days.flatMap((d) => d.events.map((e) => d.date + ' ' + e.start + ' ' + e.title)).sort();
        const want14 = FEED.filter((e) => e.startsAt.slice(0, 10) >= NORMAL_WEEK && e.startsAt.slice(0, 10) <= N(13))
          .map((e) => e.startsAt.slice(0, 10) + ' ' + e.startsAt.slice(11, 16) + ' ' + e.title_en).sort();
        if (got.join('\n') !== want14.join('\n')) bad.push('events differ from the feed: got ' + got.length + ', want ' + want14.length);
        const bg = r.st.days[0].events.find((e) => e.title === 'Board Game Night');
        if (!bg || bg.id !== 'occ-1' || bg.cancelled !== false || bg.rooms.join() !== '1L,2E') bad.push('Board Game Night entry: ' + JSON.stringify(bg));
        const sf = r.st.days[2].events.find((e) => e.title === 'Short Films Talk');
        if (!sf || sf.marks.join() !== 'fee') bad.push('Short Films Talk marks: ' + JSON.stringify(sf));
      }
      bad.push(...storageProblems(r.st));
      const other = hub.state.requests.filter((p) => p !== '/api/feed/v1/events.json');
      if (other.length) bad.push('asked the hub for ' + other.join(', '));
      const doc = r.st.doc;
      results.push(check('daily feed', bad, r.st.days ? r.st.days.reduce((n, d) => n + d.events.length, 0) + ' events over ' + r.st.days.length + ' days' : ''));
      await r.page.close();

      if (doc) {
        hub.state.status['occ-1'] = 'cancelled';   // Board Game Night, N(0)
        hub.state.drop['occ-2'] = true;            // Happy Hour, N(0): gone from the feed
        r = await runAuto(browser, srv, `start=${NORMAL_WEEK}&days=7`, { json: doc }, 'daily');
        hub.state.status = {}; hub.state.drop = {};
        bad = [];
        if (r.st.status !== 'ready') bad.push('status ' + r.st.status + ': ' + r.st.error);
        else {
          const mon = r.st.days[0];
          const bg = mon.events.find((e) => e.id === 'occ-1'), hh = mon.events.find((e) => e.id === 'occ-2');
          if (!bg || !bg.cancelled || bg.cancelReason !== 'status:cancelled') bad.push('cancelled Board Game Night: ' + JSON.stringify(bg));
          if (!hh || !hh.cancelled || hh.cancelReason !== 'gone from the feed') bad.push('vanished Happy Hour: ' + JSON.stringify(hh));
          const monRows = r.st.rowsOnPage.filter((x) => x.startsWith(NORMAL_WEEK + ' '));
          if (monRows.some((x) => /Board Game Night|Happy Hour/.test(x))) bad.push('a cancelled event was drawn: ' + monRows.join(' | '));
          // the hand export still makes an (empty) card for an open day
          if (!mon.story || !mon.cover || mon.events.some((e) => !e.cancelled)) bad.push('Monday: cards ' + !!mon.story + '/' + !!mon.cover + ', drawn ' + mon.events.filter((e) => !e.cancelled).length);
          if (!r.st.days[1].story || r.st.days[1].events.some((e) => e.cancelled)) bad.push('Tuesday should be untouched');
        }
        bad.push(...storageProblems(r.st));
        results.push(check('daily cancelled', bad, r.st.days ? JSON.stringify(r.st.days[0].events.map((e) => e.title + (e.cancelled ? ' ✕' : ''))) : ''));
        await r.page.close();
      }

      // (c) the day limit is 14 for daily (10 stays for wa)
      r = await runAuto(browser, srv, `start=${NORMAL_WEEK}&days=15`, null, 'daily').catch((e) => ({ st: { status: 'crash', error: String(e) } }));
      if (r.st.status !== 'error' || !/days must be a whole number 1–14/.test(r.st.error)) results.push(check('daily limits', ['days=15 → ' + r.st.status + ': ' + r.st.error]));
      else results.push(check('daily limits', []));
      if (r.page) await r.page.close();
    }

    // ---- editor: the normal export warns before a clipped WhatsApp card leaves
    if (want('editor') && stressDoc) {
      const bad = [];
      const { page } = await preparePage(browser, { viewport: { width: 1440, height: 900 } });
      page.removeAllListeners('dialog');
      const dialogs = [];
      page.on('dialog', (d) => { dialogs.push(d.message()); d.dismiss().catch(() => {}); });
      await page.evaluateOnNewDocument(() => {
        window.__downloads = [];
        const click = HTMLAnchorElement.prototype.click;
        HTMLAnchorElement.prototype.click = function () {
          if (this.hasAttribute('download')) { window.__downloads.push(this.download); return; }
          return click.call(this);
        };
      });
      await page.goto(srv.url + '?seed=stress', { waitUntil: 'networkidle0', timeout: 30000 });
      await page.waitForSelector('.ss-top');
      // a week past the floor, in through Open JSON like a saved file
      const tmpJson = path.join(os.tmpdir(), 'schedule-auto-doubled-' + process.pid + '.json');
      fs.writeFileSync(tmpJson, JSON.stringify(doubledDoc(stressDoc || {}), null, 1));
      const input = await page.$('.ss-top input[type=file]');
      await input.uploadFile(tmpJson);
      await new Promise((r) => setTimeout(r, 800));
      fs.rmSync(tmpJson, { force: true });
      const clickText = (sel, t) => page.evaluate((s, tt) => {
        const b = [...document.querySelectorAll(s)].find((x) => x.textContent.trim().startsWith(tt));
        if (!b) return false; b.click(); return true;
      }, sel, t);
      if (!(await clickText('.ss-prevtabs button', 'WhatsApp'))) bad.push('no WhatsApp tab');
      await new Promise((r) => setTimeout(r, 400));
      if (!(await clickText('.ss-top button', 'This channel'))) bad.push('no "This channel" export');
      const t0 = Date.now();
      while (!dialogs.length && Date.now() - t0 < 15000) await new Promise((r) => setTimeout(r, 100));
      if (!dialogs.length) bad.push('no warning before exporting the clipped WA card');
      else if (!/WhatsApp card is cut off: \d+ rows? cut off/.test(dialogs[0])) bad.push('warning text: ' + dialogs[0]);
      await new Promise((r) => setTimeout(r, 1500));
      const dls = await page.evaluate(() => window.__downloads);
      if (dls.length) bad.push('declining the warning still downloaded ' + dls.join(', '));
      results.push(check('editor warning', bad, dialogs[0] && dialogs[0].split('\n')[0]));
      await page.close();
    }
    if (update) plan.record(results);
    results.push({ name: 'tolerance', status: 'pass', pass: true, note: plan.note });
  } finally {
    await hub.stop();
    await srv.stop();
  }
  return results;
}

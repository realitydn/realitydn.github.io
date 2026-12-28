// SEND — Poster Studio, "Export to event": which dates of a series get the
// poster, against a stub hub that answers like the app
// (REALITYApp src/app/api/events/[id]/posters/route.ts). No poster leaves the
// machine: the stub only writes down what it was sent.
//
//   all dates     the special date is listed, unticked; the button's count, what
//                 goes to the hub and the message afterwards all agree
//   ticked        its id goes along, and the count goes up
//   picked        a special date picked itself: this one + the regular ones
//   no special    a series without any: "All 3 dates", no list
//   one date      an ordinary date sent on its own: the message names the date
//                 the hub left alone
//   retry         "Retry the missing" keeps the ticks
//   old hub       a hub without scope=series: the Studio uploads to each date
//                 itself, and not to the special one

import http from 'node:http';
import { isIgnorableConsoleError, PORTS, preparePage, startStudioServer } from './lib/common.mjs';

const HUB_PORT = PORTS.harness + 7;
const BINGO = 'Reality Hitology Music Bingo', OVER50 = 'The Over-50’s Musical Bingo Vinyl Countdown';
const event = (id, date, title, seriesId, over) => ({
  id, seriesId, status: 'published', startsAt: date + 'T19:00:00+07:00', title_en: title, title_vi: null, host: null, cost: null,
  tags: [], location: { code: '2E' }, locations: [{ code: '2E' }], posters: {}, posterScope: 'series', specialDate: false, ...over,
});
const FEED = [
  event('over50', '2026-06-13', OVER50, 'bingo', { posterScope: 'event', specialDate: true }),
  event('b1', '2026-06-14', BINGO, 'bingo'),
  event('b2', '2026-06-21', BINGO, 'bingo'),
  // hand-edited, but it kept the series name: an ordinary date
  event('b3', '2026-06-28', BINGO, 'bingo', { posterScope: 'event' }),
  event('xmas', '2026-07-05', 'Bingo in July', 'bingo', { posterScope: 'event', specialDate: true }),
  event('q1', '2026-06-12', 'Pub Quiz', 'quiz'), event('q2', '2026-06-19', 'Pub Quiz', 'quiz'), event('q3', '2026-06-26', 'Pub Quiz', 'quiz'),
];

/** `mode`: 'now' | 'old' (no scope=series, no skipped) — and `failOnce`, a slot to refuse the first time. */
function startStubHub(state) {
  const server = http.createServer(async (req, res) => {
    const cors = { 'Access-Control-Allow-Origin': req.headers.origin || '*', 'Access-Control-Allow-Headers': 'Authorization, Content-Type', 'Access-Control-Allow-Methods': 'GET, PUT, POST, DELETE, OPTIONS' };
    const json = (code, o) => { res.writeHead(code, { 'Content-Type': 'application/json', 'Cache-Control': 'no-store', ...cors }); res.end(JSON.stringify(o)); };
    if (req.method === 'OPTIONS') return json(200, {});
    if (req.url.includes('events.json')) return json(200, { events: FEED });
    const m = /^\/api\/events\/([^/]+)\/posters$/.exec(req.url);
    if (!m) return json(404, {});
    const chunks = []; for await (const c of req) chunks.push(c);
    const form = await new Response(Buffer.concat(chunks), { headers: { 'Content-Type': req.headers['content-type'] } }).formData();
    const slot = form.get('slot'), all = form.get('scope') === 'series', include = form.getAll('include');
    if (state.failOnce === slot) { state.failOnce = null; return json(400, { error: 'bad slot' }); }
    state.sent.push({ id: m[1], slot, all, include });
    const ev = FEED.find((e) => e.id === m[1]);
    if (state.mode === 'old') return json(200, { ok: true, slot, url: 'x', seriesWide: ev.posterScope === 'series' });
    const wide = all || ev.posterScope === 'series';
    const left = FEED.filter((e) => wide && e.seriesId === ev.seriesId && e.id !== ev.id
      && (all ? e.specialDate && !include.includes(e.id) : e.posterScope === 'event'));
    return json(200, { ok: true, slot, url: 'x', seriesWide: wide, seriesForced: all, skipped: left.map((e) => ({ id: e.id, title: e.title_en, date: e.startsAt.slice(0, 10) })) });
  });
  return new Promise((r) => server.listen(HUB_PORT + state.n, () => r({ url: `http://localhost:${HUB_PORT + state.n}`, stop: () => new Promise((d) => { server.close(d); server.closeAllConnections(); }) })));
}

const text = (page, sel) => page.evaluate((s) => [...document.querySelectorAll(s)].map((n) => n.textContent.trim()), sel);
const click = (page, sel, words) => page.waitForFunction((s, w) => { const n = [...document.querySelectorAll(s)].find((x) => x.textContent.includes(w)); if (n) n.click(); return !!n; }, { timeout: 10000 }, sel, words);
/** Open the picker and choose the event on `date` ("14.6"). */
async function pick(page, date) {
  await click(page, '.rs-top button', '→ Event');
  await click(page, '.rs-pick', date + ' ·');
  await page.waitForFunction(() => document.querySelector('.rs-modaltitle').textContent.includes('series'));
}
const toast = async (page) => { await page.waitForSelector('.rs-toast', { timeout: 45000 }); return (await text(page, '.rs-toast'))[0]; };

export async function run({ browser, filter }) {
  const results = [], cases = [];
  const kase = (name, opts, fn) => { if (!filter || filter.test('send: ' + name)) cases.push([name, opts, fn]); };
  const same = (bad, what, got, want) => { if (JSON.stringify(got) !== JSON.stringify(want)) bad.push(`${what}: got ${JSON.stringify(got)}, want ${JSON.stringify(want)}`); };
  const SLOTS = ['poster4x5', 'story', 'square1x1'];

  kase('all dates leaves the special ones out', {}, async (page, hub, bad) => {
    await pick(page, '14.6');
    same(bad, 'listed', await text(page, '.rs-pick.tick .pt'), [OVER50, 'Bingo in July']);
    same(bad, 'ticked', await page.$$eval('.rs-pick.tick input', (l) => l.map((n) => n.checked)), [false, false]);
    same(bad, 'button', await text(page, '.rs-pick.hero'), ['All 3 regular dates14.6 · 21.6 · 28.6']);
    await click(page, '.rs-pick.hero', 'All 3');
    same(bad, 'message', await toast(page), `Sent to 3 dates. Not changed: ${OVER50} (13.6), Bingo in July (5.7).`);
    same(bad, 'sent', hub.sent, SLOTS.map((slot) => ({ id: 'b1', slot, all: true, include: [] })));
  });
  kase('a ticked special date goes along', {}, async (page, hub, bad) => {
    await pick(page, '14.6');
    await click(page, '.rs-pick.tick input + span', OVER50);
    await page.waitForFunction(() => document.querySelector('.rs-pick.hero').textContent.includes('4 dates'));
    same(bad, 'button', await text(page, '.rs-pick.hero'), ['4 dates: 3 regular, 1 special13.6 · 14.6 · 21.6 · 28.6']);
    await click(page, '.rs-pick.hero', '4 dates');
    same(bad, 'message', await toast(page), 'Sent to 4 dates. Not changed: Bingo in July (5.7).');
    same(bad, 'include', hub.sent.map((s) => s.include), SLOTS.map(() => ['over50']));
  });
  kase('a special date picked itself', {}, async (page, hub, bad) => {
    await pick(page, '13.6');
    same(bad, 'first choice', await text(page, '.rs-pick.hero .pt'), ['This date only']);
    same(bad, 'listed', await text(page, '.rs-pick.tick .pt'), ['Bingo in July']);
    await click(page, '.rs-pick', '4 dates: this one, 3 regular');
    same(bad, 'message', await toast(page), 'Sent to 4 dates. Not changed: Bingo in July (5.7).');
    same(bad, 'sent to', hub.sent.map((s) => s.id), SLOTS.map(() => 'over50'));
  });
  kase('a series with no special dates', {}, async (page, hub, bad) => {
    await pick(page, '12.6');
    same(bad, 'listed', await text(page, '.rs-pick.tick'), []);
    await click(page, '.rs-pick.hero', 'All 3 dates');
    same(bad, 'message', await toast(page), 'Sent to 3 dates.');
  });
  kase('one ordinary date says what it left alone', {}, async (page, hub, bad) => {
    await pick(page, '14.6');
    await click(page, '.rs-pick', 'This date only');
    same(bad, 'message', await toast(page), `This series shares one poster. Sent to 2 dates. Not changed: ${OVER50} (13.6), ${BINGO} (28.6), Bingo in July (5.7).`);
    same(bad, 'scope', hub.sent.map((s) => s.all), [false, false, false]);
  });
  kase('retry keeps the ticks', { failOnce: 'story' }, async (page, hub, bad) => {
    await pick(page, '14.6');
    await click(page, '.rs-pick.tick input + span', OVER50);
    await click(page, '.rs-pick.hero', '4 dates');
    await page.waitForSelector('#rs-sendrep-t', { timeout: 45000 });
    await click(page, '.rs-modalfoot button', 'Retry the missing one');
    same(bad, 'message', await toast(page), 'Sent to 4 dates. Not changed: Bingo in July (5.7).');
    same(bad, 'sent', hub.sent.map((s) => [s.slot, ...s.include]), [['poster4x5', 'over50'], ['square1x1', 'over50'], ['story', 'over50']]);
  });
  kase('an older hub: date by date, not the special ones', { mode: 'old' }, async (page, hub, bad) => {
    await pick(page, '14.6');
    await click(page, '.rs-pick.hero', 'All 3');
    same(bad, 'message', await toast(page), `Sent to 3 dates. Not changed: ${OVER50} (13.6), Bingo in July (5.7).`);
    same(bad, 'sent to', [...new Set(hub.sent.map((s) => s.id))], ['b1', 'b2', 'b3']);
  });

  const studio = await startStudioServer('studio');
  try {
    const todo = cases.map((c, n) => [n, ...c]);
    await Promise.all([0, 1, 2].map(async () => {
      for (let c; (c = todo.shift());) {
        const [n, name, opts, fn] = c, bad = [], state = { n, mode: 'now', sent: [], ...opts };
        const hub = await startStubHub(state), ctx = await browser.createBrowserContext();
        try {
          const { page, log } = await preparePage(ctx, { viewport: { width: 1600, height: 1000 } });
          await page.evaluateOnNewDocument(() => {
            // a signed-in Studio: a made-up token, only ever shown to the stub
            localStorage.setItem('reality-hub-token-v1', JSON.stringify({ token: 'stub', email: 'pat@example.test', expiresAt: Date.now() + 36e5 }));
            window.__alerts = []; window.alert = (m) => window.__alerts.push(m);
          });
          await page.goto(studio.url + '?hub=' + encodeURIComponent(hub.url), { waitUntil: 'load' });
          await page.waitForSelector('.rs-top');
          await fn(page, state, bad);
          bad.push(...log.pageErrors, ...log.consoleErrors.filter((e) => !isIgnorableConsoleError(e) && !e.url.startsWith(hub.url)).map((e) => e.text), ...await page.evaluate(() => window.__alerts));
        } catch (e) { bad.push(String((e && e.stack) || e)); }
        await ctx.close(); await hub.stop();
        results.push({ name: 'send: ' + name, status: bad.length ? 'fail' : 'pass', pass: !bad.length, note: bad.join('\n') });
      }
    }));
  } finally { await studio.stop(); }
  return results;
}

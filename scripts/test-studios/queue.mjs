// QUEUE — Poster Studio, starting a poster from an event in the app calendar
// ("In queue", and the app's ?event=<id> link), against a stub hub. What it
// pins is the umbrella tag (public/studio/umbrella-tag.js): a date of a Reality
// Hits series loads with "Reality Hits presents:" over the title.
//
//   starter       a Karaoke, a Hitster and a Bingo date, nothing saved: one tag,
//                 above the title, off the title's letters and the chips in every
//                 format. Karaoke goes in by a click on its queue row.
//   none          a one-off, and a Film Forum date: no tag, chips where they were
//   saved         last week's poster, saved before the tag existed: the tag is
//                 added and nothing else on the poster moves
//   duplicates    a saved poster that has the tag, or the words typed by hand:
//                 still just the one
//   deleted       the tag deleted by hand, the poster saved, next week's date
//                 started from it: it stays deleted
//   the disc      the Reality Hits logo is drawn in every tag above; a tag saved
//                 before it existed gets it; switched Off, it stays off
//
// No goldens: everything is read off the saved doc and the boxes on screen, so
// the suite is platform-neutral and runs in CI. Nothing leaves the machine.

import http from 'node:http';
import { isIgnorableConsoleError, PORTS, preparePage, startStudioServer } from './lib/common.mjs';

const HUB_PORT = PORTS.harness + 6;
const HUB = `http://localhost:${HUB_PORT}`;
const WORDS = 'Reality Hits presents:';
const APP = 'https://app.realitydn.com/series/';

const event = (id, date, title, series, parent, extra) => Object.assign({
  id, seriesId: series ? 'ser-' + series : null, status: 'published', startsAt: date + ':00+07:00',
  title_en: title, title_vi: title, host: 'Pat', cost: null, tags: [], location: { code: '2E' }, locations: [{ code: '2E' }],
  posters: {}, posterScope: 'series',
}, series ? { seriesUrl: APP + series } : {}, parent ? { parentSeriesUrl: APP + parent[0], parentSeriesTitle: parent[1] } : {}, extra);
const HITS = ['reality-hits', 'Reality Hits'];
const FEED = [
  event('karaoke-1', '2026-06-11T21:00', 'Karaoke!', 'karaoke', HITS),
  event('karaoke-2', '2026-06-18T21:00', 'Karaoke!', 'karaoke', HITS),
  event('hitster', '2026-06-13T19:00', 'Reality Hitster Party', 'hitster-the-music-party-game', HITS),
  event('bingo', '2026-06-20T19:00', 'The Ultimate Old-School Hitster Extravaganza!', 'hitster-music-bingo', HITS),
  event('film', '2026-06-10T18:30', 'Short Films Talk', 'short-films-talk', ['da-nang-film-forum', 'Đà Nẵng Film Forum']),
  // the words in a title are not the series
  event('oneoff', '2026-06-12T20:00', 'Reality Hits Karaoke Afterparty', null, null),
];

function startStubHub() {
  const server = http.createServer((req, res) => {
    const feed = req.url.includes('events.json');
    res.writeHead(feed ? 200 : 404, { 'Content-Type': 'application/json', 'Access-Control-Allow-Origin': '*', 'Cache-Control': 'no-store' });
    res.end(feed ? JSON.stringify({ events: FEED }) : '{}');
  });
  return new Promise((r) => server.listen(HUB_PORT, () => r({ stop: () => new Promise((d) => { server.close(d); server.closeAllConnections(); }) })));
}

// ---------------------------------------------------------------- driving the app

/** Load the Studio, optionally with saved posters, on ?event=<id> — or, with
 *  `row`, by a click on that event's row in the queue. */
async function open(browser, base, { id, row, saved = [] }) {
  const ctx = await browser.createBrowserContext();
  const { page, log } = await preparePage(ctx, { viewport: { width: 1600, height: 1000 } });
  await page.evaluateOnNewDocument(() => { window.prompt = (q, d) => d || 'Saved'; window.confirm = () => true; window.__alerts = []; window.alert = (m) => window.__alerts.push(m); });
  const url = base + '?hub=' + encodeURIComponent(HUB);
  if (saved.length) {
    await page.goto(url, { waitUntil: 'load' });
    await page.waitForFunction(() => window.RStore && document.querySelector('.rs-top'));
    await page.evaluate(async (l) => { for (const t of l) await window.RStore.tplPut(t); }, saved);
  }
  const s = { ctx, page, log, url };
  await start(s, { id, row });
  return s;
}
async function start(s, { id, row }) {
  await s.page.goto(row ? s.url : s.url + '&event=' + id, { waitUntil: 'load' });
  if (row) {
    await s.page.waitForFunction((t) => [...document.querySelectorAll('.rs-libitem')].some((n) => n.textContent.includes(t)), {}, row);
    await s.page.evaluate((t) => [...document.querySelectorAll('.rs-libitem')].find((n) => n.textContent.includes(t)).click(), row);
  }
  s.doc = await waitDoc(s.page, (d, want) => d.eventRef && d.eventRef.id === want, id);
}
/** The working doc as the autosave wrote it, once `test` holds. */
async function waitDoc(page, test, arg) {
  const h = await page.waitForFunction(async (src, a) => {
    const d = await window.RStore.docGet('working');
    const doc = d && (d.elements ? d : d.doc);
    return doc && (0, eval)('(' + src + ')')(doc, a) ? doc : false;
  }, { polling: 150, timeout: 15000 }, String(test), arg);
  return h.jsonValue();
}
const tags = (doc) => doc.elements.filter((e) => e.presents || /reality\s+hits\s+presents/i.test(e.text || ''));
const clone = (v) => JSON.parse(JSON.stringify(v));
/** A saved poster claiming the Karaoke series, from a doc. */
const saved = (doc, change) => { const d = clone(doc); change(d); return { id: 'tpl-test', name: 'Last week', savedAt: 1, eventId: 'karaoke-key', archived: false, doc: { elements: d.elements, overrides: d.overrides || {}, masterFormat: d.masterFormat, theme: d.theme, accent: d.accent, title: d.title, eventRef: d.eventRef } }; };

const FORMATS = ['Master', '4:5', '1:1', '9:16'];
/** In each format: the tag's box against the title's LETTERS and the chips. */
async function crowded(s) {
  const bad = [];
  for (const f of FORMATS) {
    const hit = await s.page.evaluate((f) => { const b = [...document.querySelectorAll('.rs-top button')].find((n) => n.textContent.trim().startsWith(f)); if (b) b.click(); return !!b; }, f);
    if (!hit) { bad.push(f + ': no such button'); continue; }
    await new Promise((r) => setTimeout(r, 350));
    const r = await s.page.evaluate((els) => {
      const at = (e) => document.querySelector(`.rs-canvas [data-elid="${e.id}"]`);
      const letters = (n) => { const out = []; const w = document.createTreeWalker(n, NodeFilter.SHOW_TEXT); while (w.nextNode()) { if (!w.currentNode.data.trim()) continue; const g = document.createRange(); g.selectNodeContents(w.currentNode); out.push(...g.getClientRects()); } return out; };
      const tag = els.find((e) => e.presents), T = at(tag) && at(tag).getBoundingClientRect();
      if (!T || !T.width) return ['tag not on the sheet'];
      const disc = at(tag).querySelector('svg[data-logo="reality-hits"]'), D = disc && disc.getBoundingClientRect();
      if (!D || D.width < 5) return ['no disc in the tag'];
      if (disc.querySelectorAll('path').length !== 7) return ['the disc is not in full colour on the tag’s paper'];
      const W = letters(at(tag));
      const out = [], sheet = document.querySelector('.rs-canvas').getBoundingClientRect();
      if (T.left < sheet.left || T.right > sheet.right || T.top < sheet.top || T.bottom > sheet.bottom) out.push('tag off the sheet');
      if (D.left < T.left || D.top < T.top || D.bottom > T.bottom) out.push('disc runs out of the tag');
      if (W.length !== 1) out.push('the tag’s words wrap');
      else if (D.right > W[0].left || W[0].right > T.right) out.push('disc and words don’t fit the tag');
      const off = (a, b) => a.right <= b.left + 1 || b.right <= a.left + 1 || a.bottom <= b.top + 1 || b.bottom <= a.top + 1;
      for (const e of els) {
        if (!['title', 'when', 'cost'].includes(e.type) || !at(e)) continue;
        // a line's rect is as tall as the font, not the capitals: judge its middle
        const rs = e.type === 'title' ? letters(at(e)).map((q) => ({ left: q.left, right: q.right, top: q.top + q.height * 0.2, bottom: q.bottom - q.height * 0.2 })) : [at(e).getBoundingClientRect()];
        if (rs.some((q) => !off(T, q))) out.push('on the ' + e.type);
        if (e.type === 'title' && rs.length && T.bottom > Math.min(...rs.map((q) => q.top)) + 1) out.push('not above the title');
      }
      return out;
    }, s.doc.elements);
    r.forEach((m) => bad.push(f + ': ' + m));
  }
  return bad;
}

// ---------------------------------------------------------------- the suite

export async function run({ browser, filter }) {
  const results = [];
  const hub = await startStubHub();
  const studio = await startStudioServer('studio');
  const cases = [];
  const kase = (name, fn) => { if (!filter || filter.test('queue: ' + name)) cases.push([name, fn]); };
  const go = (o) => open(browser, studio.url, o);
  let base = null;   // a Karaoke starter's doc, the raw material of the saved posters
  const claim = (t) => ({ ...t, eventId: base.eventRef.key });

  for (const [id, name, row] of [['karaoke-1', 'Karaoke', 'Karaoke!'], ['hitster', 'Hitster'], ['bingo', 'Bingo']]) {
    kase(`starter — ${name}`, async (bad) => {
      const s = await go({ id, row });
      const t = tags(s.doc);
      if (t.length !== 1 || t[0].text !== WORDS || t[0].type !== 'tagline') bad.push('tags: ' + JSON.stringify(t));
      else bad.push(...await crowded(s));
      return s;
    });
  }
  for (const [id, name] of [['oneoff', 'a one-off named after it'], ['film', 'a Film Forum date']]) {
    kase(`none — ${name}`, async (bad) => {
      const s = await go({ id });
      if (tags(s.doc).length || s.doc.eventRef.presents) bad.push('a tag was added');
      if (s.doc.elements.find((e) => e.type === 'when').y !== base.elements.find((e) => e.type === 'when').y + 45) bad.push('the chips moved');
      return s;
    });
  }
  kase('saved before the tag existed', async (bad) => {
    const old = claim(saved(base, (d) => { d.elements = d.elements.filter((e) => !e.presents); delete d.eventRef.presents; const h = d.elements.find((e) => e.type === 'title'); h.rot = -6; h.x += 13; d.overrides = { '1x1': { [h.id]: { y: 300 } } }; }));
    const s = await go({ id: 'karaoke-2', saved: [old] });
    if (tags(s.doc).length !== 1) bad.push('tags: ' + tags(s.doc).length);
    const bare = (d) => JSON.stringify(d.elements.filter((e) => !e.presents).map((e) => ({ ...e, id: 0, text: e.type === 'when' ? 0 : e.text })));
    if (bare(s.doc) !== bare(old.doc)) bad.push('something else on the poster changed');
    const title = s.doc.elements.find((e) => e.type === 'title');
    if (JSON.stringify(s.doc.overrides['1x1'][title.id]) !== '{"y":300}') bad.push('the title lost its own 1:1 place');
    return s;
  });
  kase('no duplicate — saved with the tag', async (bad) => {
    const s = await go({ id: 'karaoke-2', saved: [claim(saved(base, () => {}))] });
    if (tags(s.doc).length !== 1) bad.push('tags: ' + tags(s.doc).length);
    return s;
  });
  kase('no duplicate — the words typed by hand', async (bad) => {
    const s = await go({ id: 'karaoke-2', saved: [claim(saved(base, (d) => { const t = d.elements.find((e) => e.presents); delete t.presents; t.type = 'info'; t.text = 'REALITY HITS\npresents'; delete d.eventRef.presents; }))] });
    if (tags(s.doc).length !== 1) bad.push('tags: ' + tags(s.doc).length);
    return s;
  });
  kase('the disc — a tag saved before it', async (bad) => {
    const old = claim(saved(base, (d) => { const t = d.elements.find((e) => e.presents); delete t.logo; t.w = 405; t.y -= 3; d.theme = 'night'; }));
    const s = await go({ id: 'karaoke-2', saved: [old] });
    const t = tags(s.doc), was = tags(old.doc)[0];
    if (s.doc.theme !== 'night') bad.push('not the Night poster it was');
    if (t.length !== 1 || t[0].x !== was.x || t[0].y !== was.y) bad.push('the tag moved');
    bad.push(...await crowded(s));
    return s;
  });
  kase('the disc — off stays off', async (bad) => {
    const s = await go({ id: 'karaoke-1' });
    const at = await s.page.evaluate((id) => { const r = document.querySelector(`.rs-canvas [data-elid="${id}"]`).getBoundingClientRect(); return [r.left + r.width / 2, r.top + r.height / 2]; }, tags(s.doc)[0].id);
    await s.page.mouse.click(...at);
    // the inspector's Logo · On / Off
    await s.page.waitForFunction(() => { const b = [...document.querySelectorAll('button')].filter((n) => n.textContent.trim() === 'Off' && n.parentElement.parentElement.textContent.includes('Logo')); if (b.length) b[0].click(); return b.length > 0; });
    s.doc = await waitDoc(s.page, (d) => d.elements.some((e) => e.presents && e.logo === 'none'));
    await s.page.evaluate(async (t) => window.RStore.tplPut(t), claim(saved(s.doc, () => {})));
    await start(s, { id: 'karaoke-2' });
    if (tags(s.doc).length !== 1 || tags(s.doc)[0].logo !== 'none') bad.push('the disc came back');
    if (await s.page.evaluate(() => !!document.querySelector('.rs-canvas svg[data-logo]'))) bad.push('still drawn');
    return s;
  });
  kase('deleted stays deleted', async (bad) => {
    const s = await go({ id: 'karaoke-1' });
    const tag = tags(s.doc)[0];
    if (!tag) { bad.push('no tag to delete'); return s; }
    // by hand: click it on the sheet, press Delete, save, start next week's
    const at = await s.page.evaluate((id) => { const r = document.querySelector(`.rs-canvas [data-elid="${id}"]`).getBoundingClientRect(); return [r.left + r.width / 2, r.top + r.height / 2]; }, tag.id);
    await s.page.mouse.click(...at);
    await s.page.keyboard.press('Delete');
    await waitDoc(s.page, (d) => !d.elements.some((e) => e.presents));
    await s.page.evaluate(() => [...document.querySelectorAll('.rs-sech')].find((n) => n.textContent.startsWith('Templates')).click());
    await s.page.waitForFunction(() => { const b = [...document.querySelectorAll('button')].find((n) => n.textContent.includes('Save current poster as template')); if (b) b.click(); return !!b; });
    await s.page.waitForFunction(async () => (await window.RStore.tplGetAll()).length === 1, { polling: 150 });
    await start(s, { id: 'karaoke-2' });
    if (!s.doc.elements.length || s.doc.eventRef.id !== 'karaoke-2') bad.push('next week’s date did not load');
    if (tags(s.doc).length) bad.push('the tag came back');
    return s;
  });

  try {
    const first = await go({ id: 'karaoke-1' });
    base = first.doc;
    await first.ctx.close();
    // a few at a time: each case has a browser context (so a library) of its own
    const todo = cases.slice();
    await Promise.all([0, 1, 2].map(async () => {
      for (let c; (c = todo.shift());) {
        const [name, fn] = c, bad = [];
        let s = null;
        try { s = await fn(bad); } catch (e) { bad.push(String((e && e.stack) || e)); }
        if (s) {
          bad.push(...s.log.pageErrors, ...s.log.consoleErrors.filter((e) => !isIgnorableConsoleError(e) && !e.url.startsWith(HUB)).map((e) => e.text), ...await s.page.evaluate(() => window.__alerts));
          await s.ctx.close();
        }
        results.push({ name: 'queue: ' + name, status: bad.length ? 'fail' : 'pass', pass: !bad.length, note: bad.join('\n') });
      }
    }));
  } finally {
    await studio.stop();
    await hub.stop();
  }
  return results;
}

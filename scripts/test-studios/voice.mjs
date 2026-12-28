// VOICE — the bigger photo looks (29.12.26) through both Studios' own panels: that
// every option really reaches the print (one missing from Poster's OPT_KEYS or
// Print's risoOpts silently does nothing), Deal and what Keep holds, the number
// typed back in, undo, taking it off, and the calm zone under bare type.
//
// Runs in Chrome, and in Firefox or Zen: --only voice --firefox <exe>
// SHOTS=<dir> also saves a picture of each case.

import fs from 'node:fs';
import path from 'node:path';
import { ROOT, isIgnorableConsoleError, preparePage, sleep, startStudioServer } from './lib/common.mjs';

export const firefox = true;

const PHOTO = 'data:image/jpeg;base64,' + fs.readFileSync(path.join(ROOT, 'tests/fixtures/photo.jpg')).toString('base64');
const BASE = { treatment: 'news', ramp: 'infra' };
// [name, the options, what it must differ from]
const OPTIONS = [
  ['plain', {}],
  ['swing', { swing: 0.6 }, 'plain'],
  ['duet cut', { duet: 'cut' }, 'plain'],
  ['ramp2', { duet: 'cut', ramp2: 'taxi' }, 'duet cut'],
  ['duetAngle', { duet: 'cut', duetAngle: 20 }, 'duet cut'],
  ['duetAt', { duet: 'cut', duetAt: 0.25 }, 'duet cut'],
  ['duet mass', { duet: 'mass' }, 'plain'],
  ['gfx', { gfx: 'blocks' }, 'plain'],
  ['gfxSeed', { gfx: 'blocks', gfxSeed: 9 }, 'gfx'],
  ['gfxAct', { gfx: 'blocks', gfxAct: 'grey' }, 'gfx'],
  ['jump', { jump: 48 }, 'plain'],
  ['massFlat', { massFlat: 'light' }, 'plain'],
  ['massInk', { massFlat: 'light', massInk: 'blue' }, 'massFlat'],
  ['stepRepeat', { stepRepeat: 4 }, 'plain'],
  ['plateOff', { plateOff: 0.07 }, 'plain'],
  ['plateAngle', { plateOff: 0.07, plateAngle: 200 }, 'plateOff'],
];
const LOOK = ['ramp', 'ramp2', 'duet', 'duetAngle', 'duetAt', 'swing', 'gfx', 'gfxSeed', 'gfxAct', 'jump', 'massFlat', 'stepRepeat', 'plateOff', 'plateAngle'];

/** Everything that differs between the two Studios. */
const STUDIO = {
  poster: {
    id: 'studio', canvas: '.rs-canvas', panel: '.rs-inspector', chip: 'rs-chip',
    async seed(page, els) {
      await page.$eval('.rs-tname', (n) => { n.focus(); n.select(); }); await page.keyboard.type('Seed');   // an edit, so there is a saved poster to start from
      await page.$eval('.rs-tname', (n) => { let left = false; n.addEventListener('blur', () => { left = true; }, { once: true }); n.blur(); if (!left) n.dispatchEvent(new FocusEvent('focusout', { bubbles: true })); });
      for (let t = Date.now(); !await page.evaluate(async () => { const d = await window.RStore.docGet('working'); return !!d && (d.elements ? d : d.doc).title === 'Seed'; });) {
        if (Date.now() - t > 12000) throw new Error('the first save never came'); await sleep(150);
      }
      await page.evaluate(async (list) => {
        const d = await window.RStore.docGet('working'), x = d.elements ? d : d.doc;
        const of = (t) => x.elements.find((e) => e.type === t);
        x.elements = list.map((e) => ({ ...of(e.type), ...e })); x.overrides = {}; x.activeFormat = 'master'; x.theme = 'night';
        await window.RStore.docPut('working', x);
      }, els);
    },
    els: (page) => page.evaluate(async () => { const d = await window.RStore.docGet('working'); return (d.elements ? d : d.doc).elements; }),
    photo: (id, box, o) => ({ id, type: 'photo', rot: 0, bleed: false, src: PHOTO, imgScale: 1, imgX: 0, imgY: 0, imgRot: 0, contrast: 1, brightness: 0, ...box, ...BASE, ...o }),
    text: (box) => ({ id: 'tx', type: 'title', text: 'BIG NIGHT', rot: 0, fontSize: 144, surface: 'none', color: 'fg', textColor: null, ...box }),
    W: 1080, H: 1350, dark: true,
  },
  print: {
    id: 'print', canvas: '.ps-canvas', panel: '.ps-inspector', chip: 'ps-chip',
    seed: (page, els) => page.evaluate((list, src) => new Promise((res, rej) => {
      const rq = indexedDB.open('reality-print', 2); rq.onerror = () => rej(rq.error);
      rq.onupgradeneeded = () => { rq.result.createObjectStore('images', { keyPath: 'id' }); rq.result.createObjectStore('kv'); };
      rq.onsuccess = () => {
        const t = rq.result.transaction(['images', 'kv'], 'readwrite');
        t.objectStore('images').put({ id: 'pic', data: src, w: 260, h: 325 });
        t.objectStore('kv').put({ name: 'Seed', size: 'a4', orient: 'portrait', accent: 'pink', elements: list }, 'doc');
        t.oncomplete = () => { rq.result.close(); res(); };
      };
    }), els, PHOTO),
    els: (page) => page.evaluate(() => new Promise((res) => {
      const rq = indexedDB.open('reality-print', 2);
      rq.onsuccess = () => { const g = rq.result.transaction('kv').objectStore('kv').get('doc'); g.onsuccess = () => { rq.result.close(); res(g.result.elements); }; };
    })),
    photo: (id, box, o) => ({ id, type: 'image', rot: 0, imgId: 'pic', imgScale: 1, imgX: 0, imgY: 0, imgRot: 0, fit: 'cover', contrast: 1, brightness: 0, ...box, ...BASE, ...o }),
    text: (box) => ({ id: 'tx', type: 'headline', text: 'BIG NIGHT', fontSize: 60, fam: 'mont', weight: 800, align: 'left', surface: 'none', ink: 'auto', upper: true, rot: 0, ...box }),
    W: 595, H: 842, dark: false,
  },
};

/** A number for what a photo's canvas shows now (0 = nothing yet). */
const print = (page, S, id) => page.evaluate((c, i) => {
  const cv = document.querySelector(`${c} [data-elid="${i}"] canvas:not([aria-hidden])`); if (!cv || !cv.width) return 0;
  const d = cv.getContext('2d').getImageData(0, 0, cv.width, cv.height).data; let h = 2166136261, ink = 0;
  for (let k = 0; k < d.length; k += 4) { h = Math.imul(h ^ d[k] ^ (d[k + 1] << 8) ^ (d[k + 2] << 16), 16777619); ink |= d[k + 3]; }
  return ink ? h >>> 0 : 0;
}, S.canvas, id);
/** …once it has stopped being `was` and holds still. */
async function settled(page, S, id, was = 0, ms = 12000) {
  const t = Date.now(); let last = -1;
  while (Date.now() - t < ms) { const h = await print(page, S, id); if (h && h !== was && h === last) return h; last = h; await sleep(260); }
  throw new Error(`the photo never re-printed (${id})`);
}
/** How light a strip of the photo is, 0–255. */
const light = (page, S, y0, y1) => page.evaluate((c, a, b) => {
  const cv = document.querySelector(`${c} [data-elid="ph"] canvas:not([aria-hidden])`), y = Math.round(cv.height * a), n = Math.round(cv.height * (b - a));
  const d = cv.getContext('2d').getImageData(0, y, cv.width, n).data; let s = 0; for (let k = 0; k < d.length; k += 4) s += 0.21 * d[k] + 0.72 * d[k + 1] + 0.07 * d[k + 2];
  return s / (d.length / 4);
}, S.canvas, y0, y1);
const press = (page, S, label, sel = 'button') => page.evaluate((p, l, q) => {
  const b = [...document.querySelectorAll(`${p} ${q}`)].find((n) => n.textContent.trim() === l); if (!b) throw new Error('no button ' + l); b.click();
}, S.panel, label, sel);
const type = async (page, S, n) => {
  await page.evaluate((p) => { const i = [...document.querySelectorAll(`${p} label`)].find((x) => /Deal no/.test(x.textContent)).querySelector('input'); i.focus(); i.select(); }, S.panel);
  await page.keyboard.type(String(n)); await page.keyboard.press('Enter');
};
async function saved(page, S, test) {
  const t = Date.now(); let e;
  while (Date.now() - t < 8000) { e = (await S.els(page)).find((x) => x.id === 'ph'); if (e && test(e)) return e; await sleep(120); }
  throw new Error('never saved as expected: ' + JSON.stringify(LOOK.map((k) => e && e[k])));
}
const same = (bad, what, got, want) => { if (JSON.stringify(got) !== JSON.stringify(want)) bad.push(`${what}: ${JSON.stringify(got)}, wanted ${JSON.stringify(want)}`); };

export async function run({ browser, filter, gecko }) {
  const results = [], cases = [];
  for (const [who, S] of Object.entries(STUDIO)) {
    const kase = (name, els, fn) => { if (!filter || filter.test(`${who}: ${name}`)) cases.push({ name: `${who}: ${name}`, S, els, fn }); };
    const full = { x: 0, y: 0, w: S.W, h: S.H }, band = { x: S.W * 0.06, y: S.H * 0.3, w: S.W * 0.88, h: S.H * 0.2 };

    const cw = S.W / 4 - 8, ch = S.H / 4 - 8;
    kase('every option reaches the print', OPTIONS.map(([n, o], i) => S.photo('o' + i, { x: 4 + (i % 4) * S.W / 4, y: 4 + Math.floor(i / 4) * S.H / 4, w: cw, h: ch }, o)), async (page, bad) => {
      const got = {}; for (let i = 0; i < OPTIONS.length; i++) got[OPTIONS[i][0]] = await settled(page, S, 'o' + i);
      for (const [n, , than] of OPTIONS) if (than && got[n] === got[than]) bad.push(`${n} changes nothing`);
    });

    kase('Deal, Keep, a typed number, undo, off', [S.photo('ph', full, {})], async (page, bad) => {
      const plain = await settled(page, S, 'ph');
      await page.evaluate((c) => { const n = document.querySelector(`${c} [data-elid="ph"]`), r = n.getBoundingClientRect(); window.__at = [r.left + r.width / 2, r.top + r.height / 2]; }, S.canvas);
      await page.mouse.click(...await page.evaluate(() => window.__at));
      await page.waitForFunction((p) => [...document.querySelectorAll(p + ' button')].some((b) => b.textContent.trim() === 'Deal a look'), { timeout: 6000 }, S.panel);
      await press(page, S, 'Deal a look');
      const one = await settled(page, S, 'ph', plain), a = await saved(page, S, (e) => e.dealSeed > 0);
      await press(page, S, 'Colour', '.' + S.chip); await saved(page, S, (e) => (e.dealKeep || []).includes('colour'));
      await press(page, S, 'Deal a look');
      const b = await saved(page, S, (e) => e.dealSeed !== a.dealSeed);
      for (const k of ['ramp', 'ramp2', 'duet', 'duetAngle', 'duetAt']) same(bad, 'kept colour, ' + k, b[k], a[k]);
      if (LOOK.every((k) => b[k] === a[k])) bad.push('the second deal changed nothing');
      await press(page, S, 'Colour', '.' + S.chip); await saved(page, S, (e) => !(e.dealKeep || []).length);
      const two = await settled(page, S, 'ph', one);
      await sleep(1400);   // edits under 350 ms apart are one undo step, on purpose; a background tab in Firefox runs timers up to 1 s late
      await type(page, S, 118);
      const c = await saved(page, S, (e) => e.dealSeed === 118), want = await page.evaluate(() => window.RISO.deal(118));
      for (const k of ['treatment', ...LOOK]) same(bad, 'deal 118, ' + k, c[k], want[k]);
      const three = await settled(page, S, 'ph', two); await sleep(1400);
      await page.evaluate(() => document.activeElement && document.activeElement.blur());
      await page.keyboard.down('Control'); await page.keyboard.press('z'); await page.keyboard.up('Control');
      if (await settled(page, S, 'ph', three) !== two) bad.push('undo didn’t bring the last deal back');
      await type(page, S, 118); await settled(page, S, 'ph', two);
      await press(page, S, 'Take it all off');
      const d = await saved(page, S, (e) => !e.dealSeed);
      same(bad, 'taken off', [d.swing, d.gfx, d.duet, d.jump], [0, 'none', 'none', 0]);
    });

    kase('calm under bare type, and only then', [S.photo('ph', full, { swing: 0.5, gfx: 'columns', gfxSeed: 4 }), S.text(band)], async (page, bad) => {
      const was = await settled(page, S, 'ph'), on = await light(page, S, 0.32, 0.48), at = await page.evaluate((c) => { const r = document.querySelector(`${c} [data-elid="ph"]`).getBoundingClientRect(); return [r.left + r.width / 2, r.top + r.height * 0.8]; }, S.canvas);
      await page.mouse.click(...at);
      await page.waitForFunction((p) => /Calm under text/.test(document.querySelector(p).textContent), { timeout: 3000 }, S.panel).catch(async () => {
        await page.evaluate((p) => { const f = [...document.querySelectorAll(p + ' [data-fold="ph-press"] button')][0]; if (f) f.click(); }, S.panel);   // Poster: the Tune fold
        await page.waitForFunction((p) => /Calm under text/.test(document.querySelector(p).textContent), { timeout: 3000 }, S.panel);
      });
      await page.evaluate((p, chip) => { const row = [...document.querySelectorAll(`${p} .${chip}`)].filter((b) => b.textContent.trim() === 'Off' && /Calm under text/.test(b.parentElement.parentElement.textContent))[0]; row.click(); }, S.panel, S.chip);
      await settled(page, S, 'ph', was);
      const off = await light(page, S, 0.32, 0.48);
      if (S.dark ? on > off - 25 : on < off + 25) bad.push(`the zone is ${on.toFixed(0)} with it on and ${off.toFixed(0)} without`);
    });

    // the same plain photo under bare type and over it: with none of the moves on, type changes nothing
    kase('a plain photo takes no zone', [S.photo('ph', full, {}), S.text(band), S.photo('p2', full, {})], async (page, bad) => {
      if (await settled(page, S, 'ph') !== await settled(page, S, 'p2')) bad.push('type over a plain photo changed its print');
    });  }

  const servers = {};
  for (const S of new Set(cases.map((c) => c.S))) servers[S.id] = await startStudioServer(S.id);
  const shots = process.env.SHOTS; if (shots) fs.mkdirSync(shots, { recursive: true });
  try {
    const todo = cases.slice();
    // one at a time there: Zen loses a tab that opens while another closes
    await Promise.all(Array.from({ length: gecko ? 1 : 3 }, async () => {
      for (let c; (c = todo.shift());) {
        const bad = [], ctx = await browser.createBrowserContext(), errs = [];
        try {
          let page;
          if (gecko) { page = await ctx.newPage(); await page.setViewport({ width: 1600, height: 1000 }); page.on('pageerror', (e) => { if (!/Cross-Origin Request Blocked/.test(String(e))) errs.push(String(e)); }); /* the feed, blocked on a test port */ }
          else { const p = await preparePage(ctx, { viewport: { width: 1600, height: 1000 } }); page = p.page; c.log = p.log; }
          const url = servers[c.S.id].url;
          await page.goto(url, { waitUntil: 'load', timeout: 30000 }); await page.waitForSelector(c.S.canvas); await sleep(500);
          await c.S.seed(page, c.els);
          await page.reload({ waitUntil: 'load' }); await page.waitForSelector(c.S.canvas + ' [data-elid]');
          await c.fn(page, bad);
          if (shots) await page.screenshot({ path: path.join(shots, c.name.replace(/[^a-z0-9]+/gi, '-') + '.png') });
        } catch (e) { bad.push(String((e && e.stack) || e)); }
        if (c.log) bad.push(...c.log.pageErrors, ...c.log.consoleErrors.filter((e) => !isIgnorableConsoleError(e)).map((e) => e.text));
        bad.push(...errs);
        await ctx.close();
        results.push({ name: 'voice: ' + c.name, status: bad.length ? 'fail' : 'pass', pass: !bad.length, note: bad.join('\n') });
      }
    }));
  } finally { for (const s of Object.values(servers)) await s.stop(); }
  return results;
}

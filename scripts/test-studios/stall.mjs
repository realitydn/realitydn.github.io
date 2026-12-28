// STALL — Poster Studio when the browser's photo store stops answering. A second
// page takes a readwrite transaction on it and never lets go, which is what a
// stuck browser looks like from here: no error, no event, just no answer. Photos
// must still land, saves must still finish, and the user is told once.
//
// Runs in Chrome with the other suites, and in Firefox or Zen with
//   node scripts/test-studios/run.mjs --only stall --firefox "C:/Program Files/Zen Browser/zen.exe"

import { isIgnorableConsoleError, preparePage, sleep, startStudioServer } from './lib/common.mjs';

export const firefox = true;

const SOON = 5000;   // "within a few seconds"

/** Hold the photo store from `page` until release(). `done` is when it has the lock. */
const hold = (page) => page.evaluate(() => new Promise((res, rej) => {
  const rq = indexedDB.open('reality-blobs', 1);
  rq.onupgradeneeded = () => rq.result.createObjectStore('images', { keyPath: 'hash' });
  rq.onerror = () => rej(rq.error);
  rq.onsuccess = () => {
    const s = rq.result.transaction('images', 'readwrite').objectStore('images');
    window.__held = true;
    const again = () => { if (window.__held) s.get('-').onsuccess = again; else rq.result.close(); };
    s.get('-').onsuccess = () => { res(); again(); };
  };
}));
const release = (page) => page.evaluate(() => { window.__held = false; });

/** What is on disk, read directly (the Studio's own reader would tidy it up). */
const saved = (page) => page.evaluate(() => new Promise((res) => {
  const rq = indexedDB.open('reality-studio-v2');
  rq.onsuccess = () => {
    const t = rq.result.transaction(['meta', 'templates']), a = t.objectStore('meta').get('doc:working'), b = t.objectStore('templates').getAll();
    t.oncomplete = () => { rq.result.close(); res({ doc: a.result && a.result.v.doc, tpls: b.result }); };
  };
}));
const images = (page) => page.evaluate(() => new Promise((res) => {
  const rq = indexedDB.open('reality-blobs');
  rq.onsuccess = () => {
    const g = rq.result.transaction('images').objectStore('images').getAll();
    g.onsuccess = async () => {
      rq.result.close();
      res(await Promise.all(g.result.map(async (r) => {
        const h = new Uint8Array(await crypto.subtle.digest('SHA-256', await r.blob.arrayBuffer()));
        return { hash: r.hash, whole: [...h].map((x) => x.toString(16).padStart(2, '0')).join('') === r.hash };
      })));
    };
  };
}));
async function until(what, ms, fn) {
  const t = Date.now();
  for (;;) {
    const v = await fn();
    if (v) return { v, ms: Date.now() - t };
    if (Date.now() - t > ms) throw new Error(`not within ${ms / 1000}s: ${what}`);
    await sleep(100);
  }
}
/** The middle pixel of a photo's own canvas, as r,g,b. */
const colour = (page, id = 'ph0') => page.evaluate((i) => {
  const all = document.querySelectorAll(`.rs-canvas [data-elid="${i}"] canvas:not([aria-hidden])`), c = all[0];
  if (!c) return '';
  return [...c.getContext('2d').getImageData(c.width >> 1, c.height >> 1, 1, 1).data].slice(0, 3).join();
}, id);
const RED = '255,0,0', BLUE = '0,0,255';
const el = (d, id = 'ph0') => ((d && d.elements) || []).find((e) => e.id === id) || {};
const inline = (s) => /^data:image\/png/.test(s || ''), isRef = (s) => /^ref:sha256:/.test(s || '');
const toasts = (page) => page.evaluate(() => window.__toasts);
const STALLED = /saving or opening photos/;

/** An image file, handed to the page the way each route gets one. */
const give = (page, how, colour, nth = 0) => page.evaluate(async (way, col, n) => {
  const c = document.createElement('canvas'); c.width = c.height = 60;
  const g = c.getContext('2d'); g.fillStyle = col; g.fillRect(0, 0, 60, 60);
  const dt = new DataTransfer();
  dt.items.add(new File([await new Promise((r) => c.toBlob(r, 'image/png'))], 'p.png', { type: 'image/png' }));
  if (way === 'upload') {
    const i = document.querySelectorAll('.rs-inspector input[type=file]')[n];
    i.files = dt.files; i.dispatchEvent(new Event('change', { bubbles: true }));
  } else if (way === 'paste') {
    const e = new ClipboardEvent('paste', { clipboardData: dt, bubbles: true, cancelable: true });
    if (!e.clipboardData || !e.clipboardData.files.length) Object.defineProperty(e, 'clipboardData', { value: dt });
    document.body.dispatchEvent(e);
  } else {
    const b = document.querySelector('.rs-canvas [data-elid="ph0"]').getBoundingClientRect();
    const o = { dataTransfer: dt, bubbles: true, cancelable: true, clientX: b.left + b.width / 2, clientY: b.top + b.height / 2 };
    const e = new DragEvent('drop', o);
    if (!e.dataTransfer) Object.defineProperty(e, 'dataTransfer', { value: dt });
    document.querySelector('.rs-canvas').dispatchEvent(e);
  }
}, how, colour, nth);
const select = async (page) => {
  const at = await page.evaluate(() => { const r = document.querySelector('.rs-canvas [data-elid="ph0"]').getBoundingClientRect(); return [r.left + 9, r.top + 9]; });
  await page.mouse.click(...at);
  await until('the Image tab', 5000, () => page.evaluate(() => {
    const t = [...document.querySelectorAll('.rs-inspector button, .rs-inspector [role=tab]')].find((b) => /^image/i.test(b.textContent.trim()));
    if (t && !document.querySelector('.rs-inspector input[type=file]')) t.click();
    const mix = [...document.querySelectorAll('.rs-inspector *')].find((n) => !n.children.length && /^second exposure/i.test(n.textContent.trim()));
    if (mix && document.querySelectorAll('.rs-inspector input[type=file]').length === 1) mix.click();
    return document.querySelectorAll('.rs-inspector input[type=file]').length > 1;
  }));
};
/** The Studio's own clean-up, soon after it loads, stands down while another tab is open. */
const anotherTab = (page) => page.evaluate(() => { window.__tab = new BroadcastChannel('reality-poster-studio'); window.__tab.postMessage({ t: 'hello', id: 'test' }); });
const rename = async (page, name) => {
  await page.$eval('.rs-tname', (n) => { n.focus(); n.select(); }); await page.keyboard.type(name);
  await page.$eval('.rs-tname', (n) => {
    let left = false; n.addEventListener('blur', () => { left = true; }, { once: true });
    n.blur();
    if (!left) n.dispatchEvent(new FocusEvent('focusout', { bubbles: true }));   // Firefox says nothing when the window isn't in front
  });
};
const ready = (page) => page.waitForSelector('.rs-canvas [data-elid]', { timeout: 15000 });

export async function run({ browser, filter, gecko }) {
  const results = [], cases = [];
  const kase = (name, fn) => { if (!filter || filter.test('stall: ' + name)) cases.push([name, fn]); };

  for (const how of ['upload', 'paste', 'drop']) kase(how, async ({ page, other, bad, note }) => {
    await select(page);
    await hold(other);
    await give(page, how, 'red');
    note.push('on the poster after ' + (await until('the photo on the poster', SOON, async () => (await colour(page)) === RED)).ms + ' ms');
    await until('the poster saved with its photo', SOON, async () => inline(el((await saved(page)).doc).src));
    // the next saves don't each wait for the store again
    for (const n of ['One', 'Two']) {
      await rename(page, n);
      note.push('next save ' + (await until('a later save', 2400, async () => (await saved(page)).doc.title === n)).ms + ' ms');
    }
    await until('the message', 6000, async () => (await toasts(page)).some((t) => STALLED.test(t)));
    await give(page, how, 'blue');
    const second = await until('a second photo', 2000, async () => (await colour(page)) === BLUE);
    note.push('second photo ' + second.ms + ' ms');
    await sleep(1500);
    const said = (await toasts(page)).filter((t) => STALLED.test(t)).length;
    if (said !== 1) bad.push('told ' + said + ' times');
    // let go: photos go to the store again, whole
    await release(other);
    await sleep(6500);
    await give(page, how, 'lime');
    await until('a photo by reference once the store is back', SOON, async () => isRef(el((await saved(page)).doc).src));
    if ((await colour(page)) !== '0,255,0') bad.push('the last photo is not on the poster: ' + await colour(page));
    const im = await images(page);
    if (!im.length || im.some((r) => !r.whole)) bad.push('stored photos: ' + JSON.stringify(im));
  });
  kase('second exposure', async ({ page, other }) => {
    await select(page);
    await hold(other);
    await give(page, 'upload', 'red', 1);
    await until('the second image saved', SOON, async () => inline(el((await saved(page)).doc).src2));
  });
  kase('save as a template', async ({ page, other, bad }) => {
    await select(page);
    await hold(other);
    await give(page, 'upload', 'red');
    await page.evaluate(() => { window.prompt = () => 'Stalled'; });
    await until('the photo on the poster', SOON, async () => (await colour(page)) === RED);
    await page.keyboard.down('Control'); await page.keyboard.press('s'); await page.keyboard.up('Control');
    const { v } = await until('the template saved', SOON, async () => (await saved(page)).tpls.find((t) => t.name === 'Stalled'));
    if (!inline(el(v.doc).src)) bad.push('the template’s photo is ' + String(el(v.doc).src).slice(0, 40));
  });
  kase('reload with the photo kept on the poster', async ({ page, other, bad }) => {
    await select(page);
    await hold(other);
    await give(page, 'upload', 'red');
    await until('the poster saved with its photo', SOON, async () => inline(el((await saved(page)).doc).src));
    await rename(page, 'Mine');
    await until('the name saved', SOON, async () => (await saved(page)).doc.title === 'Mine');
    await page.reload({ waitUntil: 'domcontentloaded', timeout: 30000 });
    await ready(page);
    if (await page.$eval('.rs-tname', (n) => n.value) !== 'Mine') bad.push('came back as another poster');
    await until('the photo after a reload', SOON, async () => (await colour(page)) === RED);
  });
  kase('reload with the photo in the store', async ({ page, other, bad, note }) => {
    await select(page);
    const first = el((await saved(page)).doc).src;
    await give(page, 'upload', 'red');
    await until('the photo in the store', SOON, async () => { const s = el((await saved(page)).doc).src; return isRef(s) && s !== first; });
    const was = (await saved(page)).doc;
    await hold(other);
    await page.reload({ waitUntil: 'domcontentloaded', timeout: 30000 });
    await ready(page);
    note.push('says so after ' + (await until('the photo saying it didn’t load', SOON, async () => /didn’t load/.test(await page.$eval('.rs-canvas [data-elid="ph0"]', (n) => n.textContent)))).ms + ' ms');
    await until('the message', 6000, async () => (await toasts(page)).some((t) => STALLED.test(t)));
    // nothing goes out with the photo missing
    await page.keyboard.down('Control'); await page.keyboard.press('e'); await page.keyboard.up('Control');
    await until('the export refused', SOON, async () => (await page.evaluate(() => window.__alerts)).some((t) => /hasn’t loaded/.test(t)));
    await page.evaluate(() => { window.__alerts.length = 0; });
    if (await page.evaluate(() => window.__downloads)) bad.push('exported anyway');
    // nor to the cloud as a photo that isn't there
    const sent = await page.evaluate(async (d) => {
      const real = window.RCloud, up = [];
      window.RCloud = { checkPhotos: async (h) => ({ ok: true, missing: h }), putPhoto: async (h) => { up.push(h); return { ok: true }; } };
      try { return { ...(await window.RStore.docForCloud(d)), doc: null, up: up.length }; } finally { window.RCloud = real; }
    }, was);
    if (sent.mode !== 'held') bad.push('cloud copy: ' + JSON.stringify(sent));
    await release(other);
    note.push('back ' + (await until('the photo once the store is back', 9000, async () => (await colour(page)) === RED)).ms + ' ms after letting go');
    if (/didn’t load/.test(await page.$eval('.rs-canvas [data-elid="ph0"]', (n) => n.textContent))) bad.push('still says it didn’t load');
    if (el((await saved(page)).doc).src !== el(was).src) bad.push('the saved photo changed');
  });

  kase('the store never opens', async ({ page }) => {
    await page.evaluateOnNewDocument(() => {
      const open = IDBFactory.prototype.open;
      IDBFactory.prototype.open = function (name, v) { return name === 'reality-blobs' && !window.__opens ? {} : open.call(this, name, v); };
    });
    await page.reload({ waitUntil: 'domcontentloaded', timeout: 30000 });
    await ready(page);
    await select(page);
    await give(page, 'upload', 'red');
    await until('the photo on the poster', SOON, async () => (await colour(page)) === RED);
    await until('the poster saved with its photo', SOON, async () => inline(el((await saved(page)).doc).src));
    await page.evaluate(() => { window.__opens = true; });
    await sleep(6500);
    await give(page, 'upload', 'blue');
    await until('a photo by reference once it opens', SOON, async () => isRef(el((await saved(page)).doc).src) && (await colour(page)) === BLUE);
  });
  // a question box stops the page's scripts; the clean-up must not be holding the store when it does
  kase('a question box open during the clean-up', async ({ page, other, bad, note }) => {
    await anotherTab(other);
    await page.evaluate(async () => {   // in short turns, or filling the store would itself look like a stall
      const db = await new Promise((res) => { const rq = indexedDB.open('reality-blobs'); rq.onsuccess = () => res(rq.result); });
      for (let n = 0; n < 2400; n += 100) await new Promise((res) => {
        const t = db.transaction('images', 'readwrite'), s = t.objectStore('images');
        for (let i = n; i < n + 100; i++) s.put({ hash: 'x' + i, blob: new Blob([String(i)]), owners: ['poster'], at: 1 });
        t.oncomplete = res;
      });
      db.close();
    });
    page.removeAllListeners('dialog');
    let box; const open = new Promise((res) => page.once('dialog', (d) => { box = d; res(); }));
    page.evaluate((keep) => {
      window.RStore.photos.gc(keep, { minAgeMs: 1000 }).then((r) => { window.__swept = r.kept; }, (e) => { window.__swept = String(e); });
      setTimeout(() => window.__ask('Load it?'), 25);
    }, Array.from({ length: 2400 }, (_, i) => 'x' + i)).catch(() => {});
    await Promise.race([open, sleep(5000).then(() => { throw new Error('no question box'); })]);
    const ms = await other.evaluate(() => new Promise((res) => {
      const t0 = performance.now(), rq = indexedDB.open('reality-blobs');
      rq.onsuccess = () => { rq.result.transaction('images', 'readwrite').objectStore('images').count().onsuccess = () => res(Math.round(performance.now() - t0)); };
      setTimeout(() => res(null), 3000);
    }));
    await box.dismiss();
    if (ms == null) throw new Error('the clean-up kept the store while the box was open');
    const { v } = await until('the clean-up to finish', SOON, () => page.evaluate(() => window.__swept));
    if (!(v >= 2400)) bad.push('the clean-up kept ' + v + ' of 2400');
    note.push('another tab got in after ' + ms + ' ms');
  });
  kase('the clean-up lets go of old photos only', async ({ page, other, bad }) => {
    await anotherTab(other);
    const got = await page.evaluate(async () => {
      const db = await new Promise((res) => { const rq = indexedDB.open('reality-blobs'); rq.onsuccess = () => res(rq.result); });
      const t = db.transaction('images', 'readwrite'), s = t.objectStore('images'), b = new Blob(['x']), now = Date.now();
      s.clear();
      for (let i = 0; i < 130; i++) s.put({ hash: 'old' + i, blob: b, owners: ['poster'], at: 1 });
      s.put({ hash: 'kept', blob: b, owners: ['poster'], at: 1 });
      s.put({ hash: 'new', blob: b, owners: ['poster'], at: now });
      s.put({ hash: 'shared', blob: b, owners: ['poster', 'print'], at: 1 });
      s.put({ hash: 'theirs', blob: b, owners: ['print'], at: 1 });
      await new Promise((res) => { t.oncomplete = res; });
      const r = await window.RStore.photos.gc(['kept'], { minAgeMs: 60000 });
      const all = await new Promise((res) => { db.transaction('images').objectStore('images').getAll().onsuccess = (e) => res(e.target.result); });
      db.close();
      return JSON.stringify([r, all.map((x) => x.hash + ':' + x.owners)]);
    });
    if (got !== '[{"deleted":130,"released":1,"kept":2},["kept:poster","new:poster","shared:print","theirs:print"]]') bad.push(got);
  });

  const studio = await startStudioServer('studio');
  try {
    const todo = cases.slice();
    await Promise.all((gecko ? [0] : [0, 1, 2]).map(async () => {   // Firefox slows a page that is not in front
      for (let c; (c = todo.shift());) {
        const [name, fn] = c, bad = [], note = [], ctx = await browser.createBrowserContext();
        let page;
        try {
          let log = { pageErrors: [], consoleErrors: [] };
          if (gecko) {
            for (let n = 0; !page; n++) try { page = await ctx.newPage(); } catch (e) { if (n > 4) throw e; await sleep(500); }   // it can answer before it is ready
            await page.setViewport({ width: 1600, height: 1000 });
            page.on('pageerror', (e) => log.pageErrors.push(String(e)));
            await page.evaluateOnNewDocument(() => {   // offline, like preparePage
              const f = window.fetch;
              window.fetch = (u, o) => /^(https?:\/\/localhost|data:|blob:|\/|\.)/.test(String((u && u.url) || u)) ? f(u, o) : Promise.reject(new TypeError('offline'));
            });
          } else ({ page, log } = await preparePage(ctx, { viewport: { width: 1600, height: 1000 } }));
          await page.evaluateOnNewDocument(() => {
            window.__alerts = []; window.alert = (m) => window.__alerts.push(m); window.__ask = window.confirm.bind(window); window.confirm = () => true;
            window.__toasts = []; window.__downloads = 0;
            HTMLAnchorElement.prototype.click = function () { if (this.download) window.__downloads++; };
            let was = null;
            new MutationObserver(() => {
              const t = document.querySelector('.rs-toast'), s = t && t.textContent;
              if (s && s !== was) window.__toasts.push(s);
              was = s;
            }).observe(document, { childList: true, subtree: true, characterData: true });
          });
          page.setDefaultTimeout(9000);
          await page.goto(studio.url, { waitUntil: 'domcontentloaded', timeout: 30000 });
          await ready(page);
          await rename(page, 'Seed');
          await until('the first save', 15000, async () => ((await saved(page)).doc || {}).title === 'Seed');
          await page.evaluate(async () => {   // one photo with a second exposure, printed plain
            const x = (await window.RStore.docGet('working')).doc, src = x.elements.find((e) => e.type === 'photo');
            const c = document.createElement('canvas'); c.width = c.height = 30; const a = c.toDataURL('image/png');
            x.elements = [{ ...src, id: 'ph0', x: 60, y: 100, w: 500, h: 500, rot: 0, treatment: 'none', src: a, src2: a, mix2: 0 }];
            x.overrides = {}; x.activeFormat = 'master'; x.title = '';
            await window.RStore.docPut('working', x);
          });
          await page.reload({ waitUntil: 'domcontentloaded', timeout: 30000 });
          await ready(page);
          const other = await ctx.newPage();
          await other.goto(studio.url + 'index.html?other', { waitUntil: 'domcontentloaded' }).catch(() => {});
          await other.goto(studio.url + 'nothing-here').catch(() => {});   // same origin, no Studio in it
          await page.bringToFront();
          await fn({ page, other, bad, note });
          bad.push(...log.pageErrors, ...log.consoleErrors.filter((e) => !isIgnorableConsoleError(e)).map((e) => e.text), ...await page.evaluate(() => window.__alerts));
        } catch (e) {
          bad.push(String((e && e.stack) || e));
          if (page) bad.push(await page.evaluate(() => 'on screen: ' + document.querySelector('.rs-tname').value + ' · ' + window.__toasts.join(' · ')).catch(String));
        }
        await ctx.close();
        results.push({ name: 'stall: ' + name, status: bad.length ? 'fail' : 'pass', pass: !bad.length, note: note.concat(bad).join('\n') });
      }
    }));
  } finally { await studio.stop(); }
  return results;
}

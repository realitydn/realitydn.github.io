// PASTE — Poster Studio, Ctrl-V with an image: where it goes, wherever the cursor
// is, and that a text paste is still the field's own. The paste event is made here
// (a real clipboard would be the machine's own), so "left to the field" reads as
// "nobody called preventDefault".

import { isIgnorableConsoleError, preparePage, startStudioServer } from './lib/common.mjs';

/** Paste into whatever has focus. Returns true when the Studio took it. */
const paste = (page, { image, text, file }) => page.evaluate(async (o) => {
  const dt = new DataTransfer();
  if (o.text) dt.setData('text/plain', o.text);
  if (o.image) {
    const c = document.createElement('canvas'); c.width = 40; c.height = 40;
    const g = c.getContext('2d'); g.fillStyle = o.image; g.fillRect(0, 0, 40, 40);
    dt.items.add(new File([await new Promise((r) => c.toBlob(r, 'image/png'))], 'image.png', { type: 'image/png' }));
  }
  if (o.file) dt.items.add(new File(['x'], o.file, { type: 'application/pdf' }));
  const e = new ClipboardEvent('paste', { clipboardData: dt, bubbles: true, cancelable: true });
  (document.activeElement || document.body).dispatchEvent(e);
  return e.defaultPrevented;
}, { image, text, file });

/** The saved poster, once `test` holds. */
async function doc(page, test, arg) {
  const h = await page.waitForFunction(async (src, a) => {
    const d = await window.RStore.docGet('working'), x = d && (d.elements ? d : d.doc);
    return x && (0, eval)('(' + src + ')')(x, a) ? x : false;
  }, { polling: 120, timeout: 8000 }, String(test), arg);
  return h.jsonValue();
}
const photos = (d) => d.elements.filter((e) => e.type === 'photo');
const hold = (ms) => new Promise((r) => setTimeout(r, ms));
const toast = async (page) => { await page.waitForSelector('.rs-toast', { timeout: 4000 }); return page.$eval('.rs-toast', (n) => n.textContent); };
const nudge = (page) => page.evaluate(() => { document.activeElement && document.activeElement.blur(); });
const place = (page, id) => page.evaluate((i) => { const r = document.querySelector(`.rs-canvas [data-elid="${i}"]`).getBoundingClientRect(); return [r.left + 8, r.top + 8]; }, id);
/** A working doc of our own: `n` photos (each with a made-up image) and a title. */
async function seed(page, n, extra = []) {
  await page.evaluate(async (count, more) => {
    const d = await window.RStore.docGet('working'), x = d.elements ? d : d.doc, src = x.elements.find((e) => e.type === 'photo');
    const pic = 'data:image/svg+xml;utf8,' + encodeURIComponent('<svg xmlns="http://www.w3.org/2000/svg" width="9" height="9"/>');
    const title = x.elements.find((e) => e.type === 'title');
    x.elements = Array.from({ length: count }, (_, i) => ({ ...src, id: 'ph' + i, x: 60 + i * 420, y: 100, w: 360, h: 360, rot: 0, treatment: 'none', src: pic + '#' + i }))
      .concat([{ ...title, y: 900 }], more);
    x.overrides = {}; x.activeFormat = 'master';
    await window.RStore.docPut('working', x);
  }, n, extra);
  await page.reload({ waitUntil: 'load' });
  await page.waitForSelector('.rs-canvas [data-elid]');
  return doc(page, () => true);
}

export async function run({ browser, filter }) {
  const results = [], cases = [];
  const kase = (name, n, fn, extra) => { if (!filter || filter.test('paste: ' + name)) cases.push([name, n, fn, extra]); };
  const took = (bad, got, want) => { if (got !== want) bad.push(want ? 'the paste was ignored' : 'the paste was taken from the field'); };
  const changed = (d, was) => d.elements.find((e) => e.id === 'ph0').src !== was;

  kase('cursor in Poster name → the only photo, and undo brings it back', 1, async (page, d0, bad) => {
    const was = photos(d0)[0].src;
    await page.click('.rs-tname', { clickCount: 3 });
    await page.keyboard.type('Bingo night');
    took(bad, await paste(page, { image: 'red' }), true);
    await doc(page, changed, was);
    await hold(500);
    await page.keyboard.down('Control'); await page.keyboard.press('z'); await page.keyboard.up('Control');
    const back = await doc(page, (d, w) => d.elements.find((e) => e.id === 'ph0').src === w, was);
    if (back.title !== 'Bingo night') bad.push('undo took the poster name too: ' + back.title);
  });
  kase('text, or text with an image, stays the field’s', 1, async (page, d0, bad) => {
    await page.click('.rs-tname');
    took(bad, await paste(page, { text: 'Pub Quiz' }), false);
    took(bad, await paste(page, { text: 'Pub Quiz', image: 'red' }), false);
    await hold(900);
    if (photos(await doc(page, () => true))[0].src !== photos(d0)[0].src) bad.push('the photo changed');
  });
  kase('no photo → a new one', 0, async (page, d0, bad) => {
    took(bad, await paste(page, { image: 'red' }), true);
    const d = await doc(page, (x) => x.elements.some((e) => e.type === 'photo'));
    if (photos(d).length !== 1 || !photos(d)[0].src) bad.push('photos: ' + photos(d).length);
    await hold(500);
    await page.keyboard.down('Control'); await page.keyboard.press('z'); await page.keyboard.up('Control');
    await doc(page, (x) => !x.elements.some((e) => e.type === 'photo'));
  });
  kase('several photos → asks, then replaces the clicked one', 2, async (page, d0, bad) => {
    took(bad, await paste(page, { image: 'red' }), true);
    if (!/Click the one to replace/.test(await toast(page))) bad.push('no question');
    await page.mouse.click(...await place(page, 'ph1'));
    await hold(200);
    await paste(page, { image: 'red' });
    const d = await doc(page, (x, w) => x.elements.find((e) => e.id === 'ph1').src !== w, photos(d0)[1].src);
    if (photos(d)[0].src !== photos(d0)[0].src) bad.push('the other photo changed');
  });
  kase('a selected logo takes it, not the photo', 1, async (page, d0, bad) => {
    await page.mouse.click(...await place(page, 'lg'));
    await hold(200);
    took(bad, await paste(page, { image: 'red' }), true);
    const d = await doc(page, (x) => !!x.elements.find((e) => e.id === 'lg').src);
    if (photos(d)[0].src !== photos(d0)[0].src) bad.push('the photo changed');
  }, [{ id: 'lg', type: 'logo', x: 600, y: 500, w: 300, h: 200, rot: 0, anchor: 'safe' }]);
  kase('not during an export, not with a dialog open, not a PDF', 1, async (page, d0, bad) => {
    took(bad, await paste(page, { file: 'menu.pdf' }), true);
    if (!/isn’t an image/.test(await toast(page))) bad.push('a PDF said nothing');
    await page.keyboard.down('Control'); await page.keyboard.press('k'); await page.keyboard.up('Control');
    await page.waitForSelector('.rs-palwrap');
    took(bad, await paste(page, { image: 'red' }), false);
    await page.keyboard.press('Escape');
    await page.waitForFunction(() => !document.querySelector('.rs-palwrap'));
    await nudge(page);
    await page.evaluate(() => { HTMLAnchorElement.prototype.click = () => {}; });   // no download
    await page.keyboard.down('Control'); await page.keyboard.press('e'); await page.keyboard.up('Control');
    await page.waitForFunction(() => /Render/.test(document.querySelector('.rs-top').textContent));
    took(bad, await paste(page, { image: 'red' }), true);
    if (!/Wait for the export/.test(await toast(page))) bad.push('an export said nothing');
    await page.waitForFunction(() => !/Render|Zip/.test(document.querySelector('.rs-top').textContent), { timeout: 45000 });
    await hold(900);
    if (photos(await doc(page, () => true))[0].src !== photos(d0)[0].src) bad.push('the photo changed');
  });

  const studio = await startStudioServer('studio');
  try {
    const todo = cases.slice();
    await Promise.all([0, 1, 2].map(async () => {
      for (let c; (c = todo.shift());) {
        const [name, n, fn, extra] = c, bad = [], ctx = await browser.createBrowserContext();
        try {
          const { page, log } = await preparePage(ctx, { viewport: { width: 1600, height: 1000 } });
          await page.evaluateOnNewDocument(() => { window.__alerts = []; window.alert = (m) => window.__alerts.push(m); });
          await page.goto(studio.url, { waitUntil: 'load' });
          await page.waitForSelector('.rs-canvas [data-elid]');
          // the autosave writes on an edit: make one, so there is a doc to seed from
          await page.click('.rs-tname', { clickCount: 3 }); await page.keyboard.type('Seed'); await nudge(page);
          await doc(page, (d) => d.title === 'Seed');
          await fn(page, await seed(page, n, extra), bad);
          bad.push(...log.pageErrors, ...log.consoleErrors.filter((e) => !isIgnorableConsoleError(e)).map((e) => e.text), ...await page.evaluate(() => window.__alerts));
        } catch (e) { bad.push(String((e && e.stack) || e)); }
        await ctx.close();
        results.push({ name: 'paste: ' + name, status: bad.length ? 'fail' : 'pass', pass: !bad.length, note: bad.join('\n') });
      }
    }));
  } finally { await studio.stop(); }
  return results;
}

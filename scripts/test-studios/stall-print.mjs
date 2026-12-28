// STALL-PRINT — Print Studio when the browser's storage stops answering: at start,
// while a photo goes in, while the sheet saves, and when it comes back. A second
// page takes a readwrite transaction and never lets go. Photos must land, nothing
// may wait for ever, and neither the stored sheet nor the work done meanwhile may
// be lost, whichever way round it is let go. Plus the ordinary run.
//
// Runs in Chrome, and in Firefox or Zen: --only stall-print --firefox <exe>

import { isIgnorableConsoleError, preparePage, sleep, startStudioServer } from './lib/common.mjs';

export const firefox = true;

const SOON = 3000;   // a photo is on the sheet by then, whatever the store does
const LATER = 9000;  // the store is asked again every few seconds

/** Hold object stores of Print's database from `page` until release(). */
const hold = (page, ...stores) => page.evaluate((names) => new Promise((res, rej) => {
  const rq = indexedDB.open('reality-print', 2);
  rq.onerror = () => rej(rq.error);
  rq.onsuccess = () => {
    const s = rq.result.transaction(names, 'readwrite').objectStore(names[0]);
    window.__held = true;
    const again = () => { if (window.__held) s.get('-').onsuccess = again; else rq.result.close(); };
    s.get('-').onsuccess = () => { res(); again(); };
  };
}), stores);
const release = (page) => page.evaluate(() => { window.__held = false; });

/** Write / read the database directly. */
const seed = (page, d) => page.evaluate((x) => new Promise((res) => {
  const rq = indexedDB.open('reality-print', 2);
  rq.onupgradeneeded = () => { rq.result.createObjectStore('images', { keyPath: 'id' }); rq.result.createObjectStore('kv'); };
  rq.onsuccess = () => {
    const t = rq.result.transaction(['images', 'kv'], 'readwrite');
    if (x.doc) t.objectStore('kv').put(x.doc, 'doc');
    if (x.tpls) t.objectStore('kv').put(x.tpls, 'templates');
    (x.images || []).forEach((i) => t.objectStore('images').put(i));
    t.oncomplete = () => { rq.result.close(); res(); };
  };
}), d);
const saved = (page) => page.evaluate(() => new Promise((res) => {
  const rq = indexedDB.open('reality-print', 2);
  rq.onsuccess = () => {
    const t = rq.result.transaction(['images', 'kv']), a = t.objectStore('kv').get('doc'), b = t.objectStore('kv').get('templates'), c = t.objectStore('images').getAllKeys();
    t.oncomplete = () => { rq.result.close(); res({ doc: a.result, tpls: b.result || [], images: c.result }); };
  };
}));
const journals = (page) => page.evaluate(() => Object.keys(localStorage).filter((k) => k.startsWith('reality-print-held')).map((k) => JSON.parse(localStorage[k])));

async function until(what, ms, fn) {
  const t = Date.now();
  for (;;) {
    const v = await fn();
    if (v) return { v, ms: Date.now() - t };
    if (Date.now() - t > ms) throw new Error(`not within ${ms / 1000}s: ${what}`);
    await sleep(80);
  }
}
const png = (page, col) => page.evaluate((c) => { const n = document.createElement('canvas'); n.width = n.height = 60; const g = n.getContext('2d'); g.fillStyle = c; g.fillRect(0, 0, 60, 60); return n.toDataURL('image/png'); }, col);
/** Middle pixel of each photo on the sheet. */
const colours = (page) => page.evaluate(() => [...document.querySelectorAll('.ps-canvas [data-elid] canvas')].map((c) => [...c.getContext('2d').getImageData(c.width >> 1, c.height >> 1, 1, 1).data].slice(0, 3).join()));
const RED = '255,0,0', BLUE = '0,0,255', LIME = '0,255,0';
const shows = (page, col) => until('the photo on the sheet', SOON, async () => (await colours(page)).includes(col));
const sheet = (page) => page.$eval('.ps-canvas', (n) => n.textContent);
const status = (page) => page.$eval('.ps-status', (n) => n.textContent);
const notice = (page) => page.evaluate(() => [...document.querySelectorAll('.ps-toast span')].map((n) => n.textContent).join(' | '));
const told = (page) => page.evaluate(() => window.__toasts.filter((t) => /stopped saving|hasn’t opened/.test(t)).length);
const NOT_OPENED = /hasn’t opened your saved sheet/, NOT_SAVING = /stopped saving normally/;
const ready = (page) => page.waitForSelector('.ps-canvas', { timeout: 15000 });
const open = async (page, url) => { await page.goto(url, { waitUntil: 'domcontentloaded', timeout: 30000 }); await ready(page); };
const reload = async (page) => { await page.reload({ waitUntil: 'domcontentloaded', timeout: 30000 }); await ready(page); };

const pickPhoto = async (page, id = 'ph') => {
  const at = await page.evaluate((i) => { const r = document.querySelector(`.ps-canvas [data-elid="${i}"] canvas`).getBoundingClientRect(); return [r.left + r.width / 2, r.top + r.height * 0.8]; }, id);
  await page.mouse.click(...at);
  await page.waitForSelector('.ps-inspector input[type=file]');
};
/** An image, by each route. `into`: where the cursor is for a paste. */
const give = (page, how, colour, text) => page.evaluate((way, col, txt) => {   // nothing awaited in here: Chrome can drop the reply if it is
  const c = document.createElement('canvas'); c.width = c.height = 60;
  const g = c.getContext('2d'); g.fillStyle = col; g.fillRect(0, 0, 60, 60);
  const dt = new DataTransfer();
  if (txt) dt.setData('text/plain', txt);
  dt.items.add(new File([Uint8Array.from(atob(c.toDataURL('image/png').split(',')[1]), (x) => x.charCodeAt(0))], 'p.png', { type: 'image/png' }));
  if (way === 'upload') {
    const i = document.querySelector('.ps-inspector input[type=file]');
    i.files = dt.files; i.dispatchEvent(new Event('change', { bubbles: true })); return true;
  }
  if (way === 'paste') {
    const e = new ClipboardEvent('paste', { clipboardData: dt, bubbles: true, cancelable: true });
    if (!e.clipboardData || !e.clipboardData.files.length) Object.defineProperty(e, 'clipboardData', { value: dt });
    (document.activeElement || document.body).dispatchEvent(e); return e.defaultPrevented;
  }
  const b = document.querySelector('.ps-canvas').getBoundingClientRect();
  const e = new DragEvent('drop', { dataTransfer: dt, bubbles: true, cancelable: true, clientX: b.left + b.width / 2, clientY: b.top + b.height * 0.85 });
  if (!e.dataTransfer) Object.defineProperty(e, 'dataTransfer', { value: dt });
  document.querySelector('.ps-canvas').dispatchEvent(e); return e.defaultPrevented;
}, how, colour, text);
/** An edit anybody can see on disk: the file name. */
const rename = async (page, name) => {
  await page.$eval('.ps-tname', (n) => { n.focus(); n.select(); }); await page.keyboard.type(name);
  await page.$eval('.ps-tname', (n) => { let left = false; n.addEventListener('blur', () => { left = true; }, { once: true }); n.blur(); if (!left) n.dispatchEvent(new FocusEvent('focusout', { bubbles: true })); });
};
const title = (page) => page.$eval('.ps-tname', (n) => n.value);
const click = (page, re, sel = 'button') => page.evaluate((s, q) => { const b = [...document.querySelectorAll(q)].find((n) => new RegExp(s).test(n.textContent)); if (!b) throw new Error('no button ' + s); b.click(); }, re, sel);
const saveTpl = async (page, name) => { await showMine(page); await page.evaluate((n) => { window.prompt = () => n; }, name); await click(page, 'Save current sheet'); };
const showMine = (page) => page.evaluate(() => { const s = [...document.querySelectorAll('.ps-sec')].find((n) => /My templates/.test(n.textContent)); if (!s.classList.contains('open')) s.click(); });

const TEXT = (t) => ({ id: 'tx', type: 'headline', x: 30, y: 40, w: 360, h: 60, text: t, fontSize: 40, fam: 'mont', weight: 800, align: 'center', surface: 'none', upper: true });
const PHOTO = (imgId) => ({ id: 'ph', type: 'image', x: 60, y: 160, w: 300, h: 300, imgId, treatment: 'none', imgScale: 1, imgX: 0, imgY: 0, imgRot: 0, fit: 'cover' });
const SHEET = { size: 'a5', orient: 'portrait', accent: 'blue', title: 'Saved one', withBleed: true, showGrid: false, showBleed: true, snap: true, marginMm: 9, grid: { cols: 0, rows: 0, gutter: 12 }, elements: [TEXT('Saved words'), PHOTO(null)] };
const TPL = (id, name) => ({ id, name, savedAt: 1, doc: { size: 'a5', orient: 'portrait', accent: 'pink', elements: [TEXT(name)] } });

export async function run({ browser, filter, gecko }) {
  const results = [], cases = [];
  const kase = (name, fn) => { if (!filter || filter.test('print: ' + name)) cases.push([name, fn]); };
  const base = { doc: SHEET, tpls: [TPL('t1', 'Mine one'), TPL('t2', 'Mine two')] };
  const mineAll = (s, bad, ...more) => { const got = s.tpls.map((t) => t.name); for (const n of ['Mine one', 'Mine two', ...more]) if (!got.some((g) => g.startsWith(n))) bad.push(`template lost: ${n} (have ${got.join(', ')})`); };

  for (const how of ['upload', 'paste', 'drop']) {
    kase(how + ', nothing wrong', async ({ page, other, url, bad, note }) => {
      await seed(other, base); await open(page, url); await pickPhoto(page);
      await give(page, how, 'red');
      note.push('on the sheet after ' + (await shows(page, RED)).ms + ' ms');
      const { v } = await until('the photo and the sheet saved', SOON, async () => { const s = await saved(other); return s.images.length === 1 && s.doc.elements.some((e) => e.imgId === s.images[0]) && s; });
      mineAll(v, bad);
      if (how !== 'drop' && v.doc.elements.length !== 2) bad.push('the frame did not take it');
      await sleep(900);
      if (await notice(page) || !/✓ Saved/.test(await status(page))) bad.push('said: ' + await notice(page) + ' · ' + await status(page));
      if ((await journals(page)).length) bad.push('left a journal behind');
      await reload(page); await shows(page, RED);
      if (await title(page) !== 'Saved one') bad.push('another sheet came back');
    });
    kase(how + ' with the photo store stuck', async ({ page, other, url, bad, note }) => {
      await seed(other, base); await open(page, url); await pickPhoto(page);
      await hold(other, 'images');
      await give(page, how, 'red');
      note.push('on the sheet after ' + (await shows(page, RED)).ms + ' ms');
      await until('flagged as not saved', SOON, async () => /1 photo not saved yet/.test(await status(page)));
      await until('told', 6000, async () => NOT_SAVING.test(await notice(page)));
      if (!await page.evaluate(() => { const e = new Event('beforeunload', { cancelable: true }); window.dispatchEvent(e); return e.defaultPrevented; })) bad.push('closing the tab asks nothing');
      await rename(page, 'Carried on');
      // Firefox lets one write into a database at a time, so there the sheet is stuck as well and goes to the backup
      note.push('the sheet still saves: ' + (await until('the sheet saved', gecko ? 2000 : 1500, async () => (gecko ? ((await journals(page))[0] || {}).doc || {} : await savedDoc(other)).title === 'Carried on')).ms + ' ms');
      await give(page, how, 'blue');
      note.push('a second photo after ' + (await shows(page, BLUE)).ms + ' ms');
      if (await told(page) !== 1) bad.push('told ' + await told(page) + ' times');
      await release(other);
      note.push('stored ' + (await until('the photo stored by itself', LATER, async () => { const s = await saved(other); return s.doc.elements.filter((e) => e.imgId).every((e) => s.images.includes(e.imgId)); })).ms + ' ms after letting go');
      await until('the flag and the notice gone', SOON, async () => !/not saved/.test(await status(page)) && !await notice(page));
      await reload(page); await shows(page, BLUE);
      mineAll(await saved(other), bad);
    });
  }
  /** The sheet alone: the photo store is locked, so `saved` would wait (Chrome only, see below). */
  const savedDoc = (page) => page.evaluate(() => new Promise((res) => {
    const rq = indexedDB.open('reality-print', 2);
    rq.onsuccess = () => { const g = rq.result.transaction('kv').objectStore('kv').get('doc'); g.onsuccess = () => { rq.result.close(); res(g.result); }; };
  }));

  kase('stuck while saving, then back', async ({ page, other, url, bad, note }) => {
    await seed(other, base); await open(page, url);
    await hold(other, 'kv');
    await rename(page, 'Made while stuck');
    note.push('in the backup after ' + (await until('the backup', 2000, async () => (await journals(page))[0]?.doc.title === 'Made while stuck')).ms + ' ms');
    await until('says so', 5000, async () => /Backup copy saved/.test(await status(page)));
    await until('told', 6000, async () => NOT_SAVING.test(await notice(page)));
    await rename(page, 'And again'); await saveTpl(page, 'Stuck template');
    await until('the newest in the backup', 2500, async () => { const j = (await journals(page))[0]; return j.doc.title === 'And again' && j.tpls && j.tpls.length === 3; });
    await release(other);
    const { v } = await until('stored once it is back', LATER, async () => { const s = await saved(other); return s.doc.title === 'And again' && s.tpls.length >= 3 && s; });
    mineAll(v, bad, 'Stuck template'); if (v.tpls.length !== 3) bad.push('templates: ' + v.tpls.length);
    await until('all clear', SOON, async () => /✓ Saved/.test(await status(page)) && !await notice(page) && !(await journals(page)).length);
    await rename(page, 'Normal again');
    await until('ordinary saves again', 1500, async () => (await saved(other)).doc.title === 'Normal again');
  });
  kase('stuck while saving, closed, still stuck, then back', async ({ page, other, url, bad }) => {
    await seed(other, base); await open(page, url);
    await hold(other, 'kv');
    await rename(page, 'Made while stuck');
    await until('the backup', 2000, async () => (await journals(page)).length);
    await reload(page);
    if (await title(page) !== 'Made while stuck') bad.push('came back as: ' + await title(page));
    if (!NOT_SAVING.test(await notice(page))) bad.push('said: ' + await notice(page));
    await rename(page, 'Second go');
    await until('the backup of that', 2500, async () => (await journals(page)).some((j) => j.doc.title === 'Second go'));
    await release(other);
    const { v } = await until('stored once it is back', LATER, async () => { const s = await saved(other); return s.doc.title === 'Second go' && s; });
    mineAll(v, bad); if (v.tpls.length !== 2) bad.push('an old version was put aside: ' + v.tpls.map((t) => t.name));
    await until('no backup left', SOON, async () => !(await journals(page)).length);
  });
  kase('closed straight after an edit', async ({ page, other, url }) => {
    await seed(other, base); await open(page, url);
    await hold(other, 'kv');
    await rename(page, 'Last words');
    await reload(page);
    await release(other);
    await until('the edit', LATER, async () => (await saved(other)).doc.title === 'Last words' && await title(page) === 'Last words');
  });
  kase('stuck at start, sheet untouched', async ({ page, other, url, bad, note }) => {
    await seed(other, { ...base, doc: { ...SHEET, elements: [TEXT('Saved words'), PHOTO('i1')] }, images: [{ id: 'i1', data: await png(other, 'lime'), w: 60, h: 60, ts: 1 }] });
    await hold(other, 'kv', 'images');
    const t = Date.now(); await open(page, url); note.push('usable after ' + (Date.now() - t) + ' ms');
    if (!NOT_OPENED.test(await notice(page)) || !/not opened/.test(await status(page))) bad.push('said: ' + await notice(page) + ' · ' + await status(page));
    await sleep(1500);
    await release(other);
    note.push('the saved sheet ' + (await until('the saved sheet', LATER, async () => /saved words/i.test(await sheet(page)))).ms + ' ms after letting go');
    await until('its photo', LATER, async () => (await colours(page)).includes(LIME));
    if (await title(page) !== 'Saved one' || await notice(page)) bad.push('left with: ' + await title(page) + ' · ' + await notice(page));
    await page.keyboard.down('Control'); await page.keyboard.press('z'); await page.keyboard.up('Control'); await sleep(900);
    const s = await saved(other); mineAll(s, bad);
    if (s.doc.title !== 'Saved one' || s.doc.elements[0].text !== 'Saved words' || s.tpls.length !== 2) bad.push('stored: ' + JSON.stringify(s).slice(0, 300));
    if (!s.images.includes('i1')) bad.push('its photo was swept');
  });
  kase('stuck at start, then worked on', async ({ page, other, url, bad, note }) => {
    await seed(other, base);
    await hold(other, 'kv', 'images');
    await open(page, url);
    await give(page, 'paste', 'red');
    note.push('photo on the sheet after ' + (await shows(page, RED)).ms + ' ms');
    await rename(page, 'New one'); await saveTpl(page, 'New template');
    await until('the backup', 3000, async () => { const j = (await journals(page))[0]; return j && j.doc.title === 'New one' && j.tpls; });
    if (await told(page) !== 1) bad.push('told ' + await told(page) + ' times');
    await release(other);
    const { v } = await until('both stored', LATER, async () => { const s = await saved(other); return s.doc.title === 'New one' && s; });
    mineAll(v, bad, 'New template', 'Saved one');
    const old = v.tpls.find((t) => t.name.startsWith('Saved one'));
    if (JSON.stringify(old && old.doc) !== JSON.stringify(SHEET)) bad.push('the saved sheet changed: ' + JSON.stringify(old));
    await until('says where', SOON, async () => /My templates, as “Saved one/.test(await notice(page)));
    await until('the photo stored', LATER, async () => { const s = await saved(other); return s.doc.elements.some((e) => e.imgId && s.images.includes(e.imgId)); });
    // and it opens again, whole
    await showMine(page); await page.evaluate(() => document.querySelector('.ps-tplcard[title^="Saved one"]').click());
    await until('the saved sheet again', SOON, async () => { const d = (await saved(other)).doc; return d.title === 'Saved one' && d.withBleed === true && d.marginMm === 9; });
  });
  kase('stuck at start, worked on, closed', async ({ page, other, url, bad }) => {
    await seed(other, base);
    await hold(other, 'kv', 'images');
    await open(page, url); await rename(page, 'New one');
    await until('the backup', 3000, async () => (await journals(page)).length);
    await page.goto(url + 'nothing-here').catch(() => {});
    await release(other); await sleep(300);
    await open(page, url);
    if (await title(page) !== 'New one') bad.push('opened: ' + await title(page));
    const s = await saved(other); mineAll(s, bad, 'Saved one');
    if (s.doc.title !== 'New one' || (await journals(page)).length) bad.push('stored: ' + s.doc.title);
    if (!/My templates, as “Saved one/.test(await notice(page))) bad.push('said: ' + await notice(page));
    await reload(page);
    if ((await saved(other)).tpls.length !== 3) bad.push('put aside twice');
  });
  kase('another tab saved meanwhile', async ({ page, other, url, bad }) => {
    await seed(other, base); await open(page, url);
    await hold(other, 'kv');
    await rename(page, 'Mine');
    await until('the backup', 5000, async () => /Backup copy saved/.test(await status(page)));
    await other.evaluate((d) => new Promise((res) => {   // queued behind the lock, ahead of this tab's return
      const rq = indexedDB.open('reality-print', 2);
      rq.onsuccess = () => { const t = rq.result.transaction('kv', 'readwrite'); t.objectStore('kv').put(d, 'doc'); window.__held = false; t.oncomplete = () => { rq.result.close(); res(); }; };
    }), { ...SHEET, title: 'Theirs', elements: [TEXT('Other words')] });
    const { v } = await until('stored', LATER, async () => { const s = await saved(other); return s.doc.title === 'Mine' && s; });
    mineAll(v, bad, 'Theirs');
  });
  kase('the old localStorage copy beside a stored sheet', async ({ page, other, url, bad }) => {
    await seed(other, base);
    await other.evaluate((d, t) => { localStorage['reality-print-doc-v1'] = JSON.stringify(d); localStorage['reality-print-templates-v1'] = JSON.stringify([t]); }, { ...SHEET, title: 'From before', elements: [TEXT('Older words')] }, TPL('t9', 'Old template'));
    await open(page, url);
    if (await title(page) !== 'Saved one') bad.push('opened: ' + await title(page));
    mineAll(await saved(other), bad, 'From before', 'Old template');
    if (await page.evaluate(() => localStorage['reality-print-doc-v1'])) bad.push('the old copy is still there');
  });
  kase('a saved photo that can’t be read', async ({ page, other, url, bad, note }) => {
    await seed(other, { ...base, doc: { ...SHEET, elements: [TEXT('Saved words'), PHOTO('i1')] }, images: [{ id: 'i1', data: await png(other, 'lime'), w: 60, h: 60, ts: 1 }] });
    await hold(other, 'images');
    await open(page, url);
    note.push('says so after ' + (await until('the frame saying so', 5000, async () => /This photo didn’t load/.test(await sheet(page)))).ms + ' ms');
    if (/missing/.test(await sheet(page))) bad.push('called it missing');
    for (const b of ['^Save PDF', '^Gang on A4']) {
      await click(page, b, '.ps-savebtn');
      await until('no PDF made', 5000, async () => /hasn’t loaded, so no PDF was made/.test(await notice(page)));
      await page.evaluate(() => [...document.querySelectorAll('.ps-toast.bad .ps-statx')].forEach((n) => n.click()));
    }
    if (await page.evaluate(() => window.__downloads + window.__asked.length)) bad.push('made a PDF, or asked to: ' + await page.evaluate(() => window.__asked.join()));
    await click(page, 'Preflight', '.ps-pfchip');
    if (!/This photo hasn’t loaded/.test(await page.$eval('.ps-pfpanel', (n) => n.textContent))) bad.push('preflight: ' + await page.$eval('.ps-pfpanel', (n) => n.textContent));
    await release(other);
    note.push('back ' + (await until('the photo', LATER, async () => (await colours(page)).includes(LIME))).ms + ' ms after letting go');
    if (/didn’t load/.test(await sheet(page))) bad.push('still says it didn’t load');
    await click(page, '^Save PDF', '.ps-savebtn');
    await until('the PDF', 15000, () => page.evaluate(() => window.__downloads === 1));
    if (/blank/.test(await notice(page))) bad.push('the PDF: ' + await notice(page));
  });
  kase('a photo that really is missing', async ({ page, other, url, bad }) => {
    await seed(other, { ...base, doc: { ...SHEET, elements: [TEXT('Saved words'), PHOTO('gone')] } });
    await open(page, url);
    await until('the frame saying so', SOON, async () => /This photo is missing/.test(await sheet(page)));
    await click(page, '^Save PDF', '.ps-savebtn');
    await until('the question', SOON, () => page.evaluate(() => window.__asked.some((q) => /blank white box/.test(q))));
    if (await notice(page)) bad.push('said: ' + await notice(page));
  });
  kase('storage never opens', async ({ page, other, url, bad, note }) => {
    await seed(other, base);
    await page.evaluateOnNewDocument(() => {
      const f = IDBFactory.prototype.open;
      IDBFactory.prototype.open = function (n, v) { return n === 'reality-print' && !window.__opens ? {} : f.call(this, n, v); };
    });
    await open(page, url);
    await give(page, 'paste', 'red');
    note.push('photo on the sheet after ' + (await shows(page, RED)).ms + ' ms');
    await rename(page, 'No storage');
    await until('the backup', 3000, async () => (await journals(page)).some((j) => j.doc.title === 'No storage'));
    await page.evaluate(() => { window.__opens = true; });
    const { v } = await until('stored', LATER, async () => { const s = await saved(other); return s.doc.title === 'No storage' && s.images.length && s; });
    mineAll(v, bad, 'Saved one');
  });
  kase('storage refuses to open', async ({ page, other, url, bad }) => {
    await seed(other, base);
    await page.evaluateOnNewDocument(() => {
      const f = IDBFactory.prototype.open;
      IDBFactory.prototype.open = function (n, v) { if (n === 'reality-print' && !window.__opens) throw new DOMException('no', 'InvalidStateError'); return f.call(this, n, v); };
    });
    await open(page, url); await rename(page, 'Refused');
    await until('the backup', 3000, async () => (await journals(page)).length);
    await page.evaluate(() => { window.__opens = true; });
    const { v } = await until('stored', LATER, async () => { const s = await saved(other); return s.doc.title === 'Refused' && s; });
    mineAll(v, bad, 'Saved one');
  });
  kase('paste with the cursor in a field', async ({ page, other, url, bad }) => {
    await seed(other, base); await open(page, url);
    await page.$eval('.ps-tname', (n) => { n.focus(); n.select(); }); await page.keyboard.type('Typed');
    if (await give(page, 'paste', 'red', 'some words')) bad.push('took the text from the field');
    if (!await give(page, 'paste', 'red')) bad.push('the paste was ignored');
    await shows(page, RED);
    await until('saved', SOON, async () => { const d = (await saved(other)).doc; return d.title === 'Typed' && d.elements.length === 3; });
    await sleep(500);
    await page.keyboard.down('Control'); await page.keyboard.press('z'); await page.keyboard.up('Control');
    await until('undone, name kept', SOON, async () => { const d = (await saved(other)).doc; return d.title === 'Typed' && d.elements.length === 2; });
  });
  kase('the clean-up', async ({ page, other, url, bad }) => {
    const old = (id) => ({ id, data: 'data:,x', w: 1, h: 1, ts: 1 }), data = await png(other, 'lime');
    await seed(other, { doc: { ...SHEET, elements: [PHOTO('on-sheet')] }, tpls: [{ ...TPL('t1', 'Mine one'), doc: { ...TPL('t1', '').doc, elements: [PHOTO('in-template')] } }],
      images: [{ ...old('on-sheet'), data }, { ...old('in-template'), data }, ...Array.from({ length: 45 }, (_, i) => old('old' + i)), { ...old('new'), ts: Date.now() * 2 }] });
    await open(page, url); await page.evaluate(() => { window.__bc = 1; });
    const { v } = await until('swept', 9000, async () => { const s = await saved(other); return s.images.length < 48 && s.images.length <= 28 && s; });
    await sleep(600);
    const got = (await saved(other)).images.sort().join();
    if (got !== 'in-template,new,on-sheet') bad.push('left: ' + got + ' (' + v.images.length + ')');
  });
  kase('a question box open during the clean-up', async ({ page, other, url, bad, note }) => {
    const big = 'data:,' + 'x'.repeat(20000);
    await seed(other, { ...base, images: Array.from({ length: 900 }, (_, i) => ({ id: 'o' + i, data: big, w: 1, h: 1, ts: Date.now() * 2 })) });
    await page.evaluateOnNewDocument(() => {   // ask as soon as the clean-up has started
      const f = IDBObjectStore.prototype.getAllKeys; let n = 0;
      IDBObjectStore.prototype.getAllKeys = function (...a) { if (!n++) setTimeout(() => window.__ask('Replace the current sheet?'), 40); return f.apply(this, a); };
      const g = IDBObjectStore.prototype.openCursor;
      IDBObjectStore.prototype.openCursor = function (...a) { if (!n++) setTimeout(() => window.__ask('Replace the current sheet?'), 40); return g.apply(this, a); };
    });
    page.removeAllListeners('dialog');
    let box; const asked = new Promise((res) => page.once('dialog', (d) => { box = d; res(); }));
    await open(page, url);
    await Promise.race([asked, sleep(9000).then(() => { throw new Error('no question box'); })]);
    const ms = await other.evaluate(() => new Promise((res) => {
      const t0 = performance.now(), rq = indexedDB.open('reality-print');
      rq.onsuccess = () => { rq.result.transaction('images', 'readwrite').objectStore('images').count().onsuccess = () => { rq.result.close(); res(Math.round(performance.now() - t0)); }; };
      setTimeout(() => res(null), 3000);
    }));
    await box.dismiss();
    if (ms == null) bad.push('the clean-up kept the store while the box was open'); else note.push('another tab got in after ' + ms + ' ms');
  });

  const studio = await startStudioServer('print');
  try {
    const todo = cases.slice();
    await Promise.all((gecko ? [0] : [0, 1, 2, 3]).map(async () => {   // Firefox slows a page that is not in front
      for (let c; (c = todo.shift());) {
        const [name, fn] = c, bad = [], note = [], ctx = await browser.createBrowserContext();
        let page;
        try {
          let log = { pageErrors: [], consoleErrors: [] };
          const other = await newPage(ctx);
          await other.goto(studio.url + 'nothing-here').catch(() => {});   // same origin, no Studio in it
          if (gecko) {
            page = await newPage(ctx);
            await page.setViewport({ width: 1600, height: 1000 });
            page.on('pageerror', (e) => log.pageErrors.push(String(e)));
            page.on('dialog', (d) => d.accept().catch(() => {}));
          } else ({ page, log } = await preparePage(ctx, { viewport: { width: 1600, height: 1000 }, fixedNow: null }));
          await page.evaluateOnNewDocument(() => {
            window.__asked = []; window.__alerts = []; window.alert = (m) => window.__alerts.push(m); window.__ask = window.confirm.bind(window);
            window.confirm = (q) => { window.__asked.push(q); return !/blank white box/.test(q); };
            window.__toasts = []; window.__downloads = 0;
            HTMLAnchorElement.prototype.click = function () { if (this.download) window.__downloads++; };
            let was = '';
            new MutationObserver(() => { const s = [...document.querySelectorAll('.ps-toast span')].map((n) => n.textContent).join('|'); if (s && s !== was) window.__toasts.push(s); was = s; })
              .observe(document, { childList: true, subtree: true, characterData: true });
          });
          page.setDefaultTimeout(9000);
          await page.bringToFront();
          await fn({ page, other, url: studio.url, bad, note });
          bad.push(...log.pageErrors, ...log.consoleErrors.filter((e) => !isIgnorableConsoleError(e) && !/404/.test(e.text)).map((e) => e.text), ...await page.evaluate(() => window.__alerts || []));
        } catch (e) {
          bad.push(String((e && e.stack) || e));
          if (page) bad.push(await page.evaluate(() => 'on screen: ' + document.querySelector('.ps-tname').value + ' · ' + document.querySelector('.ps-status').textContent + ' · ' + window.__toasts.join(' · ')).catch(String));
        }
        await ctx.close();
        results.push({ name: 'print: ' + name, status: bad.length ? 'fail' : 'pass', pass: !bad.length, note: note.concat(bad).join('\n') });
      }
    }));
  } finally { await studio.stop(); }
  return results;
}
async function newPage(ctx) { for (let n = 0; ; n++) try { return await ctx.newPage(); } catch (e) { if (n > 4) throw e; await sleep(500); } }   // Firefox can answer before it is ready

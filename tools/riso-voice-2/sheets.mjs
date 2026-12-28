// Contact sheets for the riso voice, round 2 — the real engine in headless
// Chrome over the six gallery photos. One sheet = one page, so sheets render
// side by side. Usage: node tools/riso-voice-2/sheets.mjs [out dir] [name …]
import fs from 'node:fs';
import path from 'node:path';
import { launchBrowser, preparePage, startHarnessServer } from '../../scripts/test-studios/lib/common.mjs';
import { SHEETS } from './sheet-defs.mjs';

const out = path.resolve(process.argv[2] || 'Claude outputs/riso-voice-2');
const want = process.argv.slice(3);
fs.mkdirSync(out, { recursive: true });
const list = Object.entries(SHEETS).filter(([k]) => !want.length || want.some((w) => k.startsWith(w)));
const PHOTOS = Object.fromEntries(['a', 'b', 'c', 'd', 'g', 'h'].map((k) => [k, 'data:image/jpeg;base64,' + fs.readFileSync('public/images/gallery/' + k + '.jpg').toString('base64')]));
const FONTS = fs.readFileSync('public/studio/index.html', 'utf8').match(/https:\/\/fonts\.googleapis\.com\/css2[^"]*/)[0].replace(/&amp;/g, '&');
const MARK = 'data:image/svg+xml;base64,' + fs.readFileSync('design-system-year2/claude-design/assets/wordmark/reality-wordmark.svg').toString('base64');
const srv = await startHarnessServer();
const LIMIT = 60000, WORKERS = Number(process.env.WORKERS) || 4;
// a browser each: Chrome parks a tab that isn't in front, and its images never decode
async function one(browser, [name, def]) {
  const t0 = Date.now(), { page, log } = await preparePage(browser, {});
  page.setDefaultTimeout(LIMIT);
  await page.goto(srv.url + 'scripts/test-studios/harness/engine.html', { waitUntil: 'load' });
  await page.evaluate(() => window.harnessReady);
  const url = await page.evaluate(async (def, photos, FONTS, MARK) => {
    const R = window.RISO, pics = {};
    const get = (k) => pics[k] || (pics[k] = new Promise((ok, no) => { const i = new Image(); i.onload = () => ok(i); i.onerror = () => no(new Error('photo ' + k)); i.src = photos[k]; }));
    const cw = def.cw || 420, rw = def.rw || cw * (def.ss || 1), cells = def.cells, cols = def.cols, gap = 12, lab = 24, head = 62;
    const ratio = def.ratio || 1.25, ch = Math.round(cw * ratio), rows = Math.ceil(cells.length / cols);
    const S = document.createElement('canvas'); S.width = cols * (cw + gap) + gap; S.height = head + rows * (ch + lab + gap) + gap;
    const x = S.getContext('2d'); x.fillStyle = '#fffbf1'; x.fillRect(0, 0, S.width, S.height); x.fillStyle = '#0d0905';
    x.font = '700 24px Arial'; x.fillText(def.title, gap, 30); x.font = '15px Arial'; x.fillText(def.sub || '', gap, 51);
    x.imageSmoothingQuality = 'high';
    /* a real poster's parts over the print, at the 4:5 master */
    async function poster(cv, title) {
      const g = cv.getContext('2d'), k = cv.width / 1080, ink = '#0d0905', cream = '#fffbf1'; g.save(); g.scale(k, k); g.textBaseline = 'alphabetic';
      g.font = '800 150px Montserrat'; title.forEach((t, i) => { g.fillStyle = ink; g.fillText(t, 96, 566 + i * 160); g.fillStyle = cream; g.fillText(t, 90, 560 + i * 160); });
      g.fillStyle = '#ed2224'; g.fillRect(90, 780, 360, 90); g.fillStyle = cream; g.font = '700 38px "Space Grotesk"'; g.fillText('Sat · 22:00', 160, 838);
      g.fillStyle = cream; g.fillRect(0, 1120, 1080, 230); g.fillStyle = ink; g.fillRect(0, 1117, 1080, 4); g.drawImage(mark, 90, 1200, 330, 330 * mark.height / mark.width);
      g.font = '700 27px "Space Grotesk"'; g.fillText('realitydn.com', 640, 1222); g.font = '500 25px "Space Grotesk"'; g.fillText('86 Mai Thúc Lân, Đà Nẵng', 640, 1260); g.restore();
    }
    let mark = null;
    if (cells.some((c) => c.poster)) {
      const l = document.createElement('link'); l.rel = 'stylesheet'; l.href = FONTS; await new Promise((k) => { l.onload = l.onerror = k; document.head.appendChild(l); });
      await Promise.all(['800 150px Montserrat', '700 38px "Space Grotesk"', '500 25px "Space Grotesk"'].flatMap((f) => [document.fonts.load(f, 'BIG'), document.fonts.load(f, 'Đ ẵ')]));
      mark = await new Promise((k) => { const i = new Image(); i.onload = () => k(i); i.src = MARK; });
    }
    for (let i = 0; i < cells.length; i++) {
      const c = cells[i], px = gap + (i % cols) * (cw + gap), py = head + Math.floor(i / cols) * (ch + lab + gap);
      const img = await get(c.pic), cv = document.createElement('canvas'); cv.width = rw; cv.height = Math.round(rw * ratio);
      R.setSource(img); R.setSource2(null); R.setTransform({ scale: 1, x: 0, y: 0, rot: 0 });
      R.render(cv, c.t, Object.assign({ ink: 'pink', paper: 'day' }, c.o));
      if (c.poster) await poster(cv, c.poster);
      x.drawImage(cv, px, py + lab - 4, cw, ch); x.fillStyle = '#0d0905'; x.font = '600 13px Arial'; x.fillText(c.l || '', px, py + 13, cw);
    }
    return S.toDataURL('image/jpeg', 0.9);
  }, def, PHOTOS, FONTS, MARK);
  fs.writeFileSync(path.join(out, name + '.jpg'), Buffer.from(url.split(',')[1], 'base64'));
  if (log.pageErrors.length) console.log(name, log.pageErrors);
  await page.close(); console.log('ok', name, ((Date.now() - t0) / 1000).toFixed(1) + 's');
}
const q = list.slice();
await Promise.all(Array.from({ length: Math.min(WORKERS, q.length) }, async () => {
  const browser = await launchBrowser();
  try {
    while (q.length) {
      const e = q.shift(); let tm;
      try { await Promise.race([one(browser, e), new Promise((_, no) => { tm = setTimeout(() => no(new Error('over ' + LIMIT / 1000 + ' s')), LIMIT); })]); }
      catch (err) { console.log('FAIL', e[0], String((err && err.message) || err).slice(0, 400)); } finally { clearTimeout(tm); }
    }
  } finally { await browser.close(); }
}));
await srv.stop();

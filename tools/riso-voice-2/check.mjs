// Round 2 checks: old path vs new path at rest, the same seed at three sizes,
// and render timings at 1080². Runs in about half a minute.
import fs from 'node:fs';
import { launchBrowser, preparePage, startHarnessServer } from '../../scripts/test-studios/lib/common.mjs';
const srv = await startHarnessServer(), browser = await launchBrowser();
try {
  const { page, log } = await preparePage(browser, {});
  await page.goto(srv.url + 'scripts/test-studios/harness/engine.html', { waitUntil: 'load' }); await page.evaluate(() => window.harnessReady);
  const photo = 'data:image/jpeg;base64,' + fs.readFileSync('public/images/gallery/g.jpg').toString('base64');
  const r = await page.evaluate(async (photo) => {
    const R = window.RISO, img = await new Promise((k) => { const i = new Image(); i.onload = () => k(i); i.src = photo; });
    const go = (t, o, w, h) => { R.setSource(img); R.setSource2(null); R.setTransform({ scale: 1, x: 0, y: 0, rot: 0 }); const c = document.createElement('canvas'); c.width = w; c.height = h; const t0 = performance.now(); R.render(c, t, Object.assign({ ink: 'pink', paper: 'day' }, o)); return { c, ms: performance.now() - t0 }; };
    const down = (c, w, h) => { const x = document.createElement('canvas'); x.width = w; x.height = h; const g = x.getContext('2d'); g.imageSmoothingQuality = 'high'; g.drawImage(c, 0, 0, w, h); return g.getImageData(0, 0, w, h).data; };
    const diff = (a, b) => { let s = 0; for (let i = 0; i < a.length; i++) if (i % 4 < 3) s += Math.abs(a[i] - b[i]); return +(s / (a.length * 0.75)).toFixed(2); };
    const out = { rest: {}, size: {}, ms: {} };
    for (const t of ['news', 'dotline', 'cut']) for (const ramp of ['infra', 'heat']) {
      const a = go(t, { ramp }, 800, 1000).c, b = go(t, { ramp, gfxText: [[2, 2, 3, 3]] }, 800, 1000).c;   // new path on, nothing in frame
      out.rest[t + ' ' + ramp] = diff(down(a, 800, 1000), down(b, 800, 1000));
    }
    for (let s = 1; s <= 24; s++) { const { treatment, ...o } = R.deal(s), a = down(go(treatment, o, 540, 675).c, 90, 112), b = down(go(treatment, o, 1080, 1350).c, 90, 112); out.size[s] = [diff(a, b)]; if (s % 8 === 0) out.size[s].push(diff(b, down(go(treatment, o, 2160, 2700).c, 90, 112))); }
    const time = (n, t, o) => { const m = [0, 1, 2].map(() => go(t, o, 1080, 1080).ms).sort((a, b) => a - b); out.ms[n] = Math.round(m[1]); };
    for (const t of ['news', 'dotline', 'cut']) { time(t + ' today', t, { ramp: 'infra' }); time(t + ' swing', t, { ramp: 'infra', swing: 0.6 }); time(t + ' worst: window + two ramps + jump', t, { ramp: 'candy', swing: 0.8, gfx: 'window', duet: 'mass', jump: 48 }); }
    time('news repeat 4', 'news', { ramp: 'infra', stepRepeat: 4, swing: 0.5 }); time('news rings', 'news', { ramp: 'infra', gfx: 'rings', swing: 0.5 }); time('news fade', 'news', { ramp: 'infra', duet: 'fade', swing: 0.5 }); time('cut dark flat', 'cut', { ramp: 'infra', massFlat: 'dark', swing: 0.5 });
    const d = []; for (let s = 1; s <= 24; s++) { const { treatment, ...o } = R.deal(s); d.push(Math.round(go(treatment, o, 1080, 1080).ms)); } d.sort((a, b) => a - b); out.dealMs = { median: d[12], max: d[23] };
    return out;
  }, photo);
  console.log(JSON.stringify(r, null, 1).replace(/\[\s+([\d.]+)(?:,\s+([\d.]+))?\s+\]/g, '[$1 $2]')); if (log.pageErrors.length) console.log(log.pageErrors);
} finally { await browser.close(); await srv.stop(); }

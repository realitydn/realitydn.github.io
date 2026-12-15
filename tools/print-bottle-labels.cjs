// Export the bar's whole bottle-label set from the Print Studio, headless.
//
//   node tools/print-bottle-labels.cjs [out-dir]
//
// Serves public/print/ (tools/serve-print.cjs on a spare port), opens it in
// Puppeteer and runs the Studio's OWN exporter — the same code as the
// command palette's "Save PDF — all bottle labels" — so the file is exactly
// what the Studio would save:
//
//   reality-bottle-labels-a4-waterproof-vinyl.pdf   every label (public/print/
//                                                   bottle-labels.js BOTTLE_LABEL_SET)
//                                                   on A4 sheets with cut marks
//   label-<kind>-<size>.pdf                         one label of each kind, 1 up
//
// Default out-dir: "Claude outputs/bottle-labels" at the repo root.
// For PNG previews, render the 1-up PDFs (PyMuPDF: page.get_pixmap(dpi=300)).
// The list of labels and their counts is BOTTLE_LABEL_SET in bottle-labels.js.

const path = require('path');
const fs = require('fs');
const { spawn } = require('child_process');
const puppeteer = require('puppeteer');

const ROOT = path.resolve(__dirname, '..');
const OUT = path.resolve(process.argv[2] || path.join(ROOT, 'Claude outputs', 'bottle-labels'));
const PORT = 4590 + Math.floor(Math.random() * 300);

(async () => {
  fs.mkdirSync(OUT, { recursive: true });
  const srv = spawn(process.execPath, [path.join(__dirname, 'serve-print.cjs')], { env: { ...process.env, PORT: String(PORT) }, stdio: 'ignore' });
  let browser;
  try {
    await new Promise(r => setTimeout(r, 800));
    browser = await puppeteer.launch({ headless: 'new' });
    const page = await browser.newPage();
    page.on('pageerror', e => console.error('page error:', e.message));
    await page.goto(`http://localhost:${PORT}/`, { waitUntil: 'networkidle0', timeout: 60000 });
    await page.waitForFunction(() => window.PrintExport && window.bottleLabelSetDocs, { timeout: 30000 });
    const res = await page.evaluate(async () => {
      await document.fonts.ready;
      await window.PrintExport.ready();
      const b64 = u8 => { let s = ''; for (let i = 0; i < u8.length; i += 0x8000) s += String.fromCharCode.apply(null, u8.subarray(i, i + 0x8000)); return btoa(s); };
      const docs = window.bottleLabelSetDocs();
      const out = { sheets: b64(await window.PrintExport.labelSheets(docs)), count: docs.length, singles: {} };
      const seen = new Set();
      for (const it of window.BOTTLE_LABEL_SET) {
        const key = (it.blank ? 'blank-' : '') + it.kind + '-' + it.size.replace('lb', '');
        if (seen.has(key)) continue; seen.add(key);
        const doc = window.buildTemplate(window.bottleLabel(it));
        out.singles[key] = b64(await window.PrintExport.single(doc));
      }
      return out;
    });
    const sheetsPath = path.join(OUT, 'reality-bottle-labels-a4-waterproof-vinyl.pdf');
    fs.writeFileSync(sheetsPath, Buffer.from(res.sheets, 'base64'));
    console.log(`${res.count} labels → ${sheetsPath}`);
    for (const [k, v] of Object.entries(res.singles)) {
      const p = path.join(OUT, `label-${k}.pdf`);
      fs.writeFileSync(p, Buffer.from(v, 'base64'));
      console.log('  ' + p);
    }
  } finally {
    if (browser) await browser.close();
    srv.kill();
  }
})().catch(e => { console.error(e); process.exit(1); });

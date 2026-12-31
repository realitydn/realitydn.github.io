/**
 * prerender.mjs — Renders each route in a headless browser after vite build
 * and writes the fully-rendered HTML back into dist/.
 *
 * This means Google (and any crawler) sees real content instead of an empty
 * <div id="root"></div>. For users with JS enabled, React hydrates over the
 * static HTML seamlessly — no visual difference.
 *
 * Requires: npm install -D puppeteer
 * Runs automatically via the prerender plugin in vite.config.js
 */

import { launch } from 'puppeteer';
import { createServer } from 'http';
import { readFileSync, writeFileSync, mkdirSync, existsSync } from 'fs';
import { join, dirname } from 'path';
import { fileURLToPath } from 'url';
// The site's top bar on the event report (a page React doesn't render): taken
// from the rendered guidelines pages below, see scripts/site-bar.mjs.
import { EXTRACT, SOURCES, addSiteBar } from './scripts/site-bar.mjs';
import { LX_PATHS } from './src/data/guides/language-exchange.js';

const __dirname = dirname(fileURLToPath(import.meta.url));
const DIST = join(__dirname, 'dist');
const PORT = 4173;
const HOST = '127.0.0.1'; // (startServer says why it is not "localhost")

// Routes to pre-render — every page × every language prefix (this mirrors
// LANGS in src/data/languages.js; keep the two lists in sync when adding a
// language or a page). The SEO component writes per-route canonical +
// hreflang into <head> before Puppeteer captures.
// /host-guide is still a stub, so noindex is injected at the component level;
// we skip adding it to the sitemap but do pre-render it so links work.
// Routes are the trailing-slash URLs the host actually serves (dist/vn/
// index.html is /vn/; /vn 308s there) — the same form pathFor() emits.
const LANG_PREFIXES = ['', '/vn', '/ru', '/uk', '/ko', '/ja'];
const PAGES = ['/', '/event-guidelines/', '/host-guide/'];
const ROUTES = LANG_PREFIXES.flatMap((prefix) =>
  PAGES.map((page) => prefix + page)
);
// The audience guides have their own paths in some languages only (the
// language exchange guide: EN, VN, KO and JA, each written for its readers).
ROUTES.push(...Object.values(LX_PATHS));
const HOME_ROUTES = new Set(LANG_PREFIXES.map((prefix) => prefix + '/'));

// The 404 page: any path no route matches renders <NotFound>; the capture is
// written to dist/404.html, which Cloudflare Pages serves with a 404 status
// for every path without a file (there is no SPA catch-all in _redirects).
const NOT_FOUND_PROBE = '/__prerender-404__/';
const ALL_ROUTES = [...ROUTES, NOT_FOUND_PROBE];

// JSON-LD that belongs to the home pages only. The shell every route boots
// from is pristine (see startServer), so these should never reach another
// route — stripping them anyway is belt-and-braces against a regression.
const HOME_ONLY_SCRIPT_IDS = ['faq-schema', 'menu-schema', 'events-schema'];
const HOME_ONLY_RE = new RegExp(
  `<script\\b[^>]*\\bid="(?:${HOME_ONLY_SCRIPT_IDS.join('|')})"[^>]*>[\\s\\S]*?</script>`,
  'g'
);

// No <noscript> fallback in shipped pages: the prerendered DOM IS the no-JS
// content, and the old fallback added a second, English-only H1 to all six
// locales. index.html no longer carries one; this keeps it that way.
const NOSCRIPT_RE = /<noscript\b[^>]*>[\s\S]*?<\/noscript>/g;

// Simple static file server for the built dist/.
// `shell` is dist/index.html as Vite wrote it, read BEFORE any route is
// captured. Previously the fallback re-read dist/index.html from disk — which
// by then was the prerendered English homepage, so every later route booted
// from its <head> (EN title, FAQ/Menu/Events JSON-LD) and kept the leftovers.
function startServer(shell) {
  const mime = {
    '.html': 'text/html',
    '.js': 'application/javascript',
    '.css': 'text/css',
    '.json': 'application/json',
    '.png': 'image/png',
    '.jpg': 'image/jpeg',
    '.svg': 'image/svg+xml',
    '.ico': 'image/x-icon',
    '.woff2': 'font/woff2',
    '.woff': 'font/woff',
    '.pdf': 'application/pdf',
    '.txt': 'text/plain',
    '.xml': 'application/xml',
  };

  return new Promise((resolve) => {
    const server = createServer((req, res) => {
      const urlPath = decodeURIComponent((req.url || '/').split('?')[0]);
      const filePath = join(DIST, urlPath);
      // SPA fallback — every route (and '/' itself) gets the pristine shell,
      // never a file an earlier capture already overwrote.
      const isFile = /\.[a-z0-9]+$/i.test(urlPath) && urlPath !== '/index.html';
      if (!isFile || !existsSync(filePath)) {
        res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8' });
        res.end(shell);
        return;
      }
      try {
        const data = readFileSync(filePath);
        const ext = '.' + filePath.split('.').pop();
        res.writeHead(200, { 'Content-Type': mime[ext] || 'application/octet-stream' });
        res.end(data);
      } catch {
        res.writeHead(404);
        res.end('Not found');
      }
    });
    // On 127.0.0.1, and the pages are opened there too (HOST below), never
    // "localhost": that name can resolve to [::1], where another local server
    // (a preview from another checkout) may already be on this port, and the
    // capture would then be that other site, with its own CSS link. A port
    // that is taken on 127.0.0.1 fails the build instead of capturing it.
    server.once('error', (err) => { throw err; });
    server.listen(PORT, HOST, () => resolve(server));
  });
}

// Inline feed seed for the home routes — the contract is documented at the top
// of src/hooks/useFeed.js. main.jsx uses createRoot, so without a seed the
// prerendered calendar is thrown away and flashes to the loading skeleton until
// the live fetch lands. The seed lets the first client render already hold the
// events. Descriptions are dropped (they're ~half the weight and only show in
// the overlay; the live refresh fills them in a beat later) along with fields the
// site never reads, and the window is 21 days, not the live fetch's 60: that's
// every row a phone shows and more than the desktop pane's first view, and
// the live refresh extends it. ~16KB gzipped vs ~45KB for the full window.
// Russian, Ukrainian, Korean and Japanese text goes only into that language's
// own page (31.12.26): in all of them it would be dead weight.
// Built from the same snapshot the capture itself renders from; null (no
// seed) if the snapshot is unreadable.
function buildFeedSeed(iso) {
  try {
    const snap = JSON.parse(readFileSync(join(DIST, 'feed-snapshot.json'), 'utf-8'));
    const now = Date.now();
    const events = (snap.events || [])
      .filter((e) => e.status === 'published'
        && Date.parse(e.endsAt || e.startsAt) >= now - 3 * 3600e3
        && Date.parse(e.startsAt) <= now + 21 * 86400e3)
      .map(({ posterStaleAt, updatedAt, ...rest }) => Object.fromEntries(
        Object.entries(rest).filter(([k]) => !k.startsWith('description_'))));
    const seed = { version: snap.version, generatedAt: snap.generatedAt, venue: snap.venue, locations: snap.locations, events };
    const foreign = (k) => /_(ru|uk|ko|ja)$/.test(k) && !k.endsWith('_' + iso);
    return '<script>window.__FEED__=' + JSON.stringify(seed, (k, v) => (foreign(k) ? undefined : v)).replace(/</g, '\\u003c') + ';</script>';
  } catch (err) {
    console.warn('  ! no inline feed seed — ' + err.message);
    return null;
  }
}

async function prerender() {
  console.log('\n🔍 Pre-rendering routes for SEO...\n');

  const feedSeeds = Object.fromEntries(LANG_PREFIXES.map((p) => [p + '/', buildFeedSeed(p.slice(1) || 'en')]));

  const shell = readFileSync(join(DIST, 'index.html'));
  const server = await startServer(shell);
  const browser = await launch({
    headless: 'new',
    args: ['--no-sandbox', '--disable-setuid-sandbox'],
  });

  // Each route renders in isolation. Previously a single failure threw out of
  // the loop, so every route after it silently never shipped — one slow page
  // could cost the other fourteen.
  const failed = [];
  // the rendered top bar, per language, for the event report
  const bars = {};

  for (const route of ALL_ROUTES) {
    const url = `http://${HOST}:${PORT}${route}`;
    console.log(`  → Rendering ${route}`);

    // Two attempts. A first-pass timeout is nearly always a slow upstream
    // asset (posters), not a broken page, so the retry gets a longer budget
    // rather than failing the route outright.
    let saved = false;
    for (const [attempt, timeout] of [[1, 20000], [2, 60000]]) {
      const page = await browser.newPage();
      try {
        // The static capture is always Day (cream) — the canonical first
        // impression for crawlers and first paint. Without this, a machine
        // whose headless Chrome reports prefers-color-scheme: dark would bake
        // data-theme="dark" into the shipped HTML. Real visitors still get
        // Night via the inline theme bootstrap (saved preference / OS setting).
        await page.emulateMediaFeatures([
          { name: 'prefers-color-scheme', value: 'light' },
        ]);

        // The capture is a STILL, so ambient motion must not be in it.
        // BandField reads this and declines to mount, leaving the flat
        // coloured band in the shipped HTML — otherwise every band would
        // bake in ~70 <i> elements frozen at whatever random frame the
        // 500ms settle happened to land on.
        await page.evaluateOnNewDocument(() => { window.__PRERENDER__ = true; });

        // Every same-origin JS chunk the route pulls in while rendering. The
        // non-EN languages' strings and menus are lazy chunks that main.jsx
        // awaits before its first render; Vite only preloads static imports,
        // so without a hint a visitor to /vn/ would fetch the bundle, run it,
        // and only THEN discover vi-*.js. Listing them as modulepreloads in the
        // captured <head> fetches them alongside the bundle.
        const chunks = new Set();
        page.on('request', (req) => {
          const u = new URL(req.url());
          if (u.port === String(PORT) && /^\/assets\/[^/]+\.js$/.test(u.pathname)) chunks.add(u.pathname);
        });

        await page.goto(url, { waitUntil: 'networkidle0', timeout });

        // Wait a beat for any React effects to settle
        await new Promise((r) => setTimeout(r, 500));

        if (SOURCES[route]) bars[SOURCES[route]] = await page.evaluate(EXTRACT).catch(() => null);

        let html = (await page.content()).replace(NOSCRIPT_RE, '');
        const preloads = [...chunks]
          .filter((p) => !html.includes(`"${p}"`))
          .map((p) => `<link rel="modulepreload" crossorigin="" href="${p}">`)
          .join('');
        if (preloads) html = html.replace('</head>', preloads + '</head>');
        if (!HOME_ROUTES.has(route)) html = html.replace(HOME_ONLY_RE, '');
        // Seed goes ahead of the module bundle so useFeed sees it on first render.
        else if (feedSeeds[route]) html = html.replace(/<script type="module"/, (m) => feedSeeds[route] + m);

        // Write the rendered HTML to the right place in dist/
        const outPath = route === NOT_FOUND_PROBE
          ? join(DIST, '404.html')
          : route === '/'
            ? join(DIST, 'index.html')
            : join(DIST, route, 'index.html');

        const outDir = dirname(outPath);
        if (!existsSync(outDir)) mkdirSync(outDir, { recursive: true });

        writeFileSync(outPath, html, 'utf-8');
        console.log(`    ✓ Saved ${outPath.replace(DIST, 'dist')}`);
        saved = true;
      } catch (err) {
        console.warn(`    ! attempt ${attempt} failed after ${timeout}ms — ${err.message}`);
      } finally {
        await page.close().catch(() => {});
      }
      if (saved) break;
    }

    if (!saved) failed.push(route);
  }

  await browser.close();
  server.close();

  // The event report wears the same bar. Never fails the build: if anything
  // is missing, the report keeps its own header and the log says why.
  try {
    for (const line of await addSiteBar(DIST, bars)) console.log(`  ${line}`);
  } catch (err) {
    console.warn(`  site bar: not added to the event report — ${err.message}`);
  }

  if (failed.length) {
    // Loud on purpose. There is no SPA catch-all in _redirects any more, so
    // an unrendered /vn/ ships as a 404 (or, if 404.html is the one missing,
    // Cloudflare falls back to serving the English homepage for every
    // unknown path). Either way a page silently drops out of the index —
    // that silence is why this used to exit 0 and ship a partial site.
    console.error(`\n❌ ${failed.length} of ${ALL_ROUTES.length} routes did not pre-render:\n`);
    for (const r of failed) console.error(`     ✗ ${r || '/'}`);
    console.error(
      '\n   These would deploy missing or wrong and be indexed as such.\n' +
      '   Refusing to ship a partial pre-render.\n' +
      '   Set ALLOW_PARTIAL_PRERENDER=1 to deploy anyway.\n'
    );
    return failed;
  }

  console.log('\n✅ Pre-rendering complete.\n');
  return [];
}

prerender()
  .then((failed) => {
    if (failed.length && !process.env.ALLOW_PARTIAL_PRERENDER) process.exit(1);
  })
  .catch((err) => {
    // Reaching here means the run itself broke (browser/server), not a single
    // route — dist/ has no reliable pre-render at all, so don't ship it.
    console.error('\n❌ Pre-rendering aborted:', err);
    if (!process.env.ALLOW_PARTIAL_PRERENDER) process.exit(1);
  });

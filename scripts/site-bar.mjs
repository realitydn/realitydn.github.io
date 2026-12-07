// site-bar.mjs — the site's top bar on the pages the site does not render
// with React: the event report, /event-report/ (EN) and
// /event-report/vn/ (VI). Those pages are written every week by
// scripts/event-report/ as plain HTML with a small header of their own; the
// site's build gives them the same bar as every other page, so a visitor
// there has the same way home, to every card, to the webapp, the socials,
// the language and Night. (Donald, 1.12.26: every subpage wears the top bar.)
//
// HOW (prerender.mjs calls this):
//   1. While it renders /event-guidelines/ and /vn/event-guidelines/, it runs
//      EXTRACT in the page: the real, rendered <header class="mh"> (its
//      menu holds the nine cards), minus the two pieces that need the site's own
//      scripts (the language menu and the Night switch, left as placeholders)
//      and the animated ink strip (it needs the site's stylesheet).
//   2. addSiteBar() then writes dist/site-bar/bar.css (components/masthead.css,
//      the bar's one stylesheet, plus the few lines below for the report) and
//      puts the bar into the two report pages, with the report's own two
//      languages and a plain Night switch. public/site-bar/bar.js makes it work
//      (the menu, the language list, Night, the live line).
//   The report's own wordmark row and floating Night button are hidden
//   (html.has-site-bar), and its own links land clear of the bar, which stays
//   at the top as it does on every page; everything else is untouched.
//
// If the guidelines pages did not render, or a report page is missing, the
// build says so and leaves the report as it was: it never fails the build.
import { readFileSync, writeFileSync, existsSync, mkdirSync } from 'node:fs';
import { createHash } from 'node:crypto';
import { dirname, join } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..');

// Which page gets the bar of which language, and the report's own two
// languages (it has no others).
export const TARGETS = [
  { file: 'event-report/index.html', code: 'EN', from: '/event-guidelines/' },
  { file: 'event-report/vn/index.html', code: 'VN', from: '/vn/event-guidelines/' },
];
export const REPORT_LANGS = [
  { code: 'EN', iso: 'en', href: '/event-report/' },
  { code: 'VN', iso: 'vi', href: '/event-report/vn/' },
];
// the routes prerender.mjs runs EXTRACT on, and the language of each
export const SOURCES = Object.fromEntries(TARGETS.map((t) => [t.from, t.code]));

// Runs IN THE PAGE (page.evaluate). Returns { header } as HTML, or null.
export function EXTRACT() {
  const header = document.querySelector('header.mh');
  if (!header || !header.querySelector('.mh-cards a')) return null;
  const h = header.cloneNode(true);
  h.querySelectorAll('.mh-ink').forEach((n) => n.remove());
  h.querySelectorAll('.mh-lang').forEach((n) => n.replaceChildren(document.createComment('site-bar:lang')));
  h.querySelectorAll('[data-theme-toggle]').forEach((n) => n.replaceWith(document.createComment('site-bar:theme')));
  return { header: h.outerHTML };
}

// The Night switch's two faces (the same strokes as components/ThemeToggle.jsx).
const MOON = '<svg class="ti-moon" width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="square" stroke-linejoin="miter" aria-hidden="true"><path d="M21 12.8A9 9 0 1 1 11.2 3 7 7 0 0 0 21 12.8z"/></svg>';
const SUN = '<svg class="ti-sun" width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="square" stroke-linejoin="miter" aria-hidden="true"><circle cx="12" cy="12" r="4"/><path d="M12 2v2m0 16v2M4.9 4.9l1.4 1.4m11.4 11.4 1.4 1.4M2 12h2m16 0h2M4.9 19.1l1.4-1.4m11.4-11.4 1.4-1.4"/></svg>';
const CHEV = '<svg class="mh-chev" width="10" height="10" viewBox="0 0 10 10" aria-hidden="true"><path d="M1 3l4 4 4-4" fill="none" stroke="currentColor" stroke-width="2"/></svg>';

// The lines the report needs on top of components/masthead.css.
export const REPORT_CSS = `
/* ── on the event report (scripts/site-bar.mjs) ── */
html.has-site-bar .masthead .top-row,
html.has-site-bar .masthead .wordmark-row,
html.has-site-bar #theme-toggle { display: none !important; }
html.has-site-bar .masthead { padding-top: var(--space-7, 32px); }
html.has-site-bar { scroll-padding-top: calc(var(--mh-h) + 12px); }
.mh [data-site-theme] .ti-sun { display: none; }
[data-theme="dark"] .mh [data-site-theme] .ti-moon { display: none; }
[data-theme="dark"] .mh [data-site-theme] .ti-sun { display: block; }
.mh a { text-decoration: none; }
`;

const esc = (s) => String(s).replace(/&/g, '&amp;').replace(/"/g, '&quot;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
const get = (obj, path) => path.split('.').reduce((a, k) => (a && a[k] !== undefined ? a[k] : undefined), obj);

// The words bar.js needs, from the site's own locale files.
export async function barStrings(code, root = ROOT) {
  const file = { EN: 'en', VN: 'vi' }[code] || 'en';
  const S = (await import(pathToFileURL(join(root, 'src/data/locales', `${file}.js`)).href)).default;
  const { NOW_PLAYING_URL, FRESH_MS, POLL_MS } = await import(pathToFileURL(join(root, 'src/data/deck/now-playing.js')).href);
  return {
    langMenu: get(S, 'langMenuLabel'),
    openMenu: get(S, 'a11y.openMenu'),
    closeMenu: get(S, 'a11y.closeMenu'),
    playing: get(S, 'deck.building.playing'),
    open: get(S, 'deck.status.open'),
    closed: get(S, 'deck.status.closed'),
    till: get(S, 'deck.status.till'),
    opens: get(S, 'deck.status.opens'),
    theme: get(S, 'theme'),
    nowPlaying: NOW_PLAYING_URL,
    freshMs: FRESH_MS,
    pollMs: POLL_MS,
  };
}

// The report's language button + list (EN, VI), the current one marked.
export function langControl(code, label, langs) {
  const cur = langs.find((l) => l.code === code) || langs[0];
  const items = langs.map((l) => {
    const meta = { EN: ['EN', 'English'], VN: ['VN', 'Tiếng Việt'] }[l.code] || [l.code, l.code];
    return `<a href="${l.href}" hreflang="${l.iso}" lang="${l.iso}"${l.code === code ? ' aria-current="page"' : ''}><span>${meta[0]}</span><span>${meta[1]}</span></a>`;
  }).join('');
  const curLabel = ({ EN: 'EN', VN: 'VN' })[cur.code] || cur.code;
  return `<button type="button" class="mh-btn" aria-haspopup="true" aria-expanded="false" aria-controls="site-bar-langs" aria-label="${esc(label)}">${curLabel}${CHEV}</button>`
    + `<nav id="site-bar-langs" class="mh-pop" aria-label="${esc(label)}" hidden>${items}</nav>`;
}

// injectBar(html, …) → the report page with the bar in it. Pure, so
// scripts/selftest.mjs pins it. A page that already has a bar is returned as
// it is.
export function injectBar(html, { header, code, strings, cssHref, jsHref, langs = REPORT_LANGS }) {
  if (/\bhas-site-bar\b/.test(html) || !/<body[^>]*>/.test(html) || !/<\/head>/.test(html)) return html;
  const theme = `<button type="button" class="mh-btn" data-site-theme="" aria-label="${esc(`${strings.theme.group}: ${strings.theme.night}`)}">${MOON}${SUN}</button>`;
  const bar = header
    .replace('<header class="mh"', `<header class="mh" data-site-bar="${esc(JSON.stringify(strings))}"`)
    .replace('<!--site-bar:lang-->', langControl(code, strings.langMenu, langs))
    .split('<!--site-bar:theme-->').join(theme);
  let out = html;
  out = out.replace(/<html([^>]*)>/, (m, attrs) => (/\bclass="/.test(attrs)
    ? `<html${attrs.replace(/\bclass="/, 'class="has-site-bar ')}>`
    : `<html class="has-site-bar"${attrs}>`));
  out = out.replace('</head>', `<link rel="stylesheet" href="${cssHref}">\n</head>`);
  out = out.replace(/<body[^>]*>/, (m) => `${m}\n${bar}\n`);
  out = out.replace(/<\/body>/, `<script src="${jsHref}" defer></script>\n</body>`);
  return out;
}

const hash = (s) => createHash('sha256').update(s).digest('hex').slice(0, 10);

// After the prerender: write the stylesheet and put the bar into the report.
// `bars` is { EN: { header }, VN: … } from EXTRACT. Returns what it
// did, one line per page, for the build log.
export async function addSiteBar(dist, bars, root = ROOT) {
  const log = [];
  const css = readFileSync(join(root, 'src/components/masthead.css'), 'utf8') + REPORT_CSS;
  const jsFile = join(dist, 'site-bar', 'bar.js');
  if (!existsSync(jsFile)) return ['site bar: dist/site-bar/bar.js is missing (public/site-bar/bar.js) — the report keeps its own header'];
  mkdirSync(join(dist, 'site-bar'), { recursive: true });
  writeFileSync(join(dist, 'site-bar', 'bar.css'), css, 'utf8');
  const cssHref = `/site-bar/bar.css?v=${hash(css)}`;
  const jsHref = `/site-bar/bar.js?v=${hash(readFileSync(jsFile, 'utf8'))}`;
  for (const t of TARGETS) {
    const file = join(dist, t.file);
    const bar = bars[t.code];
    if (!existsSync(file)) { log.push(`site bar: no dist/${t.file} — skipped`); continue; }
    if (!bar) { log.push(`site bar: ${t.from} did not render — dist/${t.file} keeps its own header`); continue; }
    const strings = await barStrings(t.code, root);
    const before = readFileSync(file, 'utf8');
    const after = injectBar(before, { ...bar, code: t.code, strings, cssHref, jsHref });
    if (after === before) { log.push(`site bar: dist/${t.file} unchanged (already has one, or no <head>/<body>)`); continue; }
    writeFileSync(file, after, 'utf8');
    log.push(`site bar: dist/${t.file} ✓`);
  }
  return log;
}

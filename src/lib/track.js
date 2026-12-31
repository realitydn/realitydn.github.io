// track.js — the site's own counting: visits and taps, sent to the webapp's
// Analytics page. This file is THE LIST: every beacon the site can send is
// named here, and nothing that is not named here is sent. The webapp's
// collector (/api/analytics/collect) is matched against it.
//
// WHAT A BEACON IS
//   POST https://app.realitydn.com/api/analytics/collect
//   body (JSON text):  { "kind": "view" | "click", "surface": "site",
//                        "target": "<one of the targets below>", "lang": "en" }
// Nothing else is in it: no id of any kind, no address, no referrer of our
// own, no timing. The site sets no cookie and stores nothing in the browser
// for this.
//
// HOW IT IS SENT (see `send` below)
//   fetch, with `keepalive` so a tap that leaves the page still gets out, and
//   `credentials: 'omit'` so the browser sends NO COOKIE — the webapp lives on
//   the same site (app.realitydn.com), and its collector attaches a signed-in
//   member's id when it sees their cookie. navigator.sendBeacon cannot leave
//   cookies off, so it is only the fallback for a browser with no fetch.
//   The body is JSON sent as text/plain in `no-cors` mode: a "simple" request,
//   so there is no CORS preflight and the collector needs no CORS headers.
//   Fire-and-forget: the answer is never read, and nothing here can throw
//   into the page.
//
// WHEN IT IS OFF (see `trackingAllowed`)
//   • anywhere but the live site: localhost, a dev server, a pages.dev preview;
//   • in the prerender and under any automated browser (navigator.webdriver),
//     so a build never counts as a visit;
//   • when the visitor's browser sends Do Not Track or Global Privacy Control.
//
// Pure where it can be (the list, the link sorter, the on/off rule), so
// scripts/selftest.mjs pins them without a browser.
import { LANGS, langFromPath, stripLangPrefix } from '../data/languages.js';
import { FEED_BASE } from '../data/feed.js';
import { plainWebappPath } from './webapp-url.js';

export const COLLECT_URL = `${FEED_BASE}/api/analytics/collect`;
export const SURFACE = 'site';
export const LIVE_HOSTS = ['realitydn.com', 'www.realitydn.com'];

// ───────────────────────────────────────────────────────────── THE LIST ──
// kind "view" · one per page load, per target
//   page                 the home page (any of the six languages)
//   page:guidelines      /event-guidelines
//   page:host-guide      /host-guide
//   card:<key>           a home-page section, the first time it is the one
//                        being read for a second (keys = the ids in
//                        components/deck/deck.js)
export const PAGES = {
  '/': 'page',
  '/event-guidelines': 'page:guidelines',
  '/host-guide': 'page:host-guide',
};
export const CARDS = ['events', 'first', 'menus', 'held', 'gallery', 'host', 'giving', 'connect', 'visit'];

// kind "click" · every tap
//   webapp               a link to the webapp. With the link's utm_medium when
//                        it has one: "webapp:header", "webapp:deck_events" …
//   whatsapp, instagram, facebook, email
//   directions           Google Maps
//   menu_pdf             the drinks menu PDF
//   event                an event opened on the site: from a list, or from
//                        inside the pop-up (another date, "also coming up")
//   fundraiser           a link to the webapp's fundraising record
//   event_report         the link to the weekly event report
//   proposal_open:<kind> a proposal form opened by a tap, for that kind of
//                        event: public | private | art
//   proposal_sent:<kind> a proposal form submitted, and accepted
//                        (the bare names, with no kind, are still on the list)
//   lang_switch          another language picked in the language menu
export const TAPS = [
  'webapp', 'whatsapp', 'instagram', 'facebook', 'email', 'directions', 'menu_pdf',
  'event', 'fundraiser', 'event_report', 'proposal_open', 'proposal_sent', 'lang_switch',
];
// Every utm_medium the site's webapp links carry today (a selftest keeps this
// in step with the source). Any other medium that fits MEDIUM is still sent.
export const MEDIUMS = [
  'header', 'header_mobile', 'header_menu', 'footer', 'find_us', 'get_app_strip', 'after_dark',
  'schedule_see_all', 'deck_events', 'deck_first', 'deck_connect', 'hero_line',
  'event_overlay', 'event_overlay_next', 'event_overlay_also', 'rsvp_notice',
];
const MEDIUM = /^[a-z0-9_]{1,32}$/;
// The three kinds of thing a visitor can propose (the Host card's choice).
export const PROPOSAL_KINDS = ['public', 'private', 'art'];
export const LANG_CODES = LANGS.map((l) => l.iso); // en vi ru uk ko ja

const VIEW_TARGETS = new Set([...Object.values(PAGES), ...CARDS.map((k) => `card:${k}`)]);
const TAP_TARGETS = new Set([
  ...TAPS,
  ...['proposal_open', 'proposal_sent'].flatMap((t) => PROPOSAL_KINDS.map((k) => `${t}:${k}`)),
]);

// beaconFor(kind, target, lang) → the body to send, or null when the list
// does not have it. The only door a beacon leaves by.
export function beaconFor(kind, target, lang) {
  if (typeof target !== 'string' || !LANG_CODES.includes(lang)) return null;
  let ok = false;
  if (kind === 'view') ok = VIEW_TARGETS.has(target);
  else if (kind === 'click') {
    ok = TAP_TARGETS.has(target) || (target.startsWith('webapp:') && MEDIUM.test(target.slice(7)));
  }
  return ok ? { kind, surface: SURFACE, target, lang } : null;
}

// pageTarget('/vn/event-guidelines/') → 'page:guidelines'. A page that is not
// on the list (the 404 page, the dev-only lab) is not counted.
export function pageTarget(pathname) {
  return PAGES[stripLangPrefix(pathname || '/')] || null;
}

// '/vn/…' → 'vi'
export function langOf(pathname) {
  const code = langFromPath(pathname || '/');
  return (LANGS.find((l) => l.code === code) || LANGS[0]).iso;
}

// linkTarget(href, origin) → which tap a followed link is, or null for a link
// the site does not count (in-page anchors, the calendar file, anything else).
const APP_HOST = (() => { try { return new URL(FEED_BASE).hostname; } catch { return 'app.realitydn.com'; } })();
const under = (host, domain) => host === domain || host.endsWith(`.${domain}`);
export function linkTarget(href, origin = 'https://realitydn.com') {
  let u;
  try { u = new URL(String(href), origin); } catch { return null; }
  if (u.protocol === 'mailto:') return 'email';
  if (u.protocol !== 'https:' && u.protocol !== 'http:') return null;
  const host = u.hostname.toLowerCase();
  let path = u.pathname;
  if (host === APP_HOST || host === 'app.realitydn.com') {
    path = plainWebappPath(path); // /ko/fundraisers counts as /fundraisers
    if (path === '/fundraisers' || path.startsWith('/fundraisers/')) return 'fundraiser';
    if (path.startsWith('/api/')) return null; // the calendar file, the feeds
    const medium = (u.searchParams.get('utm_medium') || '').toLowerCase();
    return MEDIUM.test(medium) ? `webapp:${medium}` : 'webapp';
  }
  if (host === 'chat.whatsapp.com' || host === 'wa.me' || under(host, 'whatsapp.com')) return 'whatsapp';
  if (under(host, 'instagram.com')) return 'instagram';
  if (under(host, 'facebook.com') || host === 'fb.com' || host === 'fb.me') return 'facebook';
  if (host === 'maps.google.com' || host === 'maps.app.goo.gl' || host === 'goo.gl'
    || (under(host, 'google.com') && path.startsWith('/maps'))) return 'directions';
  let here = '';
  try { here = new URL(origin).hostname.toLowerCase(); } catch { /* no origin */ }
  if (host === here || LIVE_HOSTS.includes(host)) {
    if (/^\/menu-drinks-[a-z]+\.pdf$/.test(path)) return 'menu_pdf';
    if (path === '/event-report' || path.startsWith('/event-report/')) return 'event_report';
  }
  return null;
}

// trackingAllowed(env) → may this browser, on this page, send beacons at all?
export function trackingAllowed({ hostname, prerender, webdriver, dnt, gpc } = {}) {
  if (prerender || webdriver || dnt || gpc) return false;
  return LIVE_HOSTS.includes(String(hostname || '').toLowerCase());
}

// ───────────────────────────────────────────────────────── the browser ──
const MAX_PER_LOAD = 80; // a runaway loop can never flood the collector
const DWELL_MS = 1000; // a card counts once it has been read for a second

let state = null;
function setup() {
  if (state) return state;
  state = { on: false, url: COLLECT_URL, seen: new Set(), sent: 0 };
  if (typeof window === 'undefined' || typeof navigator === 'undefined') return state;
  try {
    const dnt = [navigator.doNotTrack, window.doNotTrack, navigator.msDoNotTrack].some((v) => v === '1' || v === 'yes');
    const env = {
      hostname: window.location.hostname,
      prerender: !!window.__PRERENDER__,
      webdriver: !!navigator.webdriver,
      dnt,
      gpc: navigator.globalPrivacyControl === true,
    };
    // DEVELOPMENT ONLY: `?track=<url>` switches the beacons on in a dev server
    // and points them at a test collector, never at the webapp. In a
    // production build `import.meta.env.DEV` is the literal `false` and this
    // block is dropped.
    const dev = typeof import.meta !== 'undefined' && import.meta.env && import.meta.env.DEV;
    if (dev) {
      const test = new URLSearchParams(window.location.search).get('track');
      if (test && /^https?:\/\//.test(test)) {
        state.url = test;
        env.hostname = LIVE_HOSTS[0];
        env.webdriver = false;
      }
    }
    state.on = trackingAllowed(env);
  } catch {
    state.on = false;
  }
  return state;
}

// The request itself. See "HOW IT IS SENT" at the top of this file.
function send(url, payload) {
  const body = JSON.stringify(payload);
  try {
    if (typeof fetch === 'function') {
      fetch(url, {
        method: 'POST',
        body,
        keepalive: true,
        credentials: 'omit',
        mode: 'no-cors',
        cache: 'no-store',
        headers: { 'Content-Type': 'text/plain;charset=UTF-8' },
      }).catch(() => {});
      return;
    }
    if (typeof navigator.sendBeacon === 'function') navigator.sendBeacon(url, body);
  } catch {
    // counting must never break the page
  }
}

function fire(kind, target) {
  try {
    const s = setup();
    if (!s.on || s.sent >= MAX_PER_LOAD) return;
    const payload = beaconFor(kind, target, langOf(window.location.pathname));
    if (!payload) return;
    if (kind === 'view') {
      if (s.seen.has(target)) return;
      s.seen.add(target);
    }
    s.sent += 1;
    send(s.url, payload);
  } catch {
    // never into the page
  }
}

// view(target): once per page load.   tap(target): every time.
export const view = (target) => fire('view', target);
export const tap = (target) => fire('click', target);

// The page the visitor is on. Called on every route (App.jsx); each page
// counts once per load.
export function trackPage(pathname) {
  const target = pageTarget(pathname);
  if (target) view(target);
}

// Every followed link, sorted by where it goes (linkTarget). One listener on
// the document, after the page's own handlers have run: a link the page
// handled itself (an event opening in the pop-up, an in-page jump) has
// cancelled the click and is not counted here.
export function installLinkTaps() {
  if (typeof document === 'undefined' || !setup().on) return () => {};
  const onClick = (e) => {
    try {
      if (e.defaultPrevented) return;
      if (e.type === 'auxclick' && e.button !== 1) return; // a middle click opens a tab
      const a = e.target && e.target.closest ? e.target.closest('a[href]') : null;
      if (!a) return;
      const target = linkTarget(a.href, window.location.origin);
      if (target) tap(target);
    } catch {
      // never into the page
    }
  };
  document.addEventListener('click', onClick);
  document.addEventListener('auxclick', onClick);
  return () => {
    document.removeEventListener('click', onClick);
    document.removeEventListener('auxclick', onClick);
  };
}

// The home page's sections. The top bar's menu already marks the card being
// read (Header's aria-current, or the seam's data-seam-cur while it runs),
// open or not; this watches that mark, so it needs no scroll listener and
// cannot disagree with what the visitor is shown. It watches the whole page
// for it: the bar is drawn again for each page and language. A card counts once it has
// been the marked one for a second with the tab in view, so a jump from the
// top of the page to the bottom does not count the seven cards it passes.
export function installCardViews() {
  if (typeof document === 'undefined' || typeof MutationObserver === 'undefined' || !setup().on) return () => {};
  const nav = document.body;
  if (!nav) return () => {};
  let pending = null;
  let timer = 0;
  const current = () => {
    const seam = document.documentElement.hasAttribute('data-seam');
    const el = nav.querySelector(seam ? '.mh-cards [data-seam-cur]' : '.mh-cards [aria-current="true"]');
    return el ? el.getAttribute('data-id') : null;
  };
  const check = () => {
    const cur = document.visibilityState === 'visible' ? current() : null;
    if (cur === pending) return;
    clearTimeout(timer);
    pending = cur;
    if (!cur || !CARDS.includes(cur)) return;
    timer = setTimeout(() => {
      if (pending === cur && document.visibilityState === 'visible' && current() === cur) view(`card:${cur}`);
    }, DWELL_MS);
  };
  const mo = new MutationObserver(check);
  mo.observe(nav, { attributes: true, subtree: true, attributeFilter: ['aria-current', 'data-seam-cur'] });
  document.addEventListener('visibilitychange', check);
  check();
  return () => {
    mo.disconnect();
    document.removeEventListener('visibilitychange', check);
    clearTimeout(timer);
  };
}

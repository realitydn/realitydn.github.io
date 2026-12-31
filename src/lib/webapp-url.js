// webapp-url.js — which address of the webapp a page links to.
//
// Since 1.1.27 the webapp's public pages have an address of their own in
// Vietnamese, Korean and Japanese: app.realitydn.com/vi, /ko and /ja. The
// site's /vn/, /ko/ and /ja/ pages link to those. English, Russian and
// Ukrainian pages link to the plain address (/ru and /uk are 404 there).
//
// Only the paths in PUBLIC have one. Anything else (the feeds and the
// calendar file under /api/, sign-in, a profile, staff pages) is 404 with a
// prefix, so webappUrl() hands it back exactly as it came.

export const WEBAPP = 'https://app.realitydn.com';

// The site's language code → the webapp's prefix. Vietnamese is /vi there;
// its /vn only redirects.
export const WEBAPP_PREFIX = { VN: '/vi', KO: '/ko', JA: '/ja' };

const PUBLIC = [
  /^\/$/,
  /^\/(about|menu|fundraisers)\/?$/,
  /^\/(events|series|hosts|fundraisers)\/[^/.]+\/?$/,
];

// webappUrl('https://app.realitydn.com/series/pub-quiz?utm_source=website', 'KO')
//   → 'https://app.realitydn.com/ko/series/pub-quiz?utm_source=website'
// The query and the hash are kept. Another site, a path not in PUBLIC, one
// that already has a prefix, or something that isn't a URL: unchanged.
export function webappUrl(url, lang) {
  const prefix = WEBAPP_PREFIX[lang];
  if (!prefix || typeof url !== 'string') return url;
  let u;
  try { u = new URL(url); } catch { return url; }
  if (u.origin !== WEBAPP || !PUBLIC.some((re) => re.test(u.pathname))) return url;
  u.pathname = (prefix + u.pathname).replace(/\/$/, '');
  return u.toString();
}

// An event's page in the webapp: the feed's sourceUrl, else the canonical
// /events/<id>.
export const eventPageUrl = (ev, lang) =>
  webappUrl((ev && ev.sourceUrl) || `${WEBAPP}/events/${ev && ev.id}`, lang);

// '/ko/fundraisers' → '/fundraisers' · '/ko' → '/' · '/events/x' → '/events/x'
export function plainWebappPath(pathname) {
  for (const p of Object.values(WEBAPP_PREFIX)) {
    if (pathname === p) return '/';
    if (pathname.startsWith(`${p}/`)) return pathname.slice(p.length);
  }
  return pathname;
}

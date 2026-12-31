/**
 * build-seo-files.mjs — writes public/sitemap.xml, public/llms.txt and
 * public/llms-full.txt from the site's own sources of truth, so none of them
 * can drift from what the pages say:
 *
 *   LANGS (src/data/languages.js)   → sitemap URLs + hreflang alternates
 *   locales/en.js + vi.js           → facts, rules, FAQ, event guidelines
 *   src/data/faq.js                 → the same FAQ the FAQPage JSON-LD emits
 *   src/data/menu.js                → price ranges + the full priced menu
 *   src/data/room-rates.js          → room rental rates
 *   src/data/feed.js                → the ICS feed URL
 *   index.html                      → geo coordinates (LocalBusiness JSON-LD)
 *   public/feed-snapshot.json       → weekly lineup + next 14 days of events,
 *                                     and the language exchange guide's series
 *                                     (src/data/guides/language-exchange.js)
 *   the app's fundraisers feed      → the Fundraisers section (read here, with
 *                                     a short timeout; no rows or no answer →
 *                                     src/data/deck/fundraisers.js stand-ins)
 *
 * Runs in `prebuild` AFTER fetch-feed.mjs (so the snapshot is fresh); Vite
 * then copies public/ into dist/. Deterministic for a given day + snapshot:
 * no random ordering, dates in Đà Nẵng time (UTC+7).
 *
 * FAIL-SOFT, like fetch-feed.mjs: a missing/broken snapshot only drops the
 * events sections, and any other error leaves the previously committed files
 * in place and exits 0 — this script must never fail a deploy.
 */
import { readFileSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { execSync } from 'node:child_process';

const __dirname = dirname(fileURLToPath(import.meta.url));
const ROOT = join(__dirname, '..');
const PUB = join(ROOT, 'public');
const SITE = 'https://realitydn.com';
const ICT = 'Asia/Ho_Chi_Minh';
const UPCOMING_DAYS = 14;

const load = (rel) => import(pathToFileURL(join(ROOT, rel)).href);

// 'YYYY-MM-DD' in Đà Nẵng time.
const ymd = (d) => new Intl.DateTimeFormat('en-CA', { timeZone: ICT, year: 'numeric', month: '2-digit', day: '2-digit' }).format(d);
const hm = (d) => new Intl.DateTimeFormat('en-GB', { timeZone: ICT, hour: '2-digit', minute: '2-digit', hour12: false }).format(d);
const weekday = (d) => new Intl.DateTimeFormat('en-US', { timeZone: ICT, weekday: 'long' }).format(d);
const dayLabel = (d) => new Intl.DateTimeFormat('en-GB', { timeZone: ICT, weekday: 'short', day: 'numeric', month: 'short' }).format(d);
const WEEK_ORDER = ['Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday', 'Sunday'];
const oneLine = (s) => String(s || '').replace(/\s+/g, ' ').trim();

function makeT(STR, lang) {
  const lookup = (root, k) => k.split('.').reduce((a, c) => (a && a[c] !== undefined ? a[c] : undefined), root);
  return {
    use: (k) => {
      const v = lookup(STR[lang], k);
      if (v !== undefined) return v;
      const en = lookup(STR.EN, k);
      return en !== undefined ? en : k;
    },
  };
}

// Last commit date touching the given paths (for pages that don't change per
// build); falls back to today when git isn't available (e.g. a bare tarball).
function gitDate(paths, fallback) {
  try {
    const out = execSync(`git log -1 --format=%cs -- ${paths.join(' ')}`, { cwd: ROOT, stdio: ['ignore', 'pipe', 'ignore'] })
      .toString().trim();
    return /^\d{4}-\d{2}-\d{2}$/.test(out) ? out : fallback;
  } catch {
    return fallback;
  }
}

function readSnapshot() {
  try {
    const snap = JSON.parse(readFileSync(join(PUB, 'feed-snapshot.json'), 'utf8'));
    return Array.isArray(snap.events) ? snap.events : null;
  } catch {
    return null;
  }
}

// The weekly event report's figures (scripts/event-report/build.py). Optional:
// without the file the sitemap still lists the report and llms.txt skips the numbers.
function readEventStats() {
  try {
    const s = JSON.parse(readFileSync(join(PUB, 'event-report', 'stats.json'), 'utf8'));
    return s && s.totals && /^\d{4}-\d{2}-\d{2}$/.test(s.asOf) ? s : null;
  } catch {
    return null;
  }
}

// 'YYYY-MM-DD' → house d.m.yy ('2026-11-24' → '24.11.26').
const dmy = (iso) => { const [y, m, d] = iso.split('-').map(Number); return `${d}.${m}.${String(y).slice(2)}`; };

function statsSection(s) {
  if (!s) return [];
  const cats = (s.categories || []).filter((c) => c.events).map((c) => `${c.name} ${c.events.toLocaleString('en-US')}`).join(' · ');
  return [
    `## Reality by the numbers (to ${dmy(s.asOf)})`,
    '',
    `- ${s.totals.events.toLocaleString('en-US')} events since opening on ${dmy(s.openedOn)}, from ${s.totals.series} different series and one-offs (${s.totals.seriesRepeated} of them have run more than once)`,
    `- ${s.last30.events} events in the last 30 days; about ${Math.round(s.perWeek90)} a week over the last 90 days`,
    `- ${s.seriesRunning} recurring series running now; ${s.debuted30} new series in the last 30 days`,
    cats ? `- By kind, all time: ${cats}` : null,
    '- Full report, updated weekly: [realitydn.com/event-report/](https://realitydn.com/event-report/) ([Tiếng Việt](https://realitydn.com/event-report/vn/)); the same figures as JSON: [stats.json](https://realitydn.com/event-report/stats.json)',
    '',
  ].filter((x) => x !== null);
}

const costText = (ev) => (ev.cost ? `entry ${ev.cost}` : 'free');

// Limited-spot events (feed rsvpCapacity): main() swaps in the site's own
// needsRsvp + the EN sentence (src/data/feed-helpers.js, cal-feed.js), so the
// llms listings say what every on-site listing says. Until then — or if the
// load fails — nothing is added and the lines read as before.
let rsvpNote = () => '';

// ---------------------------------------------------------------- sitemap
function buildSitemap({ LANGS, pathFor }, today, guides = []) {
  const guidelinesDate = gitDate(['src/pages/EventGuidelines.jsx', 'src/data/locales'], today);
  // /host-guide/ is a noindex stub — deliberately absent.
  const pages = [
    { base: '/', lastmod: today, changefreq: 'daily', priority: '1.0' },
    { base: '/event-guidelines', lastmod: guidelinesDate, changefreq: 'monthly', priority: '0.6' },
  ];
  const alts = (base) => [
    ...LANGS.map((l) => `    <xhtml:link rel="alternate" hreflang="${l.iso}" href="${SITE}${pathFor(l.code, base)}"/>`),
    `    <xhtml:link rel="alternate" hreflang="x-default" href="${SITE}${pathFor('EN', base)}"/>`,
  ].join('\n');
  const urls = pages.flatMap((p) => LANGS.map((l) => [
    '  <url>',
    `    <loc>${SITE}${pathFor(l.code, p.base)}</loc>`,
    `    <lastmod>${p.lastmod}</lastmod>`,
    `    <changefreq>${p.changefreq}</changefreq>`,
    `    <priority>${p.priority}</priority>`,
    alts(p.base),
    '  </url>',
  ].join('\n')));
  // The event report is a static page in two languages only (scripts/event-report/).
  const report = { en: `${SITE}/event-report/`, vi: `${SITE}/event-report/vn/` };
  const reportAlts = [
    `    <xhtml:link rel="alternate" hreflang="en" href="${report.en}"/>`,
    `    <xhtml:link rel="alternate" hreflang="vi" href="${report.vi}"/>`,
    `    <xhtml:link rel="alternate" hreflang="x-default" href="${report.en}"/>`,
  ].join('\n');
  const reportDate = readEventStats()?.asOf || today;
  for (const loc of [report.en, report.vi]) {
    urls.push([
      '  <url>',
      `    <loc>${loc}</loc>`,
      `    <lastmod>${reportDate}</lastmod>`,
      '    <changefreq>weekly</changefreq>',
      '    <priority>0.5</priority>',
      reportAlts,
      '  </url>',
    ].join('\n'));
  }
  // The audience guides: their own paths, in the languages each one has.
  for (const g of guides) {
    const alts = [
      ...Object.entries(g.paths).map(([code, path]) => `    <xhtml:link rel="alternate" hreflang="${LANGS.find((l) => l.code === code).iso}" href="${SITE}${path}"/>`),
      `    <xhtml:link rel="alternate" hreflang="x-default" href="${SITE}${g.paths.EN}"/>`,
    ].join('\n');
    for (const path of Object.values(g.paths)) {
      urls.push([
        '  <url>',
        `    <loc>${SITE}${path}</loc>`,
        `    <lastmod>${today}</lastmod>`,
        '    <changefreq>daily</changefreq>',
        '    <priority>0.8</priority>',
        alts,
        '  </url>',
      ].join('\n'));
    }
  }
  return [
    '<?xml version="1.0" encoding="UTF-8"?>',
    '<!-- GENERATED by scripts/build-seo-files.mjs at prebuild — do not edit.',
    '     Every language twin lists all six alternates (+ x-default), trailing-',
    '     slash URLs (the form the host serves without a redirect). The noindex',
    '     /host-guide/ stub is intentionally omitted. -->',
    '<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9"',
    '        xmlns:xhtml="http://www.w3.org/1999/xhtml">',
    ...urls,
    '</urlset>',
    '',
  ].join('\n');
}

// ---------------------------------------------------------------- events
function eventSections(events, now) {
  if (!events) return { lineup: null, upcoming: null };
  const nowMs = now.getTime();
  const horizon = nowMs + UPCOMING_DAYS * 86400000;
  const live = events.filter((e) => e && e.startsAt && e.status !== 'cancelled' && !Number.isNaN(Date.parse(e.startsAt)));
  const soon = live
    .filter((e) => Date.parse(e.startsAt) >= nowMs && Date.parse(e.startsAt) < horizon)
    .sort((a, b) => Date.parse(a.startsAt) - Date.parse(b.startsAt) || String(a.title_en).localeCompare(String(b.title_en)));

  // Weekly lineup: series with 3+ instances in the snapshot window that still
  // have one in the next two weeks — i.e. the recurring nights, not one-offs.
  const counts = new Map();
  for (const e of live) if (e.seriesId) counts.set(e.seriesId, (counts.get(e.seriesId) || 0) + 1);
  const seen = new Set();
  const recurring = [];
  for (const e of soon) {
    if (!e.seriesId || seen.has(e.seriesId) || (counts.get(e.seriesId) || 0) < 3) continue;
    seen.add(e.seriesId);
    recurring.push(e);
  }
  const byDay = new Map(WEEK_ORDER.map((d) => [d, []]));
  for (const e of recurring) byDay.get(weekday(new Date(e.startsAt))).push(e);
  const lineup = WEEK_ORDER
    .filter((d) => byDay.get(d).length)
    .map((d) => {
      const items = byDay.get(d)
        .sort((a, b) => hm(new Date(a.startsAt)).localeCompare(hm(new Date(b.startsAt))))
        // seriesUrl (app feed, additive since 18.10.26): the series' own evergreen
        // page on the app — linked so an assistant lands on the stable URL, not
        // this week's date.
        .map((e) => `${hm(new Date(e.startsAt))} ${e.seriesUrl ? `[${oneLine(e.title_en)}](${e.seriesUrl})` : oneLine(e.title_en)} (${costText(e)}${rsvpNote(e) ? ', RSVP required' : ''})`);
      return `- ${d}: ${items.join('; ')}`;
    });

  const upcoming = soon.map((e) => {
    const d = new Date(e.startsAt);
    const end = e.endsAt ? `–${hm(new Date(e.endsAt))}` : '';
    const where = e.location?.name_en ? ` · ${oneLine(e.location.name_en)}` : '';
    const host = e.host ? ` · hosted by ${oneLine(e.host)}` : '';
    const link = e.sourceUrl ? ` — ${e.sourceUrl}` : '';
    const rsvp = rsvpNote(e) ? ` · ${rsvpNote(e)}` : '';
    return `- ${dayLabel(d)} ${hm(d)}${end} · ${oneLine(e.title_en)}${where}${host} · ${costText(e)}${rsvp}${link}`;
  });
  return { lineup, upcoming };
}

// ---------------------------------------------------------------- menu
function menuRanges(MENU) {
  return MENU.map((cat) => {
    // Add-ons ("Add raw wild honey + lime", 5k) are not drinks — keep them out of the range.
    const prices = cat.sections.flatMap((s) => s.items
      .filter((i) => !/^add\s/i.test(i.nameEN || ''))
      .map((i) => Number(i.price)).filter((n) => Number.isFinite(n) && n > 0));
    if (!prices.length) return null;
    const lo = Math.min(...prices), hi = Math.max(...prices);
    return `- ${cat.labelEN}: ${lo === hi ? `${lo}k` : `${lo}k–${hi}k`} VND`;
  }).filter(Boolean);
}

function menuFull(MENU) {
  const out = [];
  for (const cat of MENU) {
    out.push(`### ${cat.labelEN} / ${cat.labelVI || cat.labelEN}`, '');
    for (const s of cat.sections) {
      out.push(`#### ${s.labelEN}${s.labelVI && s.labelVI !== s.labelEN ? ` / ${s.labelVI}` : ''}`, '');
      for (const i of s.items) {
        const vi = i.nameVI && i.nameVI !== i.nameEN ? ` / ${i.nameVI}` : '';
        const price = Number(i.price) > 0 ? ` — ${Number(i.price) * 1000} VND (${i.price}k)` : '';
        const desc = i.descEN ? ` — ${oneLine(i.descEN)}` : '';
        out.push(`- ${i.nameEN}${vi}${price}${desc}`);
      }
      out.push('');
    }
  }
  return out;
}

// ---------------------------------------------------------------- fundraisers
// The same record the home page's "Charitable giving" card shows: the app's
// fundraisers feed when it has rows, else the site's stand-in list
// (src/data/deck/fundraisers.js, the owner's own figures). The app's list page
// is linked only when the rows came from the feed, so the link is never to an
// empty page. `giving` is null when the record could not be loaded at all;
// the section is then left out.
const longDate = (iso) => new Intl.DateTimeFormat('en-GB', { timeZone: 'UTC', day: 'numeric', month: 'short', year: 'numeric' })
  .format(new Date(`${String(iso).slice(0, 10)}T12:00:00Z`));

function givingLines(giving) {
  if (!giving || !giving.view.rows.length) return [];
  const { view, vnd } = giving;
  const rows = view.rows.map((r) => {
    const to = r.recipient ? ` · given to ${r.recipient}${r.recipient_vi ? ` (${r.recipient_vi})` : ''}` : '';
    const handed = r.handedOverOn ? ` · handed over ${longDate(r.handedOverOn)}` : '';
    const title = r.url ? `[${oneLine(r.title)}](${r.url})` : oneLine(r.title);
    const summary = r.summary ? ` — ${oneLine(r.summary)}` : '';
    return `- ${r.heldOn ? `${longDate(r.heldOn)} · ` : ''}${title} · ${vnd(r.amountVnd)} raised${to}${handed}${summary}`;
  });
  return [
    '## Fundraisers held at Reality',
    '',
    `${vnd(view.totalVnd)} (Vietnamese đồng) raised and handed over across ${view.rows.length} fundraiser${view.rows.length === 1 ? '' : 's'}, newest first:`,
    '',
    ...rows,
    view.live && view.page ? `- The full record, with photos and receipts: [${view.page.replace(/^https?:\/\//, '')}](${view.page})` : null,
    '',
  ];
}

// ---------------------------------------------------------------- language exchange
// The guide's series, as the guide lists them (EN order): the same rows the
// page is built from, so llms.txt and the page agree.
function lxSection(lx) {
  if (!lx) return [];
  const { rows, copy, paths } = lx;
  const ascii = (s) => s.normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/đ/g, 'd').replace(/Đ/g, 'D');
  const lines = rows.map((r) => {
    const facts = [
      copy.whenText(r, 'EN'),
      copy.priceText(r, 'EN').toLowerCase(),
      r.speaks ? `language: ${r.speaks.EN}` : null,
      r.room.EN || null,
      r.host ? `hosted by ${r.host}` : null,
    ].filter(Boolean).join(', ');
    const next = r.dates.map((d) => copy.chipDate(d.startsAt, 'EN')).join(', ');
    return `- [${r.name.EN}](${r.url}): ${facts}. Next: ${next}.${r.what ? ` ${r.what.EN}` : ''}`;
  });
  return [
    '## Language exchange in Da Nang',
    '',
    `Reality is a language exchange venue in Đà Nẵng (Da Nang): Vietnamese locals practising English and foreigners (expats, digital nomads, travellers) learning Vietnamese meet here every week. Guide: [Language exchange in Đà Nẵng](${SITE}${paths.EN}); in Vietnamese, written for Vietnamese readers: [Giao lưu tiếng Anh ở Đà Nẵng](${SITE}${paths.VN}) (${ascii('giao lưu tiếng Anh Đà Nẵng')}, ${ascii('câu lạc bộ tiếng Anh miễn phí')}); in Korean: [${copy.COPY.KO.h1}](${SITE}${paths.KO}); in Japanese: [${copy.COPY.JA.h1}](${SITE}${paths.JA}). The nights themselves run in English and Vietnamese unless a series says otherwise.`,
    '',
    ...(lines.length ? lines : ['- (no language nights in the calendar snapshot; see https://app.realitydn.com/)']),
    '',
  ];
}

// ---------------------------------------------------------------- llms.txt
function buildLlms(ctx) {
  const { en, today, geo, lineup, ranges, rates, icsUrl, menuVersion, giving, lx } = ctx;
  const ih = en.infoHost;
  const L = [];
  L.push(
    '# Reality',
    '',
    `> Reality (Reality - Đà Nẵng; also written Da Nang / Danang) is a café by day, cocktail bar by night and community space at 86 Mai Thúc Lân, Đà Nẵng, Việt Nam. It hosts community events nearly every day — live music, open mics, pub quiz, language exchanges, board game and chess nights, film club, dance classes, talks, workshops and art shows. Its stated mission: to be the easiest place in Đà Nẵng to make friends, a platform for communities, and a bridge between locals and foreigners. Open daily 11:00–02:00.`,
    '',
    `Last updated: ${today} (generated from the website's source at build time; the live event calendar is always at https://app.realitydn.com/).`,
    '',
    'Key facts:',
    '',
    '- Address: 86 Mai Thúc Lân, Đà Nẵng, Việt Nam (ASCII: 86 Mai Thuc Lan, My An, Da Nang, Vietnam) — Mỹ An, in the An Thượng (An Thuong) area, near Mỹ Khê (My Khe) beach',
    geo ? `- Coordinates: ${geo.lat}, ${geo.lng}` : null,
    '- Hours: open daily, 11:00 – 02:00 (11 AM – 2 AM); the third-floor rooftop patio closes at midnight',
    '- Space: three floors — ground-floor café/lounge, second-floor event space and lounge, third-floor rooftop patio',
    `- Drinks: coffee (Vietnamese phin, cold brew), tea, cacao, cocktails, spirits, beer, wine and zero-proof drinks, plus a couple of snacks — a drinks menu, not a restaurant (menu ${menuVersion})`,
    '- Good for: meeting people, working on a laptop by day (AC and lots of outlets; not ideal for long video calls), community events, private room hire, art exhibitions',
    '- Most events are free; some have an entry fee or pre-registration (shown on each event). Everyone using the space is asked to buy something',
    '- Languages: website in six languages — English, Tiếng Việt, Русский, Українська, 한국어, 日本語; the venue itself is bilingual EN/VI',
    '- Contact: reality.dn@gmail.com',
    '',
    '## The Reality app',
    '',
    '- [app.realitydn.com](https://app.realitydn.com/): the live event calendar. Every event has its own page with date, time, description and RSVP; reminders and calendar subscription',
    '- [Menu](https://app.realitydn.com/menu): the drinks + snacks menu with prices in VND, in all six languages',
    `- [Calendar feed (ICS)](${icsUrl}): subscribe in any calendar app`,
    '- For "what\'s on at Reality tonight/this week", the app calendar is the authoritative, always-current source',
    '',
  );
  if (lineup && lineup.length) {
    L.push('## Weekly lineup (recurring nights)', '', 'Derived from the live calendar at build time; check the app for changes. Each linked night has its own page on the app (app.realitydn.com/series/...) with its schedule, price, host, next dates and how many times it has been held.', '', ...lineup, '');
  }
  L.push(...lxSection(lx));
  L.push(...statsSection(readEventStats()));
  L.push('## Drinks prices (VND, "k" = thousand)', '', ...ranges, '', '- Full priced menu: see /llms-full.txt or the [drinks menu PDF](https://realitydn.com/menu-drinks-en.pdf)', '');
  L.push('## House rules', '', ...ih.rules.map((r) => `- ${r}`), '');
  L.push(
    '## Hosting events and renting rooms',
    '',
    '- Anyone can propose an event or art exhibition: [proposal form](https://realitydn.com/#proposal). Read the [Event Guidelines](https://realitydn.com/event-guidelines/) first',
    '- Free public community events: Reality helps reserve and set up the space and promote the event; guests are asked to buy a drink. Ticketed public events either rent the space or split entry 50/50 with Reality',
    '- Private or for-profit events that reserve a whole room pay an hourly rental fee:',
    ...rates.map((r) => `  - ${r}`),
    ...ih.pricing.notes.map((n) => `- ${n}`),
    `- Art exhibitions: ${ih.artGuidelines[1]} Shows ideally stay up a full month.`,
    '',
    ...givingLines(giving),
    '## Main website pages',
    '',
    '- [Homepage (English)](https://realitydn.com/): events, info & FAQ, drinks menu, visit details',
    '- [Trang chủ (Tiếng Việt)](https://realitydn.com/vn/): bản tiếng Việt đầy đủ (also [/ru/](https://realitydn.com/ru/), [/uk/](https://realitydn.com/uk/), [/ko/](https://realitydn.com/ko/), [/ja/](https://realitydn.com/ja/))',
    '- [Event & Branding Guidelines](https://realitydn.com/event-guidelines/): rules for hosting public, private and art events at Reality',
    lx ? `- [Language exchange in Đà Nẵng](${SITE}${lx.paths.EN}): every language and conversation night at Reality, with the next dates ([Giao lưu tiếng Anh ở Đà Nẵng](${SITE}${lx.paths.VN}), for Vietnamese readers; [${lx.copy.COPY.KO.h1}](${SITE}${lx.paths.KO}), for Korean readers; [${lx.copy.COPY.JA.h1}](${SITE}${lx.paths.JA}), for Japanese readers)` : null,
    '- [Reality in numbers](https://realitydn.com/event-report/): every event since opening, counted weekly: totals, the last 30 days, the regular series and when things happen ([Tiếng Việt](https://realitydn.com/event-report/vn/))',
    '- [Drinks menu (PDF)](https://realitydn.com/menu-drinks-en.pdf)',
    '- [llms-full.txt](https://realitydn.com/llms-full.txt): the full FAQ, rules, priced menu, event guidelines and upcoming events in one file',
    '',
    '## Social & community',
    '',
    '- [Instagram @reality.dn](https://www.instagram.com/reality.dn/)',
    '- [Facebook](https://www.facebook.com/realitybarcafedanang/)',
    '- [WhatsApp community](https://chat.whatsapp.com/KxJVFwOv89A22qSLfO98nO): community chat',
    '- [Google Maps](https://maps.google.com/?cid=9022999249739857995)',
    '',
  );
  return L.filter((x) => x !== null).join('\n');
}

// ---------------------------------------------------------------- llms-full.txt
function buildLlmsFull(ctx) {
  const { en, today, geo, faqEN, faqVI, menu, rates, upcoming, icsUrl, giving, lx } = ctx;
  const g = en.eventGuidelines;
  const ih = en.infoHost;
  const L = [];
  L.push(
    '# Reality — full reference',
    '',
    `> Everything Reality's website says, in one file for AI assistants and search. Generated ${today} from the site's source; the live calendar is https://app.realitydn.com/ (ICS: ${icsUrl}).`,
    '',
    '## Entity summary',
    '',
    '- Name: Reality (also "Reality - Đà Nẵng", "Reality Da Nang")',
    '- Type: café, cocktail bar and community space (bar + coffee shop; drinks and snacks, not a restaurant)',
    '- Address: 86 Mai Thúc Lân, Đà Nẵng, Việt Nam (86 Mai Thuc Lan, My An, Da Nang / Danang, Vietnam) — Mỹ An, in the An Thượng (An Thuong) area, near Mỹ Khê beach',
    geo ? `- Coordinates: ${geo.lat}, ${geo.lng}` : null,
    '- Hours: daily 11:00–02:00',
    '- Website: https://realitydn.com/ (EN, /vn/, /ru/, /uk/, /ko/, /ja/) · App: https://app.realitydn.com/',
    '- Email: reality.dn@gmail.com · Instagram: https://www.instagram.com/reality.dn/ · Facebook: https://www.facebook.com/realitybarcafedanang/',
    `- Missions: ${ih.welcomeMissions.join(' ')}`,
    '',
    '## FAQ (English)',
    '',
    ...faqEN.flatMap((x) => [`### ${x.q}`, '', x.a, '']),
    '## Câu hỏi thường gặp (Tiếng Việt)',
    '',
    ...faqVI.flatMap((x) => [`### ${x.q}`, '', x.a, '']),
    ...lxSection(lx),
    ...(lx ? ['### Language exchange: questions (English)', '', ...lx.copy.faq(lx.rows, 'EN').flatMap((x) => [`#### ${x.q}`, '', x.a, '']), '### Giao lưu tiếng Anh: câu hỏi thường gặp', '', ...lx.copy.faq(lx.rowsVN, 'VN').flatMap((x) => [`#### ${x.q}`, '', x.a, '']), '### 다낭 언어교환: 자주 묻는 질문', '', ...lx.copy.faq(lx.rowsKO, 'KO').flatMap((x) => [`#### ${x.q}`, '', x.a, '']), '### ダナンの言語交換：よくある質問', '', ...lx.copy.faq(lx.rowsJA, 'JA').flatMap((x) => [`#### ${x.q}`, '', x.a, ''])] : []),
    '## House rules',
    '',
    ...ih.rules.map((r, i) => `${i + 1}. ${r}`),
    '',
    '## Room rental rates (per hour, thousands of VND)',
    '',
    ...rates.map((r) => `- ${r}`),
    ...ih.pricing.notes.map((n) => `- ${n}`),
    '',
    '## Menu (EN / VI, prices in VND)',
    '',
    ...menu,
    `## ${g.title}`,
    '',
    g.subtitle,
    '',
    g.intro,
    '',
    `### ${g.generalRulesTitle}`,
    '',
    ...g.generalRules.map((r) => `- ${r.lead} ${r.body}`.replace(/\s+–/g, '–')),
    '',
    `### ${g.publicEventsTitle}`,
    '',
    ...g.publicEvents.map((r) => `- ${r}`),
    '',
    `### ${g.privateEventsTitle}`,
    '',
    ...g.privateEvents.map((r) => `- ${r}`),
    '',
    `### ${g.classesTitle}`,
    '',
    ...g.classes.map((r) => `- ${r}`),
    '',
    `### ${ih.artTitle}`,
    '',
    ih.artIntro,
    '',
    ...ih.artGuidelines.map((r) => `- ${r}`),
    '',
    `### ${g.brandingTitle}`,
    '',
    g.brandingIntro,
    '',
    g.brandingMaterialsTitle,
    ...g.brandingMaterials.map((r) => `- ${r}`),
    '',
    g.brandingSocialsTitle,
    ...g.brandingSocials.map((r) => `- ${r}`),
    '',
    `### ${g.promoteTitle}`,
    '',
    g.promoteIntro,
    '',
    g.promoteWeTitle,
    ...g.promoteWe.map((r) => `- ${r}`),
    '',
    g.promoteYouTitle,
    ...g.promoteYou.map((r) => `- ${r}`),
    '',
    `${g.ctaTitle} https://realitydn.com/#proposal`,
    '',
    ...givingLines(giving),
  );
  if (upcoming) {
    L.push(
      `## Upcoming events (next ${UPCOMING_DAYS} days from ${today}, Đà Nẵng time)`,
      '',
      'A build-time snapshot — the app calendar is authoritative for changes and cancellations.',
      '',
      ...(upcoming.length ? upcoming : ['- (none listed in the snapshot — see https://app.realitydn.com/)']),
      '',
    );
  }
  return L.filter((x) => x !== null).join('\n');
}

// ---------------------------------------------------------------- main
async function main() {
  const now = new Date();
  const today = ymd(now);

  const { LANGS, pathFor } = await load('src/data/languages.js');
  // Only EN is a static import there (the site lazy-loads the rest); pull all six in.
  const STR = await (await load('src/data/translations.js')).loadAllLocales();
  const { MENU, MENU_VERSION } = await load('src/data/menu.js');
  const { ROOM_RATES, RATE_SLOTS } = await load('src/data/room-rates.js');
  const { buildFaq } = await load('src/data/faq.js');
  let icsUrl = 'https://app.realitydn.com/api/feed/v1/events.ics';
  try { icsUrl = (await load('src/data/feed.js')).FEED_ICS_URL || icsUrl; } catch { /* keep default */ }
  try {
    const { needsRsvp } = await load('src/data/feed-helpers.js');
    const sentence = (await load('src/data/cal-feed.js')).cfStr('EN').rsvpRequired;
    if (typeof needsRsvp === 'function' && sentence) rsvpNote = (e) => (needsRsvp(e) ? sentence : '');
  } catch { /* no RSVP notes — the listings read as before */ }

  const en = STR.EN;
  let geo = null;
  try {
    const html = readFileSync(join(ROOT, 'index.html'), 'utf8');
    const lat = html.match(/"latitude":\s*([\d.-]+)/);
    const lng = html.match(/"longitude":\s*([\d.-]+)/);
    if (lat && lng) geo = { lat: lat[1], lng: lng[1] };
  } catch { /* coordinates are optional */ }

  const p = en.infoHost.pricing;
  const rates = ROOM_RATES.map(({ id, rates: r }) =>
    `${p.spaces[id]}: ` + RATE_SLOTS.map((s) =>
      `${p.slotsLabel[s]} ${p.slots[s]} ${r[s] == null ? p.unavailable.toLowerCase() : `${r[s]}k VND/hr`}`
    ).join(', ')
  );

  const events = readSnapshot();
  if (!events) console.warn('  ! build-seo-files: no usable feed-snapshot.json — skipping events sections');
  const { lineup, upcoming } = eventSections(events, now);

  // Fundraisers: the app's feed, else the home page's stand-in list.
  let giving = null;
  try {
    const { fundraisersView, vnd } = await load('src/data/deck/fundraisers.js');
    const { record, note } = await (await load('scripts/fundraisers-feed.mjs')).readFundraisersFeed();
    giving = { view: fundraisersView(record), vnd };
    console.log(`  build-seo-files: fundraisers — ${note}${record ? '' : '; using the site\'s stand-in list'}`);
  } catch (e) {
    console.warn('  ! build-seo-files: fundraisers section skipped:', e && e.message);
  }

  // The language exchange guide: the same rows the page draws.
  let lx = null;
  try {
    const guide = await load('src/data/guides/language-exchange.js');
    const copy = await load('src/data/guides/language-exchange-copy.js');
    const built = guide.buildLanguageExchange(events || [], now.getTime());
    lx = { rows: guide.rowsFor(built, 'EN'), rowsVN: guide.rowsFor(built, 'VN'), rowsKO: guide.rowsFor(built, 'KO'), rowsJA: guide.rowsFor(built, 'JA'), copy, paths: guide.LX_PATHS };
    console.log(`  build-seo-files: language exchange — ${lx.rows.length} series`);
  } catch (e) {
    console.warn('  ! build-seo-files: language exchange section skipped:', e && e.message);
  }

  const files = {
    'sitemap.xml': buildSitemap({ LANGS, pathFor }, today, lx ? [{ paths: lx.paths }] : []),
    'llms.txt': buildLlms({ en, today, geo, lineup, ranges: menuRanges(MENU), rates, icsUrl, menuVersion: MENU_VERSION, giving, lx }),
    'llms-full.txt': buildLlmsFull({
      en, today, geo, rates, upcoming, icsUrl, giving, lx,
      faqEN: buildFaq(makeT(STR, 'EN'), 'EN'),
      faqVI: buildFaq(makeT(STR, 'VN'), 'VN'),
      menu: menuFull(MENU),
    }),
  };
  for (const [name, body] of Object.entries(files)) {
    writeFileSync(join(PUB, name), body, 'utf8');
    console.log(`  ✓ build-seo-files: public/${name} (${body.length} chars)`);
  }
}

main().catch((err) => {
  // Never fail the deploy — the previously committed files stay in place.
  console.warn('  ! build-seo-files failed (non-fatal, keeping existing files):', err && err.message);
  process.exit(0);
});

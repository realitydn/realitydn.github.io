// The language exchange guide (plan B2, 18.12.26): which of the feed's series
// it lists, and the rows it draws. Pure: no browser, no fetch. It runs when the
// site is BUILT — the `reality-language-exchange` plugin in vite.config.js
// hands its answer to the page as `virtual:language-exchange`, and
// scripts/build-seo-files.mjs writes the same rows into llms.txt — so the
// prerendered page, the running page and llms.txt say the same thing, and the
// nightly rebuild keeps all three current. A series with no date ahead in the
// feed drops out on its own; nothing here is ever a date typed by hand.
//
// Facts (day, time, price, room, host, dates) come from the feed. What a series
// IS — one line in each language — is written here, because the feed's own
// titles change for special nights ("A Very Merry Coffee + Conversation") and
// some series have no description at all.

export const LX_PATHS = { EN: '/language-exchange/', VN: '/vn/giao-luu-tieng-anh/' };
export const BUSINESS_ID = 'https://realitydn.com/#business';
const ICT = 'Asia/Ho_Chi_Minh';

// The series the guide is about, by the slug of their webapp page
// (app.realitydn.com/series/<slug>). `en` / `vn`: the order on each page (the
// Vietnamese page leads with English practice). `speaks`: what is spoken.
export const LX_SERIES = [
  {
    slug: 'ta-tay-vietnamese-foreigner-social',
    en: 1, vn: 1,
    name: { EN: 'TA + TÂY: Vietnamese–Foreigner Social', VN: 'TA + TÂY: Giao lưu người Việt – người nước ngoài' },
    what: {
      EN: 'The weekly language exchange: Vietnamese and foreigners at the same tables, with conversation cards and a few group games to get things going. A different host every week.',
      VN: 'Buổi giao lưu hằng tuần giữa người Việt và người nước ngoài, ngồi chung bàn, có thẻ gợi chuyện và vài trò chơi nhóm để mọi người bắt chuyện dễ hơn. Mỗi tuần một người dẫn khác nhau.',
    },
    speaks: { EN: 'English + Vietnamese', VN: 'Tiếng Anh + tiếng Việt' },
  },
  {
    slug: 'speak-easy-english-club',
    en: 3, vn: 2,
    name: { EN: 'Speak-Easy English Club', VN: 'Speak-Easy English Club' },
    what: {
      EN: 'English speaking practice with Hannah, for learners aged 15 and up. Come on your own or bring a friend.',
      VN: 'Luyện nói tiếng Anh cùng Hannah, cho các bạn từ 15 tuổi trở lên. Đi một mình hay rủ bạn đi cùng đều được.',
    },
    speaks: { EN: 'English', VN: 'Tiếng Anh' },
  },
  {
    slug: 'vietnam-talk-culture-language',
    en: 2, vn: 6,
    name: { EN: 'Vietnam Talk: Culture + Language', VN: 'Vietnam Talk: Văn hoá + Ngôn ngữ' },
    what: {
      EN: 'Everyday Vietnamese for foreigners: greetings, ordering food, the slang young people actually use, plus myths, customs and the stories behind common phrases. Run by the Cultural Outreach Group.',
      VN: 'Lớp tiếng Việt giao tiếp cho người nước ngoài, giảng bằng tiếng Anh: chào hỏi, gọi món, tiếng lóng của giới trẻ, kèm truyền thuyết và phong tục. Do Cultural Outreach Group tổ chức.',
    },
    speaks: { EN: 'Vietnamese, taught in English', VN: 'Dạy tiếng Việt bằng tiếng Anh' },
  },
  {
    slug: 'coffee-conversation',
    en: 4, vn: 3,
    name: { EN: 'Coffee + Conversation', VN: 'Coffee + Conversation' },
    what: {
      EN: 'A late-morning talk over coffee with a new question each week: comfort zones, the art of disagreeing, the pressure to be happy.',
      VN: 'Trò chuyện buổi trưa bên ly cà phê, mỗi tuần một chủ đề: vùng an toàn, nghệ thuật bất đồng quan điểm, áp lực phải hạnh phúc.',
    },
    speaks: { EN: 'English', VN: 'Tiếng Anh' },
  },
  {
    slug: 'philosophy-cafe',
    en: 5, vn: 4,
    name: { EN: 'Philosophy Café', VN: 'Philosophy Café' },
    what: {
      EN: 'An open discussion of one philosophical question. Not a lecture and not a debate: people question assumptions and think out loud together.',
      VN: 'Cùng bàn một câu hỏi triết học. Không ai giảng bài, cũng không tranh thắng thua: mọi người đặt câu hỏi, chia sẻ góc nhìn và nghĩ to cùng nhau.',
    },
    speaks: { EN: 'English', VN: 'Tiếng Anh' },
  },
  {
    slug: 'talk-circle',
    en: 6, vn: 5,
    name: { EN: 'Talk Circle', VN: 'Talk Circle' },
    what: {
      EN: 'An evening circle on one personal topic, often love and dating: being ghosted, reading the signs, what we want from each other.',
      VN: 'Vòng tròn trò chuyện buổi tối về một chủ đề riêng tư, thường là chuyện tình cảm: bị ghost, đọc tín hiệu, mình thật sự muốn gì ở nhau.',
    },
    speaks: { EN: 'English', VN: 'Tiếng Anh' },
  },
];

// A series not on the list still joins the guide when its title says it is a
// language club (a French or Mandarin club coming back, a new one), listed
// after the ones above with the feed's own title and no line of its own.
const AUTO_RE = /\b(french|fran[cç]ais|mandarin|chinese|korean|japanese|spanish|espa[nñ]ol|german|deutsch|italian|language exchange|english club|speaking club|conversation club)\b/i;

const slugOf = (url) => {
  const m = /\/series\/([^/?#]+)/.exec(String(url || ''));
  return m ? m[1] : null;
};

const fmt = (opts) => new Intl.DateTimeFormat('en-GB', { timeZone: ICT, ...opts });
const F_YMD = new Intl.DateTimeFormat('en-CA', { timeZone: ICT, year: 'numeric', month: '2-digit', day: '2-digit' });
const F_HM = fmt({ hour: '2-digit', minute: '2-digit', hour12: false });
const F_WD = new Intl.DateTimeFormat('en-US', { timeZone: ICT, weekday: 'long' });

export const ymdICT = (ms) => F_YMD.format(new Date(ms));
const hm = (iso) => F_HM.format(new Date(iso));
const weekdayOf = (iso) => F_WD.format(new Date(iso));

// 'Donation-based' is the webapp's own value; anything else typed is a price.
function priceOf(ev) {
  const c = String((ev && ev.cost) || '').trim();
  if (!c) return { kind: 'free', text: null };
  if (/donat|pay[\s-]*what|t(?:ùy|uỳ)\s*tâm/i.test(c)) return { kind: 'donation', text: c };
  return { kind: 'entry', text: c };
}

// Strip the emoji a special night's title wears ("🎄 A Very Merry …").
const plain = (s) => String(s || '').replace(/[\p{Extended_Pictographic}\u{FE0F}\u{200D}]/gu, '').replace(/\s+/g, ' ').trim();

function roomOf(ev) {
  const loc = ev.location || {};
  const cut = (s) => plain(s).replace(/^Reality,\s*/i, '');
  return { EN: cut(loc.name_en), VN: cut(loc.name_vi || loc.name_en) };
}

// buildLanguageExchange(events, nowMs) → { asOf, rows } — rows in no
// particular order; each page sorts by its own `order`.
export function buildLanguageExchange(events, nowMs = Date.now()) {
  const asOf = ymdICT(nowMs);
  const list = Array.isArray(events) ? events : [];
  // Everything from the start of today in Đà Nẵng: a night later today still counts.
  const dayStart = Date.parse(`${asOf}T00:00:00+07:00`);
  const bySlug = new Map();
  for (const ev of list) {
    if (!ev || ev.status === 'cancelled' || !ev.startsAt) continue;
    const t = Date.parse(ev.startsAt);
    if (Number.isNaN(t) || t < dayStart) continue;
    const slug = slugOf(ev.seriesUrl);
    if (!slug) continue;
    if (!bySlug.has(slug)) bySlug.set(slug, []);
    bySlug.get(slug).push(ev);
  }

  const known = new Map(LX_SERIES.map((s) => [s.slug, s]));
  const rows = [];
  let auto = 100;
  for (const [slug, evs] of bySlug) {
    let def = known.get(slug);
    if (!def) {
      if (!evs.some((e) => AUTO_RE.test(`${e.title_en} ${e.title_vi || ''}`))) continue;
      const counts = {};
      for (const e of evs) counts[plain(e.title_en)] = (counts[plain(e.title_en)] || 0) + 1;
      const name = Object.entries(counts).sort((a, b) => b[1] - a[1])[0][0];
      def = { slug, en: auto, vn: auto, name: { EN: name, VN: plain(evs[0].title_vi) || name }, what: null, speaks: null };
      auto++;
    }
    evs.sort((a, b) => Date.parse(a.startsAt) - Date.parse(b.startsAt));
    const next = evs[0];
    // The title most of its dates carry is the series' everyday title; a
    // date with another one is a special night, and says so.
    const tally = {};
    for (const e of evs) tally[plain(e.title_en)] = (tally[plain(e.title_en)] || 0) + 1;
    const usual = Object.entries(tally).sort((a, b) => b[1] - a[1])[0][0];
    // The Vietnamese title often stays the everyday one on a special night;
    // then the special night says its English name in both languages.
    const tallyVi = {};
    for (const e of evs) tallyVi[plain(e.title_vi)] = (tallyVi[plain(e.title_vi)] || 0) + 1;
    const usualVi = Object.entries(tallyVi).sort((a, b) => b[1] - a[1])[0][0];
    const special = (e) => {
      if (plain(e.title_en) === usual) return null;
      const vi = plain(e.title_vi);
      return { EN: plain(e.title_en), VN: vi && vi !== usualVi ? vi : plain(e.title_en) };
    };
    // Weekly when the dates ahead sit 7 days apart, every other week at 14.
    const gaps = [];
    for (let i = 1; i < Math.min(evs.length, 5); i++) {
      gaps.push(Math.round((Date.parse(evs[i].startsAt) - Date.parse(evs[i - 1].startsAt)) / 86400000));
    }
    const cadence = gaps.length && gaps.every((g) => g % 7 === 0)
      ? (gaps.filter((g) => g === 7).length >= gaps.length / 2 ? 'weekly' : gaps.every((g) => g === 14) ? 'fortnightly' : 'weekly')
      : null;
    const start = hm(next.startsAt);
    const durH = next.endsAt ? (Date.parse(next.endsAt) - Date.parse(next.startsAt)) / 3600000 : null;
    rows.push({
      slug,
      order: { EN: def.en, VN: def.vn },
      url: next.seriesUrl,
      seriesId: next.seriesId || null,
      category: next.category || 'language',
      name: def.name,
      what: def.what,
      speaks: def.speaks,
      cadence,
      weekday: weekdayOf(next.startsAt),
      start,
      // A night that runs to closing ("20:30–02:00") reads "from 20:30".
      end: durH != null && durH <= 3 ? hm(next.endsAt) : null,
      price: priceOf(next),
      room: roomOf(next),
      host: plain(next.host) || null,
      rsvp: evs.some((e) => e.rsvpCapacity != null && e.rsvpCapacity !== ''),
      dates: evs.slice(0, 4).map((e) => ({
        startsAt: e.startsAt,
        endsAt: e.endsAt || null,
        url: e.sourceUrl || next.seriesUrl,
        special: special(e),
      })),
    });
  }
  return { asOf, rows };
}

// The rows in one page's order.
export const rowsFor = (guide, lang) =>
  [...((guide && guide.rows) || [])].sort((a, b) => a.order[lang] - b.order[lang]);

// Talk series that are not language practice, so not in the guide.
const NOT_LANGUAGE = new Set(['bridgework-conversations-beyond-blame', 'dnf-skill-sharing-sundays']);

// Language-category series in the feed the guide neither lists nor picks up,
// nor knows to leave out: the build log names them, so a new language night
// isn't missed.
export function unlistedLanguageSeries(events, guide) {
  const listed = new Set([...((guide && guide.rows) || []).map((r) => r.slug), ...NOT_LANGUAGE]);
  const out = new Set();
  for (const e of events || []) {
    const slug = slugOf(e && e.seriesUrl);
    if (slug && e.category === 'language' && !listed.has(slug)) out.add(slug);
  }
  return [...out];
}

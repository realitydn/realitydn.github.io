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

import { pickLocName, pickTitle } from '../feed-helpers.js';

export const LX_PATHS = {
  EN: '/language-exchange/',
  VN: '/vn/giao-luu-tieng-anh/',
  KO: '/ko/language-exchange/',
  JA: '/ja/language-exchange/',
};
export const BUSINESS_ID = 'https://realitydn.com/#business';
const ICT = 'Asia/Ho_Chi_Minh';

// The series the guide is about, by the slug of their webapp page
// (app.realitydn.com/series/<slug>). `en` / `vn`: the order on each page (the
// Vietnamese page leads with English practice; the Korean and Japanese pages
// take the Vietnamese page's first two, then the English order: their readers
// come for English first too). `speaks`: what is spoken.
export const LX_SERIES = [
  {
    slug: 'ta-tay-vietnamese-foreigner-social',
    en: 1, vn: 1,
    name: { EN: 'TA + TÂY: Vietnamese–Foreigner Social', VN: 'TA + TÂY: Giao lưu người Việt – người nước ngoài', KO: 'TA + TÂY: 베트남인·외국인 교류 모임', JA: 'TA + TÂY：ベトナム人と外国人の交流会' },
    what: {
      EN: 'The weekly language exchange: Vietnamese and foreigners at the same tables, with conversation cards and a few group games to get things going. A different host every week.',
      VN: 'Buổi giao lưu hằng tuần giữa người Việt và người nước ngoài, ngồi chung bàn, có thẻ gợi chuyện và vài trò chơi nhóm để mọi người bắt chuyện dễ hơn. Mỗi tuần một người dẫn khác nhau.',
      KO: '매주 열리는 언어교환 모임이에요. 베트남 사람들과 외국인이 같은 테이블에 앉아 대화 카드와 간단한 그룹 게임으로 이야기를 시작해요. 진행자는 매주 바뀌어요.',
      JA: '毎週開いている言語交換の会。ベトナムの人と外国人が同じテーブルに座り、会話カードと簡単なグループゲームをきっかけに話し始めます。ホストは毎週替わります。',
    },
    speaks: { EN: 'English + Vietnamese', VN: 'Tiếng Anh + tiếng Việt', KO: '영어 + 베트남어', JA: '英語 + ベトナム語' },
  },
  {
    slug: 'speak-easy-english-club',
    en: 3, vn: 2,
    name: { EN: 'Speak-Easy English Club', VN: 'Speak-Easy English Club', KO: 'Speak-Easy English Club', JA: 'Speak-Easy English Club' },
    what: {
      EN: 'English speaking practice with Hannah, for learners aged 15 and up. Come on your own or bring a friend.',
      VN: 'Luyện nói tiếng Anh cùng Hannah, cho các bạn từ 15 tuổi trở lên. Đi một mình hay rủ bạn đi cùng đều được.',
      KO: 'Hannah와 함께하는 영어 말하기 연습. 만 15세 이상 영어 학습자를 위한 모임이에요. 혼자 와도, 친구와 함께 와도 좋아요.',
      JA: 'Hannahと一緒に英語を話す練習をする会。15歳以上の英語学習者が対象です。ひとりでも、友だちと一緒でもどうぞ。',
    },
    speaks: { EN: 'English', VN: 'Tiếng Anh', KO: '영어', JA: '英語' },
  },
  {
    slug: 'vietnam-talk-culture-language',
    en: 2, vn: 6,
    name: { EN: 'Vietnam Talk: Culture + Language', VN: 'Vietnam Talk: Văn hoá + Ngôn ngữ', KO: 'Vietnam Talk: 문화 + 언어', JA: 'Vietnam Talk：文化 + 言葉' },
    what: {
      EN: 'Everyday Vietnamese for foreigners: greetings, ordering food, the slang young people actually use, plus myths, customs and the stories behind common phrases. Run by the Cultural Outreach Group.',
      VN: 'Lớp tiếng Việt giao tiếp cho người nước ngoài, giảng bằng tiếng Anh: chào hỏi, gọi món, tiếng lóng của giới trẻ, kèm truyền thuyết và phong tục. Do Cultural Outreach Group tổ chức.',
      KO: '외국인을 위한 생활 베트남어. 인사, 음식 주문, 요즘 젊은 사람들이 실제로 쓰는 말부터 신화와 풍습, 자주 쓰는 표현에 담긴 이야기까지 다뤄요. Cultural Outreach Group이 진행해요.',
      JA: '外国人のための日常ベトナム語。あいさつ、料理の注文、若い人が実際に使うスラングに加えて、神話や風習、よく使う言い回しの背景にある話も。Cultural Outreach Groupが開いています。',
    },
    speaks: { EN: 'Vietnamese, taught in English', VN: 'Dạy tiếng Việt bằng tiếng Anh', KO: '베트남어 (설명은 영어)', JA: 'ベトナム語（説明は英語）' },
  },
  {
    slug: 'coffee-conversation',
    en: 4, vn: 3,
    name: { EN: 'Coffee + Conversation', VN: 'Coffee + Conversation', KO: 'Coffee + Conversation', JA: 'Coffee + Conversation' },
    what: {
      EN: 'A late-morning talk over coffee with a new question each week: comfort zones, the art of disagreeing, the pressure to be happy.',
      VN: 'Trò chuyện buổi trưa bên ly cà phê, mỗi tuần một chủ đề: vùng an toàn, nghệ thuật bất đồng quan điểm, áp lực phải hạnh phúc.',
      KO: '늦은 아침, 커피를 마시며 이야기하는 모임이에요. 매주 새로운 질문이 하나씩 있어요. 익숙함에서 벗어나기, 의견이 다를 때 잘 말하는 법, 행복해야 한다는 압박 같은 것들이요.',
      JA: '昼前にコーヒーを飲みながら話す会。毎週ひとつ、新しい問いがあります。慣れた場所から出ること、うまく反対意見を言うこと、幸せでいなければというプレッシャーなど。',
    },
    speaks: { EN: 'English', VN: 'Tiếng Anh', KO: '영어', JA: '英語' },
  },
  {
    slug: 'philosophy-cafe',
    en: 5, vn: 4,
    name: { EN: 'Philosophy Café', VN: 'Philosophy Café', KO: 'Philosophy Café (철학 카페)', JA: 'Philosophy Café（哲学カフェ）' },
    what: {
      EN: 'An open discussion of one philosophical question. Not a lecture and not a debate: people question assumptions and think out loud together.',
      VN: 'Cùng bàn một câu hỏi triết học. Không ai giảng bài, cũng không tranh thắng thua: mọi người đặt câu hỏi, chia sẻ góc nhìn và nghĩ to cùng nhau.',
      KO: '철학적인 질문 하나를 두고 자유롭게 이야기해요. 강의도 아니고 이기고 지는 토론도 아니에요. 당연하게 여기던 것을 다시 묻고, 소리 내어 함께 생각해요.',
      JA: 'ひとつの哲学的な問いについて自由に話す会。講義でもディベートでもありません。思い込みを問い直しながら、声に出して一緒に考えます。',
    },
    speaks: { EN: 'English', VN: 'Tiếng Anh', KO: '영어', JA: '英語' },
  },
  {
    slug: 'talk-circle',
    en: 6, vn: 5,
    name: { EN: 'Talk Circle', VN: 'Talk Circle', KO: 'Talk Circle', JA: 'Talk Circle' },
    what: {
      EN: 'An evening circle on one personal topic, often love and dating: being ghosted, reading the signs, what we want from each other.',
      VN: 'Vòng tròn trò chuyện buổi tối về một chủ đề riêng tư, thường là chuyện tình cảm: bị ghost, đọc tín hiệu, mình thật sự muốn gì ở nhau.',
      KO: '저녁에 둘러앉아 개인적인 주제 하나로 이야기해요. 사랑과 연애 이야기가 많아요. 갑자기 연락이 끊긴 일, 상대의 신호 읽기, 우리가 서로에게 원하는 것 같은 주제예요.',
      JA: '夜、輪になって個人的なテーマをひとつ話す会。恋愛の話が多めです。急に連絡が途絶えたこと、相手のサインの読み方、お互いに求めているものなど。',
    },
    speaks: { EN: 'English', VN: 'Tiếng Anh', KO: '영어', JA: '英語' },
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
  const cut = (lang) => plain(pickLocName(loc, lang)).replace(/^Reality,\s*/i, '');
  return { EN: cut('EN'), VN: cut('VN'), KO: cut('KO'), JA: cut('JA') };
}

// The title most of a series' dates carry, in one language: its everyday name.
function usualTitle(evs, lang) {
  const tally = {};
  for (const e of evs) { const k = plain(pickTitle(e, lang)); tally[k] = (tally[k] || 0) + 1; }
  return Object.entries(tally).sort((a, b) => b[1] - a[1])[0][0];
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
      const name = usualTitle(evs, 'EN');
      def = {
        slug,
        en: auto,
        vn: auto,
        name: { EN: name, VN: plain(evs[0].title_vi) || name, KO: usualTitle(evs, 'KO'), JA: usualTitle(evs, 'JA') },
        what: null,
        speaks: null,
      };
      auto++;
    }
    evs.sort((a, b) => Date.parse(a.startsAt) - Date.parse(b.startsAt));
    const next = evs[0];
    // The title most of its dates carry is the series' everyday title; a
    // date with another one is a special night, and says so.
    // The title in another language often stays the everyday one on a special
    // night; then the special night says its English name in that language too.
    const usual = Object.fromEntries(['EN', 'VN', 'KO', 'JA'].map((l) => [l, usualTitle(evs, l)]));
    const special = (e) => {
      const en = plain(e.title_en);
      if (en === usual.EN) return null;
      const own = (l) => { const s = plain(pickTitle(e, l)); return s && s !== usual[l] ? s : en; };
      return { EN: en, VN: own('VN'), KO: own('KO'), JA: own('JA') };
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
      // KO/JA: the Vietnamese page's first two, then the English order.
      order: { EN: def.en, VN: def.vn, KO: def.vn <= 2 ? def.vn : def.en + 2, JA: def.vn <= 2 ? def.vn : def.en + 2 },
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

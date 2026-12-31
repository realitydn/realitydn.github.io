// The words on the language exchange guide (src/pages/LanguageExchange.jsx).
// Four pages, not one translated: the English page is for anyone looking
// for a language exchange in Đà Nẵng; the Vietnamese page is written for
// Vietnamese people who want to practise English and meet foreigners, in the
// words they search with (giao lưu tiếng Anh, câu lạc bộ tiếng Anh miễn phí,
// luyện nói tiếng Anh, gặp người nước ngoài). The Korean and Japanese pages
// have a file each (language-exchange-ko.js, -ja.js), and every function here
// hands over to it.
//
// Anything that names a day, a time or a series is built from the rows
// (language-exchange.js), so it can never outlive the series it names. The
// FAQ here is also the FAQPage JSON-LD, word for word: answers are plain text.
// Pure: scripts/build-seo-files.mjs imports it for llms.txt.

import KO from './language-exchange-ko.js';
import JA from './language-exchange-ja.js';

const OWN = { KO, JA };

const WD_EN = { Monday: 'Monday', Tuesday: 'Tuesday', Wednesday: 'Wednesday', Thursday: 'Thursday', Friday: 'Friday', Saturday: 'Saturday', Sunday: 'Sunday' };
// In a sentence ("tối thứ Sáu") and on a chip ("Thứ 6 25.12"); Sunday is CN.
const WD_VN = { Monday: 'thứ Hai', Tuesday: 'thứ Ba', Wednesday: 'thứ Tư', Thursday: 'thứ Năm', Friday: 'thứ Sáu', Saturday: 'thứ Bảy', Sunday: 'Chủ nhật' };
const WD_VN_SHORT = { Monday: 'Thứ 2', Tuesday: 'Thứ 3', Wednesday: 'Thứ 4', Thursday: 'Thứ 5', Friday: 'Thứ 6', Saturday: 'Thứ 7', Sunday: 'CN' };
const cap = (s) => s.charAt(0).toUpperCase() + s.slice(1);

const ICT = 'Asia/Ho_Chi_Minh';
const F_WD = new Intl.DateTimeFormat('en-US', { timeZone: ICT, weekday: 'long' });
const F_DM = new Intl.DateTimeFormat('en-GB', { timeZone: ICT, day: 'numeric', month: 'numeric' });
const F_HM = new Intl.DateTimeFormat('en-GB', { timeZone: ICT, hour: '2-digit', minute: '2-digit', hour12: false });

// d.m with no leading zeros, read off the parts (never a locale's padding).
function dm(iso) {
  let d = '';
  let m = '';
  for (const p of F_DM.formatToParts(new Date(iso))) {
    if (p.type === 'day') d = p.value;
    if (p.type === 'month') m = p.value;
  }
  return `${+d}.${+m}`;
}
// 'YYYY-MM-DD' → d.m.yy
export const dmy = (ymd) => { const [y, m, d] = ymd.split('-').map(Number); return `${d}.${m}.${String(y).slice(2)}`; };

// 'FRI 25.12' · 'Thứ 6 25.12' · '금 25.12' · '金 25.12'
export function chipDate(iso, lang) {
  const wd = F_WD.format(new Date(iso));
  if (OWN[lang]) return `${OWN[lang].chipWd[wd]} ${dm(iso)}`;
  return lang === 'VN' ? `${WD_VN_SHORT[wd]} ${dm(iso)}` : `${wd.slice(0, 3).toUpperCase()} ${dm(iso)}`;
}
export const chipTime = (iso) => F_HM.format(new Date(iso));

// 'Every Friday' · 'Every other Tuesday' · 'Thứ Sáu hằng tuần' · 'Thứ Ba, hai tuần một lần'
export function cadenceText(row, lang) {
  if (OWN[lang]) return OWN[lang].cadence(row);
  if (lang === 'VN') {
    const wd = WD_VN[row.weekday] || row.weekday;
    if (row.cadence === 'weekly') return `${cap(wd)} hằng tuần`;
    if (row.cadence === 'fortnightly') return `${cap(wd)}, hai tuần một lần`;
    return cap(wd);
  }
  const wd = WD_EN[row.weekday] || row.weekday;
  if (row.cadence === 'weekly') return `Every ${wd}`;
  if (row.cadence === 'fortnightly') return `Every other ${wd}`;
  return wd;
}

// 'every Friday, from 20:30' · 'thứ Sáu hằng tuần, 13:00–14:30' — inside a sentence.
export const whenText = (row, lang) => {
  if (OWN[lang]) return OWN[lang].when(row);
  const c = cadenceText(row, lang);
  return `${c.charAt(0).toLowerCase()}${c.slice(1)}, ${timeText(row, lang)}`;
};

// '13:00–14:30' · 'from 20:30' · 'từ 20:30'
export function timeText(row, lang) {
  if (OWN[lang]) return OWN[lang].time(row);
  if (row.end) return `${row.start}–${row.end}`;
  return lang === 'VN' ? `từ ${row.start}` : `from ${row.start}`;
}

export function priceText(row, lang) {
  const { kind, text } = row.price;
  if (OWN[lang]) return OWN[lang].price[kind] || text;
  if (kind === 'free') return lang === 'VN' ? 'Miễn phí' : 'Free';
  if (kind === 'donation') return lang === 'VN' ? 'Đóng góp tuỳ tâm' : 'Donation-based';
  return text;
}

// How a series is named inside a sentence (the lede, the FAQ).
const SHORT = {
  'ta-tay-vietnamese-foreigner-social': { EN: 'TA + TÂY, the Vietnamese–foreigner social', VN: 'TA + TÂY, buổi giao lưu người Việt – người nước ngoài' },
  'vietnam-talk-culture-language': { EN: 'Vietnam Talk, everyday Vietnamese for foreigners', VN: 'Vietnam Talk, lớp tiếng Việt cho người nước ngoài' },
  'speak-easy-english-club': { EN: 'the Speak-Easy English Club', VN: 'Speak-Easy English Club để luyện nói tiếng Anh' },
  'coffee-conversation': { EN: 'Coffee + Conversation', VN: 'Coffee + Conversation, trò chuyện bằng tiếng Anh' },
  'philosophy-cafe': { EN: 'Philosophy Café', VN: 'Philosophy Café' },
  'talk-circle': { EN: 'Talk Circle', VN: 'Talk Circle' },
};
// An appositive name ("TA + TÂY, the …") closes with a comma before the when.
const shortName = (row, lang) => {
  const s = (SHORT[row.slug] && SHORT[row.slug][lang]) || row.name[lang];
  return s.includes(', ') ? `${s},` : s;
};

// 'every Friday from 20:30' · '20:30 thứ Sáu hằng tuần'
function whenPhrase(row, lang) {
  if (lang === 'VN') {
    const wd = WD_VN[row.weekday] || row.weekday;
    const how = row.cadence === 'fortnightly' ? ', hai tuần một lần' : row.cadence === 'weekly' ? ' hằng tuần' : '';
    return `${row.end ? 'lúc' : 'từ'} ${row.start} ${wd}${how}`;
  }
  const when = row.cadence === 'weekly' ? 'every ' : row.cadence === 'fortnightly' ? 'every other ' : 'on ';
  return `${when}${WD_EN[row.weekday] || row.weekday} ${row.end ? 'at' : 'from'} ${row.start}`;
}

const joinList = (items, lang) => {
  if (items.length < 2) return items.join('');
  const and = lang === 'VN' ? '; và ' : '; and ';
  return items.length === 2
    ? items.join(lang === 'VN' ? ' và ' : ' and ')
    : `${items.slice(0, -1).join('; ')}${and}${items[items.length - 1]}`;
};

const anyDonation = (rows) => rows.some((r) => r.price.kind === 'donation');
const anyEntry = (rows) => rows.some((r) => r.price.kind === 'entry');
const has = (rows, slug) => rows.find((r) => r.slug === slug);

// The two lines a search result or an assistant quotes. `rows` in the page's order.
export function lede(rows, lang) {
  if (OWN[lang]) return OWN[lang].lede(rows);
  const top = rows.slice(0, 3);
  if (lang === 'VN') {
    const first = top.length
      ? `Ở Đà Nẵng, tuần nào Reality cũng có buổi giao lưu tiếng Anh miễn phí: ${joinList(top.map((r) => `${shortName(r, 'VN')} ${whenPhrase(r, 'VN')}`), 'VN')}.`
      : 'Ở Đà Nẵng, Reality thường có các buổi giao lưu tiếng Anh miễn phí; lịch mới nhất có trên webapp Reality.';
    const don = anyDonation(rows) ? ` (${rows.filter((r) => r.price.kind === 'donation').map((r) => r.name.VN).join(', ')} đóng góp tuỳ tâm)` : '';
    const second = `Reality ở 86 Mai Thúc Lân, Mỹ An, khu An Thượng, gần biển Mỹ Khê. Không cần đăng ký, vào cửa miễn phí${don}; bạn chỉ cần gọi một món nước để ủng hộ quán.`;
    return [first, second];
  }
  const first = top.length
    ? `Reality hosts a language exchange in Đà Nẵng every week: ${joinList(top.map((r) => `${shortName(r, 'EN')} ${whenPhrase(r, 'EN')}`), 'EN')}.`
    : 'Reality hosts language exchange and conversation nights in Đà Nẵng; the current dates are on the Reality webapp.';
  const entry = anyEntry(rows) ? 'free or priced as listed' : anyDonation(rows) ? 'free or donation-based' : 'free';
  const second = `It's at 86 Mai Thúc Lân, Mỹ An, in the An Thượng area near Mỹ Khê beach. Entry is ${entry}, with no booking; everyone buys a drink to keep the place going.`;
  return [first, second];
}

// The FAQ: the questions people type, answered from the rows where a series is named.
export function faq(rows, lang) {
  if (OWN[lang]) return OWN[lang].faq(rows);
  const named = (r) => `${r.name[lang]} (${whenText(r, lang)})`;
  const ta = has(rows, 'ta-tay-vietnamese-foreigner-social');
  const vt = has(rows, 'vietnam-talk-culture-language');
  const se = has(rows, 'speak-easy-english-club');
  const donation = rows.filter((r) => r.price.kind === 'donation').map((r) => r.name[lang]);
  if (lang === 'VN') {
    return [
      {
        q: 'Ở Đà Nẵng có câu lạc bộ tiếng Anh miễn phí không?',
        a: rows.length
          ? `Có. Ở Reality, 86 Mai Thúc Lân, tuần nào cũng có: ${rows.slice(0, 4).map((r) => named(r)).join('; ')}. Lịch từng buổi có ở trên trang này và trên webapp Reality.`
          : 'Có. Reality thường có các buổi trò chuyện bằng tiếng Anh miễn phí; lịch mới nhất có trên webapp Reality.',
      },
      {
        q: 'Tiếng Anh mình còn yếu thì có đi được không?',
        a: `Được. Không ai kiểm tra trình độ hay chấm điểm, cứ nói chậm và hỏi lại khi chưa hiểu.${se ? ' Speak-Easy English Club là chỗ dễ bắt đầu nhất, vì cả buổi là để luyện nói.' : ''}${ta ? ' Ở TA + TÂY có thẻ gợi chuyện nên bạn không phải tự nghĩ ra chủ đề.' : ''} Nhiều người nước ngoài ở đây cũng đang học tiếng Việt, nên họ hiểu cảm giác nói chưa trôi.`,
      },
      {
        q: 'Đi một mình có được không?',
        a: `Được, phần lớn mọi người đều đi một mình.${ta ? ' Ở TA + TÂY, người dẫn chương trình mời mọi người ngồi chung bàn và chơi vài trò chơi nhóm, nên chỉ vài phút là bạn có người nói chuyện.' : ''}`,
      },
      {
        q: 'Có mất phí không?',
        a: `Vào cửa miễn phí và không cần đăng ký${donation.length ? `, riêng ${donation.join(', ')} là đóng góp tuỳ tâm` : ''}. Reality sống nhờ quầy nước, nên mỗi người gọi một món: cà phê, trà, nước ép, bia hay cocktail.`,
      },
      {
        q: 'Ở Reality có thật sự gặp được người nước ngoài không?',
        a: 'Có. Người nước ngoài đến Reality là người đang sống ở Đà Nẵng, người làm việc từ xa (digital nomad) và khách du lịch, nhiều người ở ngay khu An Thượng. Người Việt cũng đến đều, nên bạn sẽ không phải người Việt duy nhất trong phòng.',
      },
      {
        q: 'Có cần đăng ký trước không?',
        a: 'Không. Cứ đến đúng giờ. Nếu buổi nào giới hạn số chỗ, trang của buổi đó trên webapp Reality sẽ ghi rõ.',
      },
      {
        q: 'Reality ở đâu?',
        a: 'Reality ở 86 Mai Thúc Lân, Mỹ An, khu An Thượng, Đà Nẵng, cách biển Mỹ Khê vài phút đi bộ. Quán mở cửa mỗi ngày từ 11:00 đến 02:00: ban ngày là quán cà phê, buổi tối là quầy cocktail.',
      },
    ];
  }
  return [
    {
      q: 'Where is there a language exchange in Đà Nẵng?',
      a: rows.length
        ? `At Reality, 86 Mai Thúc Lân, every week: ${rows.slice(0, 4).map((r) => named(r)).join('; ')}. The next dates for each are on this page and on the Reality webapp.`
        : 'At Reality, 86 Mai Thúc Lân. The current dates are on the Reality webapp.',
    },
    {
      q: 'Do I need to speak Vietnamese?',
      a: `No. Most conversation nights here run in English.${ta ? ' TA + TÂY mixes English and Vietnamese, so you can try out whatever Vietnamese you have.' : ''}${vt ? ' Vietnam Talk starts from zero: greetings, introducing yourself, ordering food.' : ''}`,
    },
    {
      q: 'Can I come alone?',
      a: `Yes. Most people do.${ta ? ' At TA + TÂY the host hands out conversation cards and starts a few group games, so you are talking to someone within minutes.' : ''}`,
    },
    {
      q: 'Is it free?',
      a: `Entry is free and there's nothing to book${donation.length ? `, except ${donation.join(' and ')}, which ${donation.length === 1 ? 'is' : 'are'} donation-based` : ''}. Reality runs on its bar, so everyone buys a drink: coffee, tea, juice, beer or a cocktail.`,
    },
    {
      q: 'Is it for locals or foreigners?',
      a: 'Both, on purpose. Vietnamese locals come to practise English and make foreign friends; expats, digital nomads and travellers come to pick up some Vietnamese and meet people who live here. Being a bridge between locals and foreigners is one of the reasons Reality exists.',
    },
    {
      q: 'Do I need to book?',
      a: 'No. Just turn up. If a night ever has limited spots, its page on the Reality webapp says so.',
    },
    {
      q: 'Where can I take a proper Vietnamese course in Đà Nẵng?',
      a: `${vt ? 'Vietnam Talk is a friendly start. ' : ''}For a structured course, the University of Foreign Language Studies (part of the University of Đà Nẵng) teaches Vietnamese to foreigners from beginner to intermediate. Between lessons, apps such as HelloTalk and Tandem match you with Vietnamese speakers who want to practise English.`,
    },
  ];
}

// What the page's JSON-LD says it is about.
export const KEYWORDS = {
  EN: 'language exchange Da Nang, Da Nang language exchange, learn Vietnamese Da Nang, meet locals Da Nang, An Thuong, My An',
  VN: 'giao lưu tiếng Anh Đà Nẵng, giao luu tieng Anh Da Nang, câu lạc bộ tiếng Anh miễn phí, luyện nói tiếng Anh, gặp người nước ngoài, An Thuong, My An',
  KO: KO.keywords,
  JA: JA.keywords,
};

// Everything else on the page.
export const COPY = {
  KO: KO.COPY,
  JA: JA.COPY,
  EN: {
    title: 'Language exchange in Đà Nẵng: free meetups every week at Reality',
    h1: 'Language exchange in Đà Nẵng',
    crumb: 'Language exchange in Đà Nẵng',
    asOf: (d) => `Dates from the Reality calendar, updated ${d}.`,
    listTitle: 'Every week at Reality',
    speaks: 'Spoken',
    room: 'Room',
    host: 'Host',
    next: 'Next',
    seriesLink: 'All dates and past nights',
    none: 'No language nights on the calendar right now. The Reality webapp has everything that is coming up.',
    rsvp: 'Limited spots: RSVP on the webapp.',
    faqTitle: 'Questions people ask',
    elseTitle: 'Other ways to practise',
    else: [
      { lead: 'Between meetups.', body: 'HelloTalk and Tandem pair you with Vietnamese speakers who want to practise English, so you can keep a conversation going during the week.' },
      { lead: 'A proper Vietnamese course.', body: 'The University of Foreign Language Studies, University of Đà Nẵng, teaches Vietnamese to foreigners from beginner to intermediate.', href: 'https://ufl.udn.vn/eng/', link: 'ufl.udn.vn' },
      { lead: 'Asking around.', body: "Đà Nẵng's big expat Facebook groups are where people post their own small meetups and look for language partners." },
      { lead: 'More nights at Reality.', body: 'Pub quiz, board games, karaoke and the open mic are the other easy places to meet people here, locals and foreigners at the same tables.', href: 'https://app.realitydn.com/?utm_source=website&utm_medium=guide', link: 'The full calendar' },
    ],
    findTitle: 'Finding Reality',
    find: '86 Mai Thúc Lân, Mỹ An, in the An Thượng area of Đà Nẵng, a few minutes on foot from Mỹ Khê beach. Open every day, 11:00–02:00: a café by day and a cocktail bar by night.',
    map: 'Open in Google Maps',
    webapp: 'Reality webapp',
    home: 'Reality',
    footer: 'Language exchange in Đà Nẵng',
  },
  VN: {
    title: 'Giao lưu tiếng Anh miễn phí ở Đà Nẵng: gặp người nước ngoài tại Reality',
    h1: 'Giao lưu tiếng Anh ở Đà Nẵng',
    crumb: 'Giao lưu tiếng Anh ở Đà Nẵng',
    asOf: (d) => `Lịch lấy từ webapp Reality, cập nhật ngày ${d}.`,
    angle: [
      'Muốn luyện nói tiếng Anh mà không phải trả tiền cho một trung tâm? Ở Reality, bạn nói chuyện thật với người nước ngoài đang sống ở Đà Nẵng, người làm việc từ xa và khách du lịch, ngồi cùng bàn với các bạn người Việt đã đến đây nhiều lần.',
      'Không có giáo trình, không kiểm tra đầu vào. Bạn đến, gọi một món nước, ngồi xuống và bắt đầu nói.',
    ],
    listTitle: 'Lịch hằng tuần ở Reality',
    speaks: 'Ngôn ngữ',
    room: 'Phòng',
    host: 'Người dẫn',
    next: 'Sắp tới',
    seriesLink: 'Xem tất cả các buổi',
    none: 'Hiện chưa có buổi giao lưu nào trên lịch. Webapp Reality có đầy đủ các sự kiện sắp tới.',
    rsvp: 'Giới hạn số chỗ: đăng ký trên webapp.',
    faqTitle: 'Câu hỏi thường gặp',
    elseTitle: 'Cách khác để luyện nói tiếng Anh',
    else: [
      { lead: 'Giữa các buổi gặp.', body: 'HelloTalk và Tandem kết nối bạn với người nước ngoài muốn học tiếng Việt, để bạn nhắn tin, gọi điện luyện tiếng Anh trong tuần.' },
      { lead: 'CLB tiếng Anh ở trường.', body: 'Hầu hết các trường đại học ở Đà Nẵng đều có câu lạc bộ tiếng Anh do sinh viên tự tổ chức, thường miễn phí cho sinh viên trong trường.' },
      { lead: 'Dẫn tour cho khách.', body: 'Một số câu lạc bộ sinh viên ở Đà Nẵng dẫn khách nước ngoài đi tham quan miễn phí để luyện nói. Bạn vừa giới thiệu thành phố, vừa nói tiếng Anh cả buổi.' },
      { lead: 'Các tối khác ở Reality.', body: 'Pub quiz, board game, karaoke và open mic đều nói tiếng Anh, người Việt và người nước ngoài chơi chung.', href: 'https://app.realitydn.com/?utm_source=website&utm_medium=guide', link: 'Lịch đầy đủ' },
    ],
    findTitle: 'Đường đến Reality',
    find: '86 Mai Thúc Lân, Mỹ An, khu An Thượng, Đà Nẵng, cách biển Mỹ Khê vài phút đi bộ. Mở cửa mỗi ngày 11:00–02:00: ban ngày là quán cà phê, buổi tối là quầy cocktail.',
    map: 'Mở Google Maps',
    webapp: 'Webapp Reality',
    home: 'Reality',
    footer: 'Giao lưu tiếng Anh ở Đà Nẵng',
  },
};

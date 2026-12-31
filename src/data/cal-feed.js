// cal-feed.js — helpers + strings for the calendar feed widget: the app's
// calendar feed (imageless day-colour slices), ported to the website.
//
// Dependency-free like feed-helpers.js so scripts/selftest.mjs can unit-test the
// date math without a DOM. Mirrors the hub's src/lib/event-day.ts: same ICT
// pinning, same weekday→colour map, same "MON 7.7" label shape (house style,
// 30.9.26: day-first d.m, dot-separated, NO leading zeros). Korean and Japanese
// put the month first (dates.js).

import { dayText, shortDay } from './dates.js';

const ICT = 'Asia/Ho_Chi_Minh';

// Formatters are expensive to build; construct the constants once (the feed can
// render 60+ slices per paint — same lesson as the hub's 1102 hardening).
const FMT_WD = new Intl.DateTimeFormat('en-US', { weekday: 'short', timeZone: ICT });
const FMT_DM = new Intl.DateTimeFormat('en-GB', { day: 'numeric', month: 'numeric', timeZone: ICT });
const FMT_YMD = new Intl.DateTimeFormat('en-CA', { timeZone: ICT, year: 'numeric', month: '2-digit', day: '2-digit' });

const WD_CLASS = {
  Sun: 'd-sun', Mon: 'd-mon', Tue: 'd-tue', Wed: 'd-wed', Thu: 'd-thu', Fri: 'd-fri', Sat: 'd-sat',
};

// Vietnamese numeric weekdays (Thứ 2 … Chủ Nhật), keyed by the English short —
// ported from the hub so both surfaces print identical labels.
const WD_VI = {
  Mon: 'Thứ 2', Tue: 'Thứ 3', Wed: 'Thứ 4', Thu: 'Thứ 5', Fri: 'Thứ 6', Sat: 'Thứ 7', Sun: 'CN',
};

function instant(iso) {
  if (!iso) return null;
  const d = new Date(iso);
  return Number.isNaN(d.getTime()) ? null : d;
}

// dayClassFromISO(iso) → '.d-thu' etc — the weekday colour class (ICT weekday).
// Defaults to d-thu (pink) like the hub when the date is unusable.
export function dayClassFromISO(iso) {
  const d = instant(iso);
  return d ? WD_CLASS[FMT_WD.format(d)] || 'd-thu' : 'd-thu';
}

// fmtDM(iso) → '7.7' / '30.9' / '12.10' (d.m in ICT, no leading zeros) — the
// big date on imageless panes. Read off formatToParts (not a '/'→'.' swap) so
// the output never depends on a locale's separator or padding, and `+` strips
// any zero an engine pads with anyway. KO/JA: '1/8', month first.
export function fmtDM(iso, lang = 'EN') {
  const d = instant(iso);
  if (!d) return '';
  let day = '';
  let month = '';
  for (const p of FMT_DM.formatToParts(d)) {
    if (p.type === 'day') day = p.value;
    else if (p.type === 'month') month = p.value;
  }
  return shortDay(day, month, lang);
}

// fmtDayDate(iso, lang) → 'MON 7.7' / 'Thứ 2 7.7' / 'ВТ 7.7' /
// '7월 7일 (화)' / '7月7日（火）' — the
// feed card date box (EN and VN exactly the hub's dayDateLabel). Every
// language reads its own weekday (18.12.26: an English "SAT" on /ru/ read as
// a leak); RU/UK capitalised like EN's, KO/JA one character, so the boxes
// stay compact.
export function fmtDayDate(iso, lang = 'EN') {
  if (!instant(iso)) return '';
  const { d, m } = dmParts(iso);
  return dayText(d, m, fmtWeekday(iso, lang), lang);
}

// fmtWeekday(iso, lang) → the weekday on its own, as fmtDayDate prints it:
// 'MON' / 'Thứ 2' / 'ВТ' / '火'.
export function fmtWeekday(iso, lang = 'EN') {
  const d = instant(iso);
  if (!d) return '';
  const en = FMT_WD.format(d);
  return lang === 'EN' ? en.toUpperCase()
    : lang === 'VN' ? WD_VI[en] || en
    : weekdayName(iso, lang).toLocaleUpperCase();
}

function ictDateStr(now, plusDays) {
  return FMT_YMD.format(new Date(now + plusDays * 86400000));
}

// dmParts(iso) → { d: '6', m: '10' } — the house d.m split for the Night v2
// list-ticket date block (big day number, small .month). Same source as
// fmtDM, so no leading zeros, ever.
// weekdayName(iso, lang) → the weekday for "Every {weekday}" on a wall card
// (option A, 6.10.26): EN "Tue", VN "Thứ 3", and the language's own short
// weekday elsewhere (RU/UK "вт", KO "화", JA "火") — the templates in each
// locale's cal.everyWeekday carry the grammar around it.
const WD_INTL = {};
export function weekdayName(iso, lang = 'EN') {
  const d = instant(iso);
  if (!d) return '';
  const en = FMT_WD.format(d);
  if (lang === 'EN') return en;
  if (lang === 'VN') return WD_VI[en] || en;
  const loc = { RU: 'ru', UK: 'uk', KO: 'ko', JA: 'ja' }[lang];
  if (!loc) return en;
  WD_INTL[loc] = WD_INTL[loc] || new Intl.DateTimeFormat(loc, { weekday: 'short', timeZone: ICT });
  return WD_INTL[loc].format(d).replace(/\.$/, '');
}

// weeklyIds(events) → the ids whose series visibly repeats every 7 days in
// the feed itself — a neighbour in the same series exactly a week before or
// after (±2h, so a one-off time shift doesn't break it). Only those cards
// say "Every Tue": a series id alone doesn't say how often it runs, and a
// fortnightly or monthly night must never claim to be weekly.
export function weeklyIds(events) {
  const bySeries = new Map();
  for (const ev of events || []) {
    if (!ev || !ev.seriesId || !instant(ev.startsAt)) continue;
    if (!bySeries.has(ev.seriesId)) bySeries.set(ev.seriesId, []);
    bySeries.get(ev.seriesId).push(ev);
  }
  const WEEK = 7 * 86400000, SLACK = 2 * 3600000;
  const out = new Set();
  for (const list of bySeries.values()) {
    list.sort((a, b) => Date.parse(a.startsAt) - Date.parse(b.startsAt));
    for (let i = 0; i < list.length; i++) {
      const t = Date.parse(list[i].startsAt);
      const prev = i > 0 ? t - Date.parse(list[i - 1].startsAt) : NaN;
      const next = i < list.length - 1 ? Date.parse(list[i + 1].startsAt) - t : NaN;
      if (Math.abs(prev - WEEK) <= SLACK || Math.abs(next - WEEK) <= SLACK) out.add(list[i].id);
    }
  }
  return out;
}

export function dmParts(iso) {
  const dm = fmtDM(iso);
  if (!dm) return { d: '', m: '' };
  const [d, m] = dm.split('.');
  return { d, m };
}

// whenKey(iso, now?) → 'tonight' | 'today' | 'tomorrow' | '' — the soon
// chip, as a key into the cal.* strings. Same split the calendar's chips use:
// today (ICT) splits on 17:00 — "tonight" for the evening programme, "today"
// for a daytime class; tomorrow is tomorrow; anything later has no chip.
const FMT_HOUR = new Intl.DateTimeFormat('en-GB', { hour: '2-digit', hourCycle: 'h23', timeZone: ICT });
export function whenKey(iso, now = Date.now()) {
  const d = instant(iso);
  if (!d) return '';
  const key = FMT_YMD.format(d);
  if (key === ictDateStr(now, 1)) return 'tomorrow';
  if (key !== ictDateStr(now, 0)) return '';
  return parseInt(FMT_HOUR.format(d), 10) >= 17 ? 'tonight' : 'today';
}

// isTodayICT(iso, now?) → true when the instant falls on today's date in ICT.
export function isTodayICT(iso, now = Date.now()) {
  const d = instant(iso);
  return !!d && FMT_YMD.format(d) === ictDateStr(now, 0);
}

// nextDealToday(events, isDeal, now?) → the menu's deal ticket: the NEXT
// deal event (isDealEvent — a Happy Hour by its title) that hasn't ended —
// shown ONLY when it is today (ICT) (Donald, 5.10.26: "only on the day").
// null otherwise. The predicate is passed in so this module stays free of the
// category table.
export function nextDealToday(events, isDeal, now = Date.now()) {
  const next = (events || [])
    .filter((ev) => ev && instant(ev.startsAt) && isDeal(ev))
    .filter((ev) => Date.parse(ev.endsAt || ev.startsAt) >= now)
    .sort((a, b) => Date.parse(a.startsAt) - Date.parse(b.startsAt))[0];
  return next && isTodayICT(next.startsAt, now) ? next : null;
}

// splitFeedSite(events, now?) → { soon, later } — the hub's splitFeed shape:
// soon = events starting today or tomorrow (ICT), later = everything after,
// both sorted by start instant so the next-to-start event leads. useFeed has
// already dropped ended events; undated events fall to the end of `later`.
export function splitFeedSite(events, now = Date.now()) {
  const today = ictDateStr(now, 0);
  const tomorrow = ictDateStr(now, 1);
  const sorted = (events || [])
    .slice()
    .sort((a, b) => {
      const ta = a.startsAt ? Date.parse(a.startsAt) : Infinity;
      const tb = b.startsAt ? Date.parse(b.startsAt) : Infinity;
      return ta - tb;
    });
  const soon = [];
  const later = [];
  for (const ev of sorted) {
    const d = instant(ev.startsAt);
    const key = d ? FMT_YMD.format(d) : '';
    if (key === today || key === tomorrow) soon.push(ev);
    else later.push(ev);
  }
  return { soon, later };
}

// ── Widget strings ──────────────────────────────────────────────────────────
// Self-contained so this module never touches data/translations.js (which may
// be mid-restructure). Covers the site's current + planned language codes;
// anything unknown falls back to EN. {cost}/{n} are template slots.
//
// RSVP (limited-spot events — the feed's rsvpCapacity, feed-helpers needsRsvp):
// rsvpRequired is Donald's sentence, verbatim, and must be prominent wherever
// such an event is listed — the full sentence on cards and the overlay,
// rsvpShort only on the dense COMING UP rows (the full sentence rides there
// as the title + screen-reader text, and in the overlay the row opens).
// rsvpInApp is the door to the event's app page, where the RSVP is made.
const CF_STR = {
  EN: {
    upNext: 'Up next',
    comingUp: 'Coming up',
    free: 'Free',
    freeEvent: 'Free event',
    entry: 'Entry: {cost}',
    // The app's Donation-based box (priceKind 'donation') — the lead of the
    // app's own donationLine, in every language; entryFee is a `fee` tag with
    // no price typed (never "Free").
    donation: 'Donation-based',
    entryFee: 'Entry fee',
    upcomingCount: '{n} upcoming events',
    // Flow mode (touch / narrow): the rows past the first few fold away and
    // this DOOR takes over — the count carries the scope, the app carries the
    // full calendar. Opens app.realitydn.com, not more rows.
    seeAllInApp: 'See all {n} events in the app',
    rsvpRequired: 'This event requires RSVP with a free Reality account.',
    rsvpShort: 'RSVP required',
    rsvpInApp: 'RSVP in the webapp',
    // The event overlay (7.10.26): the story folds at a few lines, the series'
    // next dates, more of the same kind, and the app panel that says what the
    // app is. appFacts {n} = upcoming events in the feed.
    readMore: 'Read more',
    readLess: 'Show less',
    nextDates: 'Next',
    moreDates: 'More dates',
    alsoComingUp: 'Also coming up',
    partOf: 'Part of {series}',
    appKicker: 'The Reality webapp',
    appFacts: 'Free · opens in your browser · {n} events coming up',
    openApp: 'Open in the webapp',
  },
  VN: {
    upNext: 'Sắp diễn ra',
    comingUp: 'Sắp tới',
    free: 'Miễn phí',
    freeEvent: 'Sự kiện miễn phí',
    entry: 'Vé vào: {cost}',
    donation: 'Ủng hộ tùy tâm',
    entryFee: 'Có phí tham gia',
    upcomingCount: '{n} sự kiện sắp tới',
    seeAllInApp: 'Xem tất cả {n} sự kiện trong ứng dụng',
    rsvpRequired: 'Sự kiện này cần RSVP bằng tài khoản Reality miễn phí.',
    rsvpShort: 'Cần RSVP',
    rsvpInApp: 'RSVP trên webapp',
    readMore: 'Xem thêm',
    readLess: 'Thu gọn',
    nextDates: 'Tiếp theo',
    moreDates: 'Các buổi khác',
    alsoComingUp: 'Sắp tới cũng có',
    partOf: 'Thuộc chuỗi {series}',
    appKicker: 'Webapp Reality',
    appFacts: 'Miễn phí · mở ngay trên trình duyệt · {n} sự kiện sắp tới',
    openApp: 'Mở trên webapp',
  },
  RU: {
    upNext: 'Скоро',
    comingUp: 'Далее',
    free: 'Бесплатно',
    freeEvent: 'Вход свободный',
    entry: 'Вход: {cost}',
    donation: 'На донатах',
    entryFee: 'Вход платный',
    upcomingCount: 'Предстоящих событий: {n}',
    seeAllInApp: 'Все события ({n}) — в приложении',
    rsvpRequired: 'На это событие нужна запись (RSVP) через бесплатный аккаунт Reality.',
    rsvpShort: 'Нужна запись',
    rsvpInApp: 'Записаться в веб-приложении',
    readMore: 'Читать дальше',
    readLess: 'Свернуть',
    nextDates: 'Следующие',
    moreDates: 'Другие даты',
    alsoComingUp: 'Ещё скоро',
    partOf: 'Часть серии {series}',
    appKicker: 'Веб-приложение Reality',
    appFacts: 'Бесплатно · открывается в браузере · событий впереди: {n}',
    openApp: 'Открыть в веб-приложении',
  },
  UK: {
    upNext: 'Незабаром',
    comingUp: 'Далі',
    free: 'Безкоштовно',
    freeEvent: 'Вхід вільний',
    entry: 'Вхід: {cost}',
    donation: 'За донати',
    entryFee: 'Вхід платний',
    upcomingCount: 'Подій попереду: {n}',
    seeAllInApp: 'Усі події ({n}) — у застосунку',
    rsvpRequired: 'На цю подію потрібна реєстрація (RSVP) через безкоштовний акаунт Reality.',
    rsvpShort: 'Потрібна реєстрація',
    rsvpInApp: 'Зареєструватися у вебзастосунку',
    readMore: 'Читати далі',
    readLess: 'Згорнути',
    nextDates: 'Наступні',
    moreDates: 'Інші дати',
    alsoComingUp: 'Також незабаром',
    partOf: 'Частина серії {series}',
    appKicker: 'Вебзастосунок Reality',
    appFacts: 'Безкоштовно · відкривається в браузері · подій попереду: {n}',
    openApp: 'Відкрити у вебзастосунку',
  },
  KO: {
    upNext: '곧 시작',
    comingUp: '예정',
    free: '무료',
    freeEvent: '무료 이벤트',
    entry: '입장료: {cost}',
    donation: '기부제',
    entryFee: '입장료 있음',
    upcomingCount: '예정 이벤트 {n}개',
    seeAllInApp: '웹앱에서 이벤트 {n}개 모두 보기',
    rsvpRequired: '이 이벤트는 무료 Reality 계정으로 RSVP가 필요합니다.',
    rsvpShort: 'RSVP 필수',
    rsvpInApp: '웹앱에서 RSVP하기',
    readMore: '더 보기',
    readLess: '접기',
    nextDates: '다음',
    moreDates: '다른 날짜',
    alsoComingUp: '이것도 곧',
    partOf: '{series} 시리즈',
    appKicker: 'Reality 웹앱',
    appFacts: '무료 · 브라우저에서 바로 열림 · 예정 이벤트 {n}개',
    openApp: '웹앱에서 열기',
  },
  JA: {
    upNext: 'まもなく',
    comingUp: 'この先',
    free: '無料',
    freeEvent: '無料イベント',
    entry: '入場料: {cost}',
    donation: 'ドネーション制',
    entryFee: '参加費あり',
    upcomingCount: '今後のイベント{n}件',
    seeAllInApp: 'ウェブアプリでイベント{n}件をすべて見る',
    rsvpRequired: 'このイベントは無料のRealityアカウントでのRSVPが必要です。',
    rsvpShort: 'RSVP必須',
    rsvpInApp: 'ウェブアプリでRSVPする',
    readMore: '続きを読む',
    readLess: '閉じる',
    nextDates: '次回',
    moreDates: 'ほかの日程',
    alsoComingUp: 'こちらもまもなく',
    partOf: '{series}シリーズ',
    appKicker: 'Realityウェブアプリ',
    appFacts: '無料 · ブラウザですぐ開けます · 今後のイベント{n}件',
    openApp: 'ウェブアプリで開く',
  },
};

export function cfStr(lang = 'EN') {
  return CF_STR[lang] || CF_STR.EN;
}

// ── Ticket labels (Night v2 "Cream Tickets", round 2 — both themes) ─────────
// The category name on a ticket's top bar / meta line, and the key labels of
// the event overlay's ruled rows.
//
// CATEGORY NAMES are Donald's six groups (6.10.26 — pluses, never
// ampersands), EN + VI; the other four follow the webapp's own (31.12.26). A
// language without its own name falls back to ENGLISH, per key.
// `other` (uncategorised) has no name: the bar/meta line just omits it.
// The names can be long ("WELLNESS + GROWTH"): bars and meta lines
// WRAP, never truncate (index.css .tkt-top).
//
// WHEN / WHERE: in all six here. ENTRY reuses the site's existing six-language
// "Entry: {cost}" line (CF_STR.entry), minus its cost slot.
// VI written 6.10.26 (Donald: "You're pretty good at Vietnamese, do it").
const TICKET_STR = {
  EN: {
    cat: {
      social: 'Games + Social',
      arts: 'Arts, Film, Music',
      language: 'Talk Events',
      wellness: 'Wellness + Growth',
      tech: 'Tech + Business',
      // not a category — the menu's deal ticket (isDealEvent)
      deal: 'Drinks + Deals',
    },
    when: 'When',
    where: 'Where',
  },
  VN: {
    cat: {
      social: 'Trò chơi + Giao lưu',
      arts: 'Nghệ thuật, Phim, Âm nhạc',
      language: 'Trò chuyện + Thảo luận',
      wellness: 'Sống khoẻ + Phát triển bản thân',
      tech: 'Công nghệ + Kinh doanh',
      deal: 'Đồ uống + Ưu đãi',
    },
    when: 'Thời gian',
    where: 'Địa điểm',
  },
  RU: {
    cat: {
      social: 'Игры + общение',
      arts: 'Искусство, кино, музыка',
      language: 'Разговорные встречи',
      wellness: 'Здоровье + развитие',
      tech: 'Технологии + бизнес',
      deal: 'Напитки + акции',
    },
    when: 'Когда',
    where: 'Где',
  },
  UK: {
    cat: {
      social: 'Ігри + спілкування',
      arts: 'Мистецтво, кіно, музика',
      language: 'Розмовні зустрічі',
      wellness: "Здоров'я + розвиток",
      tech: 'Технології + бізнес',
      deal: 'Напої + акції',
    },
    when: 'Коли',
    where: 'Де',
  },
  KO: {
    cat: {
      social: '게임 + 소셜',
      arts: '예술, 영화, 음악',
      language: '토크 이벤트',
      wellness: '웰니스 + 성장',
      tech: '테크 + 비즈니스',
      deal: '음료 + 할인',
    },
    when: '일시',
    where: '장소',
  },
  JA: {
    cat: {
      social: 'ゲーム + 交流',
      arts: 'アート、映画、音楽',
      language: 'トークイベント',
      wellness: 'ウェルネス + 成長',
      tech: 'テック + ビジネス',
      deal: 'ドリンク + お得情報',
    },
    when: '日時',
    where: '場所',
  },
};

// catLabel(cat, lang) → the category's name; '' for `other` / unknown keys.
export function catLabel(cat, lang = 'EN') {
  const own = TICKET_STR[lang] && TICKET_STR[lang].cat;
  return (own && own[cat]) || TICKET_STR.EN.cat[cat] || '';
}

// ticketLabel('when' | 'where' | 'entry', lang) → the overlay row key.
export function ticketLabel(key, lang = 'EN') {
  if (key === 'entry') return cfStr(lang).entry.replace(/\s*[:：]?\s*\{cost\}\s*$/, '');
  const own = TICKET_STR[lang];
  return (own && own[key]) || TICKET_STR.EN[key] || key;
}

// ── The language an event is held in (31.12.26) ─────────────────────────────
// The feed's `primary_language`: a code ("en", "vi", "ru" …), or null for a
// mixed night such as TA + TÂY. Null, missing or unknown: no line.
// Every page but the English one always shows the line, its own language
// included; the English page only when the event is not in English.
// The webapp prints the same sentences: change both together.
const HELD_IN = {
  EN: ['The primary language of this event is {language}.',
    { en: 'English', vi: 'Vietnamese', ru: 'Russian', uk: 'Ukrainian', ko: 'Korean', ja: 'Japanese' }],
  VN: ['Ngôn ngữ chính của sự kiện này là {language}.',
    { en: 'tiếng Anh', vi: 'tiếng Việt', ru: 'tiếng Nga', uk: 'tiếng Ukraina', ko: 'tiếng Hàn', ja: 'tiếng Nhật' }],
  RU: ['Основной язык этого события — {language}.',
    { en: 'английский', vi: 'вьетнамский', ru: 'русский', uk: 'украинский', ko: 'корейский', ja: 'японский' }],
  UK: ['Основна мова цієї події — {language}.',
    { en: 'англійська', vi: "в'єтнамська", ru: 'російська', uk: 'українська', ko: 'корейська', ja: 'японська' }],
  KO: ['이 이벤트는 주로 {language}로 진행돼요.',
    { en: '영어', vi: '베트남어', ru: '러시아어', uk: '우크라이나어', ko: '한국어', ja: '일본어' }],
  JA: ['このイベントの主な言語は{language}です。',
    { en: '英語', vi: 'ベトナム語', ru: 'ロシア語', uk: 'ウクライナ語', ko: '韓国語', ja: '日本語' }],
};

// Any other language ("fr"), named by the browser in the page's language. Its
// Vietnamese names open with a capital ("Tiếng Pháp"), wrong mid-sentence.
function otherLanguage(code, lang) {
  try {
    const iso = lang === 'VN' ? 'vi' : lang.toLowerCase();
    const name = new Intl.DisplayNames([iso], { type: 'language', fallback: 'none' }).of(code) || '';
    return lang === 'VN' ? name.replace(/^Tiếng/, 'tiếng') : name;
  } catch {
    return '';
  }
}

export function primaryLanguageNote(ev, lang = 'EN') {
  const raw = ev && ev.primary_language;
  if (typeof raw !== 'string') return '';
  const code = raw.trim().toLowerCase().split(/[-_]/)[0];
  const page = HELD_IN[lang] ? lang : 'EN';
  if (!code || (page === 'EN' && code === 'en')) return '';
  const [line, names] = HELD_IN[page];
  const name = Object.hasOwn(names, code) ? names[code] : otherLanguage(code, page);
  return name ? line.replace('{language}', name) : '';
}

// ── Price: the app's Cost field + Donation-based box ────────────────────────
// The feed's `cost` is the app's free-text price note. Its Donation-based box
// writes exactly "Donation-based" into it; a note that SAYS donation in other
// words ("pay what you like", "tùy tâm") counts too. Same rule as the app's
// src/lib/event-cost.ts (costKind) and the Schedule Studio's isDonationCost
// (public/schedule/data-feed.jsx) — keep the three in step, and Poster
// Studio's feedPriceText (public/studio/feed.js).
//
// With no note, the tags are the fallback: a hand-typed `donation` tag (the
// slip the box replaced) still reads donation, and a `fee` tag (the Schedule
// Studio's $ flag, carried into the app by its import) is never called free.
// Donation wins over fee, as it does everywhere else.
export const DONATION_COST = 'Donation-based';
const DONATION_RE = /donat|pay[\s-]*what|t(?:ùy|uỳ)\s*tâm|ủng\s*hộ/i;
const DONATION_TAG_RE = /^donat(?:ion)?(?:[\s-]*based)?$/i;

export function isDonationCost(cost) {
  return cost != null && DONATION_RE.test(String(cost).normalize('NFC'));
}

// priceKind(ev) → 'free' | 'donation' | 'donation-note' | 'entry' | 'fee'
//   donation      — the box's exact value: print the language's own word
//   donation-note — a donation note in its own words: print it as typed
//   entry         — a price ("50k"): print it with priceIn
//   fee           — `fee` tag, no price typed: "Entry fee", never "Free"
export function priceKind(ev) {
  const c = String((ev && ev.cost) || '').trim();
  if (c) {
    if (c.toLowerCase() === DONATION_COST.toLowerCase()) return 'donation';
    return isDonationCost(c) ? 'donation-note' : 'entry';
  }
  const tags = (ev && Array.isArray(ev.tags) ? ev.tags : []).map((t) => String(t).trim());
  if (tags.some((t) => DONATION_TAG_RE.test(t))) return 'donation';
  if (tags.some((t) => t.toLowerCase() === 'fee')) return 'fee';
  return 'free';
}

// "50k" is how Đà Nẵng writes a price. A visitor reading Russian, Ukrainian,
// Korean or Japanese doesn't know it, nor the currency it leaves out, so those
// pages say the whole amount (1.1.27). The webapp's rule and words: keep in
// step with priceIn in its src/lib/event-cost.ts.
const DONG = {
  RU: { word: '\u00a0донгов', group: '\u00a0' },
  UK: { word: '\u00a0донгів', group: '\u00a0' },
  KO: { word: '동', group: ',' },
  JA: { word: 'ドン', group: ',' },
};

// priceIn('50k', lang) → '50k' (EN, VN) · '50 000 донгов' · '50 000 донгів' ·
// '50,000동' · '50,000ドン'. Only a "<number>k" changes; every other word of
// the note stays as typed.
export function priceIn(cost, lang = 'EN') {
  const c = String(cost ?? '').trim();
  const u = Object.hasOwn(DONG, lang) ? DONG[lang] : null;
  if (!u) return c;
  return c.replace(/(?<![\d.,])(\d{1,4})\s?k(?![\p{L}\d])/giu, (_, n) =>
    `${String(Number(n) * 1000).replace(/\B(?=(\d{3})+$)/g, u.group)}${u.word}`);
}

// costLabel(ev, lang) — the badge text: the price when the event has one, the
// language's donation word for the app's Donation-based box, "Entry fee" for
// a fee with no price, and "Free" only when free (cost null, no fee/donation
// tag — the claim is safe to print).
export function costLabel(ev, lang = 'EN') {
  const kind = priceKind(ev);
  if (kind === 'donation') return cfStr(lang).donation;
  if (kind === 'fee') return cfStr(lang).entryFee;
  if (kind === 'free') return cfStr(lang).free;
  return priceIn(ev.cost, lang);
}

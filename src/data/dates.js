// dates.js — how a date is written in each language. The one place that knows.
//
// EN, VN, RU and UK use the house form: day first, dots, no leading zeros
// (FRI 8.1 · 1.1.27). Korean and Japanese put the month first, so there a
// house date says the wrong day ("2.1" reads as 1 February). Since 1.1.27
// those two write (the webapp writes the same):
//
//                      KO                  JA
//   a day              1월 8일 (금)         1月8日（金）
//   with its year      2027년 1월 1일       2027年1月1日
//   month and year     2026년 7월           2026年7月
//   where it's tight   1/8 · 2027/1/8      1/8 · 2027/1/8
//
// Pure: the self-tests, vite.config.js and scripts/build-seo-files.mjs read it.

const CJK = {
  KO: { y: '년 ', m: '월', gap: ' ', d: '일', wd: (w) => ` (${w})` },
  JA: { y: '年', m: '月', gap: '', d: '日', wd: (w) => `（${w}）` },
};

export const monthFirst = (lang) => Object.prototype.hasOwnProperty.call(CJK, lang);

// dayText(8, 1, 'FRI', 'EN') → 'FRI 8.1' · (8, 1, '금', 'KO') → '1월 8일 (금)'
export function dayText(d, m, weekday, lang) {
  if (!monthFirst(lang)) return `${weekday} ${+d}.${+m}`;
  const c = CJK[lang];
  return `${+m}${c.m}${c.gap}${+d}${c.d}${c.wd(weekday)}`;
}

// shortDay(8, 1, 'EN') → '8.1' · 'KO', 'JA' → '1/8'
export const shortDay = (d, m, lang) => (monthFirst(lang) ? `${+m}/${+d}` : `${+d}.${+m}`);

// dmy('2027-01-08', lang) → '8.1.27' · '2027년 1월 8일' · '2027年1月8日'
export function dmy(ymd, lang = 'EN') {
  const [y, m, d] = String(ymd || '').split('-').map(Number);
  if (!y || !m || !d) return '';
  if (!monthFirst(lang)) return `${d}.${m}.${String(y).slice(2)}`;
  const c = CJK[lang];
  return `${y}${c.y}${m}${c.m}${c.gap}${d}${c.d}`;
}

// tightDmy: a date with its year where a full one has no room: '2027/1/8';
// elsewhere dmy.
export function tightDmy(ymd, lang = 'EN') {
  const [y, m, d] = String(ymd || '').split('-').map(Number);
  return monthFirst(lang) && y && m && d ? `${y}/${m}/${d}` : dmy(ymd, lang);
}

// chartDate: a date along the foot of a chart, where a full Korean or
// Japanese date is too wide: '2026년 7월' · '2026年7月'; elsewhere dmy.
export function chartDate(ymd, lang = 'EN') {
  const [y, m] = String(ymd || '').split('-').map(Number);
  if (!monthFirst(lang) || !y || !m) return dmy(ymd, lang);
  return `${y}${CJK[lang].y}${m}${CJK[lang].m}`;
}

// houseDatesIn(text, lang): Korean or Japanese text from the feed that still
// carries a house date ("4.12.26에 전달") says it month first. Only the full
// d.m.yy is touched: "8.1" alone could be a number, and 7.434.000₫ is money.
export function houseDatesIn(text, lang) {
  if (!monthFirst(lang) || typeof text !== 'string') return text;
  return text.replace(/(?<![\d.])(\d{1,2})\.(\d{1,2})\.(\d{2})(?![\d%]|\.\d)/g, (all, d, m, y) =>
    (+d >= 1 && +d <= 31 && +m >= 1 && +m <= 12 ? dmy(`20${y}-${m}-${d}`, lang) : all));
}

// The dates in a Korean or Japanese sentence, for components/KeepDates.jsx.
export const CJK_DATE = /((?:\d{4}년 )?\d{1,2}월 \d{1,2}일(?: \([월화수목금토일]\))?|(?:\d{4}年)?\d{1,2}月\d{1,2}日(?:（[月火水木金土日]）)?)/;

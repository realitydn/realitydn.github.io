// cjk-font.js — the Korean and Japanese faces, on the Korean and Japanese pages
// only. Montserrat and Space Grotesk have no hangul, kana or kanji, so those
// fell through to whatever the phone had. Noto Sans KR / JP sit behind the two
// brand families (index.css, `:root:lang(ko)` / `:root:lang(ja)`): Latin
// letters, figures and Vietnamese stay in the brand's own.
//
// SEO.jsx calls this on every route, so the prerender bakes the link into the
// static /ko/ and /ja/ pages and no other language's HTML ever names it. One
// variable file per slice of characters (Google's unicode-range slices): a page
// fetches only the slices its own words need, about 80 KB in Korean and 160 KB
// in Japanese on the home page.
const FAMILY = { KO: 'Noto+Sans+KR', JA: 'Noto+Sans+JP' };

export const cjkFontHref = (lang) => (FAMILY[lang]
  ? `https://fonts.googleapis.com/css2?family=${FAMILY[lang]}:wght@100..900&display=swap`
  : null);

export function ensureCjkFont(lang) {
  const href = cjkFontHref(lang);
  if (!href) return;
  const id = `cjk-font-${lang.toLowerCase()}`;
  if (document.getElementById(id)) return;
  const el = document.createElement('link');
  el.id = id;
  el.rel = 'stylesheet';
  el.href = href;
  document.head.appendChild(el);
}

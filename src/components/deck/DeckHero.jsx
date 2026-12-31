import React from 'react';
import { Link } from 'react-router-dom';
import { DECK, cardNo } from './deck';
import { LX_PATHS } from '../../data/guides/language-exchange';
import { fill, Pulse, isStill } from './parts';
import useNow from '../../hooks/useNow';
import { openNow } from '../../data/deck/open-hours';
import { webappUrl } from '../../lib/webapp-url';

// The hero's second line links two of its words to their series in the
// webapp. In the copy they are marked "[language exchange](lx)" and
// "[quiz nights](quiz)"; any other key, or none, is plain text. In a language
// that has the language exchange guide (EN, VN, KO, JA), "language exchange" goes to
// the guide instead, which lists every language night.
const SERIES = {
  lx: 'https://app.realitydn.com/series/ta-tay-vietnamese-foreigner-social',
  quiz: 'https://app.realitydn.com/series/pub-quiz',
};
const utm = '?utm_source=website&utm_medium=hero_line';
function meetLinks(str, lang) {
  return String(str || '').split(/(\[[^\]]+\]\(\w+\))/).map((part, i) => {
    const m = /^\[([^\]]+)\]\((\w+)\)$/.exec(part);
    if (!m) return part;
    if (m[2] === 'lx' && LX_PATHS[lang]) return <Link key={i} to={LX_PATHS[lang]}>{m[1]}</Link>;
    return SERIES[m[2]]
      ? <a key={i} href={webappUrl(SERIES[m[2]] + utm, lang)} target="_blank" rel="noreferrer">{m[1]}</a>
      : m[1];
  });
}

// DeckHero — the first screen: the three words, whether we're open, one red
// action, and THE TABLE: every card in the deck, face up, each a link to its
// section. The wordmark in its box is the masthead directly above (Header).
//
// On a phone the table comes straight after the three words, so all the cards
// are on the first screen; the sentence and the buttons follow it.
export default function DeckHero({ t, lang }) {
  const now = useNow();
  const { open, until } = openNow(now);
  const S = (k) => t.use(`deck.${k}`);
  // The buttons point at cards by name, so reordering the deck can't break them.
  const building = DECK.find((c) => c.key === 'building') || DECK[0];
  const first = DECK.find((c) => c.key === 'first');

  // "coffee / cocktails / community" → one line each, the last one slammed
  // (the Year 2 display pair: Montserrat Thin, then 800).
  const title = t.use('heroTitle');
  const words = typeof title === 'string' ? title.split(' / ') : [String(title)];

  return (
    <section className="dk-hero" aria-labelledby="dk-hero-h">
      <div className="dk-hero-top">
        <h1 id="dk-hero-h" className="dk-hero-h1">
          {/* Screen-reader/crawler lead, so the page's one H1 reads
              "REALITY Đà Nẵng — coffee / cocktails / community". */}
          <span className="sr-only">{t.use('heroPrefix')} </span>
          {words.map((w, i) => (
            <span key={i} className={i === words.length - 1 ? 'font-display-bold' : 'font-display'}>
              {w}{i < words.length - 1 ? ' /' : ''}{' '}
            </span>
          ))}
        </h1>
        {/* "Open now" is only true at the moment it's read: the static
            HTML (isStill) states the hours instead. */}
        {/* data-nosnippet: the status changes by the hour, so it must not
            become Google's snippet (it did on /vn/, 18.12.26). The address
            stays quotable. */}
        <p className="dk-hero-status dk-fact">
          <span data-nosnippet="">
          {isStill() ? (
            t.use('hours')
          ) : (
            <>
              <Pulse off={!open} />
              {open ? S('status.open') : S('status.closed')}
              {' '}
              <span className="dk-nowrap">
                {'· '}
                {fill(open ? S('status.till') : S('status.opens'), { time: until })}
              </span>
            </>
          )}
          </span>
          {' '}
          <span className="dk-hero-addr">· 86 Mai Thúc Lân, Đà Nẵng</span>
        </p>
      </div>

      {/* The table is numbers, room codes and live lines: never a snippet. */}
      <div className="dk-table" data-nosnippet="">
        {DECK.map((card, i) => (
          <card.Face key={card.key} card={card} no={cardNo(i)} t={t} lang={lang} />
        ))}
      </div>

      <div className="dk-hero-more">
        <p className="dk-hero-lede">{t.use('heroSub')}</p>
        {/* Who comes, in plain words (16.12.26): locals always named with
            expats and nomads. Two of its words go to their series in the
            webapp: "[language exchange](lx)" in the copy. */}
        <p className="dk-hero-meet">{meetLinks(t.use('heroMeet'), lang)}</p>
        <div className="dk-hero-acts">
          {/* The one red action on this screen. */}
          <a className="btn-action dk-btn" href={`#${building.id}`}>{S('tonightCta')}</a>
          {first ? (
            <a className="btn-secondary dk-btn" href={`#${first.id}`}>
              {t.use(`deck.cards.${first.key}.title`)}
            </a>
          ) : null}
        </div>
      </div>
    </section>
  );
}

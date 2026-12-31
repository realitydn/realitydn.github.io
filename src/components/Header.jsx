import React, { useCallback, useEffect, useRef, useState } from 'react';
import { Link, useLocation } from 'react-router-dom';
import { Icons } from './Icons';
import Logo from './Logo';
import InkMotionMark from './InkMotionMark';
import ThemeToggle from './ThemeToggle';
import LangMenu from './LangMenu';
import { URLS } from '../data/translations';
import { pathFor } from '../data/languages';
import { webappUrl } from '../lib/webapp-url';
import { scrollBehavior } from '../hooks/motion';
import { DECK } from './deck/deck';
import useBuilding from './deck/useBuilding';
import { fill, Pulse, isStill } from './deck/parts';
import { pickTitle, fmtTime } from '../data/feed-helpers';
import { FRESH_MS, POLL_MS, fetchNowPlaying, nowPlayingView } from '../data/deck/now-playing';

// THE TOP BAR (1.12.26, Donald's pick of five: "C · Now"). Every page wears
// it: the home page, the guidelines, the host guide, the 404 page, and (as a
// static copy made at build time, scripts/site-bar.mjs) the event report.
// Its styles are components/masthead.css, which the event report shares, so
// change them there.
//
//   [REALITY ▦▦▦] | live line …………… | [▯ WEBAPP] [WA] [IG] [FB] [EN▾] [☾] [☰]   lg up
//   [REALITY]                    [▯] [EN▾] [☰]                                  below lg
//   | live line …………………………………… ↓ |
//
// THE LIVE LINE says what the building is doing this minute: the rooms in
// use (and what is on in the first), or what starts next, or else the open
// hours. From 761px, while a song is playing, the song on the speakers is a
// second line under it; on a phone the song is in card 01 only (Donald
// 1.12.26: a sign of life, but not crowding a phone the whole time). It
// links to card 01 (What's happening). In the static HTML it states the hours.
//
// IT STAYS AT THE TOP at every scroll, on every page, the live line included
// (Donald 1.12.26: "I want the C to be the topbar at any scroll of the
// site"). ONE EXCEPTION (16.12.26): on the home page below 1024px the live
// line's row is not part of the bar but sits under it, at the top of the
// page, and scrolls away with the hero. Pinned, the bar, that row and a
// card's banner took about 210px of a 740px phone; card 01 says the same
// thing as the row, and the bar alone is 67px. (masthead.css: .mh-home.) It replaced the card strip that used to stick under the hero, so
// the nine cards are in its menu, at every width; on the home page the card
// being read is marked there (aria-current, or the seam's data-seam-cur),
// which is also what lib/track.js counts. Its height is --mh-h
// (masthead.css): anything that lands under it clears that.
//
// `home`: the deck home page. Elsewhere the live line and the menu's cards
// link to the home page's cards (/#events, /vn/#menus …), and the wordmark
// goes home.
// `langHome`: the language menu points at each language's home page (the 404
// page, whose path has no twin in other languages).
//
// Counting (lib/track.js): webapp:header (lg up), webapp:header_mobile
// (below lg), webapp:header_menu (the menu). The socials count as whatsapp /
// instagram / facebook.
export default function Header({ lang, mobileOpen, setMobileOpen, t, home = false, langHome = false, twins = null }) {
  const location = useLocation();
  const path = location.pathname;
  const homeHref = pathFor(lang, '/');
  const rootRef = useRef(null);
  const toggleRef = useRef(null);
  const close = useCallback(() => setMobileOpen(false), [setMobileOpen]);
  // a card on this page, or on the home page from anywhere else
  const at = (id) => (home ? `#${id}` : `${homeHref}#${id}`);

  const onLogoClick = (e) => {
    // homeHref is the slash form (/vn/); dev servers also answer /vn.
    if (path === homeHref || path + '/' === homeHref) {
      e.preventDefault();
      window.scrollTo({ top: 0, behavior: scrollBehavior() });
    }
  };

  // The menu closes on Escape (focus back to its button), on a tap outside
  // the bar, and on any navigation (a route change, an in-page anchor).
  useEffect(() => {
    if (!mobileOpen) return undefined;
    const onKey = (e) => {
      if (e.key !== 'Escape') return;
      close();
      if (toggleRef.current) toggleRef.current.focus();
    };
    const onPointer = (e) => {
      if (rootRef.current && !rootRef.current.contains(e.target)) close();
    };
    document.addEventListener('keydown', onKey);
    document.addEventListener('pointerdown', onPointer);
    return () => {
      document.removeEventListener('keydown', onKey);
      document.removeEventListener('pointerdown', onPointer);
    };
  }, [mobileOpen, close]);
  useEffect(() => { close(); }, [location.pathname, location.hash, close]);

  // one feed for both lines (the desktop one and the tablet row)
  const track = useBarNowPlaying();
  const current = useCurrentCard(home);
  const live = <Live t={t} lang={lang} track={track} />;
  const appUrl = (medium) => webappUrl(`${URLS.APP}/?utm_source=website&utm_medium=${medium}`, lang);
  const socials = [
    { key: 'wa', href: URLS.WA, icon: Icons.whatsapp, label: t.use('a11y.whatsapp') },
    { key: 'ig', href: URLS.IG, icon: Icons.instagram, label: t.use('a11y.instagram') },
    { key: 'fb', href: URLS.FB, icon: Icons.facebook, label: t.use('a11y.facebook') },
  ];

  const row = (
    <a href={at('events')} className={`mh-live mh-row mh-sm${home ? ' mh-row-after' : ''}`}>
      {live}
      {Icons.arrow('currentColor', home ? 'down' : 'right')}
    </a>
  );

  return (
    <>
    <header ref={rootRef} className={`mh${home ? ' mh-home' : ''}`}>
      <div className="mh-in">
        <span className="mh-brand">
          <Link to={homeHref} onClick={onLogoClick} className="mh-wm" aria-label={t.use('a11y.home')}>
            <Logo className="" color="var(--bg)" />
          </Link>
          {/* the full ink strip, one module off the wordmark, from 640px
              (Donald 10.10.26: "the website should have full strip") */}
          <span className="mh-ink" aria-hidden="true">
            <InkMotionMark module={8} />
          </span>
        </span>

        <a href={at('events')} className="mh-live mh-lg">{live}</a>

        <div className="mh-acts">
          <a
            href={appUrl('header')}
            target="_blank"
            rel="noreferrer"
            className="mh-btn mh-dark mh-label mh-lg"
            aria-label={t.use('getApp.title')}
          >
            {Icons.app()}<span>{t.use('getApp.button')}</span>
          </a>
          {socials.map((s) => (
            <a key={s.key} href={s.href} target="_blank" rel="noreferrer" className="mh-btn mh-lg" aria-label={s.label}>
              {s.icon()}
            </a>
          ))}
          <a
            href={appUrl('header_mobile')}
            target="_blank"
            rel="noreferrer"
            className="mh-btn mh-dark mh-sm"
            aria-label={t.use('getApp.title')}
          >
            {Icons.app()}
          </a>
          <span className="mh-lang"><LangMenu lang={lang} homeOnly={langHome} twins={twins} /></span>
          <span className="mh-lg"><ThemeToggle lang={lang} /></span>
          <button
            ref={toggleRef}
            type="button"
            onClick={() => setMobileOpen((v) => !v)}
            className="mh-btn"
            aria-label={mobileOpen ? t.use('a11y.closeMenu') : t.use('a11y.openMenu')}
            aria-expanded={mobileOpen}
            aria-controls="mobile-nav"
          >
            {mobileOpen ? Icons.close() : Icons.menu()}
          </button>
        </div>
      </div>

      {home ? null : row}

      {/* The menu, at every width: the nine cards three across. Below
          1024px it is a sheet under the bar with the webapp first and the
          socials and Night last (the row has no room for them); from 1024px
          a panel under the menu button with the cards only. Always in the
          page, hidden until opened: the event report's copy of this bar
          (scripts/site-bar.mjs) is taken from the prerendered HTML, so the
          menu has to be in it. */}
      <div id="mobile-nav" className="mh-sheet" hidden={!mobileOpen}>
        <nav className="mh-sheet-in" aria-label={t.use('a11y.menu')}>
          <a href={appUrl('header_menu')} target="_blank" rel="noreferrer" onClick={close} className="mh-btn mh-dark mh-label mh-wide mh-sm">
            {Icons.app()}<span>{t.use('getApp.title')}</span>
          </a>
          <div className="mh-cards">
            {DECK.map((card) => (
              <a
                key={card.key}
                href={at(card.id)}
                onClick={close}
                data-id={card.id}
                aria-current={current === card.id ? 'true' : undefined}
                className="mh-btn"
              >
                {t.use(`deck.cards.${card.key}.short`)}
              </a>
            ))}
          </div>
          <div className="mh-foot mh-sm">
            {socials.map((s) => (
              <a key={s.key} href={s.href} target="_blank" rel="noreferrer" onClick={close} className="mh-btn" aria-label={s.label}>
                {s.icon()}
              </a>
            ))}
            <ThemeToggle lang={lang} />
          </div>
        </nav>
      </div>
    </header>
    {/* the home page: the live row under the bar, in the page (above) */}
    {home ? row : null}
    </>
  );
}

// The live line: two lines in one link. The first says what is on (never
// empty); the second, only while a song is playing, is the song, and
// masthead.css shows it from 761px. In the static HTML it states the hours
// (as the hero does).
function Live({ t, lang, track }) {
  const { state, live, loading, hours } = useBuilding();
  const S = (k) => t.use(`deck.${k}`);
  if (!live) return <span className="mh-lines" data-nosnippet=""><span className="mh-seg">{t.use('hours')}</span></span>;

  const name = (ev) => pickTitle(ev, lang) || t.use('cal.fallbackTitle');
  const n = state.onCount;
  const firstOn = n > 0 ? Object.values(state.rooms).map((r) => r.now).find(Boolean) : null;

  let now;
  if (!loading && n > 0) {
    now = (
      <span className="mh-seg">
        <Pulse />
        <span className="mh-k">{n === 1 ? S('building.roomOn') : fill(S('building.roomsOn'), { n })}</span>
        {firstOn ? <span className="mh-t">{name(firstOn)}</span> : null}
      </span>
    );
  } else if (!loading && state.next) {
    now = (
      <span className="mh-seg">
        {fill(S('building.nextAt'), { title: name(state.next), time: fmtTime(state.next.startsAt) })}
      </span>
    );
  } else {
    // nothing on and nothing next: the open hours, so the line is never empty
    now = (
      <span className="mh-seg">
        <Pulse off={!hours.open} />
        {hours.open ? S('status.open') : S('status.closed')}
        {' · '}
        {fill(hours.open ? S('status.till') : S('status.opens'), { time: hours.until })}
      </span>
    );
  }

  return (
    <span className="mh-lines" data-nosnippet="">
      {now}
      {track ? (
        // key: a new song is a new element, so it prints in
        <span className="mh-seg mh-song" key={`${track.title}|${track.artist}`}>
          <span className="mh-k">{S('building.playing')}</span>
          <span className="mh-t">{track.title}</span>
          {track.artist ? <span className="mh-a">{track.artist}</span> : null}
        </span>
      ) : null}
    </span>
  );
}

// The card being read on the home page, for the menu's "you are here" (the
// seam marks it itself while it runs: deck/seam/stage.js). One
// IntersectionObserver on a thin reading line 30% down the screen; the card
// crossing it is current. No scroll listener.
function useCurrentCard(on) {
  const [active, setActive] = useState(null);
  useEffect(() => {
    if (!on || typeof IntersectionObserver === 'undefined') return undefined;
    const ids = DECK.map((c) => c.id);
    const els = ids.map((id) => document.getElementById(id)).filter(Boolean);
    if (!els.length) return undefined;
    const seen = new Set();
    const io = new IntersectionObserver(
      (entries) => {
        entries.forEach((e) => {
          if (e.isIntersecting) seen.add(e.target.id);
          else seen.delete(e.target.id);
        });
        const hit = ids.filter((id) => seen.has(id));
        setActive(hit.length ? hit[hit.length - 1] : null);
      },
      { rootMargin: '-30% 0px -69% 0px', threshold: 0 }
    );
    els.forEach((el) => io.observe(el));
    return () => io.disconnect();
  }, [on]);
  return active;
}

// The now-playing feed, asked every POLL_MS while the tab is visible and the
// window is 761px or wider: the bar is always on screen, and below 761px it
// does not show the song, so a phone never asks for it here (card 01's own
// hook asks only while that card is on screen). What is shown, and when
// not: data/deck/now-playing.js.
const SONG_MQ = '(min-width: 761px)';
function useBarNowPlaying() {
  const [track, setTrack] = useState(null);
  useEffect(() => {
    if (isStill() || typeof window.matchMedia !== 'function') return undefined;
    const wide = window.matchMedia(SONG_MQ);
    let alive = true;
    let timer = 0;
    let busy = false;
    let last = 0;
    const seen = () => !document.hidden && wide.matches;
    const ask = async () => {
      window.clearTimeout(timer);
      timer = 0;
      if (!alive || busy || !seen()) return;
      busy = true;
      last = Date.now();
      const doc = await fetchNowPlaying();
      busy = false;
      if (!alive) return;
      setTrack(nowPlayingView(doc));
      timer = window.setTimeout(ask, POLL_MS);
    };
    const wake = () => {
      if (!alive || timer || busy || !seen()) return;
      if (last && Date.now() - last > FRESH_MS) setTrack(null);
      timer = window.setTimeout(ask, Math.max(0, POLL_MS - (Date.now() - last)));
    };
    // older Safari has addListener only
    const onWidth = wide.addEventListener ? (f) => wide.addEventListener('change', f) : (f) => wide.addListener(f);
    const offWidth = wide.removeEventListener ? (f) => wide.removeEventListener('change', f) : (f) => wide.removeListener(f);
    wake();
    document.addEventListener('visibilitychange', wake);
    onWidth(wake);
    return () => {
      alive = false;
      window.clearTimeout(timer);
      document.removeEventListener('visibilitychange', wake);
      offWidth(wake);
    };
  }, []);
  return track;
}

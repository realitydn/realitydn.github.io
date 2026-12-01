import React, { useEffect, useRef, useState } from 'react';
import LangMenu from '../../LangMenu';
import ThemeToggle from '../../ThemeToggle';
import { Icons } from '../../Icons';
import useBuilding from '../../deck/useBuilding';
import { fill, Pulse, isStill } from '../../deck/parts';
import { pickTitle, fmtTime } from '../../../data/feed-helpers';
import { FRESH_MS, POLL_MS, fetchNowPlaying, nowPlayingView } from '../../../data/deck/now-playing';
import { Brand, Out, SOCIALS, appHref, useDismiss } from './shared';

// C · NOW — the top of the page says what the building is doing this minute:
// the song on the speakers, the rooms in use (and what is on in the first),
// or what starts next. The line is a link to card 01 (What's happening). The
// hero keeps its own "Open now · till 02:00" line, so the bar never repeats
// it (only when the feed has nothing at all does the bar fall back to it).
// On a phone the line is one row: the song when there is one, the rooms
// otherwise. Every word is already in the locale files (deck.building.*).
//
// Counting: webapp:header / header_mobile / header_menu, as now. The line is
// an in-page link; reading card 01 is counted as card:events already.
export default function MastC({ lang, t, deck, mobileOpen, setMobileOpen }) {
  const rootRef = useRef(null);
  const toggleRef = useRef(null);
  const close = React.useCallback(() => setMobileOpen(false), [setMobileOpen]);
  useDismiss(mobileOpen, close, rootRef, toggleRef);
  // one feed for both lines (the desktop one and the phone row)
  const track = useMastNowPlaying(rootRef);
  const live = <Live t={t} lang={lang} track={track} />;

  return (
    <header className="mx mx-c" ref={rootRef}>
      <div className="mx-in">
        <Brand lang={lang} t={t} />
        <a href="#events" className={`mx-c-live mx-only-lg${track ? ' has-song' : ''}`}>{live}</a>
        <div className="mx-acts">
          <Out href={appHref('header')} className="btn-primary mx-btn mx-lab mx-only-lg" label={t.use('getApp.title')}>
            {Icons.app()}<span>{t.use('getApp.button')}</span>
          </Out>
          {SOCIALS.map((s) => (
            <Out key={s.key} href={s.href} className="btn-secondary mx-btn mx-only-lg" label={t.use(s.a11y)}>{s.icon()}</Out>
          ))}
          <Out href={appHref('header_mobile')} className="btn-primary mx-btn mx-below-lg" label={t.use('getApp.title')}>
            {Icons.app()}
          </Out>
          <span className="mx-lang"><LangMenu lang={lang} /></span>
          <span className="mx-only-lg"><ThemeToggle lang={lang} /></span>
          <button
            ref={toggleRef}
            type="button"
            onClick={() => setMobileOpen((v) => !v)}
            className="btn-secondary mx-btn mx-below-lg"
            aria-label={mobileOpen ? t.use('a11y.closeMenu') : t.use('a11y.openMenu')}
            aria-expanded={mobileOpen}
            aria-controls="mx-c-menu"
          >
            {mobileOpen ? Icons.close() : Icons.menu()}
          </button>
        </div>
      </div>
      <a href="#events" className={`mx-c-live mx-c-row mx-below-lg${track ? ' has-song' : ''}`}>{live}{Icons.arrow('currentColor', 'down')}</a>

      {/* The phone menu, as it is now: the webapp, the cards three across, the
          socials and the Night switch. */}
      {mobileOpen ? (
        <div id="mx-c-menu" className="mx-sheet mx-below-lg">
          <nav className="mx-sheet-in" aria-label={t.use('a11y.menu')}>
            <Out href={appHref('header_menu')} className="btn-primary mx-btn mx-lab mx-wide" onClick={close}>
              {Icons.app()}<span>{t.use('getApp.title')}</span>
            </Out>
            <div className="mx-c-cards">
              {deck.map((card) => (
                <a key={card.key} href={`#${card.id}`} onClick={close} className="btn-secondary mx-btn mx-lab">
                  {t.use(`deck.cards.${card.key}.short`)}
                </a>
              ))}
            </div>
            <div className="mx-sheet-foot">
              {SOCIALS.map((s) => (
                <Out key={s.key} href={s.href} className="btn-secondary mx-btn" label={t.use(s.a11y)} onClick={close}>{s.icon()}</Out>
              ))}
              <ThemeToggle lang={lang} />
            </div>
          </nav>
        </div>
      ) : null}
    </header>
  );
}

// The line itself. In the static HTML it states the hours (as the hero does).
function Live({ t, lang, track }) {
  const { state, live, loading, hours } = useBuilding();
  const S = (k) => t.use(`deck.${k}`);
  if (!live) return <span className="mx-c-seg">{t.use('hours')}</span>;

  const name = (ev) => pickTitle(ev, lang) || t.use('cal.fallbackTitle');
  const n = state.onCount;
  const firstOn = n > 0 ? Object.values(state.rooms).map((r) => r.now).find(Boolean) : null;

  const song = track ? (
    <span className="mx-c-seg mx-c-song" key={`${track.title}|${track.artist}`}>
      <Pulse />
      <span className="mx-c-k">{S('building.playing')}</span>
      <span className="mx-c-t">{track.title}</span>
      {track.artist ? <span className="mx-c-a">{track.artist}</span> : null}
    </span>
  ) : null;

  let ev = null;
  if (!loading && n > 0) {
    ev = (
      <span className="mx-c-seg mx-c-ev">
        {song ? null : <Pulse />}
        <span className="mx-c-k">{n === 1 ? S('building.roomOn') : fill(S('building.roomsOn'), { n })}</span>
        {firstOn ? <span className="mx-c-t">{name(firstOn)}</span> : null}
      </span>
    );
  } else if (!loading && state.next) {
    ev = (
      <span className="mx-c-seg mx-c-ev">
        {fill(S('building.nextAt'), { title: name(state.next), time: fmtTime(state.next.startsAt) })}
      </span>
    );
  }

  // Nothing from either feed: the open hours, so the bar is never empty.
  if (!song && !ev) {
    return (
      <span className="mx-c-seg">
        <Pulse off={!hours.open} />
        {hours.open ? S('status.open') : S('status.closed')}
        {' · '}
        {fill(hours.open ? S('status.till') : S('status.opens'), { time: hours.until })}
      </span>
    );
  }
  return <>{song}{ev}</>;
}

// The now-playing feed, asked every POLL_MS while the masthead is on screen
// and the tab is visible (the card's own hook asks only while card 01 is on
// screen). Same rules for what is shown: data/deck/now-playing.js.
function useMastNowPlaying(watch) {
  const [track, setTrack] = useState(null);
  useEffect(() => {
    if (isStill() || typeof IntersectionObserver === 'undefined') return undefined;
    let alive = true;
    let timer = 0;
    let busy = false;
    let last = 0;
    let inView = true;
    const seen = () => !document.hidden && inView;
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
    const io = new IntersectionObserver(([e]) => { inView = e.isIntersecting; wake(); });
    if (watch.current) io.observe(watch.current);
    wake();
    document.addEventListener('visibilitychange', wake);
    return () => {
      alive = false;
      window.clearTimeout(timer);
      io.disconnect();
      document.removeEventListener('visibilitychange', wake);
    };
  }, [watch]);
  return track;
}

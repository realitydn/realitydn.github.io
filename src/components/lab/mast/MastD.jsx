import React, { useCallback, useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import LangMenu from '../../LangMenu';
import ThemeToggle from '../../ThemeToggle';
import { Icons } from '../../Icons';
import { DECK } from '../../deck/deck';
import { Brand, Out, SOCIALS, MAPS_PLACE, appHref, useDismiss } from './shared';

// D · ONE BAR — the masthead and the card strip become one stuck bar. The
// masthead still opens the page (and scrolls away, as now); once the strip
// sticks it picks up the wordmark at its left end and the webapp + menu at
// its right, so the name, the webapp and the outside links are never more
// than one tap away, with no second stuck bar. The menu holds the OUTSIDE
// world only (webapp, WhatsApp, Instagram, Facebook, Directions, language,
// Night): the cards are already in the strip.
//
// Counting: webapp:header (lg up) / webapp:header_mobile, as now;
// webapp:header_menu for the menu (from either bar); NEW webapp:hand for the
// stuck bar's webapp button.
export default function MastD({ lang, t, mobileOpen, setMobileOpen }) {
  const rootRef = useRef(null);
  const toggleRef = useRef(null);
  const close = useCallback(() => setMobileOpen(false), [setMobileOpen]);
  useDismiss(mobileOpen, close, rootRef, toggleRef);
  return (
    <header className="mx mx-d" ref={rootRef}>
      <div className="mx-in">
        <Brand lang={lang} t={t} />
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
            aria-controls="mx-d-menu"
          >
            {mobileOpen ? Icons.close() : Icons.menu()}
          </button>
        </div>
      </div>
      {mobileOpen ? <Outside id="mx-d-menu" lang={lang} t={t} close={close} className="mx-sheet" /> : null}
    </header>
  );
}

// The outside world: the webapp first and loud, then the four ways to reach
// us by name, then language and Night.
function Outside({ id, lang, t, close, className, style }) {
  return (
    <div id={id} className={className} style={style}>
      <nav className="mx-sheet-in" aria-label={t.use('a11y.menu')}>
        <Out href={appHref('header_menu')} className="btn-primary mx-btn mx-lab mx-wide" onClick={close}>
          {Icons.app()}<span>{t.use('getApp.title')}</span>
        </Out>
        <div className="mx-d-out">
          {SOCIALS.map((s) => (
            <Out key={s.key} href={s.href} className="btn-secondary mx-btn mx-lab" label={t.use(s.a11y)} onClick={close}>
              {s.icon()}<span>{s.name}</span>
            </Out>
          ))}
          <Out href={MAPS_PLACE} className="btn-secondary mx-btn mx-lab" onClick={close}>
            {Icons.pin()}<span>{t.use('visit.directions')}</span>
          </Out>
        </div>
        <div className="mx-sheet-foot">
          <span className="mx-lang"><LangMenu lang={lang} /></span>
          <ThemeToggle lang={lang} />
        </div>
      </nav>
    </div>
  );
}

// The card strip (a copy of deck/DeckHand.jsx, so the production one is
// untouched) with two ends that print in when it sticks. The ends are sticky
// INSIDE the sideways-scrolling strip, so the tabs scroll under them.
export function HandD({ t, lang }) {
  const [active, setActive] = useState(null);
  const [stuck, setStuck] = useState(false);
  const [open, setOpen] = useState(false);
  const [top, setTop] = useState(0);
  const stripRef = useRef(null);
  const sentRef = useRef(null);
  const sheetRef = useRef(null);
  const toggleRef = useRef(null);
  const close = useCallback(() => setOpen(false), []);
  useDismiss(open, close, [stripRef, sheetRef], toggleRef);

  // scroll-spy, as DeckHand
  useEffect(() => {
    if (typeof IntersectionObserver === 'undefined') return undefined;
    const ids = DECK.map((c) => c.id);
    const els = ids.map((id) => document.getElementById(id)).filter(Boolean);
    if (!els.length) return undefined;
    const on = new Set();
    const io = new IntersectionObserver((entries) => {
      entries.forEach((e) => { if (e.isIntersecting) on.add(e.target.id); else on.delete(e.target.id); });
      const hit = ids.filter((id) => on.has(id));
      setActive(hit.length ? hit[hit.length - 1] : null);
    }, { rootMargin: '-30% 0px -69% 0px', threshold: 0 });
    els.forEach((el) => io.observe(el));
    return () => io.disconnect();
  }, []);

  // stuck: the sentinel just above the strip has gone off the top
  useEffect(() => {
    const el = sentRef.current;
    if (!el || typeof IntersectionObserver === 'undefined') return undefined;
    const io = new IntersectionObserver(([e]) => {
      const s = !e.isIntersecting && e.boundingClientRect.top < 0;
      setStuck(s);
      if (!s) setOpen(false);
    }, { threshold: 0 });
    io.observe(el);
    return () => io.disconnect();
  }, []);

  useEffect(() => {
    const strip = stripRef.current;
    if (!strip || !active) return;
    const tab = strip.querySelector(`[data-id="${active}"]`);
    if (!tab) return;
    const left = tab.offsetLeft - (strip.clientWidth - tab.offsetWidth) / 2;
    strip.scrollLeft = Math.max(0, left);
  }, [active, stuck]);

  const toggle = () => {
    if (!open && stripRef.current) setTop(stripRef.current.getBoundingClientRect().bottom);
    setOpen((v) => !v);
  };

  return (
    <>
      <i ref={sentRef} className="mx-d-sent" aria-hidden="true" />
      <nav className={`dk-hand mx-d-hand${stuck ? ' is-stuck' : ''}`} aria-label={t.use('deck.nav')} ref={stripRef}>
        <span className="mx-d-end mx-d-lead">
          <Brand lang={lang} t={t} strip={false} size="small" />
        </span>
        {DECK.map((card) => (
          <a
            key={card.key}
            href={`#${card.id}`}
            data-id={card.id}
            className={`dk-hand-a k-${card.color}`}
            aria-current={active === card.id ? 'true' : undefined}
          >
            <i aria-hidden="true" />
            {t.use(`deck.cards.${card.key}.short`)}
          </a>
        ))}
        <span className="mx-d-end mx-d-tail">
          <Out href={appHref('hand')} className="mx-d-btn mx-d-app" label={t.use('getApp.title')}>{Icons.app()}</Out>
          <button
            ref={toggleRef}
            type="button"
            className={`mx-d-btn${open ? ' is-on' : ''}`}
            onClick={toggle}
            aria-label={open ? t.use('a11y.closeMenu') : t.use('a11y.openMenu')}
            aria-expanded={open}
            aria-controls="mx-d-hand-menu"
          >
            {open ? Icons.close() : Icons.menu()}
          </button>
        </span>
      </nav>
      {open && typeof document !== 'undefined'
        ? createPortal(
          <div ref={sheetRef}>
            <Outside id="mx-d-hand-menu" lang={lang} t={t} close={close} className="mx-sheet mx-sheet-fixed" style={{ top }} />
          </div>,
          document.body
        )
        : null}
    </>
  );
}

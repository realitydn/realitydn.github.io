import React, { useCallback, useLayoutEffect, useRef, useState } from 'react';
import LangMenu from '../../LangMenu';
import ThemeToggle from '../../ThemeToggle';
import { Icons } from '../../Icons';
import { Brand, Out, SOCIALS, MAPS_PLACE, appHref, useDismiss, useNight, reduced } from './shared';

// E · FACE DOWN — the name, and a small stack of cards lying face down. Turn
// them over and the outside world is dealt onto the table: the webapp,
// WhatsApp, Instagram, Facebook, Directions (and, on a phone, Night). At rest
// it says nothing; it asks. The cards travel out from the stack along their
// own paths and turn over with a hard edge (no fade, no bounce); under
// reduced motion they are simply there.
//
// Counting: NEW webapp:header_cards for the webapp card. The socials count as
// whatsapp / instagram / facebook, Directions as directions.
const CARDS = [
  { key: 'app', color: 'ink', medium: 'header_cards', icon: Icons.app, label: (t) => t.use('getApp.button'), a11y: (t) => t.use('getApp.title') },
  { key: 'whatsapp', color: 'green' },
  { key: 'instagram', color: 'pink' },
  { key: 'facebook', color: 'blue' },
  { key: 'directions', color: 'stock', href: MAPS_PLACE, icon: Icons.pin, label: (t) => t.use('visit.directions') },
];

export default function MastE({ lang, t, mobileOpen, setMobileOpen }) {
  const rootRef = useRef(null);
  const stackRef = useRef(null);
  const [closing, setClosing] = useState(false);
  const open = mobileOpen;
  const shut = useCallback(() => {
    if (!open) return;
    if (reduced()) { setMobileOpen(false); return; }
    setClosing(true);
  }, [open, setMobileOpen]);
  useDismiss(open && !closing, shut, rootRef, stackRef);
  const toggle = () => (open ? shut() : setMobileOpen(true));
  const onTrayEnd = (e) => {
    if (closing && e.target === e.currentTarget && e.animationName === 'mx-lift') { setClosing(false); setMobileOpen(false); }
  };

  return (
    <header className="mx mx-e" ref={rootRef}>
      <div className="mx-in">
        <Brand lang={lang} t={t} />
        <div className="mx-acts">
          <span className="mx-lang"><LangMenu lang={lang} /></span>
          <span className="mx-from-sm"><ThemeToggle lang={lang} /></span>
          <button
            ref={stackRef}
            type="button"
            className={`mx-e-stack${open && !closing ? ' is-out' : ''}`}
            onClick={toggle}
            aria-label={t.use('footer.stayInTouch')}
            aria-expanded={open && !closing}
            aria-controls="mx-e-tray"
          >
            <i /><i /><i /><i /><i />
            <span className="mx-e-x" aria-hidden="true">{Icons.close()}</span>
          </button>
        </div>
      </div>
      {open ? (
        <Tray t={t} lang={lang} stackRef={stackRef} closing={closing} onEnd={onTrayEnd} close={() => setMobileOpen(false)} />
      ) : null}
    </header>
  );
}

function Tray({ t, lang, stackRef, closing, onEnd, close }) {
  const listRef = useRef(null);
  const night = useNight();
  const theme = (t.use('theme') && typeof t.use('theme') === 'object') ? t.use('theme') : { day: 'Day', night: 'Night' };

  // THE DEAL (FLIP): every card starts on the stack and travels to its place.
  useLayoutEffect(() => {
    const list = listRef.current;
    const stack = stackRef.current;
    if (!list || !stack || reduced()) return undefined;
    const s = stack.getBoundingClientRect();
    const cards = Array.from(list.children);
    cards.forEach((c, i) => {
      const r = c.getBoundingClientRect();
      const dx = s.left + s.width / 2 - (r.left + r.width / 2);
      const dy = s.top + s.height / 2 - (r.top + r.height / 2);
      c.style.transition = 'none';
      c.style.transform = `translate(${dx}px, ${dy}px) scale(${Math.min(0.4, s.height / r.height)})`;
      c.style.setProperty('--mx-i', i);
    });
    list.classList.add('is-dealing');
    // one frame later, let them go
    const raf = requestAnimationFrame(() => requestAnimationFrame(() => {
      cards.forEach((c) => { c.style.transition = ''; c.style.transform = ''; });
      list.classList.add('is-dealt');
    }));
    return () => cancelAnimationFrame(raf);
  }, [stackRef]);

  const face = (card) => {
    const s = SOCIALS.find((x) => x.key === card.key);
    if (s) return { href: s.href, icon: s.icon, label: s.name, a11y: t.use(s.a11y) };
    return {
      href: card.medium ? appHref(card.medium) : card.href,
      icon: card.icon,
      label: card.label(t),
      a11y: card.a11y ? card.a11y(t) : undefined,
    };
  };

  return (
    <div id="mx-e-tray" className={`mx-e-tray${closing ? ' is-closing' : ''}`} onAnimationEnd={onEnd}>
      <ul className="mx-e-cards" ref={listRef}>
        {CARDS.map((card) => {
          const f = face(card);
          return (
            <li key={card.key} className={`mx-e-card k-${card.color}`}>
              <Out href={f.href} className="mx-e-face" label={f.a11y} onClick={close}>
                {f.icon()}
                <span>{f.label}</span>
              </Out>
            </li>
          );
        })}
        {/* Night, as a sixth card, on a phone only (the bar has the switch
            from sm up). The switch fills the card; the word under it is the
            mode a tap switches to, as the switch's own name says. */}
        <li className="mx-e-card k-yellow mx-below-sm">
          <span className="mx-e-face mx-e-theme">
            <ThemeToggle lang={lang} />
            <span aria-hidden="true">{night ? theme.day : theme.night}</span>
          </span>
        </li>
      </ul>
    </div>
  );
}

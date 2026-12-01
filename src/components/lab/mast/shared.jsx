import React, { useEffect, useState } from 'react';
import { Link, useLocation } from 'react-router-dom';
import Logo from '../../Logo';
import InkMotionMark from '../../InkMotionMark';
import { Icons } from '../../Icons';
import { URLS } from '../../../data/translations';
import { pathFor } from '../../../data/languages';
import { scrollBehavior } from '../../../hooks/motion';

// DEV ONLY — the pieces the five masthead options share (lab/mast/index.jsx
// says what the lab is). Nothing here is in the production build.

// The place on the map (the Find us card's own link).
export const MAPS_PLACE = 'https://maps.google.com/?cid=9022999249739857995';

// A link to the webapp, tagged with the place it was tapped from. lib/track.js
// counts it as "webapp:<medium>". Mediums the options add that are not in
// track.js MEDIUMS yet are listed in lab/mast/index.jsx (NEW_MEDIUMS).
export const appHref = (medium) => `${URLS.APP}/?utm_source=website&utm_medium=${medium}`;

// The three socials. The brand names are the same in all six languages; the
// spoken names (a11y.*) are already translated.
export const SOCIALS = [
  { key: 'whatsapp', href: URLS.WA, name: 'WhatsApp', icon: Icons.whatsapp, a11y: 'a11y.whatsapp' },
  { key: 'instagram', href: URLS.IG, name: 'Instagram', icon: Icons.instagram, a11y: 'a11y.instagram' },
  { key: 'facebook', href: URLS.FB, name: 'Facebook', icon: Icons.facebook, a11y: 'a11y.facebook' },
];

// The wordmark in its ink box, a link home (on the home page: back to the
// top). `strip`: the full ink strip beside it from sm up, as the masthead has
// it now. `size`: 'row' (48px box) or 'small' (inside the card strip).
export function Brand({ lang, t, strip = true, size = 'row' }) {
  const { pathname } = useLocation();
  const homeHref = pathFor(lang, '/');
  const onClick = (e) => {
    if (pathname === homeHref || pathname + '/' === homeHref) {
      e.preventDefault();
      window.scrollTo({ top: 0, behavior: scrollBehavior() });
    }
  };
  return (
    <span className={`mx-brand mx-brand-${size}`}>
      <Link to={homeHref} onClick={onClick} className="mx-wm" aria-label={t.use('a11y.home')}>
        <Logo className="mx-wm-svg" color="var(--bg)" />
      </Link>
      {strip ? (
        <span className="mx-strip" aria-hidden="true">
          <InkMotionMark module={8} />
        </span>
      ) : null}
    </span>
  );
}

// An outbound link that opens in a new tab.
export function Out({ href, className, label, children, onClick, style }) {
  return (
    <a href={href} target="_blank" rel="noreferrer" className={className} aria-label={label} onClick={onClick} style={style}>
      {children}
    </a>
  );
}

// A panel that closes on Escape (focus back to its toggle), on a tap outside
// `rootRef`, and on any navigation.
export function useDismiss(open, close, rootRef, toggleRef) {
  const location = useLocation();
  useEffect(() => {
    if (!open) return undefined;
    const onKey = (e) => {
      if (e.key !== 'Escape') return;
      close();
      if (toggleRef && toggleRef.current) toggleRef.current.focus();
    };
    const onPointer = (e) => {
      const roots = Array.isArray(rootRef) ? rootRef : [rootRef];
      if (roots.some((r) => r.current && r.current.contains(e.target))) return;
      close();
    };
    document.addEventListener('keydown', onKey);
    document.addEventListener('pointerdown', onPointer);
    return () => {
      document.removeEventListener('keydown', onKey);
      document.removeEventListener('pointerdown', onPointer);
    };
  }, [open, close, rootRef, toggleRef]);
  useEffect(() => { close(); }, [location.pathname, location.hash]); // eslint-disable-line react-hooks/exhaustive-deps
}

// true while the page is Night.
export function useNight() {
  const read = () => typeof document !== 'undefined' && document.documentElement.getAttribute('data-theme') === 'dark';
  const [night, setNight] = useState(read);
  useEffect(() => {
    const mo = new MutationObserver(() => setNight(read()));
    mo.observe(document.documentElement, { attributes: true, attributeFilter: ['data-theme'] });
    return () => mo.disconnect();
  }, []);
  return night;
}

export function reduced() {
  return typeof window !== 'undefined' && window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches;
}

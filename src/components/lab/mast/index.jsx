import React, { useEffect } from 'react';
import './mast.css';
import MastA, { FooterExtra as FooterA } from './MastA';
import MastB from './MastB';
import MastC from './MastC';
import MastD, { HandD } from './MastD';
import MastE from './MastE';

// DEV ONLY — THE MASTHEAD LAB (1.12.26). Five options for the home page's top
// bar, for Donald to pick one. `npm run dev`, then:
//
//   /?mast=a … /?mast=e   an option (it is remembered for the tab, so the
//                         language menu keeps it)
//   /?mast=off            the masthead as it is now
//   &noswitch             hides the little switcher (for screenshots)
//
// App.jsx loads this folder only when import.meta.env.DEV is true and a mast
// is asked for, so none of it is in the production build. When one is
// picked, it is built cleanly into components/Header.jsx and this folder goes.
//
// What an option may swap: the masthead (Header), the card strip (Hand), an
// extra in the footer (FooterExtra). Anything else it needs is a rule under
// html[data-mast="x"] in mast.css.
//
// Counting places (lib/track.js MEDIUMS) the options add, to be added there
// with the pick: D "hand" (the stuck bar's webapp), E "header_cards".
export const OPTIONS = {
  a: { name: 'Name plate', Header: MastA, FooterExtra: FooterA },
  b: { name: 'Channels', Header: MastB },
  c: { name: 'Now', Header: MastC },
  d: { name: 'One bar', Header: MastD, Hand: HandD },
  e: { name: 'Face down', Header: MastE },
};
export const NEW_MEDIUMS = { d: ['hand'], e: ['header_cards'] };

export function mastPick() {
  if (typeof window === 'undefined') return null;
  const q = new URLSearchParams(window.location.search).get('mast');
  try {
    if (q) sessionStorage.setItem('mast', q);
    const v = q || sessionStorage.getItem('mast');
    return v && OPTIONS[v] ? v : null;
  } catch (e) {
    return q && OPTIONS[q] ? q : null;
  }
}

export default function MastLab({ render }) {
  const pick = mastPick();
  useEffect(() => {
    const html = document.documentElement;
    if (pick) html.dataset.mast = pick;
    else delete html.dataset.mast;
    return () => { delete html.dataset.mast; };
  }, [pick]);
  const opt = pick ? { ...OPTIONS[pick], pick } : null;
  return (
    <>
      {render(opt)}
      <Switcher pick={pick} />
    </>
  );
}

function Switcher({ pick }) {
  if (typeof window === 'undefined' || new URLSearchParams(window.location.search).has('noswitch')) return null;
  const go = (v) => `${window.location.pathname}?mast=${v}${window.location.hash}`;
  return (
    <nav className="mx-switch" aria-label="Masthead options (dev only)">
      <span>Mast</span>
      <a href={go('off')} aria-current={!pick ? 'true' : undefined}>now</a>
      {Object.keys(OPTIONS).map((k) => (
        <a key={k} href={go(k)} aria-current={pick === k ? 'true' : undefined} title={OPTIONS[k].name}>
          {k.toUpperCase()}
        </a>
      ))}
    </nav>
  );
}

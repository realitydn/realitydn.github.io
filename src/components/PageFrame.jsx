import React, { useState } from 'react';
import Header from './Header';
import DeckHand from './deck/DeckHand';
import Footer from './Footer';

// PageFrame — what every page other than the home page wears (1.12.26): the
// same top bar, the card strip under it (its tabs go to the home page's
// cards, and it sticks once the bar has scrolled away) and the footer. The
// event guidelines, the host guide and the 404 page sit inside it. The event
// report is not a React page; it gets the same bar and strip at build time
// (scripts/site-bar.mjs).
//
// The page's own content goes in as children, in a <main id="main-content">
// (the skip link's target). `langHome`: the language menu points at each
// language's home page (the 404 page, whose path has no twin).
export default function PageFrame({ lang, t, langHome = false, children }) {
  const [mobileOpen, setMobileOpen] = useState(false);
  return (
    <div className="min-h-screen bg-cream">
      <a href="#main-content" className="skip-link">
        {t.use('skipLink')}
      </a>
      <Header lang={lang} t={t} mobileOpen={mobileOpen} setMobileOpen={setMobileOpen} langHome={langHome} />
      <DeckHand t={t} lang={lang} away />
      {children}
      <Footer lang={lang} />
    </div>
  );
}

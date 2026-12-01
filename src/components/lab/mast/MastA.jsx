import React from 'react';
import LangMenu from '../../LangMenu';
import ThemeToggle from '../../ThemeToggle';
import { Icons } from '../../Icons';
import { Brand, Out, appHref } from './shared';

// A · NAME PLATE — the name, the language, and the door to the webapp.
// Nothing else: no socials, no menu, no theme switch. The deck is the menu
// (the table of cards on the first screen, the strip after it); the socials
// are on the Connect card and in the footer, and the Night switch moves to
// the footer (FooterExtra, below).
//
// Counting: webapp:header (lg up), webapp:header_mobile (below lg) — as now.
// header_menu goes (there is no menu).
export default function MastA({ lang, t }) {
  return (
    <header className="mx mx-a">
      <div className="mx-in">
        <Brand lang={lang} t={t} />
        <div className="mx-acts">
          <span className="mx-lang"><LangMenu lang={lang} /></span>
          <Out href={appHref('header')} className="btn-primary mx-btn mx-lab mx-only-lg" label={t.use('getApp.title')}>
            {Icons.app()}<span>{t.use('getApp.button')}</span>
          </Out>
          <Out href={appHref('header_mobile')} className="btn-primary mx-btn mx-lab mx-below-lg" label={t.use('getApp.title')}>
            {Icons.app()}<span className="mx-from-sm">{t.use('getApp.button')}</span>
          </Out>
        </div>
      </div>
    </header>
  );
}

// The Night switch, beside the footer's socials.
export function FooterExtra({ lang }) {
  return <ThemeToggle lang={lang} />;
}

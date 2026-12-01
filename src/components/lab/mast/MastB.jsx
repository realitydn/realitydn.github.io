import React from 'react';
import LangMenu from '../../LangMenu';
import ThemeToggle from '../../ThemeToggle';
import { Icons } from '../../Icons';
import { Brand, Out, SOCIALS, appHref } from './shared';

// B · CHANNELS — the community by name, from the first second. WhatsApp,
// Instagram and Facebook are named, not just drawn: on a desktop as three
// labelled plates in the bar, on a phone as a ruled row of three under it
// (the card strip's vocabulary, turned outward). The names are brand names,
// so they read the same in all six languages. No menu: the cards are on the
// table and in the strip.
//
// The one-row desktop bar starts at 1280px (xl): at 1024 the named plates
// and the webapp label do not fit beside the wordmark in Russian or
// Ukrainian, so tablets and small laptops keep the two rows.
//
// Counting: webapp:header (xl up) / webapp:header_mobile (below xl). The socials count as
// whatsapp / instagram / facebook (lib/track.js has no place for them).
export default function MastB({ lang, t }) {
  return (
    <header className="mx mx-b">
      <div className="mx-in">
        <Brand lang={lang} t={t} />
        <nav className="mx-b-plates mx-only-xl" aria-label={t.use('footer.stayInTouch')}>
          {SOCIALS.map((s) => (
            <Out key={s.key} href={s.href} className="btn-secondary mx-btn mx-lab" label={t.use(s.a11y)}>
              {s.icon()}<span>{s.name}</span>
            </Out>
          ))}
        </nav>
        <div className="mx-acts">
          <Out href={appHref('header')} className="btn-primary mx-btn mx-lab mx-only-xl" label={t.use('getApp.title')}>
            {Icons.app()}<span>{t.use('getApp.button')}</span>
          </Out>
          <span className="mx-lang"><LangMenu lang={lang} /></span>
          <ThemeToggle lang={lang} />
          <Out href={appHref('header_mobile')} className="btn-primary mx-btn mx-below-xl" label={t.use('getApp.title')}>
            {Icons.app()}
          </Out>
        </div>
      </div>
      <nav className="mx-b-row mx-below-xl" aria-label={t.use('footer.stayInTouch')}>
        {SOCIALS.map((s) => (
          <Out key={s.key} href={s.href} className="mx-b-cell" label={t.use(s.a11y)}>
            {s.icon()}<span>{s.name}</span>
          </Out>
        ))}
      </nav>
    </header>
  );
}

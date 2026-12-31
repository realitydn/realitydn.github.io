import React from 'react';
import BandField from './BandField';
import { Icons } from './Icons';
import Reveal from './Reveal';
import { URLS, STR } from '../data/translations';
import { webappUrl } from '../lib/webapp-url';

/**
 * DarkCTA — the page's ONE red ACT band (canon 22.08.26: red commands, once
 * per page). The band tokens in index.css do the colour work: everything on
 * the flat red field is CREAM (Donald, 5.10.26 — cream on red, settled by
 * APCA: Lc 71 vs ink 36), so btn-primary is a cream plate with an ink label
 * and btn-secondary a cream outline. While the field is LIVE (stock + yellow
 * blocks under the type) the band takes the old on-red contract back:
 * everything ink, the cream button, ink outlines. The band supplies the top
 * rule.
 *
 * NIGHT v2: the band is the ink page (majors are strips, not full fills), and
 * the red moves into the app button — the band's command as a red ACTION with
 * a cream label.
 */
export default function DarkCTA({ lang }) {
  return (
    // Band separation belongs to the NEXT band's top rule (the .band stack
    // idiom) — no own bottom border, or the seam doubles to 6px.
    <section className="section band b-act py-16">
      {/* Red leads here, so the one act band still reads red. While the
          field is live the type drops back to ink (see index.css): cream
          type would be a hole over a mosaic that also prints yellow and
          stock. */}
      <BandField lead="red" />
      <Reveal stagger className="max-w-7xl mx-auto px-4 grid md:grid-cols-12 gap-6 items-center">
        <div className="md:col-span-7">
          <h2 className="font-display-bold reg-far text-3xl md:text-5xl">
            {STR[lang].darkTitle}
          </h2>
          <p className="mt-3 font-body text-lg" style={{ color: 'var(--fg-dim)' }}>
            {STR[lang].hours}
          </p>
        </div>
        <div className="md:col-span-5 flex flex-wrap gap-3 md:justify-end">
          <a
            href={webappUrl(`${URLS.APP}/?utm_source=website&utm_medium=after_dark`, lang)}
            target="_blank"
            rel="noreferrer"
            className="btn-primary act-night px-5 py-3 text-sm flex items-center gap-2"
          >
            {Icons.app()} {STR[lang].getApp.button}
          </a>
          <a
            href={URLS.WA}
            target="_blank"
            rel="noreferrer"
            className="btn-secondary px-5 py-3 text-sm flex items-center gap-2"
          >
            {Icons.whatsapp()} WhatsApp
          </a>
          <a
            href={URLS.IG}
            target="_blank"
            rel="noreferrer"
            className="btn-secondary px-5 py-3 text-sm flex items-center gap-2"
          >
            {Icons.instagram()} Instagram
          </a>
        </div>
      </Reveal>
    </section>
  );
}

import React from 'react';
import BandField from './BandField';
import { Icons } from './Icons';
import Reveal from './Reveal';
import { URLS, STR } from '../data/translations';
import { webappUrl } from '../lib/webapp-url';

// The place page on Google Maps — the same cid as the LocalBusiness JSON-LD's
// hasMap (index.html), so Directions opens the listing (reviews, hours, the
// route button) rather than a bare coordinate.
const MAPS_PLACE = 'https://maps.google.com/?cid=9022999249739857995';
// From the same JSON-LD (never invent a phone number — there isn't one).
const EMAIL = 'reality.dn@gmail.com';

// `embedded` (the deck home page, 23.11.26): the facts ticket and the map sit
// inside the opened "Find us" card, which supplies the frame, the heading and
// the #visit anchor — so the blue band and its field are left out.
export default function VisitSection({ lang, t, embedded = false }) {
  const S = STR[lang];
  const Wrap = embedded ? 'div' : 'section';
  return (
    // The visit band — wayfinding is blue's whole job (hero, visit,
    // subscribe are the blue bands). Same contract as the hero: .b-wayfind
    // resolves every nested component to cream-on-blue (the APCA fill rule,
    // 5.10.26), and the buttons fall out of the band tokens (primary = cream
    // fill, secondary = cream outline) with no local patches. The facts sit on
    // a ticket, which brings its own ink-on-cream.
    <Wrap id={embedded ? undefined : 'visit'} className={embedded ? 'visit-embed' : 'band b-wayfind section'}>
      {!embedded && <BandField lead="blue" />}
      <div className={embedded ? undefined : 'max-w-7xl mx-auto px-4 py-16'}>
        <Reveal stagger className="grid grid-cols-12 gap-6 items-start">
          {/* Night v2 (both themes since round 2): the facts + buttons are a
              cream ticket (reading), the map a ticket frame. At night the band
              is the ink page and both cast the blue (wayfinding) print; by Day
              they sit on the blue field, so the print falls to the neutral
              ink one (blue on blue would vanish). */}
          <div className="visit-card tkt col-span-12 md:col-span-5">
            {!embedded && (
              <h2 className="h-section text-3xl md:text-4xl text-ink">
                {t.use('findUs')}
              </h2>
            )}
            {/* The address IS the way there — it opens the Maps listing. */}
            <p className="mt-4 font-body text-ink">
              <a
                href={MAPS_PLACE}
                target="_blank"
                rel="noreferrer"
                className="inline-flex items-center gap-2 underline underline-offset-4"
                aria-label={t.use('visit.openInMaps')}
              >
                {Icons.pin()} 86 Mai Thúc Lân, Đà Nẵng
              </a>
            </p>
            <p className="font-body text-ink">
              {S.hours}
            </p>
            <p className="font-body text-ink">
              <a href={`mailto:${EMAIL}`} className="underline underline-offset-4">
                {EMAIL}
              </a>
            </p>
            <div className="mt-6 flex flex-wrap gap-3">
              {/* Directions leads: on a wayfinding band the way there is the
                  job. The app follows as the quieter outline. */}
              <a
                className="btn-primary px-5 py-3 text-sm flex items-center gap-2"
                href={MAPS_PLACE}
                target="_blank"
                rel="noreferrer"
              >
                {Icons.pin()} {t.use('visit.directions')}
              </a>
              <a
                className="btn-secondary px-5 py-3 text-sm flex items-center gap-2"
                href={webappUrl(`${URLS.APP}/?utm_source=website&utm_medium=find_us`, lang)}
                target="_blank"
                rel="noreferrer"
                aria-label={S.getApp.title}
              >
                {Icons.app()} {S.getApp.button}
              </a>
              <a
                className="btn-secondary px-5 py-3 text-sm flex items-center gap-2"
                href={URLS.WA}
                target="_blank"
                rel="noreferrer"
                aria-label={t.use('a11y.whatsapp')}
              >
                {Icons.whatsapp()} WhatsApp
              </a>
              <a
                className="btn-secondary px-5 py-3 text-sm flex items-center gap-2"
                href={URLS.IG}
                target="_blank"
                rel="noreferrer"
                aria-label={t.use('a11y.instagram')}
              >
                {Icons.instagram()} Instagram
              </a>
              <a
                className="btn-secondary px-5 py-3 text-sm flex items-center gap-2"
                href={URLS.FB}
                target="_blank"
                rel="noreferrer"
                aria-label={t.use('a11y.facebook')}
              >
                {Icons.facebook()} Facebook
              </a>
            </div>
          </div>
          <div className="col-span-12 md:col-span-7">
            {/* The map is MEDIA on the band: 2px ink frame + the hard
                down-shadow, sitting on the blue. */}
            <div
              className="visit-map overflow-hidden"
              style={{ border: '2px solid var(--fg)', boxShadow: 'var(--sh-heavy)' }}
            >
              <iframe
                title={t.use('a11y.mapTitle')}
                src={URLS.MAP}
                className="w-full h-[420px]"
                style={{ border: 0 }}
                loading="lazy"
                referrerPolicy="no-referrer-when-downgrade"
              />
            </div>
          </div>
        </Reveal>
      </div>
    </Wrap>
  );
}

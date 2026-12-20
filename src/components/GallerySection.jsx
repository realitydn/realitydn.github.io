import React, { useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import CardsCarousel from './CardsCarousel';
import Reveal from './Reveal';
import useDialog from '../hooks/useDialog';
import { GALLERY } from '../data/events';
import { cutsOf } from '../data/photo-cuts';
import { useWarm, warmProps } from '../lib/warm';

// How many slides show at rest: one and a bit on a phone, two and a bit on a
// tablet, three and a bit on a desktop (CardsCarousel's slide widths). These
// are fetched together, first.
const AT_REST = 4;
// How wide a slide is drawn (measured 1.12.26 in the opened Inside card):
// 207–267 px on a phone (about 68% of the screen), 280 at 768, 398 at 1024,
// 332 at 1280, 358 from 1440 (the card stops growing).
const SIZES = '(min-width: 1280px) 360px, (min-width: 1024px) 400px, (min-width: 768px) 290px, 70vw';

// `embedded` (the deck home page, 23.11.26): the carousel sits inside the
// opened "Inside" card, which supplies the frame, the heading and the
// #gallery anchor. The lightbox is unchanged.
// `card`: the number of the card it is in (its place in lib/warm.js's queue).
export default function GallerySection({ t, embedded = false, card = 5 }) {
  const Wrap = embedded ? 'div' : 'section';
  // One piece of state: the open photo ({ src, alt }) or null.
  const [photo, setPhoto] = useState(null);
  const plateRef = useRef(null);
  const closeRef = useRef(null);
  const fallbackAlt = t.use('a11y.galleryImage');
  // Each photo's alt in this page's language (locales photoAlt.<key>).
  const altOf = (img) => (img.key ? t.use(`photoAlt.${img.key}`) : img.alt) || fallbackAlt;

  // THE CAROUSEL'S PHOTOS (1.12.26): light cuts (data/photo-cuts.js), fetched
  // when its turn comes (lib/warm.js), in the carousel's order: the slides
  // showing at rest first (AT_REST at once), then one more each time one
  // arrives. The next card's turn comes once the slides at rest are in. The
  // lightbox keeps the original.
  const [warm, cardArrived] = useWarm(card, AT_REST);
  const [ready, setReady] = useState(AT_REST);
  const arrived = () => { setReady((n) => n + 1); cardArrived(); };

  // The shared modal contract (focus trap, Escape, focus back to the tapped
  // photo, counted scroll lock, back gesture closes) — see useDialog.
  const requestClose = useDialog({
    open: !!photo,
    onClose: () => setPhoto(null),
    containerRef: plateRef,
    initialFocusRef: closeRef,
    historyKey: photo ? `photo:${photo.src}` : null,
  });

  const renderGalleryCard = (img) => {
    const i = GALLERY.indexOf(img);
    const cut = cutsOf(img.src) || { src: img.src };
    // its turn has come: warm, and within the first `ready`
    const state = warm && i < ready;
    return (
      <button
        type="button"
        className="card gal-card cursor-pointer overflow-hidden block w-full text-left p-0"
        onClick={() => setPhoto({ src: img.src, alt: altOf(img) })}
        aria-label={`${t.use('a11y.openImage')}: ${altOf(img)}`}
      >
        <div className="aspect-[4/5] relative bg-cream">
          <img
            {...warmProps(state, { ...cut, sizes: SIZES })}
            alt={altOf(img)}
            className="w-full h-full object-cover"
            decoding="async"
            width="400"
            height="500"
            onLoad={state ? arrived : undefined}
            onError={state ? arrived : undefined}
          />
        </div>
      </button>
    );
  };

  return (
    <>
      {/* A paper band in the canon stack (ink pass 22.08.26): the band is
          full-bleed with its 3px ink top rule; the max-w wrapper moved inside
          so the content stays constrained. The grid itself is untouched. */}
      <Wrap id={embedded ? undefined : 'gallery'} className={embedded ? 'gallery-embed' : 'band b-paper section'}>
        <div className={embedded ? undefined : 'max-w-7xl mx-auto px-4 pt-12 pb-6'}>
          {!embedded && (
            <Reveal className="mb-2">
              <h2 className="h-section text-3xl md:text-5xl text-ink">
                {t.use('galleryTitle')}
              </h2>
            </Reveal>
          )}
          <CardsCarousel
            items={GALLERY}
            renderCard={renderGalleryCard}
            t={t}
          />
        </div>
      </Wrap>

      {/* Lightbox — .lbx ink plate on the darker scrim (canon 22.08.26). The
          photo is the subject: frame + caption row only, nothing decorative.
          Scrim and plate are siblings, so no stopPropagation is needed.
          Portalled to <body> so no section's stacking context (.section is
          z-index: 1) can paint over it. */}
      {photo && typeof document !== 'undefined' && createPortal(
        <>
          <div className="scrim lit" onClick={requestClose} aria-hidden="true" />
          <div
            ref={plateRef}
            className="plate lbx"
            role="dialog"
            aria-modal="true"
            aria-label={photo.alt}
            tabIndex={-1}
          >
            <div className="lbx-frame">
              <img
                src={photo.src}
                alt={photo.alt}
                className="w-full h-full object-contain"
              />
            </div>
            <div className="lbx-cap">
              <span className="min-w-0 truncate" aria-hidden="true">{photo.alt}</span>
              <button
                ref={closeRef}
                type="button"
                className="shrink-0 min-w-[44px] min-h-[44px] flex items-center justify-center"
                onClick={requestClose}
                aria-label={t.use('a11y.closeImage')}
              >
                <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" aria-hidden="true">
                  <path d="M6 6l12 12M6 18L18 6"/>
                </svg>
              </button>
            </div>
          </div>
        </>,
        document.body
      )}
    </>
  );
}

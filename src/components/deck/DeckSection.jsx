import React from 'react';

// DeckSection — the frame of one OPENED card: the same number, colour and
// title as its face on the table, one live figure, then the body on a cream
// ticket. Each section (./sections/*.jsx) wraps its content in one of these.
//
//   live      the one figure in the header ("MON 23.11 · 20:40 · 2 rooms on")
//   children  the body
//
// How one card gives way to the next as the page scrolls is the seam's job
// (./seam/), added from outside: this markup is always the end state.
// While the seam holds the banner under the top bar it shows only its thin
// line (.dk-oh-thin: the number and the title, one line), so the pinned
// chrome is short on a phone (16.12.26); it opens out again when the banner
// comes off. The thin line is a copy, hidden from screen readers. The
// body is a Day scope in both themes — a ticket is cream at night too — so
// everything nested resolves ink-on-cream without patches.
export default function DeckSection({ card, no, t, live, children }) {
  const headingId = `dk-h-${card.key}`;
  const title = t.use(`deck.cards.${card.key}.title`);
  return (
    <section id={card.id} className={`dk-sec k-${card.color}`} aria-labelledby={headingId}>
      {/* Old links that must keep landing here (deck.js `aliases`). */}
      {(card.aliases || []).map((a) => (
        <span key={a} id={a} className="dk-anchor" aria-hidden="true" />
      ))}
      <article className="dk-open">
        <header className="dk-oh">
          <span className="dk-oh-no" aria-hidden="true" data-nosnippet="">{no}</span>
          <h2 id={headingId}>{title}</h2>
          {live ? <p className="dk-oh-live"><span data-nosnippet="">{live}</span></p> : null}
          <span className="dk-oh-thin" aria-hidden="true" data-nosnippet="">
            <b>{no}</b>
            <span>{title}</span>
          </span>
        </header>
        <div className="dk-ob">{children}</div>
      </article>
    </section>
  );
}

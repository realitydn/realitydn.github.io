import React from 'react';
import DeckCard from '../DeckCard';
import { useBeat } from '../ambient';
import { ROOM_RATES } from '../../../data/room-rates';

// The cheapest hourly rate on the rate card, in ₫ (data/room-rates.js holds
// thousands). Shared with the opened card's header.
export function lowestRoomRate() {
  const all = ROOM_RATES.flatMap((r) => Object.values(r.rates)).filter((v) => typeof v === 'number');
  return Math.min(...all) * 1000;
}

// 06 · Host an event — what it costs to host a public community event (0₫),
// and where private room rental starts: the lowest figure on the rate card.
// Under the figure, its word ("for public events": deck.host.short), because
// a bare "0₫" says nothing. Where private rooms start is in the opened card
// (16.12.26: one fact a face).
//
// THE MOTION ("Highlighter"): a yellow plate is pulled across behind 0₫,
// holds for about 2 s, and is pulled off. How often is not set here: this
// face keeps the pace FACES.host names in src/lib/beat.js (every 8 s).

export default function HostFace({ card, no, t }) {
  const S = (k) => t.use(`deck.host.${k}`);
  const { beat, ref } = useBeat({ face: 'host', order: Number(no) });
  return (
    <DeckCard card={card} no={no} t={t}>
      <span ref={ref} className="dk-num">
        <span key={beat} className={`dk-hl${beat ? ' dk-hl-go' : ''}`}>0₫</span>
      </span>
      <span className="dk-fact">{S('short')}</span>
    </DeckCard>
  );
}

import React from 'react';
import DeckCard from '../DeckCard';
import { useBeat } from '../ambient';
import useFundraisers from '../../../hooks/useFundraisers';
import { vndShort } from '../../../data/deck/fundraisers';

// 07 · Charitable giving — the total raised here, and its word ("raised"),
// on every card. (16.12.26: the latest fundraiser's name went: it was cut to
// "Last: Charaoke for the Đà Nẵng Oncology…". The opened card lists them.)
// From the app's fundraisers feed (read at build, and again in the browser);
// with no rows from it, the stand-in list (data/deck/fundraisers.js), which
// carries the owner's exact figures. The total is in whole millions, rounded
// down; the opened card prints it in full.
//
// THE MOTION ("Echo"): two colour plates shoot out from behind the total,
// hold as a misregistered print, and snap back. How often is not set here:
// this face keeps the pace FACES.giving names in src/lib/beat.js (every 8 s).

export default function GivingFace({ card, no, t }) {
  const { totalVnd } = useFundraisers();
  const S = (k) => t.use(`deck.giving.${k}`);
  const { beat, ref } = useBeat({ face: 'giving', order: Number(no) });
  const total = vndShort(totalVnd);
  return (
    <DeckCard card={card} no={no} t={t}>
      {/* data-t: the two plates are copies of the figure, drawn by CSS */}
      <span ref={ref} key={beat} className={`dk-num dk-echo${beat ? ' dk-echo-go' : ''}`} data-t={total}>
        {total}
      </span>
      {/* the figure's word ("raised") */}
      <span className="dk-fact">{S('short')}</span>
    </DeckCard>
  );
}

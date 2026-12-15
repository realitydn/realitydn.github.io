import React from 'react';
import DeckCard from '../DeckCard';
import { Icons } from '../../Icons';

// 08 · Get connected — the ways in. On the wide card four icon tiles, two by
// two, under the card's title (16.12.26: four named chips were cut to
// "WEBA…", "FACEB…"); on the phone card, where the head has no title, a list
// of the four names (four bare icons said nothing there).
// The links themselves are in the opened card
// (./sections/ConnectSection.jsx), which is where to add one.
export const WAYS_IN = [
  { key: 'app', icon: 'app' },
  { key: 'instagram', icon: 'instagram', label: 'Instagram' },
  { key: 'facebook', icon: 'facebook', label: 'Facebook' },
  { key: 'whatsapp', icon: 'whatsapp', label: 'WhatsApp' },
];

export default function ConnectFace({ card, no, t }) {
  return (
    <DeckCard card={card} no={no} t={t}>
      <span className="dk-chips">
        {WAYS_IN.map((w) => (
          <span key={w.key} className={`dk-way-${w.key}`}>
            {Icons[w.icon]()}
            <span>{w.label || t.use('deck.connect.app')}</span>
          </span>
        ))}
      </span>
    </DeckCard>
  );
}

import React from 'react';
import DeckSection from '../DeckSection';
import { fill } from '../parts';
import HostCard from './HostCard';
import { lowestRoomRate } from '../faces/HostFace';
import { vnd } from '../../../data/deck/fundraisers';

// 06 · Host an event, opened — the three kinds of thing you can hold here
// (a public community event, a private or paid one, an art show) as a choice,
// that kind's rules and rates, one red action, and the proposal form, which
// says which kind it is for. All of it is ./HostCard.jsx.
//
// #proposal lands on the choice with the form open under it — it is the link
// the webapp's "hold an event" button uses, so it must keep working.
export default function HostSection({ card, no, t, lang }) {
  return (
    <DeckSection
      card={card}
      no={no}
      t={t}
      live={fill(t.use('deck.host.live'), { price: vnd(lowestRoomRate()) })}
    >
      <HostCard t={t} lang={lang} />
    </DeckSection>
  );
}

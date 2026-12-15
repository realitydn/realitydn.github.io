import { useMemo } from 'react';
import useFeed from '../../hooks/useFeed';
import useNow from '../../hooks/useNow';
import { buildingNow } from '../../data/deck/building';
import { ictClock, openNow } from '../../data/deck/open-hours';
import { isDealEvent } from '../../data/event-category';
import { fmtTime, dateKey } from '../../data/feed-helpers';
import { fmtDayDate } from '../../data/cal-feed';
import { isStill, fill } from './parts';

// useBuilding — what the building is doing right now, for the card face and
// the opened card: the shared events feed (no extra fetch) read against the
// minute clock. `live` is false in the static HTML (parts.jsx isStill): the
// capture shows the building dark and states the hours, never a baked "now".
export default function useBuilding() {
  const { events, loading, error } = useFeed();
  const now = useNow();
  const live = !isStill();
  const state = useMemo(
    () => buildingNow(live ? events : [], { now, isDeal: isDealEvent }),
    [events, now, live]
  );
  return { state, events, loading, error, now, live, clock: ictClock(now), hours: openNow(now) };
}

// buildingSay — the words for card 01, the face and the opened card alike.
// THE CARD NEVER LOOKS EMPTY (Donald, 16.12.26: "ensure the What's On card
// never looks empty and sad"). The bar and café count as "on" while we're
// open, so there is always a first line:
//   rooms in use      "2 rooms on"
//   open, none in use "Bar + café open · till 02:00"
//   closed            "Closed right now · opens 11:00"
// then the next event with its time (its day too when it is not today), and
// when the feed has nothing to say (empty, failed, still loading) a standing
// fact about the place instead, never a "nothing" line on its own.
//   { status, lit, next, always, short, short2 }
// `lit` says whether the pulse is on. `short` is the phone card's line;
// `short2` its second, only while we're closed and something starts today.
export function buildingSay({ state, hours, now, lang, t, name }) {
  const S = (k) => t.use(`deck.building.${k}`);
  const A = (k) => t.use(`deck.added.${k}`);
  const n = state.onCount;
  const status = n > 0
    ? (n === 1 ? S('roomOn') : fill(S('roomsOn'), { n }))
    : hours.open
      ? fill(A('barOpen'), { time: hours.until })
      : `${t.use('deck.status.closed')} · ${fill(t.use('deck.status.opens'), { time: hours.until })}`;

  const ev = state.next;
  const today = dateKey(new Date(now).toISOString());
  const key = ev ? dateKey(ev.startsAt) : '';
  const time = ev ? fmtTime(ev.startsAt) : '';
  const next = !ev ? ''
    : key === today ? fill(S('nextAt'), { title: name(ev), time })
      : fill(A('nextDay'), { title: name(ev), day: fmtDayDate(ev.startsAt, lang), time });

  const short = n > 0 ? fill(S('onShort'), { n })
    : !hours.open ? fill(A('closedShort'), { time: hours.until })
      : ev && key === today ? fill(S('nextShort'), { time })
        : fill(A('openShort'), { time: hours.until });

  const short2 = !hours.open && n === 0 && ev && key === today ? fill(S('nextShort'), { time }) : '';

  return { status, lit: n > 0 || hours.open, next, always: A('always'), short, short2 };
}

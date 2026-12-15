import React from 'react';
import DeckCard from '../DeckCard';
import useBuilding from '../useBuilding';
import { fill, Pulse } from '../parts';
import { FLOORS } from '../../../data/deck/building';
import { fmtTime, pickTitle, dateKey } from '../../../data/feed-helpers';
import { fmtDM } from '../../../data/cal-feed';

// 01 · What's happening — THE LEAD CARD (deck.js `lead`): from 761px it is
// the large one on the table, two cells by two. A small cutaway of the
// building: a room with an event in it right now is lit red and named; every
// other room is just its code (16.12.26: the free rooms' "what is in it"
// lines are in the opened card only, so the lit room leads). Under it, how
// many rooms are on, and what starts next. From the events feed, re-read
// every minute.
// The phone card is the same building as blocks, with one short line under
// it, because blocks alone are empty outlines when nothing is on (Donald,
// 25.11.26): how many rooms are on, or when the next event starts.
export default function BuildingFace({ card, no, t, lang }) {
  const { state, loading, live, now, hours } = useBuilding();
  const S = (k) => t.use(`deck.building.${k}`);
  const name = (ev) => pickTitle(ev, lang) || t.use('cal.fallbackTitle');

  const n = state.onCount;
  const status = n === 0 ? S('nothingOn') : n === 1 ? S('roomOn') : fill(S('roomsOn'), { n });
  const next = state.next
    ? fill(S('nextAt'), { title: name(state.next), time: fmtTime(state.next.startsAt) })
    : '';

  // The phone card's line. The next event's time when it is today or
  // tomorrow (Đà Nẵng days), its date when it is further off.
  const soon = state.next && [now, now + 86400000]
    .some((ms) => dateKey(new Date(ms).toISOString()) === dateKey(state.next.startsAt));
  const short = !live || loading ? ''
    : n > 0 ? fill(S('onShort'), { n })
      : state.next ? fill(S('nextShort'), { time: soon ? fmtTime(state.next.startsAt) : fmtDM(state.next.startsAt) })
        : '';

  return (
    <DeckCard card={card} no={no} t={t}>
      {/* A picture of the building: the lines below say the same thing. */}
      <span className="dk-mb" aria-hidden="true">
        {FLOORS.map((floor) => (
          <span
            key={floor.n}
            className="dk-mb-row"
            style={{ gridTemplateColumns: floor.cells.map((c) => `${c.w}fr`).join(' ') }}
          >
            {floor.cells.map((cell, i) => {
              if (cell.sky) return <i key={i} className="sky" />;
              if (cell.bar) {
                return (
                  <i key={i} className={state.deal ? 'deal' : live && hours.open ? 'open' : ''}>
                    {S('bar')}
                  </i>
                );
              }
              const on = state.rooms[cell.room].now;
              return (
                <i key={i} className={on ? 'on' : ''}>
                  {cell.room}
                  {on ? <span className="dk-x dk-mb-ev">{name(on)}</span> : null}
                </i>
              );
            })}
          </span>
        ))}
      </span>
      {short ? (
        <span className="dk-fact dk-only-compact">
          {n > 0 ? <Pulse /> : null}
          {short}
        </span>
      ) : null}
      {/* The wide card: how many rooms are on, then what is next, each on its
          own line and whole (they wrap; they are never cut short). The phone
          card has the short line above instead. */}
      <span className="dk-fact dk-x dk-mb-say">
        {live ? (
          <>
            <span className="dk-block">
              <Pulse off={n === 0} />
              {status}
            </span>
            {next ? <span className="dk-block">{next}</span> : null}
          </>
        ) : (
          t.use('hours')
        )}
      </span>
    </DeckCard>
  );
}

import React from 'react';
import DeckCard from '../DeckCard';
import useBuilding, { buildingSay } from '../useBuilding';
import KeepDates from '../../KeepDates';
import { Pulse, fill } from '../parts';
import { FLOORS, roomHas } from '../../../data/deck/building';
import { pickTitle, pickPoster } from '../../../data/feed-helpers';

// 01 · What's happening — THE LEAD CARD (deck.js `lead`): from 761px it is
// the large one on the table, two cells by two. A small cutaway of the
// building: a room with an event in it right now is lit red and named, and
// the bar is lit blue while we're open. Under it, what is on, and what starts
// next (with its poster when the feed has one). From the events feed, re-read
// every minute.
//
// IT NEVER LOOKS EMPTY (Donald, 16.12.26). It is the first thing a visitor
// sees, so: the bar counts as "on" while we're open, a free room says what is
// in it while no room has an event (the pool table, the board games), and
// when the feed has nothing (empty, failed) a standing fact stands in for the
// next event. The words are useBuilding.js buildingSay, shared with the
// opened card.
// The phone card is the same building as blocks, with one short line under
// it, because blocks alone are empty outlines when nothing is on (Donald,
// 25.11.26).
export default function BuildingFace({ card, no, t, lang }) {
  const { state, loading, live, now, hours } = useBuilding();
  const S = (k) => t.use(`deck.building.${k}`);
  const name = (ev) => pickTitle(ev, lang) || t.use('cal.fallbackTitle');
  const n = state.onCount;
  const say = buildingSay({ state, hours, now, lang, t, name });
  const ready = live && !loading;
  const poster = ready && state.next ? pickPoster(state.next.posters) : '';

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
                // closed, the bar says when it opens: never an empty outline
                return (
                  <i key={i} className={state.deal ? 'deal' : live && hours.open ? 'open' : ''}>
                    {S('bar')}
                    {live && !hours.open ? (
                      <span className="dk-x dk-mb-has">{fill(t.use('deck.status.opens'), { time: hours.until })}</span>
                    ) : null}
                  </i>
                );
              }
              const on = state.rooms[cell.room].now;
              // what is in a free room, while no room has an event in it
              const has = !on && n === 0 ? roomHas(cell.room, lang) : '';
              return (
                <i key={i} className={on ? 'on' : ''}>
                  {cell.room}
                  {on ? <span className="dk-x dk-mb-ev">{name(on)}</span> : null}
                  {has ? <span className="dk-x dk-mb-has">{has}</span> : null}
                </i>
              );
            })}
          </span>
        ))}
      </span>
      {live ? (
        <span className="dk-fact dk-only-compact">
          {say.lit ? <Pulse /> : null}
          {say.short}
          {say.short2 ? <span className="dk-block">{say.short2}</span> : null}
        </span>
      ) : null}
      {/* The wide card: what is on, then what is next, each on its own line
          and whole (they wrap; they are never cut short), the next event's
          poster beside them. The phone card has the short line above. */}
      <span className="dk-x dk-mb-foot">
        <span className="dk-fact dk-mb-say">
          {live ? (
            <>
              <span className="dk-block">
                <Pulse off={!say.lit} />
                {say.status}
              </span>
              {ready ? <span className="dk-block"><KeepDates lang={lang}>{say.next || say.always}</KeepDates></span> : null}
            </>
          ) : (
            <>
              <span className="dk-block">{t.use('hours')}</span>
              <span className="dk-block">{say.always}</span>
            </>
          )}
        </span>
        {poster ? <img className="dk-mb-poster" src={poster} alt="" loading="lazy" decoding="async" /> : null}
      </span>
    </DeckCard>
  );
}

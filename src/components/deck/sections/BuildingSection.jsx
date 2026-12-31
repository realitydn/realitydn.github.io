import React, { useMemo, useState } from 'react';
import DeckSection from '../DeckSection';
import useBuilding, { buildingSay } from '../useBuilding';
import NowPlaying, { useNowPlaying } from '../NowPlaying';
import { fill, Pulse, isPlainClick } from '../parts';
import { Icons } from '../../Icons';
import EventOverlay from '../../EventOverlay';
import KeepDates from '../../KeepDates';
import { FLOORS, roomsOf, roomHas } from '../../../data/deck/building';
import { fmtTime, pickTitle, pickLocName, pickPoster, dateKey } from '../../../data/feed-helpers';
import { fmtDayDate, fmtDM, cfStr } from '../../../data/cal-feed';
import { categoryOf, isDealEvent } from '../../../data/event-category';
import { URLS } from '../../../data/translations';
import { useWarm, warmProps } from '../../../lib/warm';
import { eventPageUrl, webappUrl } from '../../../lib/webapp-url';

// 01 · What's happening, opened (reworked 25.11.26).
//
//   THE BUILDING     the rooms in use lit, and one line saying the same thing.
//                    A free room says what is in it (the pool table, the
//                    board games): the lines are in data/deck/building.js
//   NOW PLAYING      the song playing in the bar: title and artists, on the
//                    page only while the app's now-playing feed says a song
//                    is playing (../NowPlaying.jsx). In the bar's cell of the
//                    building on a tablet or desktop; a strip under the
//                    building on a phone
//   COMING UP        the next few events, large: when, the name, the room, the
//                    poster. Three on a phone, four or five on a larger screen
//                    (deck.css block 11 hides the rest)
//   THE WEBAPP       what it is, and the door to it. The full calendar is
//                    there, not here: this card highlights, it does not list.
//
// There is no fold on this card. (Until 25.11.26 an "All events" fold held
// today's and tomorrow's events and the old calendar; Donald: "too meaty a
// section. This should be an intro to our webapp, with a few of the things
// coming up highlighted.")
//
// Everything is the events feed. A room is ON while an event is running in it
// (data/deck/building.js); the bar is on while we're open; a drinks deal
// belongs to the bar. Tapping a lit room or an event opens that event in the
// overlay; the overlay's button goes on to the event's page in the webapp.
// Nothing links INTO the overlay from outside (it has no address of its own).

// The most events ever shown here. How many of them a given screen shows is
// CSS: .dk-pick:nth-child in deck.css.
const PICKS = 5;

// "REALITY, 2nd Floor Event Space" → "2nd Floor Event Space": on REALITY's own
// page the venue name in front of every room is noise. An event the feed
// gives no room (a drinks deal: its location is the venue itself) prints none.
const roomName = (ev, lang) =>
  (roomsOf(ev).length ? pickLocName(ev.location, lang).replace(/^REALITY,\s*/i, '') : '');

export default function BuildingSection({ card, no, t, lang }) {
  const { state, events, loading, now, live, clock, hours } = useBuilding();
  const [overlayEvent, setOverlayEvent] = useState(null);
  const song = useNowPlaying();
  const S = (k) => t.use(`deck.building.${k}`);
  const C = (k) => t.use(`cal.${k}`);
  const CF = cfStr(lang);
  const appUrl = (medium) => webappUrl(`${URLS.APP}/?utm_source=website&utm_medium=${medium}`, lang);
  const eventHref = (ev) => eventPageUrl(ev, lang);
  const name = (ev) => pickTitle(ev, lang) || C('fallbackTitle');
  const span = (ev) => `${fmtTime(ev.startsAt)}${ev.endsAt ? ` – ${fmtTime(ev.endsAt)}` : ''}`;

  const open = (e, ev) => {
    if (!isPlainClick(e)) return;
    e.preventDefault();
    setOverlayEvent(ev);
  };

  // The next few events of any day, what is running now first. Days are
  // Đà Nẵng days. A drinks deal is not one (it has the bar, and its own
  // ticket on the menu).
  const { picks, todayKey, tomorrowKey } = useMemo(() => {
    const running = new Set(state.nowEvents.map((ev) => ev.id));
    return {
      picks: (events || [])
        .filter((ev) => ev && ev.startsAt)
        .slice()
        .sort((a, b) => Date.parse(a.startsAt) - Date.parse(b.startsAt))
        .filter((ev) => !isDealEvent(ev) && (running.has(ev.id) || Date.parse(ev.startsAt) >= now))
        .slice(0, PICKS),
      todayKey: dateKey(new Date(now).toISOString()),
      tomorrowKey: dateKey(new Date(now + 86400000).toISOString()),
    };
  }, [events, state.nowEvents, now]);
  // the posters: fetched when this card's turn comes (lib/warm.js)
  const [warm, arrived] = useWarm(Number(no), picks.filter((ev) => pickPoster(ev.posters)).length);

  // the same words as the card's face (useBuilding.js buildingSay): never
  // "nothing on" alone; the bar is on while we're open
  const say = buildingSay({ state, hours, now, lang, t, name });
  const dayLabel = fmtDayDate(new Date(now).toISOString(), lang);

  // One of the next few events, large: when, the name, the room, the poster.
  // An event that is running says "On now" and its hours, never its date: at
  // 01:40 a night that started yesterday is not "TUE 15.12" (16.12.26).
  const pick = (ev) => {
    const on = state.nowEvents.some((x) => x.id === ev.id);
    const key = dateKey(ev.startsAt);
    const hour = parseInt(fmtTime(ev.startsAt).slice(0, 2), 10);
    const day = on ? t.use('deck.added.onNow')
      : key === todayKey ? (hour >= 17 ? C('tonight') : C('today'))
        : key === tomorrowKey ? C('tomorrow')
          : fmtDayDate(ev.startsAt, lang);
    const img = pickPoster(ev.posters);
    const title = name(ev);
    return (
      <a
        key={ev.id}
        href={eventHref(ev)}
        className="tkt dk-pick"
        data-cat={categoryOf(ev)}
        onClick={(e) => open(e, ev)}
      >
        <span className="dk-pick-b">
          <span className="dk-pick-w">
            {on ? <Pulse /> : null}
            <KeepDates lang={lang}>{day}</KeepDates> · {on ? span(ev) : fmtTime(ev.startsAt)}
          </span>
          <span className="dk-pick-n">{title}</span>
          <span className="dk-pick-r">{roomName(ev, lang)}</span>
        </span>
        <span className="dk-pick-p">
          {img ? (
            // fetched once the first screen is done (lib/warm.js)
            <img {...warmProps(warm, { src: img })} alt={C('posterAlt').replace('{title}', title)} decoding="async" onLoad={arrived} onError={arrived} />
          ) : (
            <span className="dk-pick-np" aria-hidden="true">{fmtDM(ev.startsAt, lang)}</span>
          )}
        </span>
      </a>
    );
  };

  // A room of the building. On the card it says one thing: its name, and
  // what is on in it while something is. A free room says what is in it,
  // quietly (ROOM_HAS in data/deck/building.js), so the lit rooms still lead.
  const room = (code) => {
    const r = state.rooms[code];
    const ev = r.now;
    const has = roomHas(code, lang);
    const inner = (
      <>
        <b>{t.use(`infoHost.pricing.spaces.${code.toLowerCase()}`)}</b>
        {/* No claim about a room until the feed has answered, and none at all
            in the static HTML. */}
        {live && !loading ? (
          ev ? (
            <span className="dk-rm-t">
              {name(ev)}
              <small>{span(ev)}</small>
            </span>
          ) : (
            <>
              <span className="sr-only">{S('noEvent')}</span>
              {has ? <span className="dk-rm-has">{has}</span> : null}
            </>
          )
        ) : null}
      </>
    );
    return ev ? (
      <a key={code} className="dk-rm on" href={eventHref(ev)} onClick={(e) => open(e, ev)}>{inner}</a>
    ) : (
      <div key={code} className="dk-rm">{inner}</div>
    );
  };

  const bar = () => (
    <div key="bar" className={`dk-rm dk-rm-bar${live && hours.open ? ' open' : ''}`}>
      <b>{S('bar')}</b>
      <span className="dk-rm-t">
        {live ? (
          <>
            {hours.open ? t.use('deck.status.open') : t.use('deck.status.closed')}
            <small>
              {fill(t.use(hours.open ? 'deck.status.till' : 'deck.status.opens'), { time: hours.until })}
            </small>
          </>
        ) : (
          t.use('hours')
        )}
        {state.deal ? (
          <a className="dk-rm-deal" href={eventHref(state.deal)} onClick={(e) => open(e, state.deal)}>
            {span(state.deal)} · {name(state.deal)}
          </a>
        ) : null}
      </span>
      {/* the song, on the ground floor by the bar (tablet and desktop) */}
      <NowPlaying track={song.track} t={t} place="bar" />
    </div>
  );

  return (
    <DeckSection
      card={card}
      no={no}
      t={t}
      live={live ? (
        <>
          <Pulse off={!say.lit} />
          <KeepDates lang={lang}>{dayLabel}</KeepDates> · {clock.hhmm} · {say.status}
        </>
      ) : t.use('hours')}
    >
      <div className="dk-now" ref={song.ref}>
        <div className="dk-now-b">
          {/* The building is a picture of the night: an ink block, lit rooms
              in red. The sentence under it says the same thing in words. */}
          <div className="dk-bldg" role="group" aria-label={S('label')} data-nosnippet="">
            {FLOORS.map((floor) => (
              <div key={floor.n} className="dk-fl">
                <span className="dk-fn" aria-label={fill(S('floor'), { n: floor.n })}>{floor.n}</span>
                <div
                  className="dk-rooms"
                  style={{ gridTemplateColumns: floor.cells.map((c) => `minmax(0, ${c.w}fr)`).join(' ') }}
                >
                  {floor.cells.map((cell, i) => {
                    // the air beside the rooftop patio: an empty cell, no label
                    if (cell.sky) return <span key={i} className="dk-sky" aria-hidden="true" />;
                    if (cell.bar) return bar();
                    return room(cell.room);
                  })}
                </div>
              </div>
            ))}
            <p className="dk-street">86 Mai Thúc Lân · {S('street')}</p>
          </div>
          {/* the same song, as a strip: phones only (deck.css) */}
          <NowPlaying track={song.track} t={t} />
          {live && !loading ? (
            <p className="dk-fact dk-now-line">
              <span data-nosnippet="">
                <Pulse off={!say.lit} />
                {say.status} · <KeepDates lang={lang}>{say.next || say.always}</KeepDates>
              </span>
            </p>
          ) : null}
        </div>

        <div className="dk-picks" data-nosnippet="">
          <h3 className="dk-label">{CF.upNext}</h3>
          {picks.length ? picks.map(pick) : loading && live ? (
            <p className="dk-small">{C('loading')}</p>
          ) : (
            // No event to show (none in the feed, or it failed): the bar is
            // the thing that's on. Never an empty list.
            <div className={`tkt dk-pick dk-pick-bar${live && hours.open ? ' open' : ''}`}>
              <span className="dk-pick-b">
                <span className="dk-pick-w">
                  {live ? <><Pulse off={!hours.open} />{say.status}</> : t.use('hours')}
                </span>
                <span className="dk-pick-n">{S('bar')}</span>
                <span className="dk-pick-r">{say.always}</span>
              </span>
            </div>
          )}
        </div>

        {/* The webapp: the full calendar lives there. */}
        <aside className="tkt dk-pad dk-app" style={{ '--print': 'var(--blue)' }}>
          <div>
            <h3 className="dk-name">{S('appTitle')}</h3>
            <p className="dk-small">{S('appBody')}</p>
          </div>
          <a className="btn-info dk-btn" href={appUrl('deck_events')} target="_blank" rel="noreferrer">
            {Icons.app()} {S('appCta')}
          </a>
        </aside>
      </div>

      <EventOverlay event={overlayEvent} lang={lang} onClose={() => setOverlayEvent(null)} />
    </DeckSection>
  );
}

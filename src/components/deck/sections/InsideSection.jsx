import React from 'react';
import DeckSection from '../DeckSection';
import { fill } from '../parts';
import GallerySection from '../../GallerySection';
import { GALLERY } from '../../../data/events';

// 05 · Inside, opened — what the building has (two paragraphs of copy:
// deck.inside.intro), the gallery the site has always had (the carousel and
// its lightbox, unchanged), and what is on the walls.
//
// ON THE WALLS: nothing in this repo or in the public feeds says which
// show is hanging now, so the page does not say either (and since 2.12.26
// shows no heading or gap box for it, only the invitation). When there is a
// source (an exhibitions list in the app, or a data file here), show it
// there, under the heading deck.inside.walls.
//
// MUSIC: deliberately absent here. The song playing right now is on the
// "What's happening" card (../NowPlaying.jsx); there is no playlist link
// anywhere in this repo to point at. If the house
// playlists get a real public link, it earns one quiet row here — not a card.
export default function InsideSection({ card, no, t }) {
  const S = (k) => t.use(`deck.inside.${k}`);
  const intro = S('intro');
  return (
    <DeckSection card={card} no={no} t={t} live={fill(S('photos'), { n: GALLERY.length })}>
      <div className="dk-intro">
        {(Array.isArray(intro) ? intro : []).map((p, i) => <p key={i}>{p}</p>)}
      </div>
      <GallerySection t={t} embedded card={Number(no)} />
      {/* ON THE WALLS: no heading and no gap box while there is no source
          (2.12.26: a box saying only "What's hanging now" read as unfinished).
          When there is one, bring back the heading (deck.inside.walls) with
          the show under it, in place of the <Gap> that stood here
          (deck.inside.gapWalls). The invitation stays. */}
      <div className="dk-walls">
        <p>
          <a className="dk-lk" href="#host">{t.use('infoHost.artCTA')}</a>
        </p>
      </div>
    </DeckSection>
  );
}

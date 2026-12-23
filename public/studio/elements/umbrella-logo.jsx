/* ============================================================
   REALITY POSTER STUDIO — the logos an umbrella tag can carry
   (../umbrella-tag.js names one per umbrella; a Tagline draws it before its
   words.) Drawn inline, so the PNG export and the card thumbnails have it.

   reality-hits — the "cut disc" (Donald 23.12.26): the ink square cut into a
   record. Geometry and colour order are fixed. Full colour goes on paper or ink
   only, where the purple lifts as it does at Night; on a colour or straight on a
   photo it prints in one ink, with real gaps between the cells.
   ============================================================ */
import { PALETTE, NEUTRALS } from '../../studio-shared/brand.js';
const N = NEUTRALS.artwork;
const NIGHT_PURPLE = '#9a4faa';
const DISC = [
  ['red',    'M0 200A200 200 0 0 1 200 0H201V201H0Z'],
  ['blue',   'M200 0A200 200 0 0 1 400 200V201H200Z'],
  ['yellow', 'M0 200H201V400H200A200 200 0 0 1 0 200Z'],
  ['cream',  'M200 200H301V301H200Z'],
  ['pink',   'M300 200H400A200 200 0 0 1 372.62 301H300Z'],
  ['purple', 'M200 300H301V372.62A200 200 0 0 1 200 400Z'],
  ['amber',  'M300 300H373.205A200 200 0 0 1 300 373.205Z'],
];
const DISC_ONE_INK = 'M194 0.09A200 200 0 0 0 0.09 194H126.244A74 74 0 0 1 194 126.244ZM206 0.09A200 200 0 0 1 399.91 194H273.756A74 74 0 0 0 206 126.244ZM194 399.91A200 200 0 0 1 0.09 206H126.244A74 74 0 0 0 194 273.756ZM306 206H399.91A200 200 0 0 1 376.533 294H306ZM206 306H294V376.533A200 200 0 0 1 206 399.91ZM306 306H369.6A200 200 0 0 1 306 369.6ZM140 200A60 60 0 1 1 260 200A60 60 0 1 1 140 200ZM184 200A16 16 0 1 0 216 200A16 16 0 1 0 184 200Z';

/* `ground` — the hex of the box it sits on, or null with no box under it.
   `ink` — the tag's own text colour, for the one-ink version. */
function RealityHitsDisc({ ground, ink }){
  /* paper or ink = no hue to speak of (Night's paper is a near-black of its own) */
  const rgb = ground ? [1, 3, 5].map(i=>parseInt(ground.slice(i, i+2), 16)) : null;
  if(!rgb || Math.max(...rgb)-Math.min(...rgb) > 40) return <path fill={ink} d={DISC_ONE_INK} />;
  return <React.Fragment>
    {DISC.map(([c, d])=><path key={c} fill={c==='purple' && rgb[0]<128 ? NIGHT_PURPLE : PALETTE[c]} d={d} />)}
    <circle cx="200" cy="200" r="60" fill={N.ink} />
    <circle cx="200" cy="200" r="16" fill={N.light} />
  </React.Fragment>;
}
const LOGOS = { 'reality-hits':RealityHitsDisc };
const hasLogo = name => Object.prototype.hasOwnProperty.call(LOGOS, name||'');

function UmbrellaLogo({ name, size, ground, ink }){
  const Draw = LOGOS[name];
  return <svg data-logo={name} aria-hidden="true" viewBox="0 0 400 400" width={size} height={size}
    style={{ display:'block', flex:'none', width:size+'px', height:size+'px' }}><Draw ground={ground} ink={ink} /></svg>;
}

export { UmbrellaLogo, hasLogo };

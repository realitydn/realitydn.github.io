// Light cuts of the photos of the space, for where they are drawn small: the
// Inside card's carousel and the First card's photo (1.12.26). The originals
// in public/images/gallery/ (80–400 KB, up to 1281 × 1600) stay for the
// lightbox, which shows a photo as large as the screen allows.
//
//   public/images/gallery/cut/<k>-400.jpg   400 px wide, 11–52 KB
//   public/images/gallery/cut/<k>-800.jpg   800 px wide (or the original's
//                                           width, if it is narrower), 19–189 KB
//
// Same aspect as the original (the frames crop with object-fit: cover, as
// before), JPEG quality 70. A phone or an ordinary screen takes the 400; a
// sharp one takes the 800 (srcSet + sizes, below).
//
// A NEW PHOTO in the gallery: add it to GALLERY (data/events.js), make its two
// cuts the same way, and add its key and the large cut's width to LARGE. A
// photo with no entry here is simply drawn from its original.

// The large cut's width, per photo (the descriptor in srcSet must be true).
const LARGE = { a: 800, b: 800, c: 796, d: 800, e: 800, f: 516, g: 800, h: 800, i: 800, j: 800, k: 800, l: 543, m: 505 };

// Files that are the same photo under another name: hero.jpg is gallery/a.jpg.
const SAME = { '/images/hero.jpg': 'a' };

const keyOf = (src) => SAME[src] || (/^\/images\/gallery\/([a-z0-9]+)\.jpg$/.exec(src) || [])[1];

// { src, srcSet } for a photo's cuts, or null when it has none.
export function cutsOf(src) {
  const k = keyOf(src);
  if (!k || !LARGE[k]) return null;
  const base = `/images/gallery/cut/${k}`;
  return { src: `${base}-400.jpg`, srcSet: `${base}-400.jpg 400w, ${base}-800.jpg ${LARGE[k]}w` };
}

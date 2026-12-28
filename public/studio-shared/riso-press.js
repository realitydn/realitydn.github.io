/* eslint-disable */
/* ============================================================
   REALITY — THE RISO PRESS (core)
   ============================================================
   Colour separation, screening, ink physics and the press model,
   as PURE functions over pixel buffers. No canvas, no document,
   no DOM — pixels in, pixels out — so the same file runs on the
   Poster Studio main thread, inside Print Studio's PDF rasteriser,
   and in the app's render workers, and every host prints the same
   plate from the same numbers.

   One copy. This file lives at public/studio-shared/riso-press.js
   in the website repo and is COPIED verbatim into the app
   (REALITYApp/src/lib/vendor/riso-press.js) by the app's
   scripts/sync-riso-press.mjs; the app's prebuild fails if the
   copy drifts. Edit it here.

   Loads three ways:
     · classic <script>  → window.RisoPress   (the Studios)
     · CommonJS / bundler → module.exports     (the app, esbuild, node)
     · a worker           → self.RisoPress

   The physics in one page (docs/riso-press/README.md §1 has the
   long version):

   · An ink is a translucent film. At full coverage it passes a
     fraction of the light reaching the paper — its TRANSMITTANCE,
     one number per channel, its hex over 255. Stacked inks
     multiply transmittances: pink over blue is navy, pink over
     yellow is red.
   · A screened plate is AREA coverage — a dot prints or it does
     not — so a plate at coverage a passes (1 − a) + a·T, and the
     stacked plates multiply (Murray-Davies over independent
     screens). "What mix of these inks on this stock makes this
     colour" is then least squares in three equations and N
     unknowns against exactly that model, solved by clamped
     coordinate descent. An L2 pull toward zero is the GCR: of two
     mixes that hit a colour, take the one laying down less ink.
     (The prototype solved in Beer-Lambert density but stacked by
     coverage, and the two disagree hard at low coverage — every
     tone printed light. Same model both sides now.)
   · Dark stock inverts the problem. A translucent ink cannot
     print light on black; only an opaque one can, and that is a
     silkscreen. So a dark stock switches physics: coverage becomes
     how much of the pixel each ink COVERS, the mix is linear in
     RGB against the stock, Σa ≤ 1.
   · Screen angles go by ink brightness: 45° (the angle the eye
     notices least) to the ink carrying the most contrast, 0° (the
     worst) to the one nobody can see. Darkest gets 45, then 75,
     15, 0.
   · Dot gain is enormous and defines the look — ISO 12647-3 puts
     a 50 % dot at 76 % on newsprint, and riso is newsprint-class.
     A RIP compensates by pulling the plate down by what the press
     adds back; simulate the gain AND compensate the plate, or you
     count it twice.
   · Three ceilings, never fused: `ceiling` is what the PLATE can
     carry (a master is a sheet of holes and the last few per cent
     close up), `solidity` is how completely ink covers where it
     lands, and `floodCap` is design advice about big floods — off
     by default, because clamping everything to it is why nothing
     could print dark.
   · Tone floor 0.10, hard: below ~10 % the master has no hole.

   WYSIWYG. A host renders the same picture at a ≤900px preview and
   a 2–4× export, so every size here is DESIGN px on a 520-wide
   frame, scaled by K = w / designW. The stochastic screen samples a
   fixed design-resolution grid for the same reason — a per-device-
   pixel hash would print finer grain on the export than the
   preview showed.
   ============================================================ */
(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory();
  else root.RisoPress = factory();
})(typeof self !== 'undefined' ? self : (typeof globalThis !== 'undefined' ? globalThis : this), function () {
  "use strict";

  /* Bumped whenever the press's OUTPUT changes. Stamped on documents by the
     hosts (Poster Studio's doc.engineRev) so a future reprint can tell which
     press made a poster. 1 = the tinting engine that shipped before the
     separation. 3 = the FM grain read between its cells (rounded dots).
     4 = flat inks re-separated onto their own plates (`snap`).
     5 = the riso voice: Newsprint, Dot + line, Cut, the tone ramps and the
     print-stage moves (19.12.26). Everything rev 4 printed prints the same.
     6 = the voice at play: more ramps, Swing, two ramps, the seeded graphics
     and Deal (29.12.26). With those options off, rev 5 prints the same. */
  const REV = 6;

  /* ---- the locked palette (mirror of public/tokens/day-colours.json) ----
     Seven accents + the two neutrals. Both neutrals are pickable PLATES:
     `ink` is the black drum; `cream` only means anything as an opaque ink on
     a dark stock (a translucent cream over cream paper prints nothing, and
     the solver knows it). */
  const PAL = {
    blue: '#18a7e0', green: '#43b02a', yellow: '#fddf00',
    amber: '#fdb515', purple: '#6e3179', pink: '#ed1b72', red: '#ed2224',
    ink: '#0d0905', cream: '#fffbf1'
  };
  /* Stock is ink zero. Riso ink is translucent, so the sheet multiplies
     through every plate — pink on straw reads orange, and a two-ink job on a
     tinted sheet gives four tones for the price of two masters. None of these
     is pure white; no printing paper is, except Print Studio's `white`, which
     is the one surface those pieces are actually run on.
     Canon list: public/tokens/stocks.json (the build gate checks this table
     against it). `day` and `night` are the keys the themes map to. */
  const PAPER = {
    day: '#fffbf1', night: '#0a0703',
    white: '#ffffff',        // Print Studio's true-white stock
    kraft: '#d8c3a0',        // recycled brown
    news: '#e8e2d2',         // groundwood, L*~82 and warm
    grey: '#b9b4ac',         // board
    straw: '#e9dcae',        // Cairn Straw
    flint: '#9c9a90',        // Context Flint, warm grey recycled
    salmon: '#e8b9a0',       // Context Salmon
    steel: '#5d6a73'         // a dark-but-not-black stock
  };
  /* What "ink" means on each stock — the mono drum a one-colour job runs.
     Light stocks take the black; dark stocks (opaque physics) take cream.
     Print's white stock takes its own K (canon.print.ink). */
  const INK = {
    day: '#0d0905', night: '#fffbf1', white: '#111111',
    kraft: '#0d0905', news: '#0d0905', grey: '#0d0905', straw: '#0d0905',
    flint: '#0d0905', salmon: '#0d0905', steel: '#fffbf1'
  };
  /* The display order of the stocks a picker offers, light to dark. */
  const STOCKS = ['day', 'white', 'news', 'straw', 'kraft', 'salmon', 'grey', 'flint', 'steel', 'night'];
  /* warm/cool partner for the two-ink passes — canon, from day-colours.json */
  const PARTNER = { pink: 'blue', red: 'blue', amber: 'purple', yellow: 'pink',
                    blue: 'pink', green: 'purple', purple: 'amber' };
  /* The never-pair ADVISORY (day-colours.json, decided 19.08.26): warn in a
     picker, never block. `any,itself` is the fourth row there. */
  const NEVER_PAIR = [['pink', 'red'], ['pink', 'purple'], ['amber', 'yellow']];
  /* Riso screen angles, assigned by ink luminance ascending. */
  const RISO_ANGLES = [45, 75, 15, 0, 30];
  /* Named screens. `pitch` is the AM cell in design px; `levels` the number
     of tones the screen can hold — at 600 dpi a cell is (600/lpi)² px, so
     43 lpi carries ~195 tones and never bands, 106 lpi ~33 and does. Grain is
     the machine's own stochastic mode, and what it does on 95 % of jobs. */
  const SCREENS = {
    grain: { screen: 'fm', pitch: 9,   levels: 0 },
    s43:   { screen: 'am', pitch: 13,  levels: 195 },
    s71:   { screen: 'am', pitch: 8,   levels: 72 },
    s106:  { screen: 'am', pitch: 5.5, levels: 33 }
  };

  /* ---- small helpers, shared with the hosts ---- */
  function hex2rgb(h) {
    h = String(h).replace('#', ''); if (h.length === 3) h = h.split('').map(c => c + c).join('');
    return [parseInt(h.slice(0, 2), 16), parseInt(h.slice(2, 4), 16), parseInt(h.slice(4, 6), 16)];
  }
  function inkHex(key, pal) { const p = pal || PAL; return p[key] || PAL[key] || key; }
  function stockHex(key) { return PAPER[key] || key; }
  /* a stock is dark — and therefore prints opaque — below this brightness */
  function isDark(hex) { const c = hex2rgb(hex); return c[0] + c[1] + c[2] < 340; }
  function inkOnStock(key) { return INK[key] || (isDark(stockHex(key)) ? PAL.cream : PAL.ink); }
  function luma(hex) { const c = hex2rgb(hex); return 0.299 * c[0] + 0.587 * c[1] + 0.114 * c[2]; }
  function mulberry32(a) {
    return function () {
      a |= 0; a = a + 0x6D2B79F5 | 0;
      var t = Math.imul(a ^ a >>> 15, 1 | a);
      t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t;
      return ((t ^ t >>> 14) >>> 0) / 4294967296;
    };
  }
  /* seeded value noise 0..1 at (x,y), `cell` px blotches. Always the same
     seed → the same field on every render, and on every frame of a clip. */
  function valueNoise(w, h, cell, seed) {
    const gw = Math.max(2, Math.ceil(w / cell) + 4), gh = Math.max(2, Math.ceil(h / cell) + 4);
    const rnd = mulberry32(seed || 0x51ED), g = new Float32Array(gw * gh);
    for (let i = 0; i < g.length; i++) g[i] = rnd();
    return function (x, y) {
      const fx = x / cell, fy = y / cell;
      let ix = fx | 0, iy = fy | 0; const tx = fx - ix, ty = fy - iy;
      ix = ((ix % (gw - 1)) + (gw - 1)) % (gw - 1); iy = ((iy % (gh - 1)) + (gh - 1)) % (gh - 1);
      const sx = tx * tx * (3 - 2 * tx), sy = ty * ty * (3 - 2 * ty);
      const a = g[iy * gw + ix], b = g[iy * gw + ix + 1], c = g[(iy + 1) * gw + ix], d = g[(iy + 1) * gw + ix + 1];
      return a + (b - a) * sx + (c - a + (d - b - c + a) * sx) * sy;
    };
  }
  function smooth(e0, e1, v) { const t = Math.max(0, Math.min(1, (v - e0) / (e1 - e0))); return t * t * (3 - 2 * t); }
  function ramp(a, b, v) { return smooth(a, b, v); }

  /* ---------- ink physics ------------------------------------
     A riso ink is a translucent film; TRANSMITTANCE is its hex over 255,
     floored at EPS so a black ink still has a logarithm. Two inks stacked
     multiply. Beer-Lambert makes density (−ln T) linear in how much ink is
     down, and THAT turns the separation into least squares instead of a
     guess. */
  const EPS = 0.02;
  function inkTrans(hex) {
    const c = hex2rgb(hex);
    return [Math.max(EPS, c[0] / 255), Math.max(EPS, c[1] / 255), Math.max(EPS, c[2] / 255)];
  }
  function inkDensity(hex) { const t = inkTrans(hex); return [-Math.log(t[0]), -Math.log(t[1]), -Math.log(t[2])]; }

  /* ---------- the separation ---------------------------------
     Find the coverages a[] that reproduce a target colour when these inks
     are stacked on this paper — by inverting EXACTLY the model the press
     below applies, which is the whole trick.

     The prototype solved in Beer-Lambert density space (density linear in
     coverage: T^a) but stacked the plates by area coverage (Murray-Davies:
     (1−a) + a·T, a screened dot either prints or does not). Those disagree
     hard at low coverage — 14 % black is a mid grey in one model and a pale
     tint in the other — so every tone printed light and the chroma boost was
     making up for it. A screen IS area coverage, and ISO 12647-3's TVI
     already carries the optical gain, so the press stacks Murray-Davies and
     the solver inverts Murray-Davies:

        translucent:  R_c / P_c  =  Π_k (1 − a_k·u_kc),   u = s·(1 − T)
        opaque:       each plate covers what is under it, in drum order

     `s` is `solidity`, folded in so the solver asks for the coverage the
     press will actually lay. Both are solved by clamped coordinate descent
     (N ≤ 5, cheap): the translucent one takes Gauss-Newton steps on its
     log-space 1-D subproblem, the opaque one is affine in each plate and
     closes in one step. The L2 pull `lambda` toward zero is the GCR — of two
     mixes that hit a colour it takes the one laying down less ink. */
  function solveTrans(y, U, N, lambda, out) {
    for (let i = 0; i < N; i++) out[i] = 0;
    const r = [y[0], y[1], y[2]];                          // y − Σ ln(1 − a·u)
    for (let it = 0; it < 14; it++) {
      for (let k = 0; k < N; k++) {
        const u = U[k]; let a = out[k];
        const rr0 = r[0] + Math.log(1 - a * u[0]), rr1 = r[1] + Math.log(1 - a * u[1]), rr2 = r[2] + Math.log(1 - a * u[2]);
        for (let n = 0; n < 4; n++) {
          const f0 = 1 - a * u[0], f1 = 1 - a * u[1], f2 = 1 - a * u[2];
          const e0 = rr0 - Math.log(f0), e1 = rr1 - Math.log(f1), e2 = rr2 - Math.log(f2);
          const g0 = u[0] / f0, g1 = u[1] / f1, g2 = u[2] / f2;
          const grad = e0 * g0 + e1 * g1 + e2 * g2 + lambda * a;
          const hess = g0 * g0 + g1 * g1 + g2 * g2 + lambda;
          a -= grad / hess; if (a < 0) a = 0; else if (a > 1) a = 1;
        }
        out[k] = a;
        r[0] = rr0 - Math.log(1 - a * u[0]); r[1] = rr1 - Math.log(1 - a * u[1]); r[2] = rr2 - Math.log(1 - a * u[2]);
      }
    }
  }
  function solveOpaque(target, P, C, N, lambda, out) {
    for (let i = 0; i < N; i++) out[i] = 0;
    const before = [0, 0, 0];
    for (let it = 0; it < 12; it++) {
      for (let k = 0; k < N; k++) {
        /* what is on the sheet under plate k, and how the plates after it
           scale (M) and add (Q) whatever plate k leaves behind */
        before[0] = P[0]; before[1] = P[1]; before[2] = P[2];
        for (let j = 0; j < k; j++) { const a = out[j], c = C[j]; before[0] += a * (c[0] - before[0]); before[1] += a * (c[1] - before[1]); before[2] += a * (c[2] - before[2]); }
        let M = 1, Q0 = 0, Q1 = 0, Q2 = 0;
        for (let j = N - 1; j > k; j--) { const a = out[j], c = C[j]; M *= (1 - a); Q0 = Q0 * (1 - a) + a * c[0]; Q1 = Q1 * (1 - a) + a * c[1]; Q2 = Q2 * (1 - a) + a * c[2]; }
        const c = C[k];
        const A0 = before[0] * M + Q0, A1 = before[1] * M + Q1, A2 = before[2] * M + Q2;
        const B0 = (c[0] - before[0]) * M, B1 = (c[1] - before[1]) * M, B2 = (c[2] - before[2]) * M;
        let a = (B0 * (target[0] - A0) + B1 * (target[1] - A1) + B2 * (target[2] - A2)) / (B0 * B0 + B1 * B1 + B2 * B2 + lambda + 1e-9);
        out[k] = a < 0 ? 0 : a > 1 ? 1 : a;
      }
    }
  }
  /* kept for the harnesses that call it by name — the density-space solve */
  function solveClamped(q, A, N, lambda, out) {
    for (let i = 0; i < N; i++) out[i] = 0;
    const AA = new Float64Array(N);
    for (let i = 0; i < N; i++) { const c = A[i]; AA[i] = c[0] * c[0] + c[1] * c[1] + c[2] * c[2] + lambda; }
    const r = [q[0], q[1], q[2]];
    for (let it = 0; it < 24; it++) {
      for (let i = 0; i < N; i++) {
        const c = A[i], a0 = out[i];
        const step = (c[0] * r[0] + c[1] * r[1] + c[2] * r[2] - lambda * a0) / AA[i];
        let a = a0 + step; if (a < 0) a = 0; else if (a > 1) a = 1;
        const dlt = a - a0;
        if (dlt) { r[0] -= c[0] * dlt; r[1] -= c[1] * dlt; r[2] -= c[2] * dlt; out[i] = a; }
      }
    }
  }

  /* A colour cube → coverages, built once per ink set and cached; the
     per-pixel path is a trilinear lookup. `inkHexes` are resolved hexes,
     `paperHex` the stock. On dark stock the physics switches (see the
     header), not the shape of the table. */
  const LUT_N = 24;
  const lutCache = new Map();
  function sepLUT(inkHexes, paperHex, lambda, tac, boost, opaque, solidity) {
    const s = solidity != null ? solidity : 0.97;
    const key = inkHexes.join(',') + '|' + paperHex + '|' + lambda + '|' + tac + '|' + boost + '|' + s + '|' + (opaque ? 'o' : 't');
    const hit = lutCache.get(key); if (hit) return hit;
    if (lutCache.size > 24) lutCache.clear();
    const N = inkHexes.length;
    const P = hex2rgb(paperHex).map(v => v / 255);
    const Pe = P.map(v => Math.max(EPS, v));
    const C = inkHexes.map(hx => { const c = hex2rgb(hx); return [c[0] / 255, c[1] / 255, c[2] / 255]; });
    /* unit loss per plate: what one full plate takes off each channel, as
       the press lays it (solidity in) — never a full 1, so the log survives */
    const U = inkHexes.map(hx => { const t = inkTrans(hx); return [Math.min(0.985, s * (1 - t[0])), Math.min(0.985, s * (1 - t[1])), Math.min(0.985, s * (1 - t[2]))]; });
    const lut = new Float32Array(LUT_N * LUT_N * LUT_N * N);
    const a = new Float64Array(N), y = new Float64Array(3);
    let q = 0;
    for (let r = 0; r < LUT_N; r++) for (let g = 0; g < LUT_N; g++) for (let b = 0; b < LUT_N; b++) {
      let R = r / (LUT_N - 1), G = g / (LUT_N - 1), B = b / (LUT_N - 1);
      if (boost !== 1) {                                    // push chroma toward the ink gamut first
        const m = (R + G + B) / 3;
        R = m + (R - m) * boost; G = m + (G - m) * boost; B = m + (B - m) * boost;
        R = R < 0 ? 0 : R > 1 ? 1 : R; G = G < 0 ? 0 : G > 1 ? 1 : G; B = B < 0 ? 0 : B > 1 ? 1 : B;
      }
      if (opaque) { y[0] = R; y[1] = G; y[2] = B; solveOpaque(y, P, C, N, lambda, a); }
      else {
        /* the target relative to the stock, in log space; nothing prints
           lighter than the paper, so the ratio caps at 1 */
        y[0] = Math.log(Math.min(1, Math.max(EPS, R) / Pe[0]));
        y[1] = Math.log(Math.min(1, Math.max(EPS, G) / Pe[1]));
        y[2] = Math.log(Math.min(1, Math.max(EPS, B) / Pe[2]));
        solveTrans(y, U, N, lambda, a);
      }
      let sum = 0; for (let i = 0; i < N; i++) sum += a[i];
      const cap = opaque ? Math.min(1, tac) : tac;          // total area coverage limit
      if (sum > cap) { const k = cap / sum; for (let i = 0; i < N; i++) a[i] *= k; }
      for (let i = 0; i < N; i++) lut[q++] = a[i];
    }
    lutCache.set(key, lut);
    return lut;
  }

  /* ---------- screening --------------------------------------
     AM is the classic Euclidean / "chain" dot: round in the highlights,
     linked at 50 %, round holes in the shadows. Computed per pixel from a
     rotated cosine field rather than drawn as circles, so it antialiases for
     free and any angle costs the same. The cosine is tabled — periodic in
     both axes, so 512 samples IS the whole screen. */
  const COS_N = 512, COS_T = new Float32Array(COS_N);
  for (let i = 0; i < COS_N; i++) COS_T[i] = Math.cos(6.283185307 * i / COS_N);
  function cosT(u) { let i = (u * COS_N) | 0; i &= (COS_N - 1); return COS_T[i < 0 ? i + COS_N : i]; }
  /* the spot function: 0 at the cell centre (prints first), 1 at the corner */
  function spot(shape, u, v) {
    if (shape === 'line') return (1 + cosT(v)) * 0.5;
    if (shape === 'square') {
      const fu = Math.abs(u - Math.round(u)) * 2, fv = Math.abs(v - Math.round(v)) * 2;
      return Math.max(fu, fv);
    }
    if (shape === 'diamond') {
      const fu = Math.abs(u - Math.round(u)) * 2, fv = Math.abs(v - Math.round(v)) * 2;
      return Math.min(1, (fu + fv) * 0.5);
    }
    return (2 + cosT(u) + cosT(v)) * 0.25;                // chain / Euclidean
  }
  /* interleaved-gradient noise — a cheap, well-distributed FM screen, which
     is what the machine's own GRAIN mode is. Integer coordinates. */
  function ign(x, y) {
    const t = 0.06711056 * x + 0.00583715 * y;
    return (52.9829189 * (t - Math.floor(t))) % 1;
  }
  /* The GRAIN screen. Interleaved-gradient noise is fine per device pixel
     but at grain scale it streaks diagonally, so the stochastic screen
     thresholds against a 64×64 BLUE-NOISE tile instead — void-and-cluster,
     wraparound, generated once (docs/riso-press/README.md §2) and embedded
     so every host tiles the same grain. Each plate reads it at its own
     offset so the plates' grains do not correlate. */
  const BLUE_B64 =
    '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';
  const BLUE = (function () {
    const bin = typeof atob === "function" ? atob(BLUE_B64) : Buffer.from(BLUE_B64, "base64").toString("binary");
    const out = new Float32Array(4096);
    for (let i = 0; i < 4096; i++) out[i] = (bin.charCodeAt(i) + 0.5) / 256;
    return out;
  })();
  function blue(x, y) { return BLUE[((y & 63) << 6) | (x & 63)]; }
  /* The grain, read BETWEEN its cells (rev 3, 24.11.26). Sampled
     nearest-cell, every grain cell was a hard square — invisible at a
     900px preview, where a cell is under a pixel, but on a 2–4× export
     the screen printed as a grid of jaggy squares, a bitmap rather than
     ink. Interpolated, the threshold field is continuous, so each dot is
     a rounded blob with an edge that can be antialiased, and the dots
     touch and part the way ink on a stencil does.
     Interpolating squeezes the field's histogram toward the middle —
     hardest at a cell's centre, not at all on its corners — which would
     steepen the tone curve (a threshold screen prints tone exactly when
     its field is uniform). So the value goes back through the CDF of the
     interpolated field AT THAT SUB-CELL POSITION, measured once for an
     8×8 grid of positions over the whole tile: tone in = tone out at any
     scale, including the preview and thumbnails, where a cell is a
     fraction of a pixel and the samples land on fixed positions. */
  const EQ_Q = 8, EQ_B = 256;
  const BLUE_EQ = (function () {
    const eq = new Float32Array(EQ_Q * EQ_Q * (EQ_B + 1)), hist = new Float64Array(EQ_B);
    for (let sy = 0; sy < EQ_Q; sy++) for (let sx = 0; sx < EQ_Q; sx++) {
      const tx = sx / EQ_Q, ty = sy / EQ_Q;
      hist.fill(0);
      for (let y = 0; y < 64; y++) for (let x = 0; x < 64; x++) {
        const a = BLUE[(y << 6) | x], b = BLUE[(y << 6) | ((x + 1) & 63)];
        const c = BLUE[(((y + 1) & 63) << 6) | x], d = BLUE[(((y + 1) & 63) << 6) | ((x + 1) & 63)];
        const v = a + (b - a) * tx + (c - a + (d - b - c + a) * tx) * ty;
        hist[Math.min(EQ_B - 1, (v * EQ_B) | 0)]++;
      }
      const o = (sy * EQ_Q + sx) * (EQ_B + 1);
      let acc = 0;
      /* the CDF at each bin's lower edge, plus half the bin — so a value
         that alone fills its bin (the corners: the tile's own 256 ranks)
         maps back to exactly where it was */
      for (let i = 0; i < EQ_B; i++) { eq[o + i] = (acc + hist[i] * 0.5) / 4096; acc += hist[i]; }
      eq[o + EQ_B] = 1;
    }
    return eq;
  })();
  function blueSmooth(gx, gy) {
    const ix = Math.floor(gx), iy = Math.floor(gy), tx = gx - ix, ty = gy - iy;
    const x0 = ix & 63, x1 = (ix + 1) & 63, y0 = (iy & 63) << 6, y1 = ((iy + 1) & 63) << 6;
    const a = BLUE[y0 | x0], b = BLUE[y0 | x1], c = BLUE[y1 | x0], d = BLUE[y1 | x1];
    const v = a + (b - a) * tx + (c - a + (d - b - c + a) * tx) * ty;
    const qx = Math.round(tx * EQ_Q) % EQ_Q, qy = Math.round(ty * EQ_Q) % EQ_Q;   // 1 ≡ 0: a corner either way
    const f = v * EQ_B - 0.5, i = Math.max(0, Math.min(EQ_B - 2, Math.floor(f))), t = f - i;
    const o = (qy * EQ_Q + qx) * (EQ_B + 1);
    const r = eqAt(o + i, t);
    return r < 0 ? 0 : r > 1 ? 1 : r;
  }
  function eqAt(k, t) { return BLUE_EQ[k] + (BLUE_EQ[k + 1] - BLUE_EQ[k]) * t; }

  /* ---------- tone transfer ----------------------------------
     ISO 12647-3's newsprint curve, sampled every tenth, mixed in by `gain`
     so 0 is a plotter and 1 is a newspaper. */
  const TVI = [0, 0.211, 0.390, 0.539, 0.662, 0.760, 0.838, 0.898, 0.943, 0.976, 1];
  function dotGain(a, g) {
    if (g <= 0) return a;
    const f = a * 10, i = Math.min(9, f | 0), t = f - i;
    return a + (TVI[i] + (TVI[i + 1] - TVI[i]) * t - a) * g;
  }
  /* …and its inverse. A press gains; a RIP hands the press a plate pulled
     DOWN by exactly as much, so the ink lands where the separation asked.
     Skip this and you count the gain twice — the picture darkens and the
     midtones close up, which is what an uncompensated riso file looks like
     off the machine. Worth a switch (`linear`), not a fix. */
  const invCache = new Map();
  function gainInverse(g) {
    const key = g.toFixed(3); const hit = invCache.get(key); if (hit) return hit;
    const N = 256, inv = new Float32Array(N + 1);
    let j = 0;
    for (let i = 0; i <= N; i++) {
      const target = i / N;
      while (j < N && dotGain((j + 1) / N, g) < target) j++;
      const a0 = j / N, a1 = (j + 1) / N, y0 = dotGain(a0, g), y1 = dotGain(a1, g);
      inv[i] = y1 > y0 ? a0 + (a1 - a0) * (target - y0) / (y1 - y0) : a0;
    }
    invCache.set(key, inv); return inv;
  }
  /* The press curve as one object, from loose options — everything a plate
     goes through between "how much tone is here" and "how much ink lands".
     The retrofitted treatments call press() on their coverages with this. */
  function pressOpts(o) {
    o = o || {};
    const gain = o.gain != null ? o.gain : 0.8;
    return {
      gain: gain,
      inv: (o.linear !== false && gain > 0) ? gainInverse(gain) : null,
      floor: o.floor != null ? o.floor : 0.10,
      ceiling: o.floodCap > 0 ? Math.min(o.ceiling != null ? o.ceiling : 0.98, o.floodCap) : (o.ceiling != null ? o.ceiling : 0.98),
      solidity: o.solidity != null ? o.solidity : 0.97,
      levels: o.levels || 0,
      wear: 0, density: 1
    };
  }
  function press(cov, tp) {
    if (cov < tp.floor + tp.wear) return 0;              // no hole in the master down here
    if (cov > tp.ceiling) cov = tp.ceiling;              // and no true solid up there
    if (tp.levels) cov = Math.round(cov * tp.levels) / tp.levels;
    if (tp.inv) cov = tp.inv[(cov * 256) | 0];           // the RIP pulls the plate down…
    return dotGain(cov, tp.gain) * tp.solidity * tp.density;   // …and the press puts it back
  }

  /* ---------- angles -----------------------------------------
     Riso orders them by BRIGHTNESS, not by the offset convention. */
  function angleSet(inkHexes) {
    const lum = inkHexes.map(function (hx, i) { return { i: i, L: luma(hx) }; })
      .sort(function (a, b) { return a.L - b.L; });
    const out = new Array(inkHexes.length);
    lum.forEach(function (e, rank) { out[e.i] = RISO_ANGLES[rank % RISO_ANGLES.length]; });
    return out;
  }

  /* ---------- the run ----------------------------------------
     A poster series is not one print, it is a run, and a run has a shape:
       · the drum inks up — the first sheets print light and come up to
         density over the first dozen, which is why studios pull ten and bin
         them;
       · the miss opens — as the stack drops and the feed tire warms,
         registration wanders wider, not differently;
       · the master wears — fine detail fills in and the floor creeps up;
       · the sheet picks up ink — the feed tires ride the top ~50 mm of
         every printed sheet and carry ink onto the next, so track marks
         BUILD across a run.
     Pull 0 = "not a specific sheet": the idealised print. `run:false` keeps
     the reseeding and drops the shape — same print, different dice. */
  function runModel(pull, run) {
    pull = pull | 0;
    return (run !== false && pull > 0) ? {
      density: (0.70 + 0.30 * ramp(0, 14, pull)) * (1 - 0.18 * ramp(90, 450, pull)),
      driftMul: 1 + 0.9 * ramp(0, 320, pull),
      wear: 0.05 * ramp(10, 300, pull),
      tire: 0.55 * ramp(4, 140, pull)
    } : { density: 1, driftMul: 1, wear: 0, tire: 0 };
  }

  /* ---------- registration -----------------------------------
     A riso misses register because the PAPER moves. Each plate gets its own
     rigid miss — a shift, a fraction of a degree, a shear that grows down the
     sheet as the feed skews it, and an elongation ALONG THE FEED ONLY (the
     write roller ran a hair fast). That last one is an anisotropic scale, not
     a shift, and it is why real misregistration is tight at one end of the
     sheet and wide at the other. A dual-drum press lays plates 1 and 2 in one
     pass, so those two register tightly. Sizes are design px; K scales them. */
  function regSet(N, o, w, h, K, RUN) {
    o = o || {}; RUN = RUN || runModel(o.pull, o.run);
    const rnd = mulberry32(((o.driftSeed | 0) || 7) + (o.pull | 0) * 7919);
    const regs = [];
    for (let k = 0; k < N; k++) {
      const slop = (o.duo !== false && k < 2) ? 0.15 : 1;
      const dr = (o.drift || 0) * K * slop * RUN.driftMul;
      regs.push(k === 0 ? { dx: 0, dy: 0, rot: 0, skew: 0, sy: 1 } : {
        dx: (rnd() * 2 - 1) * dr,
        dy: (rnd() * 2 - 1) * dr,
        rot: (rnd() * 2 - 1) * (o.drift || 0) * 0.09 * slop,
        skew: (rnd() * 2 - 1) * (o.skew || 0) * K * slop,
        sy: 1 + (rnd() * 2 - 1) * ((o.stretch || 0) * K * slop) / h
      });
    }
    return regs;
  }
  /* where plate k reads for output pixel (x,y) — the registered coordinate */
  function regXY(x, y, w, h, rg, out) {
    let px = x - rg.dx, py = y - rg.dy;
    if (rg.sy !== 1) py = (py - h / 2) / rg.sy + h / 2;          // elongation, feed axis only
    if (rg.skew) px -= rg.skew * (y / h - 0.5) * 2;              // feed skew opens down the sheet
    if (rg.rot) {
      const a = rg.rot * Math.PI / 180, ca = Math.cos(a), sa = Math.sin(a);
      const ox = px - w / 2, oy = py - h / 2;
      px = ox * ca - oy * sa + w / 2; py = ox * sa + oy * ca + h / 2;
    }
    out[0] = px; out[1] = py;
    return out;
  }
  function sampleAt(plate, w, h, x, y, rg) {
    const q = regXY(x, y, w, h, rg, _xy);
    const px = q[0], py = q[1];
    const qx = px < 0 ? 0 : px > w - 1 ? w - 1 : px | 0;
    const qy = py < 0 ? 0 : py > h - 1 ? h - 1 : py | 0;
    return plate[qy * w + qx];
  }
  const _xy = [0, 0];

  /* ---------- stacking ---------------------------------------
     Where two dots overlap the transmittances multiply; where they sit side
     by side the eye mixes them against the paper. That second case is what
     no amount of `multiply` compositing gives you, and it is where riso's
     luminosity comes from. `rgb` is the running pixel (0..1), mutated. */
  function lay(rgb, ink, T, C, opaque) {
    if (opaque) {                                         // screen ink: covers what is under it
      const u = 1 - ink;
      rgb[0] = rgb[0] * u + C[0] * ink; rgb[1] = rgb[1] * u + C[1] * ink; rgb[2] = rgb[2] * u + C[2] * ink;
    } else {                                              // riso ink: a filter over what is under it
      rgb[0] *= (1 - ink) + ink * T[0];
      rgb[1] *= (1 - ink) + ink * T[1];
      rgb[2] *= (1 - ink) + ink * T[2];
    }
  }

  /* ---------- defaults ---------------------------------------
     Every option the separation reads, with the value the plan fixed. The
     hosts spread these under their own dial names. */
  const DEFAULTS = {
    /* plates & stock */
    inks: null,          // ordered plate list (drum order); null = resolved from ink/ink2/paper — see resolveInks
    ink: 'pink', ink2: null, paper: 'day',
    stock: null,         // stock key or hex; null = the press's default for this paper — see resolveStock
    opaque: null,        // null = decide from the stock's darkness
    /* separation — `sepBoost` pushes chroma toward the ink gamut before the
       solve; 1.15 now that the solver reproduces tone honestly (the
       prototype's 1.45 was compensating for the density/coverage mismatch).
       `sepGCR` and `tac` are null = the paper decides: day runs 0.2 / 2.2,
       night presses harder at 0.12 / 2.8 so the black plate is not rationed
       by the ink limit and the shadows reach the Night surface. */
    sepGCR: null, sepBoost: 1.15, tac: null,
    contrast: 1, brightness: 0, saturation: 1, invertSource: false,
    snap: 0,             // > 0 = a drawn, flat-ink source: snap inks/tints/knockouts to their plates (see separate)
    /* screen */
    screen: 'fm', shape: 'chain', pitch: 9, grainPitch: 0.5, levels: 0,
    angles: null, screens: null, pitches: null,
    /* tone transfer */
    gain: 0.8, linear: true, solidity: 0.97, ceiling: 0.98, floor: 0.10, floodCap: 0,
    /* the press */
    drift: 0, driftSeed: 7, skew: 0, stretch: 0, duo: true,
    band: 0, bandPeriod: 90, streak: 0, starve: 0, wet: 0.25,
    pull: 0, run: true, pressOff: false,
    fountain: null, reg: null,
    /* proof */
    only: null, plateGrey: false, flat: false,
    /* scale */
    designW: 520
  };

  /* The plate set when the host has not named one. Day stock runs the accent
     and its partner — the classic two-colour riso. Night is option D: the
     same on CREAM with a BLACK plate ahead of them, so the shadows reach the
     Night surface and the print's darkness tracks the subject's rather than
     being a property of the page. */
  function resolveInks(o, pal) {
    if (Array.isArray(o.inks) && o.inks.length) return o.inks.slice(0, 5);
    const a = o.ink || 'pink';
    const b = o.ink2 || PARTNER[a] || 'blue';
    const list = a === b ? [a] : [a, b];
    return (o.paper === 'night' && a !== 'ink' && b !== 'ink') ? ['ink'].concat(list) : list;
  }
  /* `stock:null` = cream, on either theme (option D). An explicit stock —
     including `night` — is the opaque / screenprint path when it is dark. */
  function resolveStock(o) {
    if (o.stock) return stockHex(o.stock);
    return PAPER.day;
  }

  /* ---------- separate ---------------------------------------
     src: RGBA bytes of the framed, graded, soft-focused photograph, w×h,
     ALREADY composited over the stock (a transparent pixel is paper).
     Returns { plates: Float32Array[N] (coverage 0..1 per pixel), inkHexes,
     paperHex, opaque, o }. Contrast/brightness/saturation are applied here,
     in RGB, before the cube — the same numbers the prototype used.

     `snap` (0..255, off by default) is for re-separating a picture that was
     DRAWN in these inks rather than photographed — what the engine's
     pressThrough hands in. The solve goes wrong at the edge of the gamut: no
     ink here prints a channel as dark as its own hex (solidity, the EPS
     floor), the log-space residual on that channel dominates, and the solver
     recruits other plates to chase it — a flat #fddf00 came back as yellow +
     0.24 black (olive) or + 0.39 red (orange). That is the solver's answer
     exactly, not the LUT's; a finer table does not help.
     So a pixel within `snap` of the line from the stock to an ink (the solid
     or a tint of it), or of the line between two inks (a cutout's soft cut),
     also gets the direct answer — that one plate at the line's fraction, or
     those two plates fitted to it — and it replaces the solve where it
     PRINTS clearly nearer the drawn colour (by more than SNAP_MARGIN).
     Yellow and amber take their own plate; a black, which the solve
     enriches with the other drums and so prints darker and nearer its hex,
     keeps the solve. */
  const SNAP_MARGIN = 4 / 255;
  function snapper(inkHexes, paperHex, opaque, o) {
    const P = hex2rgb(paperHex).map(v => v / 255);
    const C = inkHexes.map(hx => hex2rgb(hx).map(v => v / 255));
    const T = inkHexes.map(inkTrans), N = C.length;
    const segs = [];
    const add = (i, j, A, B) => {
      const D = [B[0] - A[0], B[1] - A[1], B[2] - A[2]], DD = D[0] * D[0] + D[1] * D[1] + D[2] * D[2];
      if (DD > 1e-6) segs.push({ i: i, j: j, A: A, D: D, iDD: 1 / DD });
    };
    for (let j = 0; j < N; j++) add(-1, j, P, C[j]);                     // stock → ink: a tint, ending in the solid
    for (let i = 0; i < N; i++) for (let j = i + 1; j < N; j++) add(i, j, C[i], C[j]);   // ink ↔ ink
    /* what these coverages print — pressPlates' flat path with the press
       curve and wet-on-wet, without the misregistration and the run */
    const tp = pressOpts(o), wet = o.wet, rgb = [0, 0, 0];
    function err(cov, R, G, B) {
      rgb[0] = P[0]; rgb[1] = P[1]; rgb[2] = P[2];
      let wetAcc = 0;
      for (let k = 0; k < N; k++) {
        let ink = press(cov[k], tp);
        if (ink <= 0.002) continue;
        if (wet && wetAcc > 0) ink *= 1 - wet * Math.min(1, wetAcc);
        if (ink <= 0.002) continue;
        wetAcc += ink;
        lay(rgb, ink, T[k], C[k], opaque);
      }
      const d0 = rgb[0] - R, d1 = rgb[1] - G, d2 = rgb[2] - B;
      return d0 * d0 + d1 * d1 + d2 * d2;
    }
    /* the two plates of an ink ↔ ink line, fitted to the drawn colour: a
       coarse grid over both coverages, then a fine one around the best — an
       edge between two inks is an overprint (yellow stays solid while the
       black comes in), not the knockout the line suggests. */
    const cov = new Float64Array(N);
    function fit2(i, j, R, G, B, out) {
      for (let k = 0; k < N; k++) cov[k] = 0;
      let bi = 0, bj = 0, be = Infinity;
      const scan = (ci, cj, half, step) => {
        for (let x = ci - half; x <= ci + half + 1e-9; x += step) for (let y = cj - half; y <= cj + half + 1e-9; y += step) {
          const a = x < 0 ? 0 : x > 1 ? 1 : x, b = y < 0 ? 0 : y > 1 ? 1 : y;
          cov[i] = a; cov[j] = b;
          const e = err(cov, R, G, B);
          if (e < be) { be = e; bi = a; bj = b; }
        }
      };
      scan(0.5, 0.5, 0.5, 1 / 16);
      scan(bi, bj, 1 / 16, 1 / 64);
      for (let k = 0; k < N; k++) out[k] = 0;
      out[i] = bi; out[j] = bj;
      return out;
    }
    return { segs: segs, err: err, fit2: fit2 };
  }
  function separate(src, w, h, opts) {
    const o = Object.assign({}, DEFAULTS, opts || {});
    const night = o.paper === 'night';
    if (o.sepGCR == null) o.sepGCR = night ? 0.12 : 0.2;
    if (o.tac == null) o.tac = night ? 2.8 : 2.2;
    const pal = Object.assign({}, PAL, o.palette || {});
    const inkKeys = resolveInks(o, pal);
    const inkHexes = inkKeys.map(k => inkHex(k, pal));
    const paperHex = resolveStock(o);
    const P = hex2rgb(paperHex);
    const opaque = o.opaque != null ? !!o.opaque : (P[0] + P[1] + P[2] < 340);
    const lut = sepLUT(inkHexes, paperHex, o.sepGCR, o.tac, o.sepBoost, opaque, o.solidity);
    const N = inkHexes.length;
    const plates = []; for (let i = 0; i < N; i++) plates.push(new Float32Array(w * h));
    const S = LUT_N - 1, ct = o.contrast != null ? o.contrast : 1, br = o.brightness || 0, sat = o.saturation != null ? o.saturation : 1;
    const dR = LUT_N * LUT_N * N, dG = LUT_N * N, dB = N;
    const inv = !!o.invertSource, grade = (ct !== 1 || br !== 0 || sat !== 1);
    const snap = o.snap > 0 ? snapper(inkHexes, paperHex, opaque, o) : null;
    const snap2 = snap ? (o.snap / 255) * (o.snap / 255) : 0;
    const solved = new Float64Array(N), snapped = new Float64Array(N);
    /* a drawn picture has few colours and the snap is dear: its answers are
       kept per 8-bit colour (only where the bytes ARE the colour) */
    const memo = snap ? new Map() : null;
    for (let p = 0, i = 0; p < w * h; p++, i += 4) {
      let R = src[i] / 255, G = src[i + 1] / 255, B = src[i + 2] / 255;
      const A = src[i + 3];
      if (A < 255) {                                    // transparent = paper shows
        const t = A / 255;
        R = R * t + (P[0] / 255) * (1 - t); G = G * t + (P[1] / 255) * (1 - t); B = B * t + (P[2] / 255) * (1 - t);
      }
      if (inv) { R = 1 - R; G = 1 - G; B = 1 - B; }
      if (grade) {
        if (sat !== 1) { const y = 0.299 * R + 0.587 * G + 0.114 * B; R = y + (R - y) * sat; G = y + (G - y) * sat; B = y + (B - y) * sat; }
        R = (R - 0.5) * ct + 0.5 + br; G = (G - 0.5) * ct + 0.5 + br; B = (B - 0.5) * ct + 0.5 + br;
        R = R < 0 ? 0 : R > 1 ? 1 : R; G = G < 0 ? 0 : G > 1 ? 1 : G; B = B < 0 ? 0 : B > 1 ? 1 : B;
      }
      let key = -1;
      if (memo && A === 255 && !inv && !grade) {
        key = (src[i] << 16) | (src[i + 1] << 8) | src[i + 2];
        const hit = memo.get(key);
        if (hit) { for (let k = 0; k < N; k++) plates[k][p] = hit[k]; continue; }
      }
      const fr = R * S, fg = G * S, fb = B * S;
      const ir = Math.min(S - 1, fr | 0), ig = Math.min(S - 1, fg | 0), ib = Math.min(S - 1, fb | 0);
      const tr = fr - ir, tg = fg - ig, tb = fb - ib;
      const base = ((ir * LUT_N + ig) * LUT_N + ib) * N;
      for (let k = 0; k < N; k++) {
        const c000 = lut[base + k], c001 = lut[base + dB + k];
        const c010 = lut[base + dG + k], c011 = lut[base + dG + dB + k];
        const c100 = lut[base + dR + k], c101 = lut[base + dR + dB + k];
        const c110 = lut[base + dR + dG + k], c111 = lut[base + dR + dG + dB + k];
        const c00 = c000 + (c001 - c000) * tb, c01 = c010 + (c011 - c010) * tb;
        const c10 = c100 + (c101 - c100) * tb, c11 = c110 + (c111 - c110) * tb;
        const c0 = c00 + (c01 - c00) * tg, c1 = c10 + (c11 - c10) * tg;
        plates[k][p] = c0 + (c1 - c0) * tr;
      }
      if (snap) {                                       // a flat ink, a tint of one, or a two-ink edge
        let best = -1, bt = 0, bd = snap2;
        for (let s = 0; s < snap.segs.length; s++) {
          const g = snap.segs[s], e0 = R - g.A[0], e1 = G - g.A[1], e2 = B - g.A[2];
          let t = (e0 * g.D[0] + e1 * g.D[1] + e2 * g.D[2]) * g.iDD;
          t = t < 0 ? 0 : t > 1 ? 1 : t;
          const r0 = e0 - t * g.D[0], r1 = e1 - t * g.D[1], r2 = e2 - t * g.D[2];
          const d = r0 * r0 + r1 * r1 + r2 * r2;
          if (d <= bd) { bd = d; best = s; bt = t; }
        }
        if (best >= 0) {
          const g = snap.segs[best];
          for (let k = 0; k < N; k++) { solved[k] = plates[k][p]; snapped[k] = 0; }
          if (g.i < 0) snapped[g.j] = bt;                // a tint: the plate at the line's fraction
          else snap.fit2(g.i, g.j, R, G, B, snapped);
          /* take it only where it prints clearly nearer the drawn colour —
             where the solve is a few levels off it stays, so a ramp it
             already gets right keeps its plates */
          if (Math.sqrt(snap.err(solved, R, G, B)) - Math.sqrt(snap.err(snapped, R, G, B)) > SNAP_MARGIN) for (let k = 0; k < N; k++) plates[k][p] = snapped[k];
        }
        if (key >= 0) {
          if (memo.size >= 1 << 18) memo.clear();
          const keep = new Float32Array(N); for (let k = 0; k < N; k++) keep[k] = plates[k][p];
          memo.set(key, keep);
        }
      }
    }
    return { plates: plates, inkKeys: inkKeys, inkHexes: inkHexes, paperHex: paperHex, opaque: opaque, o: o };
  }

  /* ---------- the press --------------------------------------
     Screen every plate, register it, run it through the press curve, and
     stack it on the sheet. `sep` is what separate() returned (or anything
     with the same shape — a retrofitted treatment can hand in its own
     plates). Writes RGBA into `out` (w*h*4 bytes) and returns it. */
  function pressPlates(sep, w, h, out) {
    const o = sep.o, N = sep.plates.length, plates = sep.plates;
    const opaque = sep.opaque, P = hex2rgb(sep.paperHex);
    const pal = Object.assign({}, PAL, o.palette || {});
    const K = w / (o.designW || 520);
    const off = !!o.pressOff;                              // draft render: the idealised sheet
    const pull = off ? 0 : (o.pull | 0);
    const RUN = runModel(pull, o.run);
    const tp = pressOpts(o); tp.wear = RUN.wear; tp.density = RUN.density;

    const ang = o.angles || angleSet(sep.inkHexes);
    const cell = Math.max(2, o.pitch * K);
    const T = sep.inkHexes.map(inkTrans);
    const C = sep.inkHexes.map(hx => { const c = hex2rgb(hx); return [c[0] / 255, c[1] / 255, c[2] / 255]; });
    const regs = o.reg || (off ? null : regSet(N, o, w, h, K, RUN));
    const noReg = { dx: 0, dy: 0, rot: 0, skew: 0, sy: 1 };

    /* the drum: density pulses once per revolution; a dry roller streaks
       down the length of the sheet in the same place on every copy. Both
       belong to the PLATE, before the stack, which is why they tint. */
    const tireOn = RUN.tire > 0.01;
    const tireNz = tireOn ? valueNoise(w, h, Math.max(6, 16 * K), 0x71BE) : null;
    const bandOn = !off && o.band > 0, starveOn = !off && o.starve > 0, streakOn = !off && o.streak > 0;
    const bandPx = Math.max(8, o.bandPeriod * K);
    const starveNz = starveOn ? valueNoise(w, h, Math.max(24, 70 * K), 0xB17E + pull * 131) : null;
    let streakT = null;
    if (streakOn) {
      streakT = [];
      for (let k = 0; k < N; k++) {
        const nz = valueNoise(w, 2, Math.max(10, 30 * K), 0x57EA + k * 977);
        const col = new Float32Array(w);
        for (let x = 0; x < w; x++) { const v = nz(x, 0); col[x] = 1 - o.streak * 0.7 * v * v; }
        streakT.push(col);
      }
    }

    const pre = [];
    for (let k = 0; k < N; k++) {
      const a = ang[k % ang.length] * Math.PI / 180;
      const ft = o.fountain && o.fountain[k];
      let fT = null, fC = null, fc = 0, fs = 0, fD = 1;
      if (ft && ft.to) {
        const toHex = inkHex(ft.to, pal);
        fT = inkTrans(toHex);
        const c = hex2rgb(toHex); fC = [c[0] / 255, c[1] / 255, c[2] / 255];
        const fa = (ft.angle != null ? ft.angle : 0) * Math.PI / 180;
        fc = Math.cos(fa); fs = Math.sin(fa);
        /* the blend zone widens with every pull — by sheet 50 a split
           fountain that started as two bands is a rainbow */
        const soft = (ft.soft != null ? ft.soft : 1) * (1 + pull * 0.012);
        fD = (w * Math.abs(fc) + h * Math.abs(fs)) / Math.max(0.05, soft) || 1;
      }
      const scr = o.screens ? o.screens[k % o.screens.length] : null;
      const pit = o.pitches ? o.pitches[k % o.pitches.length] : null;
      pre.push({
        cos: Math.cos(a), sin: Math.sin(a), T: T[k], C: C[k],
        reg: regs ? regs[k % regs.length] : noReg,
        phase: k * 2.399 + pull * 0.61, starvePhase: k * 311.7 + pull * 43.1,
        streak: streakT ? streakT[k] : null,
        fT: fT, fC: fC, fc: fc, fs: fs, fD: fD,
        fm: scr ? scr === 'fm' : null,
        cell: pit != null ? Math.max(2, pit * K) : null
      });
    }

    const d = out || new Uint8ClampedArray(w * h * 4);
    const flat = !!o.flat, shape = o.shape, fm = o.screen === 'fm';
    const wet = o.wet, plateGrey = !!o.plateGrey, only = o.only;
    /* the grain grid: `grainPitch` design px per grain cell, so the export
       carries the same grain as the preview (a device-pixel hash would not) */
    const gK = 1 / Math.max(0.05, o.grainPitch * K);
    /* one device pixel of antialiasing on the grain's edge: the field moves
       about half its range per cell, so the edge is ~0.5 per cell in
       threshold units. Under a pixel a cell (the preview) keeps the old
       0.25 — the dot is the pixel there; on an export the edge sharpens
       to the pixel and the dot reads as ink, not as a soft grey square. */
    const gE = Math.min(0.25, Math.max(0.05, 0.5 * gK));
    const rgb = [0, 0, 0], xy = [0, 0];

    for (let y = 0, p = 0; y < h; y++) {
      for (let x = 0; x < w; x++, p++) {
        rgb[0] = P[0] / 255; rgb[1] = P[1] / 255; rgb[2] = P[2] / 255;
        let wetAcc = 0;                                   // ink already on the sheet here
        for (let k = 0; k < N; k++) {
          if (only != null && k !== only) continue;
          const pr = pre[k], rg = pr.reg;
          let px = x, py = y;
          if (rg !== noReg) { regXY(x, y, w, h, rg, xy); px = xy[0]; py = xy[1]; }
          const qx = px < 0 ? 0 : px > w - 1 ? w - 1 : px | 0;
          const qy = py < 0 ? 0 : py > h - 1 ? h - 1 : py | 0;
          let cov = press(plates[k][qy * w + qx], tp);
          if (cov <= 0.002) continue;
          /* wet-on-wet: a later drum lays its ink onto an oily sheet and
             less of it transfers, which is why swapping two inks changes
             the colour of the overprint */
          if (wet && wetAcc > 0) cov *= 1 - wet * Math.min(1, wetAcc);
          if (pr.streak) cov *= pr.streak[x];
          if (bandOn) cov *= 1 - o.band * 0.5 * (1 + Math.cos(6.2831853 * y / bandPx + pr.phase));
          if (starveOn) cov *= 1 - o.starve * starveNz(x + pr.starvePhase, y);
          if (cov <= 0.002) continue;

          let ink;
          if (flat) ink = cov;
          else {
            const kfm = pr.fm != null ? pr.fm : fm;
            const kcell = pr.cell != null ? pr.cell : cell;
            let t, e;
            if (kfm) { t = blueSmooth(px * gK + k * 17, py * gK + k * 29); e = gE; }
            else {
              const u = (px * pr.cos - py * pr.sin) / kcell, v = (px * pr.sin + py * pr.cos) / kcell;
              t = spot(shape, u, v);
              e = 1 / kcell * 1.6 + 0.02;                 // one screen-pixel of antialiasing
            }
            ink = (cov - t) / e + 0.5;
            ink = ink < 0 ? 0 : ink > 1 ? 1 : ink;
          }
          if (ink <= 0.002) continue;
          wetAcc += ink;

          /* split fountain — ONE drum loaded with two inks that blend
             across it, so the colour changes with where you are on the
             sheet, not with what the picture is doing */
          let cc = pr.C, tt = pr.T;
          if (pr.fT) {
            let f = 0.5 + ((x - w / 2) * pr.fc + (y - h / 2) * pr.fs) / pr.fD;
            f = f < 0 ? 0 : f > 1 ? 1 : f;
            cc = [cc[0] + (pr.fC[0] - cc[0]) * f, cc[1] + (pr.fC[1] - cc[1]) * f, cc[2] + (pr.fC[2] - cc[2]) * f];
            tt = [tt[0] + (pr.fT[0] - tt[0]) * f, tt[1] + (pr.fT[1] - tt[1]) * f, tt[2] + (pr.fT[2] - tt[2]) * f];
          }
          if (plateGrey) { const u = 1 - ink; rgb[0] *= u; rgb[1] *= u; rgb[2] *= u; }   // the proof sheet a shop pulls
          else lay(rgb, ink, tt, cc, opaque);
        }
        /* the tires ride the head of the sheet, so what they carry lands
           there — smeared along the feed, strongest at the lead edge, and
           building with every copy pulled */
        if (tireOn) {
          const head = 1 - ramp(0.02, 0.16, y / h);
          if (head > 0.002) {
            const t = RUN.tire * head * Math.pow(tireNz(x, y * 0.25), 2.2) * 0.55;
            if (t > 0.002) { rgb[0] *= 1 - t * 0.75; rgb[1] *= 1 - t * 0.8; rgb[2] *= 1 - t * 0.85; }
          }
        }
        const i = p << 2;
        d[i] = rgb[0] * 255; d[i + 1] = rgb[1] * 255; d[i + 2] = rgb[2] * 255; d[i + 3] = 255;
      }
    }
    if (plateGrey) {                                     // a proof is paper-white, not stock-coloured
      for (let i = 0; i < d.length; i += 4) {
        const g = (0.299 * d[i] + 0.587 * d[i + 1] + 0.114 * d[i + 2]) / (0.299 * P[0] + 0.587 * P[1] + 0.114 * P[2]) * 255;
        d[i] = d[i + 1] = d[i + 2] = g > 255 ? 255 : g;
      }
    }
    return d;
  }

  /* separate + press in one call — the whole treatment. */
  function render(src, w, h, opts, out) {
    return pressPlates(separate(src, w, h, opts), w, h, out);
  }

  /* ---------- for the retrofit -------------------------------
     A two-ink (or N-ink) stack of coverage buffers a treatment already has —
     halftone `two`, off-register, overprint — pressed with real registration
     and transmittance instead of canvas `multiply`. `plates` are coverages
     the treatment computed (already screened if it screens). Same options
     as pressPlates minus the screen. */
  function stackPlates(plates, inkHexes, paperHex, w, h, opts, out) {
    const o = Object.assign({}, DEFAULTS, { flat: true }, opts || {});
    const P = hex2rgb(paperHex);
    const opaque = o.opaque != null ? !!o.opaque : (P[0] + P[1] + P[2] < 340);
    return pressPlates({ plates: plates, inkHexes: inkHexes, inkKeys: null, paperHex: paperHex, opaque: opaque, o: o }, w, h, out);
  }

  /* ============================================================
     THE RISO VOICE (rev 5, 19.12.26)
     ============================================================
     Three treatments whose texture comes FROM the picture, after
     Donald's Photoshop move: duplicate, blur, Color Halftone, blend
     over the sharp original. Two scales sit together — big dots
     shaped by the blurred masses, sharp detail on top — and colour
     comes from TONE mapped onto brand inks (a ramp), or from the
     press's own separation of the photo. No grain, no wear, no press
     drift: none of the press simulation above applies to them.

       news     Newsprint — the blurred photo through a round AM screen,
                over a contone under-print, the key ink sharp and fine
       dotline  Dot + line — big colour dots, an XDoG ink drawing,
                the deepest shadows filled solid
       cut      Cut — the photo flattened (Kuwahara), a few steps per
                ink, the in-between steps as dots, lines or a tint

     Ported from the WebGL lab (RealityHQ projects/riso-voice/lab/
     lab.js), maths unchanged. Every length is DESIGN px at a 1000 px
     wide photo (VOICE_W), scaled by K = w / 1000, so a 2–4× export
     prints the structure the preview showed.

     Ink sits as in the lab: a transmittance multiply on the stock in
     LINEAR light (pow 2.2), the ink's own transmittance taken relative
     to the stock — the space the ramps were fitted in. A dark stock
     prints on cream (option D), like the press. */
  const VOICE_W = 1000;
  /* Ramps fitted to Donald's own pieces (19.12.26): each piece's colour was
     measured at eight tone ranks, then solved for brand-ink coverage on
     cream. Stops: [tone 0 dark → 1 light, {ink: coverage}], linearly
     interpolated. COPIED EXACTLY from the lab's RAMPS — do not retune. */
  const RAMPS = {
    dusk: { l: 'Dusk', inks: ['ink', 'purple', 'red', 'yellow'], stops: [
      [0, { ink: .8, purple: 1, red: 1 }], [.3, { ink: .62, purple: 1, red: .95 }], [.44, { ink: .58, purple: .72, red: .92 }], [.56, { ink: .45, purple: .22, red: .8, yellow: .62 }],
      [.68, { red: .9, yellow: .5 }], [.82, { red: .84, yellow: .55 }], [.94, { red: .66, yellow: .56 }], [1, { red: .4, yellow: .55 }]] },
    infra: { l: 'Infrared', inks: ['ink', 'blue', 'pink', 'yellow'], stops: [
      [0, { ink: .85, blue: 1 }], [.1, { ink: .55, blue: 1, pink: .25 }], [.17, { pink: 1, yellow: .55 }], [.31, { pink: .97, yellow: .52 }], [.44, { pink: .88, yellow: .45 }],
      [.56, { pink: .68, yellow: .5 }], [.69, { pink: .52, yellow: .34, ink: .05 }], [.81, { pink: .3, yellow: .28, blue: .08 }], [.94, { yellow: .45, blue: .05 }], [1, { yellow: .3 }]] },
    neon: { l: 'Neon', pair: ['pink', 'red'], inks: ['ink', 'blue', 'pink', 'red'], stops: [
      [0, { ink: .83, blue: 1, pink: .9 }], [.19, { ink: .7, blue: .82, pink: .72, red: .15 }], [.27, { pink: 1, blue: .25, red: .3 }], [.44, { pink: 1, red: .47 }], [.56, { pink: .88, red: .8 }],
      [.69, { pink: .88, red: .65 }], [.81, { pink: .6, red: .57, ink: .12 }], [.94, { red: .6, pink: .08 }], [1, { red: .42 }]] },
    pastel: { l: 'Pastel', inks: ['purple', 'pink', 'blue', 'yellow'], stops: [
      [0, { purple: .7, pink: 1, blue: .5 }], [.19, { purple: .37, pink: .92, blue: .24, yellow: .13 }], [.31, { pink: .24, blue: .51 }], [.44, { blue: .42, yellow: .11 }],
      [.62, { blue: .37, yellow: .07 }], [.81, { blue: .28, yellow: .12 }], [1, { blue: .15, yellow: .22 }]] },
    /* rev 6, 29.12.26 — green and amber get a home, and the ramps learn to
       JUMP: two stops .01 apart are a hard cut, so neighbouring tones land in
       different colours. */
    jungle: { l: 'Jungle', inks: ['ink', 'blue', 'green', 'yellow'], stops: [
      [0, { ink: .9, blue: 1, green: .5 }], [.16, { ink: .35, blue: 1, green: .8 }], [.17, { green: 1, blue: .3 }], [.42, { green: 1, yellow: .35 }], [.43, { green: .55, yellow: 1 }],
      [.66, { green: .2, yellow: 1 }], [.67, { green: .12, yellow: .55 }], [1, { yellow: .22 }]] },
    heat: { l: 'Heat', inks: ['ink', 'red', 'amber'], stops: [
      [0, { ink: 1, red: 1 }], [.18, { ink: .55, red: 1 }], [.19, { red: 1, amber: .6 }], [.4, { red: .72, amber: 1 }], [.41, { red: .12, amber: 1 }], [.72, { amber: .92 }], [.73, { amber: .5 }], [.9, { amber: .28 }], [1, {}]] },
    ice: { l: 'Ice', inks: ['ink', 'purple', 'blue'], stops: [
      [0, { ink: .6, purple: 1, blue: 1 }], [.2, { purple: 1, blue: 1 }], [.38, { purple: .6, blue: 1 }], [.39, { blue: 1 }], [.6, { blue: .72 }], [.61, { blue: .34 }], [.82, { blue: .16 }], [1, {}]] },
    taxi: { l: 'Taxi', inks: ['ink', 'yellow'], stops: [
      [0, { ink: 1, yellow: 1 }], [.36, { ink: .92, yellow: 1 }], [.37, { yellow: 1 }], [.76, { yellow: .95 }], [.77, { yellow: .12 }], [1, {}]] },
    duel: { l: 'Duel', inks: ['blue', 'pink'], stops: [
      [0, { blue: 1, pink: 1 }], [.26, { blue: 1, pink: .85 }], [.27, { blue: 1 }], [.48, { blue: .85 }], [.49, { pink: 1 }], [.74, { pink: .8 }], [.75, { pink: .2 }], [1, {}]] },
    quiet: { l: 'Quiet', inks: ['purple', 'amber', 'green'], stops: [
      [0, { purple: 1 }], [.17, { purple: .9 }], [.18, { purple: .42, green: .3 }], [.34, { purple: .24, green: .2 }], [.35, { purple: .16, amber: .5 }], [.5, { amber: .34 }], [.51, { amber: .14 }], [.66, {}], [1, {}]] },
    negative: { l: 'Negative', inks: ['ink', 'purple', 'pink', 'amber'], stops: [
      [0, { amber: .12 }], [.16, { amber: .5 }], [.17, { amber: 1 }], [.36, { amber: 1, pink: .3 }], [.37, { pink: 1, amber: .4 }], [.6, { pink: 1 }], [.61, { purple: 1, pink: .5 }], [.8, { purple: 1, ink: .3 }], [1, { purple: 1, ink: .92 }]] },
    acid: { l: 'Acid', inks: ['ink', 'green', 'pink', 'yellow'], stops: [
      [0, { ink: 1, green: .6 }], [.13, { ink: .8, green: 1 }], [.14, { green: 1 }], [.3, { green: .95, yellow: .4 }], [.31, { yellow: .9 }], [.45, { yellow: 1 }], [.46, { pink: 1 }], [.68, { pink: .85 }], [.69, { yellow: 1, pink: .1 }], [.86, { yellow: .6 }], [1, { yellow: .1 }]] },
    golden: { l: 'Golden', inks: ['purple', 'red', 'amber'], stops: [
      [0, { purple: 1, red: .7 }], [.14, { purple: 1, red: .3 }], [.32, { purple: .85 }], [.33, { red: .5, amber: 1 }], [.52, { amber: 1, red: .15 }], [.53, { amber: .95 }], [.74, { amber: .7 }], [.75, { purple: .22 }], [.88, { purple: .1 }], [1, {}]] },
    lagoon: { l: 'Lagoon', inks: ['ink', 'purple', 'blue', 'green'], stops: [
      [0, { ink: .7, purple: 1, blue: 1 }], [.18, { ink: .2, purple: .9, blue: 1 }], [.19, { blue: 1, green: .75 }], [.38, { blue: .8, green: .6 }], [.39, { green: .85 }], [.58, { green: .55, blue: .1 }], [.59, { blue: .4 }], [.8, { blue: .2 }], [1, {}]] },
    candy: { l: 'Candy', inks: ['purple', 'blue', 'pink', 'yellow'], stops: [
      [0, { purple: 1, blue: 1 }], [.17, { purple: .6, blue: 1 }], [.18, { blue: .95 }], [.34, { blue: .7 }], [.35, { pink: 1 }], [.55, { pink: .9, yellow: .2 }], [.56, { yellow: 1 }], [.76, { yellow: .85 }], [.77, { blue: .3 }], [.9, { blue: .14 }], [1, {}]] }
  };
  function rampAt(r, t) {
    const st = r.stops; let i = 0; while (i < st.length - 2 && t > st[i + 1][0]) i++;
    const a = st[i][1], b = st[i + 1][1], t0 = st[i][0], t1 = st[i + 1][0];
    const f = Math.min(1, Math.max(0, (t - t0) / (t1 - t0))), o = {};
    for (const k of r.inks) o[k] = (a[k] || 0) * (1 - f) + (b[k] || 0) * f;
    return o;
  }
  /* the dial defaults, by treatment — what a host offers and what an absent
     key means */
  const VOICE_DEFAULTS = {
    ramp: null,
    nwCell: 8, nwSoft: 7, nwUnder: 0.4, nwSplit: 0, nwDots: 'follow', nwKey: 'sharp', nwUnderSrc: 'ink',
    dlCell: 14, dlSoft: 9, dlLine: 1.3, dlDetail: 14, dlClean: 5, dlShadow: 0.2, dlDots: 'tone',
    ctFlat: 7, ctSteps: 2, ctEdges: 0.45, ctCell: 6, ctBetween: 'dot'
  };
  const VOICE_TREATMENTS = ['news', 'dotline', 'cut'];

  /* linear light, as the lab's lin()/srgb(): a plain 2.2 power, tabled */
  const LT_N = 16383, LIN_T = new Float32Array(LT_N + 2), SRGB_T = new Float32Array(LT_N + 2);
  for (let i = 0; i <= LT_N + 1; i++) { const v = Math.min(1, i / LT_N); LIN_T[i] = Math.pow(v, 2.2); SRGB_T[i] = Math.pow(v, 1 / 2.2); }
  function tab(T, v) { if (!(v > 0)) return 0; if (v >= 1) return 1; const f = v * LT_N, i = f | 0; return T[i] + (T[i + 1] - T[i]) * (f - i); }
  function linF(v) { return tab(LIN_T, v); }
  function srgbF(v) { return tab(SRGB_T, v); }
  function rgb01(hex) { const c = hex2rgb(hex); return [c[0] / 255, c[1] / 255, c[2] / 255]; }
  function luma01(hex) { return luma(hex) / 255; }
  function chroma01(hex) { const c = rgb01(hex); return Math.max(c[0], c[1], c[2]) - Math.min(c[0], c[1], c[2]); }
  function byLuma(keys, pal) { return keys.slice().sort((a, b) => luma01(inkHex(a, pal)) - luma01(inkHex(b, pal))); }
  function darkestIdx(hexes) { let d = 0; for (let i = 1; i < hexes.length; i++) if (luma01(hexes[i]) < luma01(hexes[d])) d = i; return d; }

  /* ---- image planes: [R, G, B] Float32Arrays, sRGB 0..1 ---- */
  function planesFrom(src, w, h, paperHex, contrast, bright) {
    const N = w * h, R = new Float32Array(N), G = new Float32Array(N), B = new Float32Array(N);
    const P = rgb01(paperHex), k = contrast != null ? contrast : 1, br = bright || 0, grade = k !== 1 || br !== 0;
    for (let p = 0, i = 0; p < N; p++, i += 4) {
      let r = src[i] / 255, g = src[i + 1] / 255, b = src[i + 2] / 255;
      const A = src[i + 3];
      if (A < 255) { const t = A / 255; r = r * t + P[0] * (1 - t); g = g * t + P[1] * (1 - t); b = b * t + P[2] * (1 - t); }
      if (grade) {
        r = (r - 0.5) * k + 0.5 + br; g = (g - 0.5) * k + 0.5 + br; b = (b - 0.5) * k + 0.5 + br;
        r = r < 0 ? 0 : r > 1 ? 1 : r; g = g < 0 ? 0 : g > 1 ? 1 : g; b = b < 0 ? 0 : b > 1 ? 1 : b;
      }
      R[p] = r; G[p] = g; B[p] = b;
    }
    return [R, G, B];
  }
  function lumaPlane(pl) {
    const R = pl[0], G = pl[1], B = pl[2], N = R.length, L = new Float32Array(N);
    for (let p = 0; p < N; p++) L[p] = 0.299 * R[p] + 0.587 * G[p] + 0.114 * B[p];
    return L;
  }
  /* auto levels — the 1st and 99.5th percentile of luma — and the luma CDF
     the ramps equalise through */
  function voiceLevels(L) {
    const N = L.length, hst = new Float64Array(256);
    for (let p = 0; p < N; p++) { let v = Math.round(L[p] * 255); hst[v < 0 ? 0 : v > 255 ? 255 : v]++; }
    let a = 0, lo = 0, hi = 1;
    for (let i = 0; i < 256; i++) { a += hst[i]; if (a < N * 0.01) lo = i / 255; if (a < N * 0.995) hi = (i + 1) / 255; }
    hi = Math.max(hi, lo + 0.3);
    const cdf = new Float32Array(256); a = 0;
    for (let i = 0; i < 256; i++) { a += hst[i]; cdf[i] = a / N; }
    return { lo: lo, hi: hi, cdf: cdf };
  }
  /* a 256-entry table read like a linearly filtered texture */
  function tex256(T, v, stride, k) {
    const f = (v < 0 ? 0 : v > 1 ? 1 : v) * 255, i = Math.min(254, f | 0), t = f - i;
    return T[i * stride + k] + (T[(i + 1) * stride + k] - T[i * stride + k]) * t;
  }

  /* ---- Gaussian blur, separable. Small σ: the kernel itself, to 2.5σ as
     the lab's; large σ: three box passes (Kovesi), the same curve at O(1) a
     pixel. Edges clamp, as a texture does. Returns a new plane (or the
     input untouched below σ 0.35). ---- */
  function blurPlane(src, w, h, sigma) {
    if (!(sigma >= 0.35)) return src;
    const a = new Float32Array(w * h), b = new Float32Array(w * h);
    if (sigma <= 2) {
      const R = Math.ceil(sigma * 2.5), k = new Float32Array(2 * R + 1); let s = 0;
      for (let i = -R; i <= R; i++) { const v = Math.exp(-i * i / (2 * sigma * sigma)); k[i + R] = v; s += v; }
      for (let i = 0; i < k.length; i++) k[i] /= s;
      /* across: clamped only near the ends; down: whole rows at a time, so
         both passes read memory in order */
      for (let y = 0; y < h; y++) {
        const row = y * w;
        for (let x = 0; x < w; x++) {
          let acc = 0;
          if (x >= R && x < w - R) { const o = row + x - R; for (let i = 0; i <= 2 * R; i++) acc += src[o + i] * k[i]; }
          else for (let i = -R; i <= R; i++) { let xx = x + i; xx = xx < 0 ? 0 : xx >= w ? w - 1 : xx; acc += src[row + xx] * k[i + R]; }
          a[row + x] = acc;
        }
      }
      for (let y = 0; y < h; y++) {
        const row = y * w;
        for (let i = -R; i <= R; i++) {
          let yy = y + i; yy = yy < 0 ? 0 : yy >= h ? h - 1 : yy;
          const o = yy * w, g = k[i + R];
          if (i === -R) for (let x = 0; x < w; x++) b[row + x] = a[o + x] * g;
          else for (let x = 0; x < w; x++) b[row + x] += a[o + x] * g;
        }
      }
      return b;
    }
    const n = 3, wI = Math.sqrt(12 * sigma * sigma / n + 1);
    let wl = Math.floor(wI); if (wl % 2 === 0) wl--;
    const m = Math.round((12 * sigma * sigma - n * wl * wl - 4 * n * wl - 3 * n) / (-4 * wl - 4));
    let cur = src;
    for (let pass = 0; pass < n; pass++) {
      const r = ((pass < m ? wl : wl + 2) - 1) >> 1, dst = pass === 0 ? b : cur;   // cur is ours after the first pass
      boxH(cur, a, w, h, r); boxV(a, dst, w, h, r);
      cur = dst;
    }
    return cur;
  }
  function boxH(src, dst, w, h, r) {
    const inv = 1 / (2 * r + 1);
    for (let y = 0; y < h; y++) {
      const row = y * w; let acc = r * src[row];
      for (let i = 0; i < r; i++) acc += src[row + Math.min(i, w - 1)];
      for (let x = 0; x < w; x++) {
        acc += src[row + Math.min(x + r, w - 1)];
        dst[row + x] = acc * inv;
        acc -= src[row + Math.max(x - r, 0)];
      }
    }
  }
  function boxV(src, dst, w, h, r) {
    const inv = 1 / (2 * r + 1);
    for (let x = 0; x < w; x++) {
      let acc = r * src[x];
      for (let i = 0; i < r; i++) acc += src[Math.min(i, h - 1) * w + x];
      for (let y = 0; y < h; y++) {
        acc += src[Math.min(y + r, h - 1) * w + x];
        dst[y * w + x] = acc * inv;
        acc -= src[Math.max(y - r, 0) * w + x];
      }
    }
  }
  function blurPlanes(pl, w, h, sigma) { return [blurPlane(pl[0], w, h, sigma), blurPlane(pl[1], w, h, sigma), blurPlane(pl[2], w, h, sigma)]; }

  /* ---- resampling, for the Kuwahara's working size ---- */
  function downPlane(src, w, h, ws, hs) {
    const out = new Float32Array(ws * hs);
    for (let Y = 0; Y < hs; Y++) {
      const y0 = Math.floor(Y * h / hs), y1 = Math.max(y0 + 1, Math.floor((Y + 1) * h / hs));
      for (let X = 0; X < ws; X++) {
        const x0 = Math.floor(X * w / ws), x1 = Math.max(x0 + 1, Math.floor((X + 1) * w / ws));
        let s = 0;
        for (let y = y0; y < y1; y++) for (let x = x0; x < x1; x++) s += src[y * w + x];
        out[Y * ws + X] = s / ((y1 - y0) * (x1 - x0));
      }
    }
    return out;
  }
  function bilinear(pl, w, h, fx, fy) {
    fx = fx < 0 ? 0 : fx > w - 1 ? w - 1 : fx; fy = fy < 0 ? 0 : fy > h - 1 ? h - 1 : fy;
    const x0 = fx | 0, y0 = fy | 0, x1 = x0 < w - 1 ? x0 + 1 : x0, y1 = y0 < h - 1 ? y0 + 1 : y0, tx = fx - x0, ty = fy - y0;
    const a = pl[y0 * w + x0], b = pl[y0 * w + x1], c = pl[y1 * w + x0], d = pl[y1 * w + x1];
    return a + (b - a) * tx + (c - a + (d - b - c + a) * tx) * ty;
  }
  function upPlane(src, ws, hs, w, h) {
    const out = new Float32Array(w * h), sx = ws / w, sy = hs / h;
    for (let y = 0, p = 0; y < h; y++) { const fy = (y + 0.5) * sy - 0.5; for (let x = 0; x < w; x++, p++) out[p] = bilinear(src, ws, hs, (x + 0.5) * sx - 0.5, fy); }
    return out;
  }

  /* ---- generalised Kuwahara: eight overlapping sectors of a disc with
     Gaussian radial weights; each sample counts fully for its own sector and
     fades into its two neighbours; each sector is weighted 1/(1+(800·var)^4),
     var summed over RGB. `radii` run in sequence (Cut: r then 0.6r).
     Run at a reduced size so the working radius stays ≤ KUW_R px — the
     same size in design terms at every render scale — then upsampled. ---- */
  const KUW_R = 2.5;
  /* lumaOnly: return the result's luma alone — taken at the working size
     before the upsample (both are linear, so it is the same plane) */
  function kuwahara(pl, w, h, radii, lumaOnly) {
    const s = Math.min(1, KUW_R / Math.max(1e-3, radii[0]));
    let ws = w, hs = h, cur = pl;
    if (s < 1) { ws = Math.max(2, Math.round(w * s)); hs = Math.max(2, Math.round(h * s)); cur = cur.map(c => downPlane(c, w, h, ws, hs)); }
    const k = ws / w;
    for (const r of radii) cur = kuwPass(cur, ws, hs, r * k);
    if (lumaOnly) { const l = lumaPlane(cur); return s < 1 ? upPlane(l, ws, hs, w, h) : l; }
    if (s < 1) cur = cur.map(c => upPlane(c, ws, hs, w, h));
    return cur;
  }
  function kuwPass(pl, w, h, rad) {
    if (!(rad >= 0.5)) return pl;
    const st = Math.max(1, rad / 7), N = Math.min(7, Math.ceil(rad / st));
    /* the offsets and their sector weights, once per pass. A sample feeds
       its own sector fully and ONE neighbour (smoothstep(.5,1,f) and
       1 − smoothstep(0,.5,f) are never both above zero), so each offset is
       one or two (sector, weight) entries; the centre sample feeds all eight
       and is folded into the start values. */
    const OFFS = [], EK = [], EG = [], ES = [0]; let gC = 0;
    const pad = N, pw = w + 2 * pad, ph = h + 2 * pad;
    for (let j = -N; j <= N; j++) for (let i = -N; i <= N; i++) {
      const ox = i * st, oy = j * st, r = Math.hypot(ox, oy); if (r > rad) continue;
      const g = Math.exp(-2 * r * r / (rad * rad));
      if (r < 0.5) { gC = g; continue; }
      let sf = (Math.atan2(oy, ox) / 6.2831853 + 1); sf = (sf - Math.floor(sf)) * 8;
      const f = sf - Math.floor(sf), k0 = Math.floor(sf) % 8, gn = g * smooth(0.5, 1, f), gp = g * (1 - smooth(0, 0.5, f));
      OFFS.push(Math.round(oy) * pw + Math.round(ox));
      EK.push(k0); EG.push(g);
      if (gn > 0) { EK.push((k0 + 1) % 8); EG.push(gn); }
      if (gp > 0) { EK.push((k0 + 7) % 8); EG.push(gp); }
      ES.push(EK.length);
    }
    const M = OFFS.length, OFF = Int32Array.from(OFFS), EKa = Int32Array.from(EK), EGa = Float64Array.from(EG), ESa = Int32Array.from(ES);
    const P = pl.map(c => {
      const o = new Float32Array(pw * ph);
      for (let y = 0; y < ph; y++) { const sy = Math.min(h - 1, Math.max(0, y - pad)); for (let x = 0; x < pw; x++) o[y * pw + x] = c[sy * w + Math.min(w - 1, Math.max(0, x - pad))]; }
      return o;
    });
    const R0 = P[0], R1 = P[1], R2 = P[2];
    const out = [new Float32Array(w * h), new Float32Array(w * h), new Float32Array(w * h)];
    const m0 = new Float64Array(8), m1 = new Float64Array(8), m2 = new Float64Array(8);
    const q0 = new Float64Array(8), q1 = new Float64Array(8), q2 = new Float64Array(8), wt = new Float64Array(8);
    for (let y = 0, p = 0; y < h; y++) {
      for (let x = 0; x < w; x++, p++) {
        const base = (y + pad) * pw + x + pad;
        const c0 = R0[base], c1 = R1[base], c2 = R2[base];
        for (let k = 0; k < 8; k++) { m0[k] = c0 * gC; m1[k] = c1 * gC; m2[k] = c2 * gC; q0[k] = c0 * c0 * gC; q1[k] = c1 * c1 * gC; q2[k] = c2 * c2 * gC; wt[k] = gC; }
        for (let q = 0; q < M; q++) {
          const ix = base + OFF[q], d0 = R0[ix], d1 = R1[ix], d2 = R2[ix], e0 = d0 * d0, e1 = d1 * d1, e2 = d2 * d2;
          for (let e = ESa[q], ee = ESa[q + 1]; e < ee; e++) {
            const k = EKa[e], g = EGa[e];
            m0[k] += d0 * g; m1[k] += d1 * g; m2[k] += d2 * g; q0[k] += e0 * g; q1[k] += e1 * g; q2[k] += e2 * g; wt[k] += g;
          }
        }
        let a0 = 0, a1 = 0, a2 = 0, aw = 0;
        for (let k = 0; k < 8; k++) {
          const W = wt[k]; if (!(W > 0)) continue;
          const u0 = m0[k] / W, u1 = m1[k] / W, u2 = m2[k] / W;
          let v = (q0[k] / W - u0 * u0) + (q1[k] / W - u1 * u1) + (q2[k] / W - u2 * u2); if (v < 0) v = 0;
          const vv = v * 800, a = 1 / (1 + vv * vv * vv * vv);
          a0 += u0 * a; a1 += u1 * a; a2 += u2 * a; aw += a;
        }
        out[0][p] = a0 / aw; out[1][p] = a1 / aw; out[2][p] = a2 / aw;
      }
    }
    return out;
  }

  /* ---- the AM screen: a round dot with a RANK spot function — a cell
     pixel's rank is the fraction of the cell nearer its centre, so a dot of
     coverage a inks exactly area a; dots touch at 78 % and then merge, as
     Photoshop's Color Halftone does, never inverting into a checkerboard.
     Angles by ink luminance (RISO_ANGLES). Antialiased by the rank's
     screen-space derivative. Pixel centres are read y-up, as the lab's
     gl_FragCoord, so every angle turns the way it did there. ---- */
  let RANK = null;
  function rankLUT() {
    if (RANK) return RANK;
    const N = 400, v = new Float32Array(N * N); let i = 0;
    for (let y = 0; y < N; y++) for (let x = 0; x < N; x++) v[i++] = 1 - Math.hypot((x + 0.5) / N - 0.5, (y + 0.5) / N - 0.5) * Math.SQRT2;
    v.sort();
    const out = new Float32Array(1025);
    for (let k = 0; k < 1024; k++) {
      const t = k / 1023; let lo = 0, hi = v.length;
      while (lo < hi) { const mid = (lo + hi) >> 1; if (v[mid] <= t) lo = mid + 1; else hi = mid; }
      out[k] = (v.length - lo) / v.length;
    }
    out[1024] = out[1023];
    return (RANK = out);
  }
  function amScreen(plates, angles, w, h, cell, opt) {
    opt = opt || {};
    const L = rankLUT(), wt = opt.wt != null ? opt.wt : 1, use = opt.use, line = !!opt.line, percell = !!opt.percell && !line;
    /* coverage^wt, tabled (a pow a pixel an ink doubled the screen's cost) */
    let WT = null; if (wt !== 1) { WT = new Float32Array(1026); for (let i = 0; i <= 1025; i++) WT[i] = Math.pow(Math.min(1, i / 1024), wt); }
    /* a screen finer than ~2 px can't be drawn — it aliases into a coarse
       moiré (a small preview, a strip thumbnail). Below 2.5 px it fades to
       its own coverage, the same ink area; at 1.5 px it is all tone. */
    const fade = Math.max(0, Math.min(1, cell - 1.5));
    const masks = [];
    for (let i = 0; i < plates.length; i++) {
      const pl = plates[i];
      if (!pl || (use && !use[i])) { masks.push(null); continue; }
      const an = (angles[i] || 0) * Math.PI / 180, c = Math.cos(an), s = Math.sin(an);
      const m = new Float32Array(w * h), lineFw = 2 * (Math.abs(s) + Math.abs(c)) / cell;
      const ic = c / cell, is = s / cell, Lw = 1023 * Math.SQRT2;
      for (let y = 0, p = 0; y < h; y++) {
        const py = h - y - 0.5;
        let u = (c * 0.5 - s * py) / cell - ic, v = (s * 0.5 + c * py) / cell - is;
        for (let x = 0; x < w; x++, p++) {
          u += ic; v += is;
          let a;
          if (percell) {
            const fu = (Math.floor(u) + 0.5) * cell, fv = (Math.floor(v) + 0.5) * cell;
            a = bilinear(pl, w, h, c * fu + s * fv - 0.5, h - (-s * fu + c * fv) - 0.5);
          } else a = pl[p];
          a = a < 0 ? 0 : a > 1 ? 1 : a;
          if (WT) { const f = a * 1024, k = f | 0; a = WT[k] + (WT[k + 1] - WT[k]) * (f - k); }
          if (a <= 0.004) continue;
          let R, fw;
          if (line) { R = Math.abs(v - Math.floor(v) - 0.5) * 2; fw = lineFw; }
          else {
            const du = u - Math.floor(u) - 0.5, dv = v - Math.floor(v) - 0.5, d = Math.sqrt(du * du + dv * dv);
            const vv = 1 - d * Math.SQRT2, f = (vv < 0 ? 0 : vv) * 1023, k = Math.min(1023, f | 0);
            R = L[k] + (L[k + 1] - L[k]) * (f - k);
            if (d > 1e-6) {
              const gx = (du * ic + dv * is) / d, gy = (dv * ic - du * is) / d;
              fw = Math.abs(L[k + 1] - L[k]) * Lw * ((gx < 0 ? -gx : gx) + (gy < 0 ? -gy : gy));
            } else fw = 0;
            if (fw < 1e-4) fw = 1e-4;
          }
          const o = (a - R) / fw + 0.5, sc = o < 0 ? 0 : o > 1 ? 1 : o;
          m[p] = fade < 1 ? a + (sc - a) * fade : sc;
        }
      }
      masks.push(m);
    }
    return masks;
  }
  /* |∂/∂x| + |∂/∂y| of a plane — the lab's fwidth(), by forward differences */
  function fwAt(a, w, h, x, y, p) {
    const dx = x < w - 1 ? a[p + 1] - a[p] : a[p] - a[p - 1];
    const dy = y < h - 1 ? a[p + w] - a[p] : a[p] - a[p - w];
    return Math.abs(dx) + Math.abs(dy);
  }
  /* coverage quantised to L levels, the step antialiased */
  function quantise(plates, w, h, L) {
    return plates.map(pl => {
      if (!pl) return null;
      const A = new Float32Array(w * h), out = new Float32Array(w * h);
      for (let p = 0; p < A.length; p++) A[p] = pl[p] * L;
      for (let y = 0, p = 0; y < h; y++) for (let x = 0; x < w; x++, p++) {
        const a = A[p], b = Math.floor(a), f = a - b;
        const dx = x < w - 1 ? A[p + 1] - a : a - A[p - 1], dy = y < h - 1 ? A[p + w] - a : a - A[p - w];
        let fw = (dx < 0 ? -dx : dx) + (dy < 0 ? -dy : dy); if (fw < 0.02) fw = 0.02;    // fwAt, inline
        let t = (f - 0.5 + fw) / (2 * fw); t = t < 0 ? 0 : t > 1 ? 1 : t;
        out[p] = (b + t * t * (3 - 2 * t)) / L;
      }
      return out;
    });
  }
  /* XDoG on two blurred lumas: ink where the difference of Gaussians is
     strong, plus a solid shadow fill below `sh` (levelled by lo/hi) */
  function xdog(l1, l2, k, sh, lo, hi) {
    const N = l1.length, out = new Float32Array(N), r = Math.max(1e-6, hi - lo);
    for (let p = 0; p < N; p++) {
      const d = (l2[p] - l1[p]) * k;
      let l = (l1[p] - lo) / r; l = l < 0 ? 0 : l > 1 ? 1 : l;
      const fill = sh > 0 ? 1 - smooth(sh - 0.02, sh + 0.02, l) : 0;
      out[p] = Math.max(smooth(0.06, 0.16, d), fill);
    }
    return out;
  }

  /* ---- the sheet: masks (or tints) of up to five inks plus one line plate,
     over an under-layer, on the stock. Transmittance multiply in linear
     light; the under-layer fades toward the stock by `uamt` in sRGB, as the
     lab's mix(paper, U, uamt). ---- */
  function inkLoss(hex, PL) { const c = rgb01(hex); return [0, 1, 2].map(j => 1 - Math.min(1, Math.max(0.015, linF(c[j]) / PL[j]))); }
  function voiceSheet(masks, hexes, paperHex, w, h, opt, out) {
    opt = opt || {};
    const P = rgb01(paperHex), PL = P.map(linF);
    const ks = hexes.map(hx => inkLoss(hx, PL)), n = masks.length;
    const ln = opt.ln || null, lk = ln ? inkLoss(opt.lnHex || PAL.ink, PL) : null;
    const U = opt.under || null, ua = opt.uamt != null ? opt.uamt : 1;
    const d = out || new Uint8ClampedArray(w * h * 4);
    for (let p = 0, i = 0; p < w * h; p++, i += 4) {
      let T0 = 1, T1 = 1, T2 = 1;
      for (let k = 0; k < n; k++) {
        const M = masks[k]; if (!M) continue; const a = M[p]; if (!(a > 0)) continue;
        const q = ks[k]; T0 *= 1 - a * q[0]; T1 *= 1 - a * q[1]; T2 *= 1 - a * q[2];
      }
      if (ln) { const a = ln[p]; if (a > 0) { T0 *= 1 - a * lk[0]; T1 *= 1 - a * lk[1]; T2 *= 1 - a * lk[2]; } }
      let u0 = PL[0], u1 = PL[1], u2 = PL[2];
      if (U) { u0 = linF(P[0] + (U[0][p] - P[0]) * ua); u1 = linF(P[1] + (U[1][p] - P[1]) * ua); u2 = linF(P[2] + (U[2][p] - P[2]) * ua); }
      d[i] = srgbF(u0 * T0) * 255; d[i + 1] = srgbF(u1 * T1) * 255; d[i + 2] = srgbF(u2 * T2) * 255; d[i + 3] = 255;
    }
    return d;
  }
  /* the coverages printed as a continuous tone (no screen), as planes */
  function voiceContone(cov, hexes, paperHex, w, h) {
    const P = rgb01(paperHex), PL = P.map(linF), ks = hexes.map(hx => inkLoss(hx, PL));
    const N = w * h, R = new Float32Array(N), G = new Float32Array(N), B = new Float32Array(N);
    for (let p = 0; p < N; p++) {
      let T0 = 1, T1 = 1, T2 = 1;
      for (let k = 0; k < cov.length; k++) { const C = cov[k]; if (!C) continue; const a = C[p]; if (!(a > 0)) continue; const q = ks[k]; T0 *= 1 - a * q[0]; T1 *= 1 - a * q[1]; T2 *= 1 - a * q[2]; }
      R[p] = srgbF(PL[0] * T0); G[p] = srgbF(PL[1] * T1); B[p] = srgbF(PL[2] * T2);
    }
    return [R, G, B];
  }

  /* The inks a voice print runs, darkest first for a ramp (the screen angles
     go by luminance), in the host's drum order for photo colour. */
  function voiceRamp(o) {
    let r = o && o.ramp && RAMPS[o.ramp] ? RAMPS[o.ramp] : null;
    if (!r && o && o.inv) r = RAMPS.infra;              // a tone turned over needs a ramp — Photo turns over as Infrared
    return r;
  }
  function voiceInks(o) {
    const r = voiceRamp(o);
    if (r) return byLuma(r.inks);
    const k = (o && Array.isArray(o.inks) && o.inks.length) ? o.inks.slice(0, 5) : ['ink', 'pink'];
    return k;
  }

  /* ---- the three treatments ----
     src: RGBA bytes of the framed photo (soft focus in), w×h.
     o: { treatment, ramp, inv, inks (photo colour, drum order), paperHex,
          sep (separate() options for photo colour), contrast, brightness,
          levelsSrc (RGBA bytes to take the levels from, else src),
          …VOICE_DEFAULTS dials }. Writes RGBA into out. */
  function voiceRender(src, w, h, opts, out) {
    const o = Object.assign({}, VOICE_DEFAULTS, opts || {});
    for (const k in VOICE_DEFAULTS) if (o[k] == null && VOICE_DEFAULTS[k] != null) o[k] = VOICE_DEFAULTS[k];
    if (playOn(o)) return voicePlay(src, w, h, o, out);              // rev 6: swing, split, graphics, the bigger moves
    const K = w / VOICE_W;
    const paperHex = o.paperHex && !isDark(o.paperHex) ? o.paperHex : PAPER.day;   // option D
    const img = planesFrom(src, w, h, paperHex, o.contrast, o.brightness);
    /* levels as the lab takes them: from the picture at 200 px wide, so the
       1st / 99.5th percentiles are of the photo's masses, not its specks —
       and the same at every render size */
    let L0 = lumaPlane(o.levelsSrc ? planesFrom(o.levelsSrc, w, h, paperHex, o.contrast, o.brightness) : img);
    if (w > 200) L0 = downPlane(L0, w, h, 200, Math.max(1, Math.round(200 * h / w)));
    const lv = voiceLevels(L0), LO = lv.lo, HI = lv.hi, cdf = lv.cdf;
    const ramp = voiceRamp(o), inv = !!o.inv;
    const all = voiceInks(o), pal = PAL;
    const hexOf = k => inkHex(k, pal);
    const lumaSrc = lumaPlane(img);

    /* coverage for `keys` from an image (planes) or, for a ramp, its luma */
    const rampTabs = new Map();
    function rampTab(keys) {
      const id = keys.join(); if (rampTabs.has(id)) return rampTabs.get(id);
      const n = keys.length, T = new Float32Array(256 * n);
      for (let i = 0; i < 256; i++) { const c = rampAt(ramp, i / 255); for (let j = 0; j < n; j++) T[i * n + j] = c[keys[j]] || 0; }
      rampTabs.set(id, T); return T;
    }
    /* luma → each plate's coverage, through the levels, the equalisation
       and the ramp, tabled finely (4097 steps) — one lookup a pixel a plate */
    const lumaTabs = new Map();
    function lumaTab(keys) {
      const id = keys.join(); if (lumaTabs.has(id)) return lumaTabs.get(id);
      const T = rampTab(keys), n = keys.length, Y = new Float32Array(4097 * n), r = Math.max(1e-6, HI - LO);
      for (let i = 0; i <= 4096; i++) {
        const y = i / 4096; let l = (y - LO) / r; l = l < 0 ? 0 : l > 1 ? 1 : l;
        l = l + (tex256(cdf, y, 1, 0) - l) * 0.75;
        if (inv) l = 1 - l;
        for (let j = 0; j < n; j++) Y[i * n + j] = tex256(T, l, n, j);
      }
      lumaTabs.set(id, Y); return Y;
    }
    function cover(planes, lumaP, keys) {
      const N = w * h;
      if (ramp) {
        const L = lumaP || lumaPlane(planes), Y = lumaTab(keys), n = keys.length, plates = [];
        for (let j = 0; j < n; j++) plates.push(new Float32Array(N));
        for (let p = 0; p < N; p++) {
          let f = L[p] * 4096; f = f < 0 ? 0 : f > 4096 ? 4096 : f;
          const i = Math.min(4095, f | 0), t = f - i, a = i * n, b = a + n;
          for (let j = 0; j < n; j++) plates[j][p] = Y[a + j] + (Y[b + j] - Y[a + j]) * t;
        }
        return plates;
      }
      /* photo colour: the press's own separation of the levelled picture */
      const bytes = new Uint8ClampedArray(N * 4), r = Math.max(1e-6, HI - LO);
      for (let p = 0, i = 0; p < N; p++, i += 4) {
        bytes[i] = (planes[0][p] - LO) / r * 255; bytes[i + 1] = (planes[1][p] - LO) / r * 255; bytes[i + 2] = (planes[2][p] - LO) / r * 255; bytes[i + 3] = 255;
      }
      const so = Object.assign({}, o.sep || {}, { inks: keys, ink: keys[0], stock: paperHex, opaque: false,
        contrast: 1, brightness: 0, saturation: 1, invertSource: false, snap: 0 });
      return separate(bytes, w, h, so).plates;
    }
    /* the photo blurred by σ (design px): planes for photo colour, luma alone for a ramp */
    const blurred = (sig) => ramp ? { planes: null, luma: blurPlane(lumaSrc, w, h, sig * K) } : { planes: blurPlanes(img, w, h, sig * K), luma: null };
    const anglesOf = keys => angleSet(keys.map(hexOf));
    let masks, keys, ln = null, lnHex = null, under = null, uamt = 1;

    if (o.treatment === 'dotline') {
      const lk = all.indexOf('ink') >= 0 ? 'ink' : all[darkestIdx(all.map(hexOf))];
      keys = (all.length > 1 && all.indexOf('ink') >= 0) ? all.filter(k => k !== 'ink') : all;
      const ang = anglesOf(keys), cell = o.dlCell * K;
      if (o.dlDots === 'benday') {
        const kimg = kuwahara(img, w, h, [Math.min(16, Math.max(3, o.dlSoft * 0.7)) * K]);
        masks = amScreen(quantise(cover(kimg, null, keys), w, h, 3), ang, w, h, cell, { wt: 1 });
      } else {
        const b = blurred(o.dlSoft);
        masks = amScreen(cover(b.planes, b.luma, keys), ang, w, h, cell, { wt: 1.1 });
      }
      const ls = o.dlClean > 0 ? kuwahara(img, w, h, [o.dlClean * K], true) : lumaSrc;
      ln = xdog(blurPlane(ls, w, h, o.dlLine * K), blurPlane(ls, w, h, o.dlLine * 1.6 * K), o.dlDetail, o.dlShadow, LO, HI);
      lnHex = hexOf(lk);
    } else if (o.treatment === 'cut') {
      keys = all;
      const kimg = kuwahara(img, w, h, [o.ctFlat * K, o.ctFlat * 0.6 * K]);
      const q = quantise(cover(kimg, null, keys), w, h, Math.max(1, Math.round(o.ctSteps)));
      masks = o.ctBetween === 'flat' ? q : amScreen(q, anglesOf(keys), w, h, o.ctCell * K, { wt: 1, line: o.ctBetween === 'line' });
      if (o.ctEdges > 0) {
        const lk = lumaPlane(kimg);
        ln = xdog(blurPlane(lk, w, h, 1 * K), blurPlane(lk, w, h, 1.6 * K), o.ctEdges * 30, 0, 0, 1);
        lnHex = hexOf(keys[darkestIdx(keys.map(hexOf))]);
      }
    } else {                                                          // news — Newsprint
      keys = all;
      const hexes = keys.map(hexOf), ang = anglesOf(keys), dk = darkestIdx(hexes);
      const sharp = o.nwKey !== 'dots' && keys.length > 1;
      const use = keys.map((_, i) => (sharp && i === dk) ? 0 : 1);
      const cell = o.nwCell * K, b = blurred(o.nwSoft);
      masks = amScreen(cover(b.planes, b.luma, keys), ang, w, h, cell, { wt: 1, percell: o.nwDots === 'round', use: use });
      const src2 = o.nwUnderSrc || 'ink';
      const cs = (sharp || src2 === 'ink' || o.nwSplit > 0) ? cover(img, lumaSrc, keys) : null;
      if (o.nwSplit > 0) {
        /* the lights keep the big soft dots, the darks print sharp in a fine screen */
        const f = amScreen(cs, ang, w, h, Math.max(2.5, o.nwCell * 0.4) * K, { wt: 1, use: use });
        const tone = blurPlane(lumaSrc, w, h, 4 * K), thr = 1 - o.nwSplit, r = Math.max(1e-6, HI - LO);
        const D = new Float32Array(w * h);
        for (let p = 0; p < D.length; p++) { let l = (tone[p] - LO) / r; l = l < 0 ? 0 : l > 1 ? 1 : l; D[p] = l - thr; }
        for (let y = 0, p = 0; y < h; y++) for (let x = 0; x < w; x++, p++) {
          let wg = D[p] / Math.max(fwAt(D, w, h, x, y, p), 1e-3) + 0.5; wg = wg < 0 ? 0 : wg > 1 ? 1 : wg;
          for (let k = 0; k < masks.length; k++) { const A = f[k], B = masks[k]; if (!A && !B) continue;
            const av = A ? A[p] : 0, bv = B ? B[p] : 0; if (!masks[k]) masks[k] = new Float32Array(w * h); masks[k][p] = av + (bv - av) * wg; }
        }
      }
      /* the key plate: the darkest ink, from the sharp picture, in a fine 45° screen */
      if (sharp) {
        const one = keys.map((_, i) => i === dk ? cs[i] : null);
        ln = amScreen(one, ang, w, h, Math.max(2.5, o.nwCell * 0.35) * K, { wt: 1 })[dk];
        lnHex = hexes[dk];
      }
      if (src2 === 'photo') under = img;
      else if (src2 === 'ink') under = voiceContone(cs, hexes, paperHex, w, h);
      uamt = o.nwUnder;
    }
    return voiceSheet(masks, keys.map(hexOf), paperHex, w, h, { ln: ln, lnHex: lnHex, under: under, uamt: uamt }, out);
  }

  /* ============================================================
     THE VOICE AT PLAY (rev 6, 29.12.26)
     ============================================================
     Donald: "more gradient/color options, and bigger and bolder swings —
     maybe procedural graphical elements like lines or boxes blended in by
     seed to the image". One pass, many schemes: every pixel looks up the
     STYLE that covers it — which ramp, which way up, what size of dot, or
     no print at all — so a box, a bar or the picture's own dark mass
     prints differently from its neighbour, in register, for the price of
     one print. Every shape is an ACT on the print, never a sticker over it.

       gfxText   where type sits: the picture there prints in the scheme's
                 darkest inks, so cream type reads and nothing is hidden
       swing     one dial: tone contrast, harder jumps, dots further apart
       duet      the second ramp takes over: fade · cut (across the frame)
                 or mass (one scheme behind, one in front)
       gfx       a layout of 2–5 shapes dealt by seed; each does one act
       jump      the ground behind prints in enormous dots
       massFlat  the darkest or lightest mass goes flat, one solid ink
       stepRepeat the print stepped 2–4 times, each in the next ramp
       plateOff  one ink's plate moved a long way, on purpose

     All off by default: voiceRender only comes here when one is on, so an
     older photo prints through the path above, untouched. Lengths are
     design px at VOICE_W; seeds never read the pixel size. ---- */
  const PLAY_DEFAULTS = {
    swing: 0, ramp2: null, duet: 'none', duetAngle: 90, duetAt: 0.5,
    gfx: 'none', gfxSeed: 1, gfxAct: 'auto', gfxGrid: null, gfxText: null,
    jump: 0, massFlat: 'none', massInk: null,
    stepRepeat: 1, plateOff: 0, plateAngle: 20
  };
  const GFX_LAYOUTS = ['blocks', 'columns', 'sun', 'curtain', 'cross', 'grid', 'horizon', 'rings', 'window'];
  const GFX_ACTS = ['turn', 'ramp2', 'big', 'one', 'bare', 'grey', 'solid', 'line', 'zoom'];
  /* second ramps that read as a different scheme beside the first */
  const RAMP_MATES = {
    dusk: ['lagoon', 'ice', 'taxi'], infra: ['jungle', 'ice', 'taxi'], neon: ['taxi', 'lagoon', 'ice'], pastel: ['taxi', 'jungle', 'lagoon'],
    jungle: ['infra', 'heat', 'duel'], heat: ['ice', 'lagoon', 'jungle'], ice: ['heat', 'infra', 'golden'], taxi: ['infra', 'duel', 'ice'],
    duel: ['taxi', 'jungle', 'lagoon'], quiet: ['heat', 'infra', 'golden'], negative: ['lagoon', 'jungle', 'ice'], acid: ['ice', 'lagoon', 'taxi'],
    golden: ['ice', 'lagoon', 'jungle'], lagoon: ['heat', 'infra', 'golden'], candy: ['taxi', 'jungle', 'ice']
  };
  function mateOf(k, i) { const m = (RAMP_MATES[k] || ['infra', 'jungle', 'ice']).filter(q => RAMPS[q]); return m[(i || 0) % m.length]; }
  function playOn(o) {
    return o.swing > 0 || (o.duet && o.duet !== 'none') || (o.gfx && o.gfx !== 'none') || !!(o.gfxText && o.gfxText.length) || o.jump > 0 || (o.massFlat && o.massFlat !== 'none') || o.stepRepeat > 1 || o.plateOff > 0;
  }
  const c01 = v => v < 0 ? 0 : v > 1 ? 1 : v;

  /* ---- the shapes: composed, not scattered. A module is a twelfth of the
     width (or the poster's own grid); every layout has one big thing, one
     medium, one small, off centre, and something running off the sheet.
     Units: modules, origin top left. ---- */
  function gfxLayout(name, seed, W, H, grid, act) {
    const rnd = mulberry32(0x6F7A + (seed | 0) * 7919), m = grid && grid.step > 0 ? grid.step : W / 12;
    const ox = grid ? grid.ox || 0 : 0, oy = grid ? grid.oy || 0 : 0;
    const C = W / m, R = H / m, S = [];
    const ri = (a, b) => a + Math.floor(rnd() * (b - a + 1)), pick = a => a[Math.floor(rnd() * a.length)];
    const fx = rnd() < 0.5, fy = rnd() < 0.5;
    /* acts by size: the big shape changes the scheme, the medium one the
       texture or an ink, the small one is a full stop */
    const big = pick(['turn', 'ramp2', 'turn', 'ramp2', 'big', 'one']);
    const med = pick(['solid', 'big', 'line', 'turn', 'zoom', 'solid'].filter(a => a !== big));
    const sml = pick(['flat', 'bare', 'grey', 'flat', 'zoom'].filter(a => a !== med)), hide = rnd() < 0.5;
    const add = (role, s) => { s.act = act && act !== 'auto' ? act : (s.act || (role === 'big' ? big : role === 'med' ? med : sml)); s.role = role; if (s.t === 'box' && s.act === 'flat' && !s.dark) s.act = 'solid'; S.push(s); };
    const box = (x0, y0, x1, y1, p) => Object.assign({ t: 'box', x0: x0, y0: y0, x1: x1, y1: y1 }, p);
    if (name === 'blocks') {
      const x1 = ri(6, 8), y1 = Math.round(R * 0.6) + ri(-1, 1);
      add('big', box(-1, -1, x1, y1));
      add('med', box(x1 - ri(3, 5), y1 - 1, C + 1, y1 + ri(1, 2)));
      add('sml', rnd() < 0.5 ? { t: 'disc', x: x1 + 2, y: y1 - 4, r: ri(2, 3) / 2 } : { t: 'plus', x: C - 2.5, y: R - 2.5, a: 1.5, b: 0.5 });
    } else if (name === 'columns') {
      const a = ri(1, 2), aw = ri(1, 2), b = ri(6, 8), bw = ri(2, 3);
      add('big', box(a, -1, a + aw, R + 1, { act: 'turn' })); add('big', box(b, -1, b + bw, R + 1, { act: pick(['turn', 'ramp2']) }));
      const s = ri(3, 4), y = Math.round(R * 0.38) + ri(-2, 1);
      add('sml', box(b - s + 1, y, b + 1, y + s, { act: pick(['grey', 'grey', 'zoom']) }));
    } else if (name === 'sun') {
      const r = ri(8, 11) / 2, x = ri(7, 9), y = Math.round(R * 0.32) + ri(-1, 1);
      add('big', { t: 'disc', x: x, y: y, r: r, behind: hide });
      const p = pick([0.5, 1]); add('med', { t: 'bars', x0: -1, y0: Math.round(R * 0.62), x1: C + 1, y1: R + 1, p: p, d: 0.5, dir: 'h', act: pick(['turn', 'solid', 'ramp2']) });
      add('sml', box(1, 1, ri(2, 3), ri(2, 4)));
    } else if (name === 'curtain') {
      add('big', { t: 'bars', x0: 0, y0: 0, x1: C, y1: R, p: pick([0.5, 0.75, 1]), d: 0.5, dir: 'v', behind: true, act: pick(['wash', 'wash', 'bare', 'ramp2', 'turn']) });
      const y = Math.round(R * 0.66) + ri(0, 2); add('med', box(ri(3, 6), y, C + 1, y + ri(1, 2)));
      add('sml', { t: 'disc', x: ri(2, 4), y: ri(3, 5), r: ri(2, 4) / 2 });
    } else if (name === 'cross') {
      const b = ri(1, 2), x = ri(4, 5), y = Math.round(R * 0.4) + ri(-1, 1);
      add('big', { t: 'plus', x: x, y: y, a: 20, b: b });
      add('sml', { t: 'disc', x: x + b + 3, y: y - b - 2.5, r: ri(3, 4) / 2 });
    } else if (name === 'grid') {
      const q = pick([3, 3, 4]); add('big', { t: 'cells', q: q, seed: seed | 0, thr: 0.35 + rnd() * 0.12 });
    } else if (name === 'horizon') {
      const y = Math.round(R * 0.56) + ri(-1, 2);
      add('big', box(-1, y, C + 1, R + 1, { act: act && act !== 'auto' ? act : pick(['turn', 'turn', 'ramp2']) }));
      add('big', { t: 'disc', x: ri(7, 9), y: y + pick([-1, 0, 1]), r: ri(6, 8) / 2, act: 'turn' });
      add('sml', box(1, y - 1, ri(3, 5), y));
    } else if (name === 'rings') {
      add('big', { t: 'rings', x: ri(7, 10), y: Math.round(R * 0.35) + ri(-1, 2), r: ri(6, 9), p: pick([1, 1.5, 2]), d: 0.5, act: pick(['turn', 'ramp2']), behind: hide });
      const y = Math.round(R * 0.74); add('med', box(-1, y, ri(5, 8), y + ri(1, 3)));
    } else {                                                          // window
      add('big', { t: 'frame', m: 0.5, act: 'blur' });
      const s = ri(4, 5), x = ri(3, 4), y = Math.round(R * 0.36) + ri(-1, 2), c = ri(8, 9);
      add('big', box(c, 0.5, c + ri(1, 2), R - 0.5, { act: 'turn' }));
      add('sml', box(x - 0.15, y - 0.15, x + s + 0.15, y + s + 0.15, { act: 'flat', dark: true })); add('sml', box(x, y, x + s, y + s, { act: 'grey' }));
    }
    /* turned round by the seed (a curtain always hangs; a window's frame is a frame) */
    const flipX = fx, flipY = fy && name !== 'curtain' && name !== 'horizon';
    for (const s of S) {
      if (s.t === 'frame' || s.t === 'cells') { s.fx = flipX; s.fy = flipY; continue; }
      if (s.x0 != null) {
        if (flipX) { const a = C - s.x1; s.x1 = C - s.x0; s.x0 = a; }
        if (flipY) { const a = R - s.y1; s.y1 = R - s.y0; s.y0 = a; }
      } else { if (flipX) s.x = C - s.x; if (flipY) s.y = R - s.y; }
    }
    return { m: m, ox: ox, oy: oy, C: C, R: R, shapes: S, rnd: rnd };
  }

  /* one shape → its coverage, handed to put(p, a), a in 0..1 (antialiased) */
  function drawShape(s, G, w, h, K, ends, put) {
    const m = G.m * K, ox = G.ox * K, oy = G.oy * K, X = v => Math.round(v * m + ox), Y = v => Math.round(v * m + oy);
    const rect = (x0, y0, x1, y1) => { x0 = Math.max(0, x0); y0 = Math.max(0, y0); x1 = Math.min(w, x1); y1 = Math.min(h, y1); for (let y = y0; y < y1; y++) for (let x = x0, p = y * w + x0; x < x1; x++, p++) put(p, 1); };
    if (s.t === 'box') rect(X(s.x0), Y(s.y0), X(s.x1), Y(s.y1));
    else if (s.t === 'plus') {
      const x = X(s.x), y = Y(s.y), a = Math.round(s.a * m), b = Math.round(s.b * m);
      rect(x - a, y - b, x + a, y + b); rect(x - b, y - a, x + b, y - b); rect(x - b, y + b, x + b, y + a);
    } else if (s.t === 'disc' || s.t === 'rings') {
      const cx = X(s.x), cy = Y(s.y), r = s.r * m, x0 = Math.max(0, Math.floor(cx - r - 1)), x1 = Math.min(w, Math.ceil(cx + r + 1)), pt = (s.p || 1) * m;
      for (let y = Math.max(0, Math.floor(cy - r - 1)); y < Math.min(h, cy + r + 1); y++) for (let x = x0; x < x1; x++) {
        const d = Math.hypot(x + 0.5 - cx, y + 0.5 - cy); let a = c01(r - d + 0.5);
        if (a > 0 && s.t === 'rings') { const f = d / pt - Math.floor(d / pt); a *= c01(s.d * pt * 0.5 - Math.abs(f - 0.5) * pt + 0.5); }
        if (a > 0) put(y * w + x, a);
      }
    } else if (s.t === 'bars') {
      const v = s.dir === 'v', a0 = v ? s.x0 : s.y0, a1 = v ? s.x1 : s.y1, n = Math.round((a1 - a0) / s.p);
      for (let i = 0; i < n; i++) {
        const q0 = a0 + (i + (1 - s.d) / 2) * s.p, q1 = q0 + s.d * s.p;
        if (v) { let yb = Y(s.y1); if (s.hang && ends) { const e = ends((q0 + q1) / 2 * m / w); if (e < 0.1) continue; yb = Math.min(yb, Math.round(e * h)); } rect(X(q0), Y(s.y0), X(q1), yb); }
        else rect(X(s.x0), Y(q0), X(s.x1), Y(q1));
      }
    } else if (s.t === 'cells') {
      /* a grid with cells missing: dense at one corner, dissolving away */
      const nx = Math.ceil(G.C / s.q), ny = Math.ceil(G.R / s.q), rn = mulberry32(0xCE11 + s.seed * 131);
      for (let j = 0; j < ny; j++) for (let i = 0; i < nx; i++) {
        const u = nx > 1 ? i / (nx - 1) : 0, v = ny > 1 ? j / (ny - 1) : 0, e = ((s.fx ? 1 - u : u) + (s.fy ? 1 - v : v)) / 2;
        if (rn() * 0.5 + e * 0.75 < s.thr + 0.12) rect(X(i * s.q), Y(j * s.q), X((i + 1) * s.q), Y((j + 1) * s.q));
      }
    } else if (s.t === 'frame') {
      const f = Math.round(s.m * m); rect(0, 0, w, f); rect(0, h - f, w, h); rect(0, f, f, h - f); rect(w - f, f, w, h - f);
    }
  }

  const TN = 1024;
  function voicePlay(src, w, h, o, out) {
    for (const k in PLAY_DEFAULTS) if (o[k] == null) o[k] = PLAY_DEFAULTS[k];
    const N = w * h, K = w / VOICE_W, H0 = VOICE_W * h / w, sw = c01(o.swing), tr = o.treatment || 'news';
    const paperHex = o.paperHex && !isDark(o.paperHex) ? o.paperHex : PAPER.day;
    const P = rgb01(paperHex), PL = P.map(linF), lossOf = k => inkLoss(inkHex(k, PAL), PL);
    const img = planesFrom(src, w, h, paperHex, o.contrast, o.brightness), Ls = lumaPlane(img);
    let L0 = o.levelsSrc ? lumaPlane(planesFrom(o.levelsSrc, w, h, paperHex, o.contrast, o.brightness)) : Ls;
    if (w > 200) L0 = downPlane(L0, w, h, 200, Math.max(1, Math.round(200 * h / w)));
    const lv = voiceLevels(L0), LO = lv.lo, HI = lv.hi, cdf = lv.cdf, span = Math.max(1e-6, HI - LO);

    /* the ramps in play. Photo colour prints as Infrared here for now */
    const R1 = o.ramp && RAMPS[o.ramp] ? o.ramp : 'infra';
    const R2 = o.ramp2 && RAMPS[o.ramp2] ? o.ramp2 : mateOf(R1, 0);
    const n = Math.max(1, Math.min(4, o.stepRepeat | 0)), seq = [R1, R2, mateOf(R2, 1) === R1 ? mateOf(R2, 2) : mateOf(R2, 1), mateOf(R1, 2)];

    /* luma → tone: levels, the equalisation, and Swing's contrast */
    const EQ = new Float32Array(4098);
    for (let i = 0; i <= 4096; i++) { const y = i / 4096; let l = c01((y - LO) / span); l += (tex256(cdf, y, 1, 0) - l) * 0.75; EQ[i] = c01(l + (smooth(0.06, 0.94, l) - l) * sw * 0.7); }
    EQ[4097] = EQ[4096];
    const tone = pl => { const t = new Float32Array(N); for (let p = 0; p < N; p++) { const f = c01(pl[p]) * 4096, i = f | 0; t[p] = EQ[i] + (EQ[i + 1] - EQ[i]) * (f - i); } return t; };
    const TS = tone(Ls);
    /* the treatment's own dots, line and under-print */
    let TB, cell0, wt = 1, ln = null, fillP = null, quant = 0, between = 'dot', keyOn = false, under = 0, dropInk = false;
    if (tr === 'dotline') {
      TB = tone(blurPlane(Ls, w, h, o.dlSoft * K)); cell0 = o.dlCell; wt = 1.1; dropInk = true;
      const ls = o.dlClean > 0 ? kuwahara(img, w, h, [o.dlClean * K], true) : Ls;
      fillP = blurPlane(ls, w, h, o.dlLine * K);
      ln = xdog(fillP, blurPlane(ls, w, h, o.dlLine * 1.6 * K), o.dlDetail, 0, LO, HI);
    } else if (tr === 'cut') {
      const lk = kuwahara(img, w, h, [o.ctFlat * K, o.ctFlat * 0.6 * K], true);
      TB = tone(lk); cell0 = o.ctCell; quant = Math.max(1, Math.round(o.ctSteps)); between = o.ctBetween;
      if (o.ctEdges > 0) ln = xdog(blurPlane(lk, w, h, K), blurPlane(lk, w, h, 1.6 * K), o.ctEdges * 30, 0, 0, 1);
    } else { TB = tone(blurPlane(Ls, w, h, o.nwSoft * K)); cell0 = o.nwCell; keyOn = o.nwKey !== 'dots'; under = o.nwUnderSrc === 'paper' ? 0 : o.nwUnder; }

    /* the picture small — 250 across at every size, so masses, hanging bars
       and enormous dots land the same in a thumbnail and an export */
    const ws = Math.min(w, 250), hs = Math.max(1, Math.round(ws * h / w));
    const small = downPlane(Ls, w, h, ws, hs), lev = small.map(v => c01((v - LO) / span));
    const blurS = sig => { let b = blurPlane(small, ws, hs, sig * ws / VOICE_W); const t = new Float32Array(b.length); for (let i = 0; i < t.length; i++) { const f = c01(b[i]) * 4096; t[i] = EQ[f | 0]; } return t; };
    let edgeL = null;
    /* a mass of the picture as a mask with real edges: thresholded soft,
       specks dropped, then pulled back onto the photo by a guided filter */
    function massMask(kind) {
      const tight = kind !== 'back', B = blurPlane(lev, ws, hs, (tight ? 2.2 : 6) * ws / 250), Q = Float32Array.from(B).sort(), M = new Float32Array(B.length);
      let thr, dark;
      if (kind === 'dark') { thr = Q[(Q.length * 0.27) | 0]; dark = true; }
      else if (kind === 'light') { thr = Q[(Q.length * 0.74) | 0]; dark = false; }
      else {                                                          // back: the side of the tone split the top edge belongs to, unless one side is plainly calmer
        const hst = new Float64Array(64); for (const v of B) hst[Math.min(63, (v * 64) | 0)]++;
        let best = -1, wB = 0, sB = 0, sT = 0; for (let i = 0; i < 64; i++) sT += i * hst[i];
        thr = 0.5; for (let i = 0; i < 63; i++) { wB += hst[i]; sB += i * hst[i]; const wF = B.length - wB; if (!wB || !wF) continue; const d = sB / wB - (sT - sB) / wF, v = wB * wF * d * d; if (v > best) { best = v; thr = (i + 1) / 64; } }
        let a = 0, q = Math.max(1, Math.round(hs * 0.16)) * ws; for (let i = 0; i < q; i++) a += B[i] < thr ? 1 : 0;
        dark = a > q / 2;
        let gD = 0, nD = 0, gL = 0, nL = 0;
        for (let y = 1; y < hs; y++) for (let x = 1; x < ws; x++) { const i = y * ws + x, g = Math.min(0.12, Math.abs(lev[i] - lev[i - 1]) + Math.abs(lev[i] - lev[i - ws])); if (B[i] < thr) { gD += g; nD++; } else { gL += g; nL++; } }
        const rD = gD / Math.max(1, nD), rL = gL / Math.max(1, nL); if (rD > rL * 1.2) dark = false; else if (rL > rD * 1.2 && nD > nL * 0.6) dark = true;
      }
      for (let i = 0; i < M.length; i++) { const v = smooth(thr - 0.04, thr + 0.04, B[i]); M[i] = dark ? 1 - v : v; }
      const M2 = blurPlane(M, ws, hs, (tight ? 1.8 : 4) * ws / 250); for (let i = 0; i < M2.length; i++) M2[i] = smooth(0.35, 0.65, M2[i]);
      if (tight) { const seen = new Uint8Array(M2.length), min = M2.length * 0.008, st = []; for (let i = 0; i < M2.length; i++) { if (seen[i] || M2[i] < 0.5) continue; const comp = [i]; seen[i] = 1; st.push(i); while (st.length) { const q = st.pop(), x = q % ws; for (const v of [x > 0 ? q - 1 : -1, x < ws - 1 ? q + 1 : -1, q - ws, q + ws]) if (v >= 0 && v < M2.length && !seen[v] && M2[v] >= 0.5) { seen[v] = 1; st.push(v); comp.push(v); } } if (comp.length < min) for (const v of comp) M2[v] = 0; } }
      const r = Math.max(2, Math.round((tight ? 4 : 7) * ws / 250)), t = new Float32Array(M2.length), bx = a => { const z = new Float32Array(a.length); boxH(a, t, ws, hs, r); boxV(t, z, ws, hs, r); return z; };
      const mul = (a, b) => { const z = new Float32Array(a.length); for (let i = 0; i < z.length; i++) z[i] = a[i] * b[i]; return z; };
      const mI = bx(lev), mP = bx(M2), cIP = bx(mul(lev, M2)), cII = bx(mul(lev, lev)), a = new Float32Array(M2.length), b = new Float32Array(M2.length);
      for (let i = 0; i < a.length; i++) { a[i] = (cIP[i] - mI[i] * mP[i]) / (cII[i] - mI[i] * mI[i] + (tight ? 0.0015 : 0.004)); b[i] = mP[i] - a[i] * mI[i]; }
      const A = upPlane(bx(a), ws, hs, w, h), Bb = upPlane(bx(b), ws, hs, w, h);
      if (!edgeL) edgeL = blurPlane(Ls, w, h, 2 * K);
      const D = new Float32Array(N), z = new Float32Array(N);
      for (let p = 0; p < N; p++) D[p] = A[p] * c01((edgeL[p] - LO) / span) + Bb[p] - 0.5;
      for (let y = 0, p = 0; y < h; y++) for (let x = 0; x < w; x++, p++) z[p] = c01(D[p] / Math.max(fwAt(D, w, h, x, y, p), 1e-3) + 0.5);
      return z;
    }

    /* ---- the layers, bottom to top: each a mask and an act ---- */
    const layers = [], key = new Uint16Array(N), eb = new Uint16Array(N), ew = new Float32Array(N);
    const put = bit => (p, a) => { if (a <= 0.02) return; if (a >= 0.5) key[p] |= bit; if (a < 0.98 && (!eb[p] || Math.abs(a - 0.5) < Math.abs(ew[p] - 0.5))) { eb[p] = bit; ew[p] = a; } };
    const layer = (act, extra) => { layers.push(Object.assign({ act: act }, extra)); return put(1 << (layers.length - 1)); };
    const fill = (mask, f) => { for (let p = 0; p < N; p++) f(p, mask[p]); };
    let back = null; const backM = () => back || (back = massMask('back'));
    if (o.duet === 'mass') fill(backM(), layer('ramp2'));
    else if (o.duet === 'cut') {
      const f = layer('ramp2'), a = o.duetAngle * Math.PI / 180, ca = Math.cos(a), sa = Math.sin(a), at = (Math.abs(ca) * w + Math.abs(sa) * h) * (o.duetAt - 0.5);
      for (let y = 0, p = 0; y < h; y++) for (let x = 0; x < w; x++, p++) f(p, c01((x + 0.5 - w / 2) * ca + (y + 0.5 - h / 2) * sa - at + 0.5));
    }
    if (o.jump > 0) fill(backM(), layer('big', { size: o.jump }));
    else if (sw > 0.05) fill(backM(), layer('swell', { mul: 1 + 2.2 * sw }));
    const rampInks = Array.from(new Set(RAMPS[R1].inks.concat(RAMPS[R2].inks))).filter(k => k !== 'ink');
    const hotOrder = rampInks.slice().sort((a, b) => chroma01(inkHex(b)) - chroma01(inkHex(a)));
    if (o.massFlat !== 'none') fill(massMask(o.massFlat), layer('flat', { ink: o.massInk || (o.massFlat === 'dark' ? hotOrder.find(k => k !== 'yellow' && k !== 'amber') || 'ink' : hotOrder.find(k => k === 'yellow' || k === 'amber' || k === 'pink') || hotOrder[0]) }));
    if (o.gfx !== 'none') {
      const G = gfxLayout(o.gfx, o.gfxSeed, VOICE_W, H0, o.gfxGrid, o.gfxAct);
      const Lh = blurPlane(lev, ws, hs, 3 * ws / 100);
      const ends = u => { const x = Math.min(ws - 1, Math.max(0, Math.floor(u * ws))); let y = 0; while (y < hs && Lh[y * ws + x] > 0.4) y++; return y / hs - 0.02; };
      for (const s of G.shapes) {
        const inks = s.dark ? ['ink'] : hotOrder, f = layer(s.act, { ink: inks[Math.floor(G.rnd() * Math.min(3, inks.length))], shape: s, size: 40 + Math.round(G.rnd() * 3) * 8,
          cx: s.x != null ? s.x * G.m + G.ox : (s.x0 + s.x1) / 2 * G.m + G.ox, cy: s.y != null ? s.y * G.m + G.oy : (s.y0 + s.y1) / 2 * G.m + G.oy });
        const bk = s.behind ? backM() : null;
        drawShape(s, G, w, h, K, ends, bk ? (p, a) => f(p, a * bk[p]) : f);
      }
    }
    if (o.gfxText) { const f = layer('deep'); for (const c of o.gfxText) for (let y = Math.max(0, Math.round(c[1] * h)); y < Math.min(h, Math.round(c[3] * h)); y++) for (let x = Math.max(0, Math.round(c[0] * w)), p = y * w + x; x < Math.min(w, Math.round(c[2] * w)); x++, p++) f(p, 1); }

    /* ---- styles: what a stack of acts prints ---- */
    const luts = new Map();
    /* a ramp under Swing: the blend between stops steepens to a jump, and
       each ink is pushed toward solid or nothing */
    function rampPush(r, t) {
      const st = r.stops; let i = 0; while (i < st.length - 2 && t > st[i + 1][0]) i++;
      let f = c01((t - st[i][0]) / Math.max(1e-6, st[i + 1][0] - st[i][0])); f = c01((f - 0.5) * (1 + 7 * sw * sw) + 0.5);
      const o2 = {}; for (const k of r.inks) { const a = (st[i][1][k] || 0) * (1 - f) + (st[i + 1][1][k] || 0) * f; o2[k] = k === 'ink' ? a * (1 - sw * 0.55 * (1 - smooth(0.6, 0.85, a))) : a < 0.3 ? a * (1 + 0.5 * sw) : a + (1 - a) * smooth(0.3, 0.6, a) * sw * 0.8; }
      return o2;
    }
    function lut(d) {
      const id = [d.ramp, d.inv, d.one, d.fade, d.deep].join(); let L = luts.get(id); if (L) return L;
      const r = RAMPS[d.ramp], r2 = d.fade ? RAMPS[d.fade] : null;
      let keys = d.one ? [d.one] : byLuma(Array.from(new Set(r.inks.concat(r2 ? r2.inks : []))));
      const dark = keys[0], lnInk = d.one ? d.one : keys.indexOf('ink') >= 0 ? 'ink' : dark;
      if (dropInk && keys.length > 1) keys = keys.filter(k => k !== 'ink');
      const nn = keys.length, mk = rr => {
        const cov = new Float32Array((TN + 2) * nn);
        /* deep: the 14 % of the ramp that prints darkest, stretched over every tone */
        let lo = 0; if (d.deep) { let best = 9; for (let q = 0; q <= 43; q++) { let l = 0; for (let e = 0; e < 5; e++) { const c = rampPush(rr, q / 50 + e * 0.035), T = [1, 1, 1]; for (const k in c) { const x = lossOf(k); for (let j = 0; j < 3; j++) T[j] *= 1 - c[k] * x[j]; } l += 0.2126 * T[0] + 0.7152 * T[1] + 0.0722 * T[2]; } if (l < best) { best = l; lo = q / 50; } } }
        for (let i = 0; i <= TN + 1; i++) {
          let t = Math.min(1, i / TN); if (d.inv) t = 1 - t; if (d.deep) t = lo + t * 0.14;
          const c = d.one ? { [d.one]: smooth(0.02, 0.98, 1 - t) } : rampPush(rr, t);
          for (let j = 0; j < nn; j++) { let a = c[keys[j]] || 0; if (quant) a = Math.round(a * quant) / quant; if (wt !== 1) a = Math.pow(a, wt); cov[i * nn + j] = a; }
        }
        return cov;
      };
      L = { keys: keys, n: nn, a: mk(r), b: r2 ? mk(r2) : null, loss: keys.map(lossOf), ang: angleSet(keys.map(k => inkHex(k))), dk: 0, lnLoss: lossOf(lnInk) };
      luts.set(id, L); return L;
    }
    function underOf(L, cov, ua, skip) {
      const U = new Float32Array((TN + 2) * 3);
      for (let i = 0; i <= TN + 1; i++) for (let c = 0; c < 3; c++) { let T = 1; for (let j = 0; j < L.n; j++) if (j !== skip) T *= 1 - cov[i * L.n + j] * L.loss[j][c]; U[i * 3 + c] = linF(P[c] + (srgbF(PL[c] * T) - P[c]) * ua); }
      return U;
    }
    const softs = new Map(), softTone = s => { const q = Math.round(s); if (!softs.has(q)) softs.set(q, blurS(q)); return softs.get(q); };
    const styles = new Map();
    function styleOf(id) {
      let st = styles.get(id); if (st) return st;
      const pn = id >> 12, bits = id & 4095;
      const d = { kind: 0, ramp: seq[pn % seq.length], other: n > 1 ? seq[(pn + 1) % seq.length] : R2, inv: !!o.inv, one: null, cell: cell0 * (1 + 0.45 * sw), big: 0, deep: false, line: between === 'line', ua: under * (1 - 0.35 * sw), key: keyOn, ex: null, z: 1, cx: 0, cy: 0, col: null, col2: null };
      for (let i = 0; i < layers.length; i++) if (bits & (1 << i)) {
        const a = layers[i], act = a.act;
        if (act === 'turn' || act === 'ramp2' || act === 'big' || act === 'one' || act === 'line' || act === 'zoom' || act === 'deep') { if (d.kind) { d.kind = 0; d.one = null; d.ex = null; } }
        if (act === 'turn') d.inv = !d.inv;
        else if (act === 'ramp2') { const q = d.ramp; d.ramp = d.other; d.other = q; }
        else if (act === 'big') { d.big = a.size; }
        else if (act === 'swell') { d.cell *= a.mul; }
        else if (act === 'one') { d.one = a.ink; }
        else if (act === 'line') { d.line = true; d.big = 0; d.cell = Math.max(14, d.cell * 1.6); }
        else if (act === 'zoom') { d.z = 2.4; d.cx = a.cx; d.cy = a.cy; }
        else if (act === 'deep') { d.deep = true; d.one = null; d.ex = null; d.big = 0; d.line = between === 'line'; d.z = 1; d.cell = cell0; }
        else if (act === 'bare') d.kind = 1;
        else if (act === 'grey') { d.kind = 2; d.ex = null; }
        else if (act === 'flat') { d.kind = 3; d.ex = null; d.col = lossOf(a.ink).map((l, c) => PL[c] * (1 - l)); }
        else if (act === 'wash') { d.kind = 4; const sc = moveColours(d.ramp, null, paperHex).light; d.col = rgb01(sc[0]).map(linF); d.col2 = rgb01(sc[1]).map(linF); }
        else if (act === 'blur') { d.kind = 5; d.ex = null; }
        else if (act === 'solid') d.ex = lossOf(a.ink);
      }
      const L = lut({ ramp: d.ramp, inv: d.inv, one: d.one, deep: d.deep, fade: o.duet === 'fade' && !d.one ? d.other : null });
      const cell = (d.big || d.cell) * K, key1 = d.key && !d.big && L.n > 1;
      /* the plate that walks: the most colourful ink that carries weight */
      let pk = -1; if (o.plateOff > 0 && L.n > 1) { let bs = -1; for (let j = 0; j < L.n; j++) { if (L.keys[j] === 'ink') continue; let s = 0; for (let i = 0; i <= TN; i += 8) s += L.a[i * L.n + j]; s *= 0.2 + chroma01(inkHex(L.keys[j])); if (s > bs) { bs = s; pk = j; } } }
      const ua = d.big ? d.ua * 0.35 : d.ua;
      st = { kind: d.kind, n: L.n, a: L.a, b: L.b, l0: Float64Array.from(L.loss.map(l => l[0])), l1: Float64Array.from(L.loss.map(l => l[1])), l2: Float64Array.from(L.loss.map(l => l[2])),
        c: Float64Array.from(L.ang.map(a => Math.cos(a * Math.PI / 180) / cell)), s: Float64Array.from(L.ang.map(a => Math.sin(a * Math.PI / 180) / cell)), cell: cell,
        line: d.line, big: d.big > 0, soft: d.big ? softTone(d.big * 0.3) : null, tint: between === 'flat' && !d.big && !d.line,
        key: key1 ? L.dk : -1, kc: Math.SQRT1_2 / (Math.max(2.5, o.nwCell * 0.35) * K), kcell: Math.max(2.5, o.nwCell * 0.35) * K,
        ua: ua > 0, ud: ua > 0 ? underOf(L, L.a, ua, pk) : null, udb: ua > 0 && L.b ? underOf(L, L.b, ua, pk) : null,
        ln: !!ln && !d.big, ll: L.lnLoss, inv: d.inv, ex: d.ex, z: d.z, cx: d.cx * K, cy: d.cy * K, col: d.col, col2: d.col2, pk: pk, pn: pn };
      styles.set(id, st); return st;
    }

    /* ---- the panels of Repeat: strips of the busiest part, or the whole
       picture four times ---- */
    let pcx = 0.5;
    if (n > 1) { let s = 0, sx = 0; for (let y = 1; y < hs; y++) for (let x = 1; x < ws; x++) { const i = y * ws + x, g = Math.abs(lev[i] - lev[i - 1]) + Math.abs(lev[i] - lev[i - ws]); s += g; sx += g * x; } const hw = 0.5 / Math.max(1, n === 4 ? 1 : n); pcx = Math.min(1 - hw, Math.max(hw, sx / s / ws)); }
    const pw = n === 4 ? w / 2 : w / n, ph = n === 4 ? h / 2 : h;
    const pz = n === 4 ? 2 : 1;
    const offX = Math.round(o.plateOff * w * Math.cos(o.plateAngle * Math.PI / 180)), offY = Math.round(o.plateOff * w * Math.sin(o.plateAngle * Math.PI / 180));
    const fa = o.duetAngle * Math.PI / 180, fca = Math.cos(fa), fsa = Math.sin(fa), fext = Math.abs(fca) * w + Math.abs(fsa) * h, fade = o.duet === 'fade';
    const RK = rankLUT(), aaK = ln || quant || sw > 0;
    const blurRGB = layers.some(l => l.act === 'blur') ? img.map(pl => blurPlane(downPlane(pl, w, h, ws, hs), ws, hs, 18 * ws / VOICE_W)) : null;
    let oR = 0, oG = 0, oB = 0;

    /* round-dot rank → antialiased ink, for one screen */
    function dot(a, u, v, ic, is, cell) {
      const du = u - Math.floor(u) - 0.5, dv = v - Math.floor(v) - 0.5, dd = Math.sqrt(du * du + dv * dv);
      const vv = 1 - dd * Math.SQRT2, f = (vv < 0 ? 0 : vv) * 1023, k = f > 1022 ? 1022 : f | 0, g = RK[k + 1] - RK[k], R = RK[k] + g * (f - k);
      let fw = 1e-4;
      if (dd > 1e-6) { const gx = (du * ic + dv * is) / dd, gy = (dv * ic - du * is) / dd; fw = Math.abs(g) * 1446.7 * ((gx < 0 ? -gx : gx) + (gy < 0 ? -gy : gy)); if (fw < 1e-4) fw = 1e-4; }
      let s = (a - R) / fw + 0.5; s = s < 0 ? 0 : s > 1 ? 1 : s;
      return cell < 2.5 ? a + (s - a) * c01(cell - 1.5) : s;
    }
    function px(st, x, y, p) {
      if (st.kind === 3) { oR = st.col[0]; oG = st.col[1]; oB = st.col[2]; if (st.ex) { oR *= 1 - st.ex[0]; oG *= 1 - st.ex[1]; oB *= 1 - st.ex[2]; } return; }
      if (st.kind === 1 || st.kind === 4) {
        if (st.kind === 1) { oR = PL[0]; oG = PL[1]; oB = PL[2]; } else { const t = y / h; oR = st.col[0] + (st.col2[0] - st.col[0]) * t; oG = st.col[1] + (st.col2[1] - st.col[1]) * t; oB = st.col[2] + (st.col2[2] - st.col[2]) * t; }
        if (st.ex) { oR *= 1 - st.ex[0]; oG *= 1 - st.ex[1]; oB *= 1 - st.ex[2]; } return;
      }
      /* where in the picture this pixel looks */
      let X = x, Y = y, q = p;
      if (n > 1) { const c = Math.floor(x / pw), r = n === 4 ? Math.floor(y / ph) : 0; X = n === 4 ? (x - c * pw) * 2 : pcx * w + (x - (c + 0.5) * pw) * pz; Y = n === 4 ? (y - r * ph) * 2 : h / 2 + (y - h / 2) * pz; }
      if (st.z !== 1) { X = st.cx + (X - st.cx) / st.z; Y = st.cy + (Y - st.cy) / st.z; }
      if (n > 1 || st.z !== 1) { X = X | 0; Y = Y | 0; if (n > 1 && n < 4) { if (Y < 0) Y = -Y; if (Y >= h) Y = 2 * h - 2 - Y; } X = X < 0 ? 0 : X >= w ? w - 1 : X; Y = Y < 0 ? 0 : Y >= h ? h - 1 : Y; q = Y * w + X; }
      if (st.kind === 2) { let v = c01((Ls[q] - LO) / span); v = c01((v - 0.5) * 1.12 + 0.5) * 0.94 + 0.02; v = linF(v); oR = oG = oB = v; if (st.ex) { oR *= 1 - st.ex[0]; oG *= 1 - st.ex[1]; oB *= 1 - st.ex[2]; } return; }
      if (st.kind === 5) {
        const fx = (x + 0.5) * ws / w - 0.5, fy = (y + 0.5) * hs / h - 0.5, r = bilinear(blurRGB[0], ws, hs, fx, fy), g = bilinear(blurRGB[1], ws, hs, fx, fy), b = bilinear(blurRGB[2], ws, hs, fx, fy), l = 0.2126 * r + 0.7152 * g + 0.0722 * b;
        oR = linF(l + (r - l) * 2.2); oG = linF(l + (g - l) * 2.2); oB = linF(l + (b - l) * 2.2); return;
      }
      let m = 0; if (fade && st.b) m = smooth(0.3, 0.7, ((x - w / 2) * fca + (y - h / 2) * fsa) / fext + 1 - o.duetAt);
      const nn = st.n, A = st.a, B = st.b, py = h - y - 0.5, xx = x + 0.5;
      let ti = (TB[q] * TN) | 0, te = ti, tf = ti;
      if (quant) {                                                    // a cut edge, antialiased: the coverage either side of it
        const g = (Math.abs(TB[q] - TB[X + 1 < w ? q + 1 : q]) + Math.abs(TB[q] - TB[Y + 1 < h ? q + w : q])) * TN * 0.5; if (g > 1) { te = ti - g < 0 ? 0 : (ti - g) | 0; tf = ti + g > TN ? TN : (ti + g) | 0; }
      }
      let T0 = 1, T1 = 1, T2 = 1;
      for (let k = 0; k < nn; k++) {
        if (k === st.key) continue;
        const ic = st.c[k], is = st.s[k], u = ic * xx - is * py, v = is * xx + ic * py; let a, i = ti;
        if (st.big) {                                                 // enormous dots: one tone a dot, so each stays round
          const fu = Math.floor(u) + 0.5, fv = Math.floor(v) + 0.5, c2 = st.cell * st.cell;
          let sx = (ic * fu + is * fv) * c2, sy = h - (ic * fv - is * fu) * c2;
          if (n > 1 || st.z !== 1) { sx = X + (sx - x) * (n > 1 ? pz : 1 / st.z); sy = Y + (sy - y) * (n > 1 ? pz : 1 / st.z); }
          if (k === st.pk) { sx -= offX; sy -= offY; }
          i = (bilinear(st.soft, ws, hs, sx * ws / w - 0.5, sy * hs / h - 0.5) * TN) | 0;
          a = A[i * nn + k]; if (m > 0) a += (B[i * nn + k] - a) * m;
          if (a > 0.7) a = 0.7;
        } else {
          if (k === st.pk) { const x2 = X - offX, y2 = Y - offY; i = x2 < 0 || y2 < 0 || x2 >= w || y2 >= h ? TN : (TB[y2 * w + x2] * TN) | 0; if (x2 < 0 || y2 < 0 || x2 >= w || y2 >= h) continue; a = A[i * nn + k]; }
          else a = te !== tf ? (A[te * nn + k] + A[ti * nn + k] + A[tf * nn + k]) / 3 : A[i * nn + k];
          if (m > 0) a += (B[i * nn + k] - a) * m;
        }
        if (a <= 0.004) continue;
        let s;
        if (st.tint) s = a;
        else if (st.line) { const R = Math.abs(v - Math.floor(v) - 0.5) * 2, fw = 2 * ((is < 0 ? -is : is) + (ic < 0 ? -ic : ic)); s = (a - R) / fw + 0.5; s = s < 0 ? 0 : s > 1 ? 1 : s; }
        else s = dot(a, u, v, ic, is, st.cell);
        T0 *= 1 - s * st.l0[k]; T1 *= 1 - s * st.l1[k]; T2 *= 1 - s * st.l2[k];
      }
      const tq = TS[q], t0 = (tq * TN) | 0;
      if (st.key >= 0) {
        const k = st.key; let a = A[t0 * nn + k]; if (m > 0) a += (B[t0 * nn + k] - a) * m;
        if (a > 0.004) { const c = st.kc, s = dot(a, c * (xx - py), c * (xx + py), c, c, st.kcell); T0 *= 1 - s * st.l0[k]; T1 *= 1 - s * st.l1[k]; T2 *= 1 - s * st.l2[k]; }
      }
      if (st.ln) {
        let a = ln[q];
        if (fillP) { let l = c01((fillP[q] - LO) / span); if (st.inv) l = 1 - l; const f = 1 - smooth(o.dlShadow - 0.02, o.dlShadow + 0.02, l); if (f > a) a = f; }
        if (a > 0) { T0 *= 1 - a * st.ll[0]; T1 *= 1 - a * st.ll[1]; T2 *= 1 - a * st.ll[2]; }
      }
      if (st.ex) { T0 *= 1 - st.ex[0]; T1 *= 1 - st.ex[1]; T2 *= 1 - st.ex[2]; }
      if (st.ua) {
        const U = st.ud; let u0, u1, u2, i = t0 * 3;
        if (aaK) {                                                    // a jump in the ramp, antialiased by the picture's own slope
          const g = (Math.abs(tq - TS[X + 1 < w ? q + 1 : q]) + Math.abs(tq - TS[Y + 1 < h ? q + w : q])) * TN * 0.5, i0 = (t0 - g < 0 ? 0 : (t0 - g) | 0) * 3, i1 = (t0 + g > TN ? TN : (t0 + g) | 0) * 3;
          u0 = (U[i0] + U[i] + U[i1]) / 3; u1 = (U[i0 + 1] + U[i + 1] + U[i1 + 1]) / 3; u2 = (U[i0 + 2] + U[i + 2] + U[i1 + 2]) / 3;
        } else { u0 = U[i]; u1 = U[i + 1]; u2 = U[i + 2]; }
        if (m > 0) { const V = st.udb; u0 += (V[i] - u0) * m; u1 += (V[i + 1] - u1) * m; u2 += (V[i + 2] - u2) * m; }
        oR = u0 * T0; oG = u1 * T1; oB = u2 * T2;
      } else { oR = PL[0] * T0; oG = PL[1] * T1; oB = PL[2] * T2; }
    }

    const d = out || new Uint8ClampedArray(N * 4);
    let lastId = -1, st = null;
    for (let y = 0, p = 0, i = 0; y < h; y++) {
      const row = n === 4 && y >= ph ? 2 : 0;
      for (let x = 0; x < w; x++, p++, i += 4) {
        const pn = n > 1 ? (((x / pw) | 0) + row) << 12 : 0, id = pn | key[p];
        if (id !== lastId) { st = styleOf(id); lastId = id; }
        px(st, x, y, p);
        if (eb[p]) {
          const r = oR, g = oG, b = oB, a = key[p] & eb[p] ? 1 - ew[p] : ew[p];
          px(styleOf(pn | (key[p] ^ eb[p])), x, y, p); oR = r + (oR - r) * a; oG = g + (oG - g) * a; oB = b + (oB - b) * a;
        }
        d[i] = srgbF(oR) * 255; d[i + 1] = srgbF(oG) * 255; d[i + 2] = srgbF(oB) * 255; d[i + 3] = 255;
      }
    }
    return d;
  }

  /* ---- DEAL: one seed, a whole look. One loud idea, one or two quiet
     ones — never everything at once. `lock` names the parts to keep
     ({ colour, swing, graphics, print }), `cur` what they are now. ---- */
  function deal(seed, lock, cur) {
    lock = lock || {}; cur = cur || {};
    const part = salt => mulberry32(0xDEA1 + (seed | 0) * 104729 + salt * 7907), out = {};
    const pick = (r, a) => a[Math.floor(r() * a.length)];
    let r = part(1);
    out.treatment = lock.print ? cur.treatment : pick(r, ['news', 'news', 'dotline', 'cut', 'cut']);
    r = part(2);
    const keys = Object.keys(RAMPS).filter(k => k !== 'quiet'), ramp = pick(r, keys), sp = r();
    out.ramp = ramp; out.ramp2 = mateOf(ramp, Math.floor(r() * 3));
    out.duet = 'none'; out.duetAngle = pick(r, [90, 90, 0, 60, -60, 30]); out.duetAt = 0.36 + r() * 0.28;
    r = part(3); out.swing = Math.round((0.35 + r() * 0.65) * 20) / 20;
    r = part(4);
    const lead = r();
    Object.assign(out, { gfx: 'none', gfxSeed: 1 + Math.floor(r() * 9999), jump: 0, massFlat: 'none', stepRepeat: 1, plateOff: 0, plateAngle: pick(r, [0, 20, 160, 90]) });
    if (lead < 0.62) { out.gfx = pick(r, GFX_LAYOUTS); if (sp < 0.35) out.duet = 'mass'; if (out.gfx !== 'curtain' && r() < 0.2) out.jump = 40; }
    else if (lead < 0.72) { out.stepRepeat = pick(r, [2, 3, 4]); }
    else if (lead < 0.82) { out.massFlat = 'light'; if (sp < 0.5) out.duet = 'fade'; }
    else if (lead < 0.92) { out.jump = pick(r, [40, 56, 72]); out.duet = pick(r, ['mass', 'cut', 'none']); }
    else { out.plateOff = 0.05 + r() * 0.05; out.duet = sp < 0.5 ? 'cut' : 'none'; }
    if (lock.colour) for (const k of ['ramp', 'ramp2', 'duet', 'duetAngle', 'duetAt']) out[k] = cur[k];
    if (lock.swing) out.swing = cur.swing;
    if (lock.graphics) for (const k of ['gfx', 'gfxSeed', 'jump', 'massFlat', 'stepRepeat', 'plateOff', 'plateAngle']) out[k] = cur[k];
    return out;
  }

  /* ---- Move colour: a pair from the print's own scheme (the ramp, or the
     ink set) on its paper, by the same linear-light multiply. The lab's
     scheme(). Auto picks per move, as in Donald's pieces. ---- */
  const MOVE_AUTO = { stripes: 'light', bands: 'hot', inset: 'deep' };
  function moveColours(rampKey, inkKeys, paperHex) {
    const P0 = rgb01(paperHex).map(v => Math.pow(v, 2.2));
    const hex = T => '#' + T.map(t => ('0' + Math.round(255 * Math.max(0, Math.min(1, t))).toString(16)).slice(-2)).join('');
    const col = c => { const T = [1, 1, 1];
      for (const k in c) { const ik = rgb01(inkHex(k)).map(v => Math.pow(v, 2.2)); for (let j = 0; j < 3; j++) T[j] *= 1 - c[k] * (1 - Math.min(1, Math.max(0.015, ik[j] / P0[j]))); }
      return hex(T.map((t, j) => Math.pow(P0[j] * t, 1 / 2.2))); };
    const pp = hex(rgb01(paperHex)), r = rampKey && RAMPS[rampKey];
    if (r) {
      const at = t => col(rampAt(r, t)), tones = []; for (let i = 0; i <= 20; i++) tones.push(at(i / 20));
      const hot = tones.filter(x => luma01(x) > 0.25).sort((a, b) => chroma01(b) - chroma01(a))[0] || tones[10];
      return { light: [at(0.97), at(0.8)], hot: [hot, at(0.62)], deep: [at(0), at(0.22)], paper: [pp, pp] };
    }
    const inks = (inkKeys && inkKeys.length ? inkKeys : ['ink']).filter(k => k !== 'cream');
    const dk = byLuma(inks)[0];
    const hues = inks.filter(k => k !== 'ink'), hk = (hues.length ? hues : inks).slice().sort((a, b) => chroma01(inkHex(b)) - chroma01(inkHex(a)));
    const h1 = hk[0], h2 = hk[1] || hk[0];
    const mix = {}; mix[h1] = 0.6; if (h2 !== h1) mix[h2] = 0.25;       // (the lab's literal dropped h1 when there was no second hue)
    const l1 = {}; l1[h2] = 0.2; const l2 = {}; l2[h1] = 0.22;
    const s1 = {}; s1[h1] = 1; const d1 = {}; d1[dk] = 1; const d2 = {}; d2[dk] = 0.75;
    return { light: [col(l1), col(l2)], hot: [col(s1), col(mix)], deep: [col(d1), col(d2)], paper: [pp, pp] };
  }

  /* Measured darkest reachable through each path (L*), for the hint copy:
     cream+black 10.8 · +pink 6.5 · +pink+blue 4.7 · kraft+black+pink 7.7 ·
     black stock opaque 2.0. The Night surface #0a0703 is L* 2.0. */
  return {
    REV: REV,
    /* the riso voice (rev 5) */
    VOICE_W: VOICE_W, RAMPS: RAMPS, VOICE_DEFAULTS: VOICE_DEFAULTS, VOICE_TREATMENTS: VOICE_TREATMENTS, MOVE_AUTO: MOVE_AUTO,
    PLAY_DEFAULTS: PLAY_DEFAULTS, GFX_LAYOUTS: GFX_LAYOUTS, GFX_ACTS: GFX_ACTS, RAMP_MATES: RAMP_MATES, deal: deal, playOn: playOn, gfxLayout: gfxLayout,
    rampAt: rampAt, voiceRender: voiceRender, voiceInks: voiceInks, voiceLevels: voiceLevels, moveColours: moveColours,
    planesFrom: planesFrom, lumaPlane: lumaPlane, blurPlane: blurPlane, blurPlanes: blurPlanes, downPlane: downPlane,
    kuwahara: kuwahara, amScreen: amScreen, quantise: quantise, xdog: xdog, voiceSheet: voiceSheet,
    PAL: PAL, PAPER: PAPER, INK: INK, STOCKS: STOCKS, PARTNER: PARTNER, NEVER_PAIR: NEVER_PAIR,
    RISO_ANGLES: RISO_ANGLES, SCREENS: SCREENS, DEFAULTS: DEFAULTS, TVI: TVI, LUT_N: LUT_N,
    hex2rgb: hex2rgb, inkHex: inkHex, stockHex: stockHex, isDark: isDark, inkOnStock: inkOnStock, luma: luma,
    mulberry32: mulberry32, valueNoise: valueNoise, smooth: smooth,
    inkTrans: inkTrans, inkDensity: inkDensity, solveClamped: solveClamped, sepLUT: sepLUT,
    cosT: cosT, spot: spot, ign: ign, blue: blue, BLUE: BLUE,
    dotGain: dotGain, gainInverse: gainInverse, pressOpts: pressOpts, press: press,
    angleSet: angleSet, runModel: runModel, regSet: regSet, regXY: regXY, sampleAt: sampleAt, lay: lay,
    resolveInks: resolveInks, resolveStock: resolveStock,
    separate: separate, pressPlates: pressPlates, stackPlates: stackPlates, render: render
  };
});

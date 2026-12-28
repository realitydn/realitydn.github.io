// ENGINE GOLDENS — the riso press, alone, pixel for pixel.
//
// Loads riso-press.js + riso-engine.js (nothing else) into a blank harness
// page and renders the committed test photo through:
//   · every treatment × {day, night} × {pink, blue} at its TREAT_PRESETS baseline
//   · every FINISH_LOOKS entry over separation (night) and duotone (day)
//   · a handful of dial combinations the presets never reach
// at 260×325 (the fixture photo's own size, so it is drawn 1:1 — no resample
// to differ across platforms; every engine size is relative to the frame, so a
// quarter-size render exercises the same paths at a quarter of the repo weight),
// then compares each against tests/golden/engine/<case>.png.
//
// The presets are read out of the Poster Studio's own source (lib/extract),
// so this tests what ships. Tolerance: a channel may move by ≤ 3 on ≥ 99.5%
// of pixels — loose enough for another OS's Skia / JPEG decoder. On the
// platform the goldens were rendered on (recorded in _platform.json: OS +
// Chrome build) the match must be EXACT, so a single moved pixel fails.
// --loose forces the cross-platform tolerance anywhere.

import { extractConst } from './lib/extract.mjs';
import { checkGolden, preparePage, startHarnessServer, dataUrlToBuffer, tolerancePlan } from './lib/common.mjs';

const W = 260, H = 325;
export const TOL = { tol: 3, minMatch: 0.995 };   // across platforms; exact where the goldens were made

export function buildCases(treatments, moves = [], { layouts = [], acts = [], deals = {} } = {}) {
  const TP = extractConst('TREAT_PRESETS').value;
  const FN = extractConst('FINISH_NEUTRAL').value;
  const FL = extractConst('FINISH_LOOKS').value;
  const TL = extractConst('TREAT_LOOKS').value;
  const look = (t, v) => ((TL[t] || []).find((l) => l.v === v) || { p: {} }).p;
  const cases = [];
  const add = (name, treatment, opts) => cases.push({ name, treatment, opts });

  for (const t of treatments) {
    for (const paper of ['day', 'night']) {
      for (const ink of ['pink', 'blue']) {
        add(`t-${t}-${paper}-${ink}`, t, { ink, paper, ...(TP[t] || {}) });
      }
    }
  }

  for (const f of FL) {
    add(`finish-${f.v}-separation`, 'separation', { ink: 'pink', paper: 'night', ...TP.separation, ...FN, ...f.p });
    add(`finish-${f.v}-duotone`, 'duotone', { ink: 'blue', paper: 'day', ...TP.duotone, ...FN, ...f.p });
  }

  // Dials the presets never reach — each one a different code path.
  const sep = (paper, ink, p) => ({ ink, paper, ...TP.separation, ...p });
  add('dial-press-misfed', 'separation', sep('night', 'pink', { drift: 8, skew: 9, stretch: 12, starve: 0.35, drumStreak: 0.3, pull: 40 }));
  add('dial-press-four-colour', 'separation', sep('day', 'pink', look('separation', 'four')));
  add('dial-press-screen43', 'separation', sep('day', 'blue', look('separation', 's43')));
  add('dial-press-kraft', 'separation', sep('day', 'pink', look('separation', 'kraft')));
  add('dial-press-proof-plate-1', 'separation', sep('day', 'pink', { proofPlate: 1 }));
  add('dial-halftone-two-ink', 'halftone', { ink: 'pink', paper: 'day', ...TP.halftone, inkMode: 'two' });
  add('dial-halftone-gradient', 'halftone', { ink: 'pink', paper: 'night', ...TP.halftone, inkMode: 'gradient' });
  add('dial-offregister-ghost', 'offregister', { ink: 'pink', paper: 'night', ...TP.offregister, ghost: 0.5 });
  add('dial-offregister-sep', 'offregister', { ink: 'blue', paper: 'day', ...TP.offregister, sep: true });
  add('dial-blend-multiply', 'halftone', { ink: 'pink', paper: 'day', ...TP.halftone, treatBlend: 'multiply', treatStrength: 0.85 });
  add('dial-blur-typed', 'duotone', { ink: 'pink', paper: 'day', ...TP.duotone, blurUnder: 4, blurUnderType: 'motion', blurUnderAngle: 30, blurOver: 2 });
  add('dial-region-centre', 'halftone', { ink: 'pink', paper: 'day', ...TP.halftone, treatRegion: 'radial', regionX: 0.1, regionY: -0.15, regionSize: 0.5 });
  add('dial-region-band', 'duotone', { ink: 'blue', paper: 'day', ...TP.duotone, treatRegion: 'band', regionAngle: 30, regionSoft: 0.3, regionInvert: true });
  add('dial-region-sweep', 'posterize', { ink: 'pink', paper: 'night', ...TP.posterize, treatRegion: 'linear', regionAngle: -60 });
  // A yellow / amber field through the press: the separation solve chased
  // these to olive / orange until flat inks snapped to their own plate.
  add('dial-cutout-yellow', 'cutout', { ink: 'yellow', paper: 'day', ...TP.cutout });
  add('dial-duotone-amber', 'duotone', { ink: 'amber', paper: 'night', ...TP.duotone });

  // Recompose: every move at its defaults under one treatment (seeded, so a
  // Shuffle that stops repeating fails here), then the variants each move
  // carries and the poster-grid snap. The harness has no second exposure, so
  // weave runs against the photo's mirror image.
  for (const m of moves) add(`compose-${m}`, 'duotone', { ink: 'pink', paper: 'day', ...TP.duotone, compose: m, composeSeed: 3 });
  const cmp = (p) => ({ ink: 'blue', paper: 'day', ...TP.duotone, composeSeed: 5, ...p });
  add('compose-radial-wedges', 'duotone', cmp({ compose: 'radial', radMode: 'wedges', radGap: 2, radPattern: 'alternate' }));
  add('compose-echo-tunnel', 'duotone', cmp({ compose: 'echo', echoMode: 'tunnel' }));
  add('compose-mirror-quad', 'duotone', cmp({ compose: 'mirror', mirrorMode: 'quad', mirrorFlip: true }));
  add('compose-slice-ink-gaps', 'duotone', cmp({ compose: 'slice', sliceAngle: -20, sliceGap: 3, slicePattern: 'stairs', composeGap: 'ink' }));
  add('compose-drag-right', 'duotone', cmp({ compose: 'drag', dragDir: 'right', dragPos: 0.4 }));
  add('compose-grid-slice', 'duotone', cmp({ compose: 'slice', sliceAngle: 0, composeGrid: { step: 30.6, ox: 12, oy: 20 } }));
  add('compose-grid-tiles', 'duotone', cmp({ compose: 'tiles', composeGrid: { step: 30.6, ox: 12, oy: 20 } }));
  add('compose-grid-panels', 'duotone', cmp({ compose: 'panels', composeGrid: { step: 30.6, ox: 12, oy: 20 } }));
  add('compose-under-separation', 'separation', sep('night', 'pink', { compose: 'shards', composeSeed: 2 }));

  // Recompose features, 13.10.26 — each one on its own, then a few together.
  add('slice-uneven', 'duotone', cmp({ compose: 'slice', sliceUneven: 0.8 }));
  add('slice-spread', 'duotone', cmp({ compose: 'slice', sliceAngle: 90, sliceCount: 8, sliceSpread: 10 }));
  add('slice-spread-overlap', 'duotone', cmp({ compose: 'slice', sliceSpread: -6 }));
  add('slice-band', 'duotone', cmp({ compose: 'slice', sliceFrom: 0.3, sliceTo: 0.65, sliceAngle: 15 }));
  add('slice-wave', 'duotone', cmp({ compose: 'slice', sliceWave: 12, sliceWaveLen: 90, sliceGap: 2 }));
  add('slice-uneven-snapped', 'duotone', cmp({ compose: 'slice', sliceUneven: 0.6, composeGrid: { step: 30.6, ox: 12, oy: 20 } }));
  add('shards-missing', 'duotone', cmp({ compose: 'shards', shardMissing: 0.3, composeGap: 'ink' }));
  add('shards-fall', 'duotone', cmp({ compose: 'shards', shardFall: 30 }));
  add('shards-zoom', 'duotone', cmp({ compose: 'shards', shardZoom: 0.3, shardCrack: 0 }));
  add('shards-crack-ink', 'duotone', cmp({ compose: 'shards', shardCrackInk: 'yellow', shardCrack: 2.5 }));
  add('drag-tilt', 'duotone', cmp({ compose: 'drag', dragTilt: 25, dragPos: 0.4 }));
  add('drag-stutter', 'duotone', cmp({ compose: 'drag', dragStutter: 0.7 }));
  add('drag-slip', 'duotone', cmp({ compose: 'drag', dragSlip: 0.8, dragSpeed: 0.5 }));
  add('drag-band', 'duotone', cmp({ compose: 'drag', dragDir: 'right', dragPos: 0.3, dragEnd: 0.6 }));
  add('echo-grow', 'duotone', cmp({ compose: 'echo', echoGrow: 0.12, echoStep: 20 }));
  add('echo-turn', 'duotone', cmp({ compose: 'echo', echoTurn: 12, echoCount: 6 }));
  add('echo-tunnel-spin', 'duotone', cmp({ compose: 'echo', echoMode: 'tunnel', echoSpin: 8 }));
  add('echo-tunnel-arch', 'duotone', cmp({ compose: 'echo', echoMode: 'tunnel', echoShape: 'arch', echoCount: 5 }));
  add('echo-tunnel-diamond', 'duotone', cmp({ compose: 'echo', echoMode: 'tunnel', echoShape: 'diamond', echoSpin: 4 }));
  add('compose-region-centre', 'duotone', cmp({ compose: 'tiles', composeRegion: 'radial', cmpRegSize: 0.45 }));
  add('compose-region-sweep', 'duotone', cmp({ compose: 'slice', composeRegion: 'linear', cmpRegAngle: 90, cmpRegInvert: true }));
  add('compose-mix', 'duotone', cmp({ compose: 'mirror', composeMix: 0.45 }));
  add('shards-crack-ink-separation', 'separation', sep('day', 'blue', { compose: 'shards', shardCrackInk: 'pink', shardCrack: 2, composeMix: 0.8 }));

  // Linework: the line plate over other prints — each detector, an ink, the
  // fade back to paper, a Recompose move the lines must follow, and a mis-fed
  // run the plate must miss register with.
  add('lines-outline-halftone', 'halftone', { ink: 'pink', paper: 'day', ...TP.halftone, lines: 'outline' });
  add('lines-contour-none-fade', 'none', { ink: 'blue', paper: 'day', ...TP.none, lines: 'contour', lineFade: 1, lineInk: 'ink' });
  add('lines-outline-cream-cutout', 'cutout', { ink: 'pink', paper: 'night', ...TP.cutout, invert: true, lines: 'outline', lineInk: 'cream', lineWeight: 3 });
  add('lines-follow-compose', 'duotone', { ink: 'pink', paper: 'day', ...TP.duotone, compose: 'mirror', lines: 'outline' });
  add('lines-misfed', 'separation', sep('day', 'pink', { drift: 8, skew: 9, stretch: 12, pull: 40, lines: 'contour', lineBands: 4 }));

  // The riso voice, 19.12.26: each treatment's other paths, each ramp, Photo
  // colour on custom plates and a named stock, then every print-stage move in
  // every Move colour (and over an older treatment, where Bands prints a
  // negative), a shuffled Bands, and a window moved off centre.
  const vo = (t, p) => ({ ink: 'pink', paper: 'day', ...TP[t], ...p });
  add('voice-news-round', 'news', vo('news', { nwDots: 'round' }));
  add('voice-news-split', 'news', vo('news', { nwSplit: 0.6, ramp: 'dusk' }));
  add('voice-news-under-photo', 'news', vo('news', { nwUnderSrc: 'photo', nwUnder: 0.6, ramp: 'photo' }));
  add('voice-news-key-dots-none', 'news', vo('news', { nwKey: 'dots', nwUnderSrc: 'paper' }));
  add('voice-news-photo-plates', 'news', vo('news', { ramp: 'photo', inks: ['ink', 'pink', 'yellow'] }));
  add('voice-dotline-benday', 'dotline', vo('dotline', { dlDots: 'benday', ramp: 'neon' }));
  add('voice-dotline-photo', 'dotline', vo('dotline', { ramp: 'photo' }));
  add('voice-cut-lines', 'cut', vo('cut', { ctBetween: 'line', ramp: 'pastel' }));
  add('voice-cut-flat-photo', 'cut', vo('cut', { ctBetween: 'flat', ramp: 'photo', ctSteps: 3 }));
  add('voice-cut-kraft', 'cut', vo('cut', { stock: 'kraft' }));
  add('voice-news-night-stock', 'news', vo('news', { paper: 'night', stock: 'night', ramp: 'photo' }));
  for (const m of ['bands', 'stripes', 'inset']) {
    for (const mc of ['light', 'hot', 'deep', 'paper']) add(`move-${m}-${mc}`, 'news', vo('news', { compose: m, composeSeed: 1, moveColour: mc }));
    add(`move-${m}-under-duotone`, 'duotone', { ink: 'blue', paper: 'day', ...TP.duotone, compose: m, composeSeed: 1 });
  }
  add('move-bands-shuffled-snapped', 'cut', vo('cut', { compose: 'bands', composeSeed: 4, composeGrid: { step: 30.6, ox: 12, oy: 20 } }));
  add('move-inset-moved', 'dotline', vo('dotline', { compose: 'inset', insetX: -0.2, insetY: 0.2, insetSize: 0.45, insetZoom: 2 }));

  // The voice at play, 29.12.26: Swing, two colours, the seeded layouts, what
  // a shape does, the big moves, the text zones, a few whole deals, and Photo
  // colour, where all of it must stand down.
  for (const r of ['heat', 'ice', 'taxi', 'duel', 'candy', 'jungle', 'negative', 'golden']) add(`voice-ramp-${r}`, 'news', vo('news', { ramp: r }));
  add('play-swing-news', 'news', vo('news', { swing: 0.6 }));
  add('play-swing-dotline', 'dotline', vo('dotline', { swing: 1, ramp: 'heat' }));
  add('play-swing-cut', 'cut', vo('cut', { swing: 0.5, ramp: 'jungle' }));
  add('play-duet-cut', 'news', vo('news', { duet: 'cut', duetAngle: 60, duetAt: 0.4, ramp2: 'ice' }));
  add('play-duet-mass', 'cut', vo('cut', { duet: 'mass', ramp: 'ice', ramp2: 'infra' }));
  for (const g of layouts) add(`play-gfx-${g}`, 'news', vo('news', { gfx: g, gfxSeed: 7, swing: 0.4 }));
  for (const a of acts) add(`play-act-${a}`, 'cut', vo('cut', { gfx: 'blocks', gfxSeed: 3, gfxAct: a, ramp: 'jungle' }));
  add('play-jump', 'dotline', vo('dotline', { jump: 48, duet: 'mass' }));
  add('play-flat-light', 'news', vo('news', { massFlat: 'light', ramp: 'candy' }));
  add('play-repeat', 'cut', vo('cut', { stepRepeat: 4, swing: 0.5 }));
  add('play-plate-off', 'news', vo('news', { plateOff: 0.07, ramp: 'duel' }));
  add('play-text-zones', 'news', vo('news', { swing: 0.5, gfx: 'sun', gfxText: [[0.05, 0.2, 0.9, 0.45, 'dark'], [0.05, 0.6, 0.7, 0.8, 'light']] }));
  add('play-kraft', 'news', vo('news', { swing: 0.5, gfx: 'rings', stock: 'kraft' }));
  add('play-under-bands', 'news', vo('news', { swing: 0.5, compose: 'bands', composeSeed: 1 }));
  add('play-photo-stands-down', 'news', vo('news', { ramp: 'photo', swing: 1, gfx: 'window', jump: 48 }));
  for (const s of [103, 107, 115, 118, 120, 124]) { const { treatment, ...o } = deals[s]; add(`play-deal-${s}`, treatment, vo(treatment, o)); }
  return cases;
}

export async function run({ browser, update, filter, loose }) {
  const plan = await tolerancePlan(browser, 'engine', TOL, loose);
  const tol = plan.tol;
  const srv = await startHarnessServer();
  const results = [];
  try {
    const { page, log } = await preparePage(browser, {});
    await page.goto(srv.url + 'scripts/test-studios/harness/engine.html', { waitUntil: 'load' });
    await page.evaluate(() => window.harnessReady);
    const treatments = await page.evaluate(() => window.RISO.TREATMENTS);
    const moves = await page.evaluate(() => window.RISO.COMPOSE_MOVES || []);
    const play = await page.evaluate(() => ({ layouts: window.RISO.GFX_LAYOUTS, acts: window.RISO.GFX_ACTS, deals: Object.fromEntries([103, 107, 115, 118, 120, 124].map((s) => [s, window.RISO.deal(s)])) }));
    const cases = buildCases(treatments, moves, play).filter((c) => !filter || filter.test(c.name));

    const render = async (c) => {
      const r = await page.evaluate((t, o, w, h) => window.renderCase(t, o, w, h), c.treatment, c.opts, W, H);
      return { width: r.width, height: r.height, data: dataUrlToBuffer(r.rgba), ms: r.ms };
    };

    // Determinism guard: the same case twice in one page must be identical,
    // or every golden below is meaningless.
    if (cases.length) {
      const a = await render(cases[0]), b = await render(cases[0]);
      if (!a.data.equals(b.data)) {
        results.push({ name: 'determinism', status: 'fail', pass: false, note: 'the same render twice gave different pixels (unseeded randomness in the engine?)' });
      }
    }

    for (const c of cases) {
      const img = await render(c);
      const r = checkGolden({ suite: 'engine', name: c.name, image: img, update, ...tol });
      r.ms = img.ms;
      results.push(r);
    }
    if (update) plan.record(results);
    results.push({ name: 'tolerance', status: 'pass', pass: true, note: plan.note });
    if (log.pageErrors.length) results.push({ name: 'page errors', status: 'fail', pass: false, note: log.pageErrors.join('\n') });
    await page.close();
  } finally {
    await srv.stop();
  }
  return results;
}

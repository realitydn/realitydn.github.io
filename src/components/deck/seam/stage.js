// The stage — what the seam (./seam.js) stands on.
//
// It knows the opened cards (the .dk-sec sections), measures them, and once a
// frame while the page scrolls says where each card NATURALLY is. "Naturally"
// matters: the seam holds cards still with position: sticky, and a held card's
// own rectangle then says where it is held, not where it belongs. So the stage
// works every position out from the one thing that never sticks (the .dk-secs
// wrapper) plus the cards' heights.
//
//   st.top[i]   viewport y of card i's top, as if nothing were held
//   st.H[i]     its height                  st.headH[i]  its banner's height
//   st.gap[i]   the rest after it: the gap in the flow before the next card
//   st.vh / st.strip                        the screen, and the top bar's height
//                                           (the name is from the card strip it replaced)
//
// It also keeps everything that lands on an anchor honest while cards are
// held (see "anchors + focus" below).
//
// Scroll is read in one requestAnimationFrame per frame; the seam's frame()
// only sets classes and custom properties (transform / clip-path), never layout.

// (click as well: assistive tech can activate a link with no pointer or key event)
const USER_INTENT = ['wheel', 'touchstart', 'keydown', 'pointerdown', 'click'];
const px = (v) => parseFloat(v) || 0;

export function createStage(seam) {
  const html = document.documentElement;
  const secsEl = document.querySelector('.dk-secs');
  if (!secsEl) return null;
  // the top bar (Header.jsx), stuck to the top of the screen: the frame's top
  const bar = document.querySelector('header.mh');
  const secs = Array.from(secsEl.children).filter((el) => el.classList.contains('dk-sec'));
  if (!secs.length) return null;
  const arts = secs.map((s) => s.querySelector('.dk-open'));
  const heads = secs.map((s) => s.querySelector('.dk-oh'));
  const bodies = secs.map((s) => s.querySelector('.dk-ob'));

  const st = {
    html, secsEl, bar, secs, arts, heads, bodies, n: secs.length,
    vh: 0, strip: 0,
    H: [], headH: [], thinH: [], off: [], top: [], gap: [],
    touched: false, // has the visitor started scrolling on their own?
    landed: null,   // the last scripted landing, held for LAND_HOLD_MS (see "anchors + focus")
    reland: null,
    onMeasure: null, // called after a height on the page has changed
  };

  st.measure = () => {
    st.vh = window.innerHeight;
    st.strip = bar ? bar.offsetHeight : 0;
    html.style.setProperty('--seam-vh', `${st.vh}px`);
    html.style.setProperty('--seam-strip', `${st.strip}px`);
    secs.forEach((s, i) => {
      st.headH[i] = heads[i].offsetHeight;
      st.thinH[i] = px(getComputedStyle(s).getPropertyValue('--oh-thin'));
      s.style.setProperty('--seam-hh', `${st.headH[i]}px`);
    });
    // The seam's own sizes change a card's height (the room it leaves under a
    // fold bar), so it measures before the heights are read.
    seam.measure(st);
    let off = 0;
    secs.forEach((s, i) => {
      st.H[i] = s.offsetHeight;
      // the rest (seam.js, "THE REST"): a margin, or after the last card the
      // empty box at the end of the cards (seam.css says why)
      st.gap[i] = i < st.n - 1 ? px(getComputedStyle(s).marginBottom) : px(getComputedStyle(secsEl, '::after').height);
      st.off[i] = off;
      off += st.H[i] + st.gap[i];
      s.style.setProperty('--seam-h', `${st.H[i]}px`);
    });
  };

  st.read = () => {
    const base = secsEl.getBoundingClientRect().top;
    for (let i = 0; i < st.n; i++) st.top[i] = base + st.off[i];
  };

  // Where an element would be on screen if nothing were held.
  st.naturalY = (el) => {
    const sec = el.closest ? el.closest('.dk-sec') : null;
    const i = sec ? secs.indexOf(sec) : -1;
    if (i < 0) return el.getBoundingClientRect().top;
    st.read();
    return st.top[i] + (el.getBoundingClientRect().top - sec.getBoundingClientRect().top);
  };

  // ── the frame loop ──
  // The "you are here" mark on the cards in the bar's menu, from natural
  // positions (Header's own scroll-spy reads rectangles, which are wrong while
  // cards are held). Same reading line: 30% down the screen. The menu lists
  // the cards in the deck's order, as the sections are.
  const tabs = bar ? Array.from(bar.querySelectorAll('.mh-cards [data-id]')) : [];
  let marked = -2;
  const markCurrent = () => {
    const y = st.vh * 0.3;
    let cur = -1;
    // (a card is still the one being read while the page rests after it)
    for (let i = 0; i < st.n; i++) if (st.top[i] <= y && y < st.top[i] + st.H[i] + st.gap[i]) cur = i;
    if (cur === marked) return;
    marked = cur;
    tabs.forEach((a, i) => {
      if (i === cur) a.setAttribute('data-seam-cur', '');
      else a.removeAttribute('data-seam-cur');
    });
  };

  let raf = 0;
  const tick = () => {
    raf = 0;
    st.read();
    seam.frame(st);
    markCurrent();
  };
  st.kick = () => { if (!raf) raf = requestAnimationFrame(tick); };
  let mq = 0;
  const remeasure = () => {
    if (mq) return;
    mq = requestAnimationFrame(() => {
      mq = 0;
      st.measure();
      tick();
      if (st.reland) st.reland();
      if (st.onMeasure) st.onMeasure();
    });
  };
  // A card that GROWS while the page is resting on it (a bar opened by a tap,
  // the song line arriving) must not jump. The rest has let the page scroll on
  // past the card's end, and a card that is suddenly longer would spring up by
  // that much to catch up, taking the bar that was just tapped with it. So the
  // page is put back to where the rest began, here, before anything is
  // painted: the card stays exactly where it was, and what was added runs on
  // below the foot of the frame. (A card that gets shorter keeps its end at
  // the foot, which is what you would expect.)
  //
  // The same holds AFTER the rest, while the next card is rising over this one
  // (2.12.26: a fold tapped there jumped away by exactly the distance past the
  // rest). In both cases the card is held where the old height puts it until
  // it is measured, so: read where it is now, measure, and move the page so
  // that the card's natural top is that same spot. It is then simply in place
  // (not held), with the tapped bar under the finger. In the rest that is the
  // scroll back to where the rest began, as before; a card held at the top
  // (one shorter than the frame) stays at the top. A card the next one has
  // covered completely is not on screen, and is left alone.
  const keepStill = () => {
    if (!st.H.length) return;
    st.read();
    const foot = st.vh - (st.m || 0);
    const frame = foot - (st.strip || 0);
    for (let i = 0; i < st.n; i++) {
      const past = foot - (st.top[i] + st.H[i]);            // how far past this card's end the page is
      if (past <= 0.5 || past >= st.gap[i] + frame) continue; // not held by its end, or covered
      if (secs[i].offsetHeight > st.H[i] + 0.5) {
        const was = secs[i].getBoundingClientRect().top;      // still where the old height holds it
        st.measure();
        st.read();
        const by = st.top[i] - was;
        if (Math.abs(by) > 0.5) window.scrollBy({ top: by, behavior: 'instant' });
        tick();
        return;
      }
    }
  };
  const ro = typeof ResizeObserver !== 'undefined' ? new ResizeObserver(() => { keepStill(); remeasure(); }) : null;

  // ── anchors + focus ──
  // A held card's rectangle is where it is held, so the browser's own "scroll
  // this into view" lands in the wrong place. While the seam runs, the jump
  // is worked out from the natural position instead. Everything that lands on
  // an anchor goes through here: the bar's menu and live line, the hero cards,
  // useHashLanding (deep links such as /#proposal), the panel and form
  // scrolls inside the cards, a fold's close button.
  //
  // A LANDING IS HELD FOR A MOMENT. The page is still settling when someone
  // taps a card on the first screen or one in the bar's menu: the scroll there
  // passes "What's happening", which then asks for the song playing and grows
  // by a line; the feed may still be arriving. Anything that adds height
  // ABOVE the target after the jump was worked out leaves the page short of
  // it, and under the seam "short" means the arriving card's banner is still
  // riding its line, over the top of the card. So the last landing is
  // remembered, and for LAND_HOLD_MS, as long as the visitor has not touched
  // the page again, any change of height lands on it once more.
  const LAND_HOLD_MS = 4000;
  const cleanups = [];
  const helpLandings = () => {
    const native = Element.prototype.scrollIntoView;
    const patched = function scrollIntoView(arg, again = false) {
      if (!this.closest || !this.closest('.dk-secs')) return native.call(this, arg);
      if (!again) st.landed = { el: this, arg, at: performance.now() };
      const opt = arg && typeof arg === 'object' ? arg : {};
      const block = opt.block || (arg === false ? 'end' : 'start');
      const sec = this.closest('.dk-sec');
      const i = sec ? secs.indexOf(sec) : -1;
      // Whatever led here may have just changed a height (a fold opened, the
      // feed arrived): measure now, not on the next frame.
      st.measure();
      const y = st.naturalY(this); // (reads the natural tops)
      const h = this.getBoundingClientRect().height;
      // Clear of the bar, and of the card's banner for anything in its body.
      let margin = px(getComputedStyle(this).scrollMarginTop);
      // (A banner locked under the bar is only its thin line: seam.js.)
      if (i >= 0 && this.closest('.dk-ob')) margin = Math.max(margin, st.strip + (st.thinH[i] || st.headH[i]) + 8);
      const floor = st.vh - 24;
      // The card is "at rest" from the moment its top reaches the frame's top
      // until its end has reached the frame's bottom and the rest after it
      // (seam.js, "THE REST") is used up. Outside that a line is crossing it,
      // and part of it is under another card.
      const frameTop = st.strip;
      const frameEnd = st.vh - (st.m || 16);
      const T = i >= 0 ? st.top[i] : 0;
      const least = T - frameTop;                  // scroll at least this far: the card has arrived
      // …and no further than this: it has not begun to leave. (Nothing comes
      // over the last card, so it has no such limit.)
      const most = i === st.n - 1 ? Infinity : T - (frameEnd - st.H[i]) + st.gap[i];
      const atRest = i < 0 || (least <= 1 && most >= -1);
      let delta;
      if (block === 'center') delta = y - Math.max(margin, (st.vh - h) / 2);
      else if (block === 'end') delta = y + h - floor;
      else if (block === 'nearest') {
        if (atRest && y >= margin && y + h <= floor) return undefined;
        delta = y < margin || h > floor - margin ? y - margin : y + h - floor;
      } else delta = y - margin;
      // Land with the card at rest wherever that is possible, so the target
      // is never under the card before or the card after.
      if (i >= 0) delta = most >= least ? Math.min(most, Math.max(least, delta)) : least;
      const to = { top: window.scrollY + delta };
      if (opt.behavior) to.behavior = opt.behavior;
      window.scrollTo(to);
      return undefined;
    };
    Element.prototype.scrollIntoView = patched;
    st.reland = () => {
      const l = st.landed;
      if (!l) return;
      if (performance.now() - l.at > LAND_HOLD_MS || !l.el.isConnected) { st.landed = null; return; }
      patched.call(l.el, l.arg, true);
    };
    cleanups.push(() => {
      st.reland = null;
      st.landed = null;
      if (Element.prototype.scrollIntoView === patched) Element.prototype.scrollIntoView = native;
    });

    // A click on an in-page link, or the address bar's hash changing: let the
    // browser do its jump (the app listens for it), then correct it before
    // the next paint.
    const fix = () => {
      let id = '';
      try { id = decodeURIComponent(window.location.hash.replace(/^#/, '')); } catch { return; } // a stray "%"
      const el = id ? document.getElementById(id) : null;
      if (el && secsEl.contains(el)) el.scrollIntoView({ block: 'start' });
    };
    const onClick = (e) => {
      const a = e.target.closest ? e.target.closest('a[href*="#"]') : null;
      if (!a || a.origin !== window.location.origin || a.pathname !== window.location.pathname) return;
      requestAnimationFrame(fix);
    };
    const onHash = () => requestAnimationFrame(fix);
    document.addEventListener('click', onClick);
    window.addEventListener('hashchange', onHash);
    cleanups.push(() => {
      document.removeEventListener('click', onClick);
      window.removeEventListener('hashchange', onHash);
    });

    // Keyboard focus landing on something in a HELD card. A held card is only
    // really showing between its natural top and its natural end: past its
    // end the next card is over it, before its top the card before still is,
    // and its own banner covers the top of what is left. The browser cannot
    // know any of that (it sees the held rectangle, and scrolls as if the
    // card would move), so the page is scrolled just far enough to bring the
    // focused thing into the part of its card that is showing: the same
    // landing as above, asked for the nearest edge.
    let byKey = false;
    const onKey = (e) => { if (e.key === 'Tab') byKey = true; };
    const onPointer = () => { byKey = false; };
    const onFocus = (e) => {
      if (!byKey || !secsEl.contains(e.target)) return;
      if (!e.target.closest('.dk-sec')) return;
      patched.call(e.target, { block: 'nearest', behavior: 'instant' });
    };
    document.addEventListener('keydown', onKey, true);
    document.addEventListener('pointerdown', onPointer, true);
    document.addEventListener('focusin', onFocus);
    cleanups.push(() => {
      document.removeEventListener('keydown', onKey, true);
      document.removeEventListener('pointerdown', onPointer, true);
      document.removeEventListener('focusin', onFocus);
    });
  };

  // (The tap that asks for a landing comes BEFORE the landing, so it does not
  // release it; the next touch, wheel or key does.)
  const touch = () => {
    st.touched = true;
    if (st.landed && performance.now() - st.landed.at > 120) st.landed = null;
  };

  st.start = () => {
    html.setAttribute('data-seam', '');
    seam.mount(st);
    window.addEventListener('scroll', st.kick, { passive: true });
    window.addEventListener('resize', remeasure);
    if (ro) arts.forEach((a) => ro.observe(a));
    helpLandings();
    USER_INTENT.forEach((e) => window.addEventListener(e, touch, { passive: true }));
    st.measure();
    tick();
  };

  st.stop = () => {
    cancelAnimationFrame(raf);
    cancelAnimationFrame(mq);
    window.removeEventListener('scroll', st.kick);
    window.removeEventListener('resize', remeasure);
    USER_INTENT.forEach((e) => window.removeEventListener(e, touch));
    if (ro) ro.disconnect();
    cleanups.forEach((fn) => fn());
    seam.unmount(st);
    tabs.forEach((a) => a.removeAttribute('data-seam-cur'));
    html.removeAttribute('data-seam');
    ['--seam-vh', '--seam-strip'].forEach((p) => html.style.removeProperty(p));
    secs.forEach((s) => ['--seam-h', '--seam-hh'].forEach((p) => s.style.removeProperty(p)));
  };

  return st;
}

export function setVar(el, name, value) {
  if (el.style.getPropertyValue(name) !== value) el.style.setProperty(name, value);
}

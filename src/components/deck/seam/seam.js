// THE SEAM — how one opened card gives way to the next as the page scrolls.
// (Donald's pick of the five hand-offs tried on 24.11.26; the other four are
// in git history on the branch claude/deck-handoffs.)
//
// The card's frame stays put on the screen, and a hard horizontal line
// travels up through it as you scroll. Above the line is the card leaving,
// below it the card arriving. Neither card's body moves while the line
// crosses it.
//
// THE BANNER RIDES THE LINE. The arriving card's banner (its number, title
// and live figure) sits just under the line and comes up with it from the
// foot of the frame. When the line reaches the top of the frame the banner
// locks under the top bar, and stays there while its card is read. Scrolling
// back up it runs in reverse: the banner comes off the top and travels down
// with the line.
//
// ON THE REAL (TALL) CARDS: only a card's FIRST and LAST screen are crossed
// by a line. In between, the card scrolls inside the frame.
//   leaving   when its end reaches the bottom of the frame it stops there
//   arriving  the next card's body is already in place behind it
//   the line  is where the next card's top edge WOULD be if the page were
//             simply scrolling, so it moves exactly with the scroll
// No scroll distance is added or taken away by the hold itself.
//
// HOW: every card near the screen is held by position: sticky between two
// limits (its end no higher than the frame's bottom, its top no lower than
// the frame's top), which the browser does in step with the scroll. This file
// then shows each card ONLY inside the stretch of screen it would naturally
// occupy (clip-path), moves the arriving banner down to the line (transform),
// and draws the line where two stretches meet.
//
// THE REST (1.12.26). Without it a card was whole for one scroll position
// only: its own line had just reached the top of the frame, and one pixel
// later the next card's line was already rising over its last lines. So
// between two cards the page now RESTS: once a card's end has come to the
// bottom of the frame the card is held there, whole, while the page scrolls
// REST of the frame's height further. Only then does the next line enter the
// frame. Nothing is added to a card for this (no blank paper): the rest is a
// stretch of scrolling in which the card you are reading stays put.
//   - a card that fits the frame is whole for the entire rest;
//   - a taller card's last screenful is;
//   - a fold bar at a card's end is on screen, and tappable, for all of it.
//     (Until now such a card got about 200px of blank paper under its bar
//     instead; the rest replaces that, so every card ends the same way.)
// The last card rests too: it is held while the footer comes up to it.
// In the flow the rest is a gap after each card (a margin, seam.css), so
// "where a card naturally is" already includes it: the line is still the
// next card's natural top edge, and still moves exactly with the scroll.
// Scripted landings (stage.js) keep a card at rest for the same reason.
import './seam.css';
import { setVar } from './stage';

// How far the page rests between two cards, as a share of the frame's height.
// THE ONE NUMBER to change if the rest feels too long or too short.
const REST = 0.3;

export default {
  mount(st) {
    const ui = document.createElement('div');
    ui.className = 'seam-ui';
    ui.setAttribute('aria-hidden', 'true');
    const floor = document.createElement('div');
    floor.className = 'seam-floor';
    ui.appendChild(floor);
    const lines = st.secs.map((s, i) => {
      if (i === 0) return null; // the first card simply scrolls on, after the hero
      const ln = document.createElement('div');
      ln.className = 'seam-ln';
      ln.hidden = true;
      return ui.appendChild(ln);
    });
    document.body.appendChild(ui);
    st.seam = { ui, floor, lines, live: [], rect: [], ride: [], lock: [], foot: -2 };
    st.html.style.setProperty('--seam-rest', String(REST));
    st.colours = st.secs.map((s) => Array.from(s.classList).find((c) => c.startsWith('k-')) || '');
  },

  measure(st) {
    // The frame's sides are the card's own sides.
    const r = st.arts[0].getBoundingClientRect();
    st.seam.ui.style.setProperty('--seam-fl', `${r.left}px`);
    st.seam.ui.style.setProperty('--seam-fw', `${r.width}px`);
    st.m = parseFloat(getComputedStyle(st.html).getPropertyValue('--seam-m')) || 16;
  },

  frame(st) {
    const s = st.seam;
    const place = st.strip;          // the frame's top: under the top bar
    const floor = st.vh - st.m;      // the frame's bottom
    // 1 · read where the held cards really are (before anything is written)
    for (let i = 0; i < st.n; i++) s.rect[i] = s.live[i] ? st.secs[i].getBoundingClientRect().top : 0;
    // 2 · write
    let again = false;
    let foot = -1;
    for (let i = 0; i < st.n; i++) {
      const sec = st.secs[i];
      const top = st.top[i];
      const H = st.H[i];
      const rest = st.gap[i] || 0;     // how far the page rests after this card (THE REST)
      let ride = 0;
      // Held only while near the screen: a far-off card is left where the flow puts it.
      const live = top + H > -st.vh && top < 2 * st.vh;
      if (live !== !!s.live[i]) {
        s.live[i] = live;
        sec.classList.toggle('seam-live', live);
        sec.style.removeProperty('--seam-clip'); // newly held: hidden until its rectangle has been read
        again = live || again;
      } else if (live) {
        // Show it only where it would naturally be.
        const up = Math.max(0, top - s.rect[i]);   // held ABOVE its natural place → hide its top
        // held BELOW it → hide its end, but not until the rest is over: for
        // that long the card is held whole, and the next line is not in the frame
        const down = Math.max(0, s.rect[i] - top - rest);
        const clip = up >= H || down >= H ? 'inset(100% 0 0 0)' : `inset(${up.toFixed(1)}px 0 ${down.toFixed(1)}px 0)`;
        setVar(sec, '--seam-clip', clip);
        // The banner rides the line: moved down from the card's (held) top to
        // where that top naturally is.
        if (up > 0.5 && up < st.vh) ride = up;
      }
      // THE THIN BANNER (16.12.26): while the banner is pinned under the top
      // bar (the card's own top has gone above the frame's, so the banner
      // stands over its body), it shows only its thin line. seam.css. (From
      // the real top, read above: an arriving card is held AT the frame's
      // top, never above it, so its riding banner is never thin.)
      const lock = live && !!s.live[i] && s.rect[i] < place - 1;
      if (lock !== !!s.lock[i]) {
        s.lock[i] = lock;
        sec.classList.toggle('seam-lock', lock);
      }
      if (ride !== (s.ride[i] || 0)) {
        s.ride[i] = ride;
        st.heads[i].style.transform = ride ? `translate3d(0, ${ride.toFixed(1)}px, 0)` : '';
      }
      if (top < floor && top + H + rest >= floor) foot = i; // (a resting card is still at the foot)
      // The line: this card's natural top edge, while it is inside the frame.
      const ln = s.lines[i];
      if (ln) {
        const show = top > place - 2 && top < floor;
        if (ln.hidden === show) ln.hidden = !show;
        if (show) ln.style.transform = `translate3d(0, ${(top - 2).toFixed(1)}px, 0)`;
      }
    }
    // The frame's bottom print takes the colour of the card at its foot.
    if (foot !== s.foot) {
      s.foot = foot;
      s.floor.className = `seam-floor ${foot >= 0 ? st.colours[foot] : ''}`;
      s.floor.hidden = foot < 0; // no card at the foot (the hero, the footer): no frame
    }
    if (again) st.kick();
  },

  unmount(st) {
    if (st.seam) st.seam.ui.remove();
    st.html.style.removeProperty('--seam-rest');
    st.secs.forEach((sec, i) => {
      sec.classList.remove('seam-live', 'seam-lock');
      sec.style.removeProperty('--seam-clip');
      st.heads[i].style.transform = '';
    });
  },
};

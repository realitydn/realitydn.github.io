// THE PHOTOS IN THE OPENED CARDS: fetched once the first screen is done, so
// they are there before the reader scrolls into a card (1.12.26).
//
// The owner: the photos "in Inside don't seem to load until the tab is fully
// open … I'd like them to be there before we scroll fully into the tab".
//
// Left to `loading="lazy"`, the browser decided, and got it wrong both ways:
//   - the gallery's photos sit in the carousel's clipped track, most of them
//     off to the side, so on the dev server they waited until the card was
//     on screen (and then came as 80–400 KB originals);
//   - in the production build every opened card is held near the screen
//     (the Seam), so the browser fetched all of them at once with the first
//     screen: 25 photos, 3.3 MB, which held the page's load event back to
//     about 23 s on a slow 4G line.
//
// So these photos (the event posters on "What's happening", the photo on
// "First time here?", the Inside carousel, the QR on "Find us") carry no
// address at all until their turn, and then they are fetched at once.
//
// WHEN. After the page has loaded (window "load"), at the browser's next idle
// moment (at most 2 s later): the first screen pays for the shopfront alone.
// Straight away if the reader goes ahead of that: scrolls past the first
// screen, follows a link to a place on the page (a card on the first screen,
// the bar's menu, a #gallery link), or arrives on one (/#host).
//
// IN WHAT ORDER. Card by card, in the order the reader meets them: a card's
// photos are asked for when the card before it has its photos (or 3 s after
// that card's turn came, whichever is first), so the posters on card 01 are not
// slowed down by the gallery five cards further on. A link straight to a
// card gives that card its turn at once (and the queue carries on from there
// as well as from the top).
//
// THE STATIC HTML (prerender) carries these photos without an address too:
// their frames, sizes and alt text, nothing to fetch. Given one, even lazy,
// the browser fetched the posters and the First photo from the static page
// before the script had replaced it (in the plain flow of the static page
// they are within the browser's lazy-load distance of the first screen):
// 725 KB on the first screen, then fetched again. The cost: a visitor with
// no script sees the frames empty (the site's search entries and link
// previews use the og image, not these).
//
//   const [warm, arrived] = useWarm(Number(no), howMany);
//   <img {...warmProps(warm, { src, srcSet, sizes })} onLoad={arrived} onError={arrived} … />
import { useCallback, useEffect, useRef, useSyncExternalStore } from 'react';

// How long a card waits for the one before it to finish. (On a slow 4G line
// one heavy event poster, 476 KB, took 6 s alone: the next card should not
// wait for all of that.)
const NEXT_AFTER_MS = 3000;

let started = false;
let going = false;
const cards = new Set();   // the card numbers with photos waiting (registered)
const on = new Set();      // the cards whose turn has come
const done = new Set();    // the cards whose photos have all arrived
const subs = new Set();
const off = [];

const isStatic = () => typeof window !== 'undefined' && !!window.__PRERENDER__;
const notify = () => subs.forEach((f) => f());

function turn(n) {
  if (n == null || on.has(n)) return;
  on.add(n);
  notify();
  setTimeout(() => finished(n), NEXT_AFTER_MS);
}

// Card n's photos are in (or it has waited long enough): the next card's turn.
function finished(n) {
  if (done.has(n)) return;
  done.add(n);
  const next = [...cards].sort((a, b) => a - b).find((c) => c > n && !done.has(c));
  if (next != null) { if (on.has(next) && done.has(next)) finished(next); else turn(next); }
}

function go(card) {
  if (!going) {
    going = true;
    off.splice(0).forEach((f) => f());
    if (cards.size) turn(Math.min(...cards));
  }
  if (card) turn(card);
}

// The card a place on the page belongs to (its number, 1 = the first card).
function cardAt(hash) {
  let el = null;
  try { el = hash.length > 1 ? document.getElementById(decodeURIComponent(hash.slice(1))) : null; } catch { el = null; }
  const sec = el && el.closest ? el.closest('.dk-sec') : null;
  const i = sec ? Array.from(document.querySelectorAll('.dk-secs > .dk-sec')).indexOf(sec) : -1;
  return i < 0 ? 0 : i + 1;
}

function listen(target, type, fn, opts) {
  target.addEventListener(type, fn, opts);
  return () => target.removeEventListener(type, fn, opts);
}

function start() {
  if (started || typeof window === 'undefined' || isStatic()) return;
  started = true;
  // links to a place on this page: always (they say where the reader is going)
  listen(window, 'hashchange', () => go(cardAt(location.hash)));
  listen(document, 'click', (e) => {
    const a = e.target && e.target.closest ? e.target.closest('a[href*="#"]') : null;
    if (!a) return;
    const u = new URL(a.href, location.href);
    if (u.hash.length > 1 && u.pathname === location.pathname) go(cardAt(u.hash));
  }, true); // (capture: before the deck scrolls to it)
  // arriving on a place on the page: the reader is already on their way. (The
  // cards register as they mount, just after this, so wait a frame.)
  if (location.hash.length > 1) { requestAnimationFrame(() => go(cardAt(location.hash))); return; }
  const idle = () => {
    if (window.requestIdleCallback) window.requestIdleCallback(() => go(), { timeout: 2000 });
    else setTimeout(() => go(), 200);
  };
  if (document.readyState === 'complete') idle();
  else off.push(listen(window, 'load', idle, { once: true }));
  off.push(listen(window, 'scroll', () => { if (window.scrollY > window.innerHeight) go(); }, { passive: true }));
}

function subscribe(f) {
  start();
  subs.add(f);
  return () => subs.delete(f);
}

// [warm, arrived]: whether card `card`'s photos may be fetched now, and the
// function each of its `count` photos calls when it has arrived (or failed).
export function useWarm(card, count) {
  const warm = useSyncExternalStore(subscribe, () => !isStatic() && on.has(card), () => false);
  // registered while rendering, so the queue knows every card before the
  // first idle moment (adding to a set notifies nobody)
  if (typeof window !== 'undefined' && !isStatic()) cards.add(card);
  useEffect(() => {
    // (a card that mounts after the queue has passed its place: its turn now)
    if (going && [...cards].every((c) => c >= card || done.has(c))) turn(card);
  }, [card]);
  const got = useRef(0);
  useEffect(() => { if (warm && count === 0) finished(card); }, [warm, count, card]);
  const arrived = useCallback(() => {
    got.current += 1;
    if (got.current >= count) finished(card);
  }, [card, count]);
  return [warm, arrived];
}

// The photo's attributes for the stage it is at. Not yet warm (and in the
// static HTML): no address, so nothing is fetched; the frame keeps its size
// from width/height or its box. Warm: the address, fetched now. (The order
// is the order React sets them in: sizes and loading before the address, so
// the browser picks once and does not wait.)
export function warmProps(state, { src, srcSet, sizes }) {
  if (!state) return { sizes, loading: 'lazy' };
  return { sizes, loading: 'eager', srcSet, src };
}

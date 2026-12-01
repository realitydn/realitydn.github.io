/* site-bar/bar.js — makes the site's top bar work on the pages the site does
   not render with React (the event report). scripts/site-bar.mjs puts the
   bar on those pages at build time, with its words in data-site-bar; this
   script does what Header.jsx does on the rest of the site:
     - the menu (below 1024px) and the language list open and close (Escape,
       a tap outside, a link inside);
     - the Night switch (the same "reality-theme" choice as the site);
     - the live line: open or closed in Đà Nẵng, and from 761px, while a
       song is playing, the song under it (the now-playing feed, same rules
       as src/data/deck/now-playing.js; masthead.css hides it on a phone, and
       a phone never asks). The site's own first line names the rooms in use;
       that needs the events feed and the site's code, so the report states
       the hours.
   Plain script, no dependencies. Nothing here can break the page: every step
   is guarded. */
(function () {
  'use strict';
  var bar = document.querySelector('header.mh[data-site-bar]');
  if (!bar) return;
  var S = {};
  try { S = JSON.parse(bar.getAttribute('data-site-bar')) || {}; } catch (e) { S = {}; }
  var root = document.documentElement;
  var reduce = window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  var CLOSE = '<svg aria-hidden="true" focusable="false" width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="square" stroke-linejoin="miter"><path d="M6 6l12 12M6 18L18 6"/></svg>';

  // ── panels: the menu and the language list ─────────────────────────────
  var panels = [];
  function panel(btn, el, onSet) {
    if (!btn || !el) return;
    var p = { btn: btn, el: el, set: function (open) {
      el.hidden = !open;
      btn.setAttribute('aria-expanded', open ? 'true' : 'false');
      if (onSet) onSet(open);
    } };
    btn.addEventListener('click', function () {
      var open = el.hidden;
      panels.forEach(function (q) { if (q !== p) q.set(false); });
      p.set(open);
    });
    el.addEventListener('click', function (e) {
      if (e.target.closest && e.target.closest('a')) p.set(false);
    });
    panels.push(p);
  }
  var menuBtn = bar.querySelector('[aria-controls="mobile-nav"]');
  var menuIcon = menuBtn ? menuBtn.innerHTML : '';
  panel(menuBtn, document.getElementById('mobile-nav'), function (open) {
    menuBtn.innerHTML = open ? CLOSE : menuIcon;
    if (S.openMenu && S.closeMenu) menuBtn.setAttribute('aria-label', open ? S.closeMenu : S.openMenu);
  });
  panel(bar.querySelector('[aria-controls="site-bar-langs"]'), document.getElementById('site-bar-langs'));
  document.addEventListener('keydown', function (e) {
    if (e.key !== 'Escape') return;
    panels.forEach(function (p) { if (!p.el.hidden) { p.set(false); p.btn.focus(); } });
  });
  document.addEventListener('pointerdown', function (e) {
    if (!bar.contains(e.target)) panels.forEach(function (p) { p.set(false); });
  });

  // ── Night ───────────────────────────────────────────────────────────────
  var themeBtns = bar.querySelectorAll('[data-site-theme]');
  function night() { return root.getAttribute('data-theme') === 'dark'; }
  function label() {
    var T = S.theme || {};
    // the name says the mode a tap switches TO, as the site's switch does
    var text = (T.group || 'Theme') + ': ' + (night() ? (T.day || 'Day') : (T.night || 'Night'));
    for (var i = 0; i < themeBtns.length; i++) { themeBtns[i].setAttribute('aria-label', text); themeBtns[i].setAttribute('title', text); }
  }
  function setTheme(dark) {
    if (!reduce) {
      root.classList.add('theme-settling');
      setTimeout(function () { root.classList.remove('theme-settling'); }, 750);
    }
    root.setAttribute('data-theme', dark ? 'dark' : 'light');
    var metas = document.querySelectorAll('meta[name="theme-color"]');
    for (var i = 0; i < metas.length; i++) metas[i].setAttribute('content', dark ? '#0a0703' : '#fffbf1');
    try { localStorage.setItem('reality-theme', dark ? 'dark' : 'light'); } catch (e) { /* private mode */ }
    label();
  }
  for (var i = 0; i < themeBtns.length; i++) themeBtns[i].addEventListener('click', function () { setTheme(!night()); });
  label();

  // ── the live line ─────────────────────────────────────────────────────
  var lines = bar.querySelectorAll('.mh-live');
  if (!lines.length) return;
  var fill = function (str, time) { return String(str || '').replace('{time}', time); };
  function hourNow() {
    try {
      var parts = new Intl.DateTimeFormat('en-GB', { timeZone: 'Asia/Ho_Chi_Minh', hour: '2-digit', hourCycle: 'h23' }).formatToParts(new Date());
      for (var i = 0; i < parts.length; i++) if (parts[i].type === 'hour') return Number(parts[i].value);
    } catch (e) { /* old browser */ }
    return null;
  }
  function el(tag, cls, text) {
    var n = document.createElement(tag);
    if (cls) n.className = cls;
    if (text != null) n.textContent = text;
    return n;
  }
  function pulse(off) { var p = el('span', 'dk-pulse' + (off ? ' dk-pulse-off' : '')); p.setAttribute('aria-hidden', 'true'); return p; }
  // the first line: open or closed (null: keep what the page was built with)
  function statusSeg() {
    var h = hourNow();
    if (h == null) return null;
    var open = h >= 11 || h < 2; // 11:00 – 02:00 (src/data/deck/open-hours.js)
    var seg = el('span', 'mh-seg');
    seg.appendChild(pulse(!open));
    seg.appendChild(document.createTextNode((open ? S.open : S.closed) + ' · ' + fill(open ? S.till : S.opens, open ? '02:00' : '11:00')));
    return seg;
  }
  // the second line: the song, or null
  function songSeg(track) {
    if (!track) return null;
    var seg = el('span', 'mh-seg mh-song');
    seg.appendChild(el('span', 'mh-k', S.playing));
    seg.appendChild(el('span', 'mh-t', track.title));
    if (track.artist) seg.appendChild(el('span', 'mh-a', track.artist));
    return seg;
  }
  function render(track) {
    for (var i = 0; i < lines.length; i++) {
      var box = lines[i].querySelector('.mh-lines') || lines[i];
      var first = box.querySelector('.mh-seg:not(.mh-song)');
      var oldSong = box.querySelector('.mh-song');
      var now = statusSeg();
      if (now && !(first && first.textContent === now.textContent)) {
        if (first) box.replaceChild(now, first); else box.insertBefore(now, box.firstChild);
      }
      var song = songSeg(track);
      if (oldSong && song && oldSong.textContent === song.textContent) continue; // same song: no reprint
      if (oldSong) box.removeChild(oldSong);
      if (song) box.appendChild(song);
    }
  }
  render(null);

  // The song: asked every pollMs while the tab is visible and the window is
  // 761px or wider (the bar is always on screen; on a phone it shows no
  // song). Shown only when the feed says playing, with a title, and its
  // answer is no older than freshMs.
  if (!S.nowPlaying || typeof fetch !== 'function' || !window.matchMedia) return;
  var wide = window.matchMedia('(min-width: 761px)');
  var timer = 0;
  var busy = false;
  function view(doc) {
    if (!doc || doc.playing !== true || !doc.track || typeof doc.track.title !== 'string' || !doc.track.title.trim()) return null;
    var at = Date.parse(doc.generatedAt);
    if (isNaN(at) || Math.abs(Date.now() - at) > (S.freshMs || 180000)) return null;
    var artists = Array.isArray(doc.track.artists) ? doc.track.artists.filter(function (a) { return typeof a === 'string' && a.trim(); }) : [];
    return { title: doc.track.title.trim(), artist: artists.join(', ') };
  }
  function ask() {
    clearTimeout(timer);
    timer = 0;
    if (busy || document.hidden || !wide.matches) return;
    busy = true;
    fetch(S.nowPlaying, { headers: { Accept: 'application/json' }, cache: 'no-store' })
      .then(function (r) { return r.ok ? r.json() : null; })
      .catch(function () { return null; })
      .then(function (doc) {
        busy = false;
        render(view(doc));
        timer = setTimeout(ask, S.pollMs || 30000);
      });
  }
  function wake() { if (!timer) ask(); }
  ask();
  document.addEventListener('visibilitychange', function () { if (!document.hidden) wake(); });
  if (wide.addEventListener) wide.addEventListener('change', wake); else if (wide.addListener) wide.addListener(wake);
})();

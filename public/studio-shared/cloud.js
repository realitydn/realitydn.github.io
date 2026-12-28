/* ============================================================
   REALITY STUDIOS — shared cloud client  (window.RCloud)
   ------------------------------------------------------------
   WP9 (Events Platform) part E. ONE copy for every Studio (Phase 2 of
   docs/REFACTOR-PLAN.md): Poster and Schedule each carried their own
   cloud-client.js — the Schedule's was the Poster's plus
   putDigestStory. This is that superset. An ES module: each Studio's
   main.jsx imports it before the app modules, and it sets
   window.RCloud — a permanent global, see main.jsx — to the same
   object it exports as RCloud. Print imports nothing from here yet
   (it has no cloud features); it can, like any other Studio.

   THE ONE RULE: cloud sync is STRICTLY ADDITIVE and best-effort.
   localStorage / IndexedDB (RStore) stay the source of truth.
   EVERY method here is wrapped so it can NEVER throw — on any
   error, when not signed in, or on a 503 (the hub endpoints are
   dormant until STUDIO_TOKEN_SECRET is set) it no-ops, logs ONE
   line, and returns null/false. The Studios must behave exactly
   as they do today when the hub is absent.

   Hub endpoints (live, dormant → 503 until the secret is set):
     POST {HUB}/api/studio/token         (first-party, via popup)
     GET/PUT {HUB}/api/studio/documents
     PUT/GET {HUB}/api/studio/photos/{sha256}, POST …/photos/check
     POST {HUB}/api/events/{id}/posters
     GET  {HUB}/api/feed/v1/events.json
   Sign-in popup: {HUB}/studio-auth  (postMessage 'reality-studio-token').

   Token lives in localStorage('reality-hub-token-v1') with expiry.
   Override the hub for local testing with ?hub=http://localhost:3000
   — honoured ONLY when the Studio itself is served from localhost /
   127.0.0.1. Anywhere else ?hub= is ignored (see hub() below).
   ============================================================ */
function createCloud() {
  var DEFAULT_HUB = 'https://app.realitydn.com';
  var TOKEN_KEY = 'reality-hub-token-v1';
  var TOKEN_MSG = 'reality-studio-token';
  var SIGNIN_TIMEOUT_MS = 60000;
  // A hub request that hasn't finished in this long is abandoned (resolves
  // null like any network failure) so a hung connection can't leave a Save /
  // Send button spinning forever. Plenty for a JSON read or write — but NOT for
  // an upload: on the venue's uplink (~12 KB/s on 6.10.26) a 250 KB poster
  // needs ~20s on its own, and Fun with Math lost its 4:5, story and 1:1 to
  // this exact limit while the 82 KB feed slice squeaked through. Uploads take
  // uploadBudgetMs(bytes) instead.
  var CALL_TIMEOUT_MS = 20000;
  // An upload's budget: a fixed allowance for the round trip plus time for the
  // bytes at a crawl (4 KB/s), capped so a dead connection still ends. 250 KB →
  // ~107s, 900 KB → ~270s, anything bigger → 5 min.
  var UPLOAD_BASE_MS = 45000;
  var UPLOAD_FLOOR_BPS = 4000;
  var UPLOAD_MAX_MS = 300000;
  function uploadBudgetMs(bytes) {
    var n = Math.max(0, Number(bytes) || 0);
    return Math.min(UPLOAD_MAX_MS, Math.round(UPLOAD_BASE_MS + (n / UPLOAD_FLOOR_BPS) * 1000));
  }
  // A download's budget, the same way at 8 KB/s. getDoc used to have the flat
  // 20s, so a 1–3 MB template (photos inline) on the venue's line timed out and
  // cloudPull skipped it without a word — the other machine never got it. The
  // hub's metadata list says how big each doc is (`bytes`); a caller that
  // doesn't know passes nothing and gets DOWNLOAD_UNKNOWN_BYTES' worth.
  // 1 MB → ~170s, 2 MB → ~295s, anything bigger → 5 min.
  var DOWNLOAD_FLOOR_BPS = 8000;
  var DOWNLOAD_UNKNOWN_BYTES = 2000000;
  function downloadBudgetMs(bytes) {
    var n = Number(bytes);
    if (!(n >= 0)) n = DOWNLOAD_UNKNOWN_BYTES;
    return Math.min(UPLOAD_MAX_MS, Math.round(UPLOAD_BASE_MS + (n / DOWNLOAD_FLOOR_BPS) * 1000));
  }
  // studio_documents' per-doc cap: MAX_JSON_BYTES in REALITYApp
  // src/lib/studio-documents.ts, measured on the doc's json string. Keep in step.
  var HUB_DOC_CAP = 5000000;
  var LOG = '[rcloud]';

  /* ---- hub origin (override via ?hub=, allowlisted) ----------------------- */
  // call() attaches the stored Bearer token to every request it sends to hub(),
  // so hub() must never be steerable by a stranger: an unchecked ?hub= meant a
  // crafted link (…/studio/?hub=https://evil.example) shipped the token to
  // whoever wrote it. Only two overrides are honoured:
  //   • the production hub itself (harmless, same as the default), and
  //   • http://localhost:* / http://127.0.0.1:* — and ONLY while this page is
  //     itself running on localhost/127.0.0.1, i.e. on Donald's machine.
  // Anything else is ignored (one console line) and the default hub is used.
  // The override is reduced to its origin, so a path/query smuggled into it
  // can't reshape the request URLs either.
  function isLocalHost(hostname) {
    return hostname === 'localhost' || hostname === '127.0.0.1';
  }
  var warnedHub = false;
  function hub() {
    try {
      var q = new URLSearchParams(window.location.search);
      var h = q.get('hub');
      if (h) {
        var u = new URL(h);
        if (u.origin === DEFAULT_HUB) return DEFAULT_HUB;
        if (u.protocol === 'http:' && isLocalHost(u.hostname) &&
            isLocalHost(window.location.hostname)) {
          return u.origin;
        }
        if (!warnedHub) {
          warnedHub = true;
          console.info(LOG, 'ignoring ?hub= override (not allowlisted):', u.origin);
        }
      }
    } catch (e) { /* ignore — malformed URL falls through to default */ }
    return DEFAULT_HUB;
  }

  /* ---- sign-in changes, said out loud ------------------------------------ */
  // The token lasts 12h, and it used to run out in silence: readToken() dropped
  // it, every push quietly no-opped, and the Studio's topbar went on showing the
  // email it had read at sign-in. Now every way the token goes — it expired, the
  // hub refused it (401), signed out here or in another tab — tells whoever
  // subscribed through onAuth(fn). `lapsed` remembers an UNASKED loss (expired /
  // rejected) and whose it was, so the Studio can say "signed out" and offer the
  // same account back in one click; a deliberate sign-out clears it.
  // Listeners run on a later tick, never inside the call that noticed: that call
  // can be a React render (isSignedIn() in a useState initialiser), and a
  // setState from inside someone else's render is an error.
  var SOON_MS = 15 * 60000;   // authInfo().soon: the last 15 minutes of a token
  var listeners = [];
  var lapsed = null;          // { email, reason: 'expired' | 'rejected', at } | null
  function emit(reason) {
    setTimeout(function () {
      listeners.slice().forEach(function (fn) { try { fn(reason); } catch (e) {} });
    }, 0);
  }
  function onAuth(fn) {
    if (typeof fn !== 'function') return function () {};
    listeners.push(fn);
    return function () { listeners = listeners.filter(function (f) { return f !== fn; }); };
  }
  function lapse(t, reason) {
    lapsed = { email: (t && t.email) || (lapsed && lapsed.email) || null, reason: reason, at: Date.now() };
    emit(reason);
  }
  // Another tab signing in or out changes the same localStorage key — follow it.
  // A token that tab dropped because it had run out is this tab's lapse too
  // (whichever tab read it first is the one that removed it).
  try {
    window.addEventListener('storage', function (ev) {
      if (!ev || ev.key !== TOKEN_KEY) return;
      if (ev.newValue) { lapsed = null; emit('storage'); return; }
      var old = null;
      try { old = ev.oldValue ? JSON.parse(ev.oldValue) : null; } catch (e) { old = null; }
      if (old && old.expiresAt && Date.now() >= old.expiresAt) lapse(old, 'expired');
      else emit('storage');
    });
  } catch (e) {}

  /* ---- token storage ----------------------------------------------------- */
  // Stored shape: { token, email, expiresAt }  (expiresAt = epoch ms).
  function readToken() {
    try {
      var raw = localStorage.getItem(TOKEN_KEY);
      if (!raw) return null;
      var t = JSON.parse(raw);
      if (!t || !t.token) return null;
      if (t.expiresAt && Date.now() >= t.expiresAt) {
        // expired — drop it so isSignedIn() reads false, and say so
        try { localStorage.removeItem(TOKEN_KEY); } catch (e2) {}
        lapse(t, 'expired');
        return null;
      }
      return t;
    } catch (e) { return null; }
  }
  function writeToken(t) {
    try {
      if (!t || !t.token) { localStorage.removeItem(TOKEN_KEY); return; }
      localStorage.setItem(TOKEN_KEY, JSON.stringify({
        token: t.token,
        email: t.email || null,
        // accept either an epoch-ms number or an ISO string from the popup
        expiresAt: typeof t.expiresAt === 'number'
          ? t.expiresAt
          : (t.expiresAt ? Date.parse(t.expiresAt) || null : null),
      }));
    } catch (e) { /* storage blocked — stay local-only */ }
  }
  function clearToken() { try { localStorage.removeItem(TOKEN_KEY); } catch (e) {} }

  function isSignedIn() { return !!readToken(); }
  function currentEmail() { var t = readToken(); return t ? (t.email || null) : null; }
  // authInfo() → { signedIn, email, expiresAt, soon, lapsed } — what a topbar
  // needs in one read. `soon` = under SOON_MS left; `lapsed` as above.
  function authInfo() {
    var t = readToken();
    var exp = t && t.expiresAt ? t.expiresAt : null;
    return {
      signedIn: !!t,
      email: t ? (t.email || null) : null,
      expiresAt: exp,
      soon: !!(exp && exp - Date.now() < SOON_MS),
      lapsed: t ? null : lapsed,
    };
  }

  /* ---- low-level fetch helper (never throws) ----------------------------- */
  // Returns { ok, status, json, text } or null on any thrown/network error.
  // 503 is treated as "dormant" — logged once, returned with ok:false so callers
  // no-op cleanly. A request (response headers AND body) still unfinished after
  // opts.timeoutMs (default CALL_TIMEOUT_MS) is aborted and resolves null like
  // any network failure — or, with opts.detail, { ok:false, status:0, timedOut }
  // so a caller can say WHY rather than just "failed".
  function call(method, path, opts) {
    opts = opts || {};
    var limitMs = opts.timeoutMs || CALL_TIMEOUT_MS;
    var t = readToken();
    var headers = Object.assign({}, opts.headers || {});
    if (t && t.token && opts.auth !== false) headers['Authorization'] = 'Bearer ' + t.token;
    var ctrl = null;
    var timer = null;
    try {
      if (typeof AbortController === 'function') {
        ctrl = new AbortController();
        timer = setTimeout(function () { ctrl.abort(); }, limitMs);
      }
    } catch (e) { ctrl = null; }
    function done() { if (timer) { clearTimeout(timer); timer = null; } }
    return fetch(hub() + path, {
      method: method,
      headers: headers,
      body: opts.body,
      // bearer-token auth, NOT cookies — keep it simple + CORS-safe
      credentials: 'omit',
      mode: 'cors',
      cache: 'no-store',
      signal: ctrl ? ctrl.signal : undefined,
    }).then(function (res) {
      if (res.status === 503) {
        console.info(LOG, method, path, '→ 503 (hub dormant; staying local-only)');
      }
      if (res.status === 401 && t && t.token && opts.auth !== false) {
        // token rejected/expired/revoked — drop it so we fall back to local-only.
        // Only when it was OUR token that was refused, and only if it's still the
        // stored one: a sign-in that landed while this request was in flight
        // wrote a fresh token, and an old request's 401 mustn't wipe it.
        var now = readToken();
        if (now && now.token === t.token) {
          console.info(LOG, method, path, '→ 401; clearing stored token');
          clearToken(); lapse(t, 'rejected');
        } else {
          console.info(LOG, method, path, '→ 401 for an older token; keeping the newer sign-in');
        }
      }
      if (opts.raw && res.ok) {
        // binary body (a photo): hand back the Blob, never parse it
        return res.blob().then(function (blob) {
          done();
          return { ok: true, status: res.status, json: null, text: '', blob: blob };
        });
      }
      return res.text().then(function (text) {
        var json = null;
        try { json = text ? JSON.parse(text) : null; } catch (e) {}
        done();
        return { ok: res.ok, status: res.status, json: json, text: text };
      });
    }).catch(function (err) {
      done();
      var timedOut = !!(err && err.name === 'AbortError');
      if (timedOut) {
        console.info(LOG, method, path, 'timed out after ' + Math.round(limitMs / 1000) + 's; staying local-only');
      } else {
        console.info(LOG, method, path, 'failed (offline/blocked):', err && err.message);
      }
      return opts.detail ? { ok: false, status: 0, json: null, text: '', timedOut: timedOut } : null;
    });
  }

  /* ---- sign in / out ----------------------------------------------------- */
  // Opens the hub's first-party popup; resolves with the token object on the
  // 'reality-studio-token' postMessage, or null after a 60s timeout / block.
  function signIn() {
    return new Promise(function (resolve) {
      var settled = false;
      function finish(val) {
        if (settled) return;
        settled = true;
        try { window.removeEventListener('message', onMsg); } catch (e) {}
        if (timer) clearTimeout(timer);
        resolve(val);
      }
      function onMsg(ev) {
        try {
          // accept only messages from the hub origin we opened
          if (ev.origin !== hub()) return;
          var d = ev.data;
          if (!d || d.type !== TOKEN_MSG || !d.token) return;
          writeToken({ token: d.token, email: d.email, expiresAt: d.expiresAt });
          lapsed = null;
          emit('signedIn');
          console.info(LOG, 'signed in as', d.email || '(unknown)');
          finish(readToken());
        } catch (e) { /* ignore malformed messages */ }
      }
      var timer = null;
      var popup = null;
      try {
        window.addEventListener('message', onMsg);
        var url = hub() + '/studio-auth?origin=' + encodeURIComponent(window.location.origin);
        popup = window.open(url, 'reality-studio-auth', 'width=460,height=640');
        if (!popup) {
          console.info(LOG, 'sign-in popup blocked; staying local-only');
          finish(null);
          return;
        }
        timer = setTimeout(function () {
          console.info(LOG, 'sign-in timed out (60s); staying local-only');
          finish(null);
        }, SIGNIN_TIMEOUT_MS);
      } catch (e) {
        console.info(LOG, 'sign-in failed:', e && e.message);
        finish(null);
      }
    });
  }

  function signOut() {
    clearToken();
    lapsed = null;   // asked for — nothing to warn about
    emit('signedOut');
    console.info(LOG, 'signed out (local-only)');
  }

  /* ---- documents API ----------------------------------------------------- */
  // getDoc(studio, docId) → { studio, doc_id, title, json, updated_at } | null.
  // The hub wraps its responses: GET one → { doc }, GET list → { docs } — read
  // those first (the old .document/.documents keys never existed server-side).
  // opts (all optional):
  //   bytes     — the doc's size from the metadata list; sets the time budget
  //               (downloadBudgetMs). Without it the call gets the flat 20s —
  //               fine for Schedule's small docs — unless opts.big is set.
  //   big       — size unknown but maybe large: downloadBudgetMs's default.
  //   timeoutMs — an explicit budget, overriding both.
  //   detail    — a failure resolves { ok:false, status, timedOut?, missing? }
  //               instead of null, so the caller can say why (a 404 or an
  //               empty answer is { ok:false, status, missing:true }).
  function getDoc(studio, docId, opts) {
    opts = opts || {};
    var detail = !!opts.detail;
    if (!isSignedIn()) { return Promise.resolve(detail ? { ok: false, status: 401, signedOut: true } : null); }
    var qs = '?studio=' + encodeURIComponent(studio) + '&doc_id=' + encodeURIComponent(docId);
    var limitMs = opts.timeoutMs
      || (opts.bytes != null ? downloadBudgetMs(opts.bytes) : (opts.big ? downloadBudgetMs() : 0))
      || undefined;
    return call('GET', '/api/studio/documents' + qs, { timeoutMs: limitMs, detail: detail }).then(function (r) {
      if (!r || !r.ok || !r.json) {
        if (!detail) return null;
        if (!r) return { ok: false, status: 0 };
        return { ok: false, status: r.status, timedOut: !!r.timedOut, signedOut: r.status === 401, missing: r.ok || r.status === 404 };
      }
      var doc = ('doc' in r.json) ? r.json.doc : (r.json.document || r.json);
      if (!doc) return detail ? { ok: false, status: r.status, missing: true } : null;
      // normalise the store's updated_at → the updatedAt callers compare on
      if (doc.updatedAt == null && doc.updated_at != null) doc.updatedAt = doc.updated_at;
      return doc;
    });
  }

  // listDocs(studio) → array of { doc_id, title, json, updated_at, ... } | []
  function listDocs(studio) {
    if (!isSignedIn()) { return Promise.resolve([]); }
    var qs = '?studio=' + encodeURIComponent(studio);
    return call('GET', '/api/studio/documents' + qs).then(function (r) {
      if (!r || !r.ok || !r.json) return [];
      var list = r.json.docs || r.json.documents || r.json || [];
      return Array.isArray(list) ? list : [];
    });
  }

  // putDoc(studio, docId, title, json, updatedAt, opts) → stored doc | null.
  // `json` may be a string (already-stringified doc) or an object — both ok.
  // `updatedAt` is epoch ms (defaults to now). Best-effort, last-write-wins.
  // With opts.detail a failure resolves { ok:false, status, tooBig?, timedOut?,
  // signedOut?, bytes } instead of null — so the Studio can say "too big" rather
  // than nothing. (Schedule reads a plain null; it passes no opts.)
  function putDoc(studio, docId, title, json, updatedAt, opts) {
    var detail = !!(opts && opts.detail);
    function fail(status, extra) {
      return detail ? Object.assign({ ok: false, status: status }, extra || {}) : null;
    }
    if (!isSignedIn()) { return Promise.resolve(fail(401, { signedOut: true })); }
    var jsonStr;
    try {
      jsonStr = typeof json === 'string' ? json : JSON.stringify(json);
    } catch (e) {
      console.info(LOG, 'putDoc: could not stringify doc; skipping');
      return Promise.resolve(fail(0, { error: 'could not stringify' }));
    }
    var body;
    try {
      body = JSON.stringify({
        studio: studio,
        doc_id: docId,
        title: title || '',
        json: jsonStr,
        updatedAt: typeof updatedAt === 'number' ? updatedAt : Date.now(),
      });
    } catch (e) { return Promise.resolve(fail(0, { error: 'could not stringify' })); }
    // The hub refuses a doc over its cap with a 413 — but only after the whole
    // body has come up, which for a doc that size is minutes of the venue's
    // uplink. Same measure as the hub's (the json string's length), checked here.
    if (jsonStr.length > HUB_DOC_CAP) {
      console.info(LOG, 'putDoc', docId, 'is ' + jsonStr.length + ' chars, over the hub cap; not sent');
      return Promise.resolve(fail(413, { tooBig: true, bytes: jsonStr.length }));
    }
    return call('PUT', '/api/studio/documents', {
      headers: { 'Content-Type': 'application/json' },
      body: body,
      timeoutMs: uploadBudgetMs(body.length),
      detail: detail,
    }).then(function (r) {
      if (!r || !r.ok) {
        if (r && r.status === 413) console.info(LOG, 'putDoc', docId, '→ 413 (' + jsonStr.length + ' chars; over the hub cap)');
        return fail(r ? r.status : 0, {
          tooBig: !!(r && r.status === 413),
          timedOut: !!(r && r.timedOut),
          signedOut: !!(r && r.status === 401),
          bytes: jsonStr.length,
        });
      }
      return (r.json && (r.json.document || r.json)) || true;
    });
  }

  // delDoc(studio, docId) — best-effort delete (used for template removal).
  // The hub documents API is last-write-wins; if it has no DELETE verb this
  // simply no-ops on a non-OK status. Never throws.
  function delDoc(studio, docId) {
    if (!isSignedIn()) { return Promise.resolve(false); }
    var qs = '?studio=' + encodeURIComponent(studio) + '&doc_id=' + encodeURIComponent(docId);
    return call('DELETE', '/api/studio/documents' + qs).then(function (r) {
      return !!(r && r.ok);
    });
  }

  /* ---- photos by hash (19.12.26) ----------------------------------------- */
  // Each photo goes up ONCE, under the SHA-256 of its bytes — the same hash as
  // the Studio's local 'ref:sha256:<hex>' refs — so a doc can carry refs and
  // weigh kilobytes instead of embedding every photo inline (1–3.7 MB each,
  // re-sent on every edit). REALITYApp's /api/studio/photos:
  //   PUT  /api/studio/photos/{hash}   raw bytes, Content-Type image/* → 200
  //        { ok, hash, bytes, type }; idempotent. 400 hash mismatch, 413 over
  //        10 MB, 415 bad type, 503 no R2.
  //   GET  /api/studio/photos/{hash}   → the bytes; 404 if missing.
  //   POST /api/studio/photos/check    { hashes:[≤500] } → { missing:[...] }
  // A hub without the endpoint answers 404/405 (or 503 with no R2): `absent`,
  // and the Studio sends that doc the old way (photos inline).
  var PHOTO_CHECK_MAX = 500;
  var HASH_RE = /^[0-9a-f]{64}$/;
  function photoAbsent(status) { return status === 404 || status === 405 || status === 503; }

  // checkPhotos(hashes) → { ok:true, missing:[...] }
  //                     | { ok:false, status, absent?, timedOut?, signedOut? }
  // Batches of 500; the first batch that fails ends it.
  function checkPhotos(hashes) {
    if (!isSignedIn()) { return Promise.resolve({ ok: false, status: 401, signedOut: true }); }
    var all = (hashes || []).filter(function (h) { return HASH_RE.test(h); });
    var batches = [];
    for (var i = 0; i < all.length; i += PHOTO_CHECK_MAX) batches.push(all.slice(i, i + PHOTO_CHECK_MAX));
    if (!batches.length) batches.push([]);   // still asks: an empty check is how presence is probed
    var missing = [];
    var chain = Promise.resolve(null);
    batches.forEach(function (b) {
      chain = chain.then(function (fail) {
        if (fail) return fail;
        return call('POST', '/api/studio/photos/check', {
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ hashes: b }),
          detail: true,
        }).then(function (r) {
          if (!r || !r.ok || !r.json || !Array.isArray(r.json.missing)) {
            var st = r ? r.status : 0;
            return { ok: false, status: st, absent: photoAbsent(st), timedOut: !!(r && r.timedOut), signedOut: st === 401 };
          }
          r.json.missing.forEach(function (h) { if (HASH_RE.test(h)) missing.push(h); });
          return null;
        });
      });
    });
    return chain.then(function (fail) { return fail || { ok: true, missing: missing }; });
  }

  // putPhoto(hash, blob) → { ok:true, hash, bytes, type }
  //                      | { ok:false, status, absent?, tooBig?, timedOut?, signedOut? }
  // Time budget from the blob's size (uploadBudgetMs), like every upload.
  function putPhoto(hash, blob) {
    if (!isSignedIn()) { return Promise.resolve({ ok: false, status: 401, signedOut: true }); }
    if (!HASH_RE.test(hash || '') || !blob) { return Promise.resolve({ ok: false, status: 0, error: 'nothing to send' }); }
    return call('PUT', '/api/studio/photos/' + hash, {
      headers: { 'Content-Type': blob.type || 'application/octet-stream' },
      body: blob,
      timeoutMs: uploadBudgetMs(blob.size),
      detail: true,
    }).then(function (r) {
      if (!r || !r.ok) {
        var st = r ? r.status : 0;
        console.info(LOG, 'putPhoto', hash.slice(0, 12), '→', r ? (r.timedOut ? 'timed out' : st) : 'no-response');
        return { ok: false, status: st, absent: photoAbsent(st), tooBig: st === 413, timedOut: !!(r && r.timedOut), signedOut: st === 401 };
      }
      return Object.assign({ ok: true, hash: hash }, r.json || {});
    });
  }

  // getPhoto(hash, opts) → { ok:true, blob } | { ok:false, status, missing?, timedOut? }
  // opts.bytes sets the time budget (downloadBudgetMs); unknown → its default.
  function getPhoto(hash, opts) {
    if (!isSignedIn()) { return Promise.resolve({ ok: false, status: 401, signedOut: true }); }
    if (!HASH_RE.test(hash || '')) { return Promise.resolve({ ok: false, status: 0 }); }
    var bytes = opts && opts.bytes != null ? opts.bytes : undefined;
    return call('GET', '/api/studio/photos/' + hash, { raw: true, detail: true, timeoutMs: downloadBudgetMs(bytes) })
      .then(function (r) {
        if (!r || !r.ok || !r.blob) {
          var st = r ? r.status : 0;
          return { ok: false, status: st, missing: st === 404, timedOut: !!(r && r.timedOut) };
        }
        return { ok: true, blob: r.blob };
      });
  }

  /* ---- poster write-back ------------------------------------------------- */
  // putPoster(eventId, slot, blob, contentType, opts)
  //   → { ok:true, slot, url, seriesWide, seriesForced, skipped:[{ id, title, date }] }
  //   | { ok:false, status, timedOut?, signedOut?, error? } — never null, so the
  //     Studio can say which image failed and why (status 0 = never answered).
  // slot ∈ { feed, poster4x5, square1x1, story }.
  // opts.scope === 'series' asks the hub to stamp the whole series — the series
  // default plus every date, hand-edited ones included, except the special dates
  // (a name of their own), which it leaves alone unless their ids are in
  // opts.include. `skipped` names the ones it left. Both fields are omitted for a
  // normal send; a hub that predates scope answers seriesForced: undefined.
  function putPoster(eventId, slot, blob, contentType, opts) {
    if (!isSignedIn()) { return Promise.resolve({ ok: false, status: 401, signedOut: true }); }
    if (!eventId || !slot || !blob) { return Promise.resolve({ ok: false, status: 0, error: 'nothing to send' }); }
    var fd;
    try {
      fd = new FormData();
      fd.append('slot', slot);
      var ct = contentType || (blob && blob.type) || 'image/png';
      var ext = ct.indexOf('webp') >= 0 ? 'webp'
        : (ct.indexOf('jpeg') >= 0 || ct.indexOf('jpg') >= 0 ? 'jpg' : 'png');
      fd.append('file', blob, slot + '.' + ext);
      if (opts && opts.scope) fd.append('scope', String(opts.scope));
      ((opts && opts.include) || []).forEach(function (id) { fd.append('include', String(id)); });
    } catch (e) {
      console.info(LOG, 'putPoster: could not build form data; skipping');
      return Promise.resolve({ ok: false, status: 0, error: 'could not build the upload' });
    }
    return call('POST', '/api/events/' + encodeURIComponent(eventId) + '/posters', {
      body: fd, // browser sets multipart Content-Type + boundary
      timeoutMs: uploadBudgetMs(blob.size),
      detail: true,
    }).then(function (r) {
      if (!r || !r.ok || !r.json) {
        console.info(LOG, 'putPoster', eventId, slot, '→', r ? (r.timedOut ? 'timed out' : r.status) : 'no-response');
        return {
          ok: false,
          status: r ? r.status : 0,
          timedOut: !!(r && r.timedOut),
          signedOut: !!(r && r.status === 401),
          error: (r && r.json && r.json.error) || null,
        };
      }
      return r.json;
    });
  }

  /* ---- upload-size optimizer ---------------------------------------------- */
  // optimizeImage(blob, targetW, targetH, opts) → Promise<{ blob, type }>.
  // Downscales a render (typically the 2x-supersampled export PNG) to
  // targetW×targetH and re-encodes it for UPLOAD — WebP by default, JPEG when
  // opts.prefer === 'image/jpeg' (the story slot: Instagram's share intake
  // doesn't reliably take WebP) or when the browser can't encode WebP (Safari
  // silently falls back to PNG in toBlob, which we detect by the result type).
  // The full-res PNG stays local — this only shrinks what we send to the hub.
  // Never throws; never returns something BIGGER than the input — on any
  // failure it resolves with the original blob untouched.
  function optimizeImage(blob, targetW, targetH, opts) {
    opts = opts || {};
    var fallback = { blob: blob, type: (blob && blob.type) || 'image/png' };
    return new Promise(function (resolve) {
      try {
        if (!blob || typeof window.createImageBitmap !== 'function') { resolve(fallback); return; }
        createImageBitmap(blob).then(function (bmp) {
          try {
            // never upscale — cap the target at the rendered size
            var w = Math.max(1, Math.min(Math.round(targetW || bmp.width), bmp.width));
            var h = Math.max(1, Math.round(targetH ? Math.min(targetH, bmp.height) : bmp.height * (w / bmp.width)));
            var c = document.createElement('canvas');
            c.width = w; c.height = h;
            var ctx = c.getContext('2d');
            ctx.imageSmoothingEnabled = true;
            ctx.imageSmoothingQuality = 'high';
            ctx.drawImage(bmp, 0, 0, w, h);
            try { bmp.close(); } catch (e0) {}
            var wantJpeg = opts.prefer === 'image/jpeg';
            function encodeJpeg() {
              // renders are opaque (export sets backgroundColor), so JPEG is safe
              c.toBlob(function (jpg) {
                if (jpg && jpg.size < blob.size) resolve({ blob: jpg, type: 'image/jpeg' });
                else resolve(fallback);
              }, 'image/jpeg', wantJpeg ? 0.9 : 0.85);
            }
            if (wantJpeg) { encodeJpeg(); return; }
            c.toBlob(function (webp) {
              // Safari has no WebP encoder and hands back PNG — check the type
              if (webp && webp.type === 'image/webp' && webp.size < blob.size) {
                resolve({ blob: webp, type: 'image/webp' });
              } else {
                encodeJpeg();
              }
            }, 'image/webp', 0.82);
          } catch (e) { resolve(fallback); }
        }).catch(function () { resolve(fallback); });
      } catch (e) { resolve(fallback); }
    });
  }

  /* ---- daily digest card + FB cover ------------------------------------- */
  // putDigestStory(date, blob, contentType) → { ok, date, url } | null
  //
  // Files one day's 9:16 schedule card against that date's row in the app's daily
  // digest (/staff/digest), so whoever posts the morning WhatsApp message finds the
  // picture sitting beside the prose instead of hunting a zip in Downloads.
  //
  // Best-effort by design, exactly like putPoster: signed out, hub dormant, or a
  // rejected token all resolve null rather than throwing. Nothing about a Studio
  // EXPORT is allowed to fail because Backstage was unreachable.
  function putDigestStory(date, blob, contentType) {
    return postDigestImage('putDigestStory', '/api/studio/digest-story', 'story', date, blob, contentType);
  }

  // putDigestCover(date, blob, contentType) → { ok, date, url } | null
  //
  // The same day's Facebook Page cover, filed beside its story card, so the 8:00
  // routine that swaps the Page cover has a picture to fetch instead of a zip.
  // Same best-effort contract as putDigestStory.
  function putDigestCover(date, blob, contentType) {
    return postDigestImage('putDigestCover', '/api/studio/digest-cover', 'cover', date, blob, contentType);
  }

  function postDigestImage(label, path, stem, date, blob, contentType) {
    if (!isSignedIn()) { return Promise.resolve(null); }
    if (!date || !blob) { return Promise.resolve(null); }
    var fd;
    try {
      fd = new FormData();
      fd.append('date', String(date));
      var ct = contentType || (blob && blob.type) || 'image/png';
      var ext = ct.indexOf('webp') >= 0 ? 'webp'
        : (ct.indexOf('jpeg') >= 0 || ct.indexOf('jpg') >= 0 ? 'jpg' : 'png');
      fd.append('file', blob, stem + '-' + date + '.' + ext);
    } catch (e) {
      console.info(LOG, label + ': could not build form data; skipping');
      return Promise.resolve(null);
    }
    return call('POST', path, {
      body: fd, // browser sets multipart Content-Type + boundary
      timeoutMs: uploadBudgetMs(blob.size),
    }).then(function (r) {
      if (!r || !r.ok || !r.json) {
        console.info(LOG, label, date, '→', r ? r.status : 'no-response');
        return null;
      }
      return r.json;
    });
  }

  /* ---- feed read --------------------------------------------------------- */
  // fetchFeed({from, to, location, tag}) → the events.json document | null.
  // Anonymous public read — does NOT require sign-in (no bearer sent).
  function fetchFeed(params) {
    params = params || {};
    var qs = [];
    ['from', 'to', 'location', 'tag'].forEach(function (k) {
      if (params[k]) qs.push(k + '=' + encodeURIComponent(params[k]));
    });
    var path = '/api/feed/v1/events.json' + (qs.length ? '?' + qs.join('&') : '');
    return call('GET', path, { auth: false }).then(function (r) {
      if (!r || !r.ok || !r.json) {
        console.info(LOG, 'fetchFeed →', r ? r.status : 'unavailable', '(feed not available yet)');
        return null;
      }
      return r.json;
    });
  }

  /* ---- expose ------------------------------------------------------------ */
  return {
    HUB: DEFAULT_HUB,
    hub: hub,
    isSignedIn: isSignedIn,
    currentEmail: currentEmail,
    authInfo: authInfo,
    onAuth: onAuth,
    signIn: signIn,
    signOut: signOut,
    getDoc: getDoc,
    listDocs: listDocs,
    putDoc: putDoc,
    delDoc: delDoc,
    putPoster: putPoster,
    putDigestStory: putDigestStory,
    putDigestCover: putDigestCover,
    optimizeImage: optimizeImage,
    fetchFeed: fetchFeed,
    uploadBudgetMs: uploadBudgetMs,
    downloadBudgetMs: downloadBudgetMs,
    checkPhotos: checkPhotos,
    putPhoto: putPhoto,
    getPhoto: getPhoto,
  };
}

// The one RCloud per page. Never clobber an existing one (double-load safety:
// a second bundle or a stray copy on the same page shares the first).
export const RCloud = window.RCloud || (window.RCloud = createCloud());

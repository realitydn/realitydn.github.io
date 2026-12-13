# REALITY Schedule Studio — Spec v2

*The Schedule Generator. Drafted June 2026 against Design System Year 2.1. Revised after review — v2 decisions:*

- *Notion database becomes the event **source of truth** (replaces the Google Calendar pull); CSV import added as the simple/bridge path.*
- *The current AC Weekly Schedule is a **Year 1 artifact** — it informs content and grammar, not the design. The Year 2 schedule should look better than it's ever been.*
- *Schedules can **start on any day**, controlled by a day-strip range slider that also sets carousel splits.*
- *Outputs are **channel presets** (IG, FB, Stories, WhatsApp, print…), each with its own dimensions, safe zones, and furniture — not a generic format list.*
- *Bilingual day labels / event lines: dropped.*
- *Curated **style variations ("Looks")** added — meaningful range without poster-level fine-grained control.*

## 1. Goal

Replace the manual weekly-schedule workflow with a small in-house tool that:

1. Holds the schedule as **structured data** — ~30 events per week, entered once or pulled from Notion.
2. **Renders every channel automatically** from that one source: print, IG feed carousel, Stories, WhatsApp, daily cards, and whatever comes next. No per-format rearranging by hand.
3. Treats this as a **Year 2 design project**, not a port: locked palette, canonical wordmark SVG, real QR, hard corners, flat down-shadows, riso DNA — composed fresh, aiming above the Year 1 sheet.
4. Makes readability at 30 events/week a *system property* — auto-fit ladder, capacity meters, auto-legend — not something to eyeball every week.

**Design center: data-driven, not canvas-driven.** A schedule is the same system every week with different rows — so the tool is an *event-list editor with live, deterministic previews*. Variation comes from **Looks** (curated style presets, §8), never from dragging text boxes.

## 2. The Year 1 sheet — reference, not template

What carries over from the current AC Weekly Schedule is the *information design* that works:

- Row grammar: time · title · location codes · flag glyphs (`17:00: How to DJ 2E $`).
- Day blocks color-coded on a fixed weekday mapping; date range in the header.
- Location codes (`1L 2L 2E 3P`) with a legend; `*` pre-registration / `$` fee flags.
- Day-level statuses (`CLOSED FOR STAFF TRIP`), the support-note box, wifi + pass on print only.

Everything visual is up for redesign under Year 2 rules. Concretely better than Year 1: aligned tabular time columns, a real type hierarchy from the token sheet, day blocks that sit on the paper (down-shadow, ink structure) instead of floating flat fills, the canonical wordmark instead of set text, a real QR, auto-legend instead of a fixed one, and channel-correct sizing instead of one image cropped everywhere.

## 3. Data model

One document per schedule range. Autosaved to localStorage, exportable/importable as JSON (the archive format).

```js
{
  version: 2,
  range: { start: '2026-06-08', days: 7 },   // start = ANY day of week; days 1–10
  header: { title: 'PUBLIC EVENTS' },          // editable for special weeks
  days: {                                      // per-date status overrides
    '2026-06-14': { status: 'closed', note: 'CLOSED FOR STAFF TRIP' }
    // default: open
  },
  events: [{
    id: 'ev_x1',
    date: '2026-06-11',                        // ISO date within range
    start: '17:00',                            // 24h HH:MM
    end: '21:00',                              // null | HH:MM | 'late' → "ALL NIGHT"
    title: 'Spill It w/Dr. Steph: Desire, Intimacy',
    titleShort: null,                          // optional, used when a row must shrink
    locations: ['2L'],                         // 0..n codes from the registry
    flags: { prereg: false, fee: false },
    emphasis: 'none',                          // 'none' | 'bold' | 'banner' (§8)
    hide: [],                                  // channel ids to omit from
    repeat: null,                              // null | 'weekly' — projected by eventsOn, never copied
    repeatUntil: null, exceptions: [],         // weekly cap + skipped weeks
    notionId: null,                            // (legacy name) REALITY app feed OCCURRENCE id; null = typed in here
    seriesId: null                             // app feed series id — stable across weeks; the sync keys on it
  }],
  feedPrefs: {},                               // your presentation of synced events, by 's:'+seriesId / 'e:'+id (§4)
  feedDeleted: [],                             // tombstones: synced events deleted here stay deleted (§4)
  savedAt: 0,                                  // epoch ms of the last real edit — cloud sync compares this
  splits: ['2026-06-11'],                      // carousel part boundaries (split AFTER this date)
  footer: {
    supportNote: true,
    supportText: 'While many of our events are free…',   // editable, has default
    wifi: 'auto'                               // auto = channel preset decides (print: on)
  },
  style: {
    look: 'ledger',                            // see §8
    theme: 'day',                              // day | night | paper | carbon | press (print always renders on white)
    inkSaver: false                            // NOT BUILT — written by newDoc, read by nothing (Phase 2 idea, never shipped)
  }
}
```

**Location registry** (tool-level config, editable, drives the auto-legend):
`1L` 1st-Floor Lounge · `2L` 2nd-Floor Lounge · `2E` Event Space · `3P` 3rd-Floor Patio.
Adding/renaming a code is config, not code.

**Sorting is derived**: events always render in start-time order within a day. Moving an event = changing its `date` or `start`. No manual ordering state. A day is the venue's **night**: a start before 06:00 sorts after the late evening (it is the tail of that night), and the feed files such an event under the previous date.

## 4. Getting events in

Five paths, and they compose. *(Updated 23.09.26 — the primary path is now the REALITY app feed, item 4; the Notion text is kept below as history.)*

**First run** (nothing in localStorage) opens a blank document on the **current week** (Mon–Sun, Asia/Ho_Chi_Minh) and pulls the feed into it. The old June 2026 30-event seed is a dev fixture only: `?seed=stress`.

1. **Clone → next week** *(was "Start from last range")* — moves the range on one period. Weekly series stay put (they project); one-offs typed in here shift forward; **synced one-offs do not clone** (the new week's own arrive from the feed — a copied one would be a ghost the sync never removes).
2. **Quick-add line** — one text input per day speaking the legacy grammar:
   `17:00 - 21:00: Happy Hour: Buy1Get1 Cocktails 1L/2E *` → parsed into a row. Also accepts a whole pasted block with `MON`/`TUE`… or date headers, mapped onto the visible range — the day-one migration path from the old file.
3. **CSV import** — flexible column mapper (remembered once configured). The pinned interchange format (`Schedule Studio CSV v1`) is what Claude or any script should emit:

   ```csv
   date,start,end,title,title_short,locations,flags,emphasis
   2026-06-08,17:00,21:00,Happy Hour: Buy1Get1 Cocktails,,1L/2E,,
   2026-06-08,19:00,late,Board Game Night,,1L/2L/2E/3P,,
   2026-06-13,20:30,,REALITY 1-Year Anniversary Party,,2E,prereg fee,banner
   ```

   `date` ISO · `start` 24h HH:MM · `end` empty / HH:MM / `late` (renders ALL NIGHT) · `locations` slash-separated registry codes · `flags` any of `prereg fee` (or `*` `$`) · `emphasis` empty / `bold` / `banner`. Unknown columns are ignored; header names are case-insensitive; closed-day statuses are set in-app, not in CSV. Notion's native **Export → CSV** maps onto this with the column mapper, so CSV is also the zero-setup Notion bridge.
   *Interim workflow while the Notion DB catches up:* ask Claude to pull a week from the REALITY Google Calendar (MCP) and emit a `Schedule Studio CSV v1` file — drop it into the importer. The format is documented in project memory so any session produces it correctly.
4. **REALITY app feed — automatic** *(built, WP9; replaces the Notion pull below)*. `GET app.realitydn.com/api/feed/v1/events.json?from&to` — public, no sign-in. Pulled on open, again whenever the range moves (debounced), and from Import → *Pull from REALITY feed*; all three run the same `mergeFeedIntoDoc`:
   - *Window:* the range plus the two weeks after it — needed to infer weekly.
   - *Weekly is inferred:* the feed has no recurrence field and nobody tags `weekly`, while nearly every instance carries a `seriesId` (one-off workshops included). A row is `weekly` only when the same series comes back **exactly 7 days later at the same start** inside the window (or carries a `weekly` tag). Only the last in-range instance of a series projects forward, so a 10-day range never doubles one up.
   - *Merge:* synced rows are replaced wholesale by the fresh ones (the app is the source of truth: title, time, place, $/* flags); purely-local rows are kept; a local row — or local weekly series — that duplicates a synced event on a covered date is dropped. Status other than `published` is excluded (the public feed only serves published today; the guard stays).
   - *Your presentation sticks:* short title, emphasis, hide-on, a hand-set end and skipped weeks live in `feedPrefs`, keyed by **series** (feed ids change every week) or by occurrence for a one-off — so they follow the series week to week and survive navigating away and back. A short title only carries to a different occurrence when the title is unchanged (Film Club's film changes weekly).
   - *Deletions stick:* deleting a synced event writes a tombstone (`feedDeleted`) — a weekly series by series, a one-off by occurrence — and the merge skips it. Restore from Inspector → Document → *Hidden from app sync*.
   - *Failure:* an unreachable feed leaves the week as it is and says so in the day strip with **Retry**; an empty response never wipes a week.
   - *Import dialog:* **Sync** = the merge above; **Replace** also clears the hand-made rows in the range first — a local weekly series gets those dates as skipped weeks instead of projecting in beside the feed.

   ~~**Notion pull**~~ *(history — never built; superseded by the app feed)* — the schedule database lives in Notion; the Studio pulls a date range and maps rows to events.
   - *Transport:* the Notion API forbids browser CORS, so the pull runs through the **local launcher's server** (`serve-schedule.cjs` gains a `/api/notion` proxy; integration token lives in a gitignored `tools/schedule-notion.config.json`). The deployed copy at realitydn.com/schedule keeps CSV/paste/clone; if pull-from-anywhere ever matters, the existing `worker/` is the natural home for a token-secured endpoint (Phase 3).
   - *Mapping (property names configurable):* Title ← title prop · Date ← date prop (start[/end] times) · Locations ← multi-select · Flags ← `Pre-reg` / `Fee` checkboxes or multi-select · Emphasis ← checkbox · cancelled/draft statuses excluded by a Status select filter.
   - *Diff view:* re-pull any time; rows match on `notionId` and show **added / changed / removed**, approved per row. Local edits you've made (e.g. `titleShort`) survive a re-pull. **Not built:** the feed sync applies changes directly (a toast counts them) — there is no per-row approval.
   - *Schema note:* the database doesn't exist yet — defining it is part of Phase 2, and the mapper should tolerate renames so the DB can evolve.
5. **Manual row editor** — always available (§9).

## 5. Channels

One layout engine; a **channel preset registry** layers on top. A preset = dimensions, safe areas, background, furniture rules, part behavior, filename suffix. Adding a channel is config + a preview tab, not a new renderer.

| Channel | Canvas | Bg | Notes |
|---|---|---|---|
| **IG feed** | 4:5 · 1080×1350 · @2× PNG (2160×2700) | Cream | Carousel; parts from the day-strip splits. Part 1 carries header/wordmark; final part carries legend, support note, site + address, swipe-back arrow. |
| **FB feed** | 4:5 · 1080×1350 · @2× PNG | Cream | Same geometry as IG today — separate preset slot so FB can diverge later without touching IG. |
| **Stories / WhatsApp status** | 9:16 · 1080×1920 · @2× PNG | Cream | Safe zones 140px top / 160px bottom; type scaled up (~1.2×) so the story fills its space. **No arrows** — stories sequence automatically. |
| **WhatsApp share card** | 4:5 · 1080×1350 · @2× PNG (2160×2700) | Cream | The whole range on one card, two balanced columns (or the Grid). Was 1:1 1080×1080 until 8e4d0c1 — a square clipped dense weeks. WhatsApp shows a 4:5 image uncropped in chat. Must read at ~300px thumbnail. Its own type ladder (23 → 19px, short titles from 20px); past the floor it clips, and the export says so before it leaves (§13). Rendered headlessly by auto mode (§13). |
| **Print — weekly** | A4 landscape · 1123×794 css px · @3× (≈288 DPI) → PDF | White | Full furniture: legends, wifi + pass, support note, wordmark, address, site, QR. Ink-saver option (§8). |
| **Print — counter card** | A5 portrait → PDF @3× | White | Daily card at the bar. *(Phase 2)* |
| **Daily — story** | 9:16 · 1080×1920 · @2× PNG | Cream | "Today at REALITY." **Export all open days → ZIP** for batch posting. |
| **Daily — feed** | 4:5 · 1080×1350 · @2× PNG | Cream | Same daily document, feed geometry. Dailies travel alone → always full mandatory footer (wordmark, address, site, QR). |
| **Screen / TV** | 16:9 · 1920×1080 PNG | Cream or Night | Whole range on one landscape frame for an in-bar display. *(Phase 3)* |

Furniture rules live in the preset (wifi: print only; legend: final carousel part + all print; QR: everywhere except mid-carousel parts), with per-document overrides when needed. Exports: per-channel, or **Export All → ZIP**.

**File naming:** `reality-schedule-2026-06-08-ig-1.png`, `-stories-2.png`, `-wa.png`, `-print.pdf`, `reality-daily-2026-06-11-story.png`, archive `reality-schedule-2026-06-08.json`, bundle `reality-schedule-2026-06-08.zip`.

## 6. Layout engine — readability at 30 events

The renderer owns arrangement. Its contract: **never overflow silently, never shrink below the legibility floor.**

**Row anatomy** (weekly surfaces):
```
17:00          Spill It w/Dr. Steph: Desire, Intimacy   2L *
└ time col      └ title (Space Grotesk 600, ink)        └ codes + flags
  Space Grotesk 500, tabular figures,                     Space Grotesk 500,
  fixed-width column — colons align                       --fg-dim
  down the whole day stack
```
- `emphasis` rows: Montserrat 700 UPPERCASE with a day-accent underline bar. The editor hints past two per range.
- Closed/note days: quiet ink-on-cream strip, Montserrat 600 caps.

**Auto-fit density ladder — estimated, then measured.** Each part is first sized by estimate (leading → type steps → title wrap with `titleShort` → floor ≈26px digital / ≈9pt print; WhatsApp gets one extra step). The rendered DOM is then **measured for real**: if the estimate missed, the part bumps itself down the remaining ladder, then down the **footer ladder** (full → compact → minimal), before flagging **over capacity** in the editor with suggested moves: shift a split handle, shorten titles, or hide a row from that channel. The preview reports its measured truth back to the capacity bar, so the bar never contradicts the canvas. Two-column surfaces (print, WhatsApp) additionally fall back from the carousel split to a **balanced split** when the carousel's heavy side won't fit a column.

**Footer density** (`auto` / full / compact / minimal, in document settings): full = stacked legend + dashed support box + meta; compact = single-line legend + plain support line + meta; minimal = legend line + meta. Auto compacts only when a heavy week needs the room.

**Splits per channel.** The day strip's split handles (§9) set the global carousel parts. Channels resolve against capacity independently — Stories fit fewer rows than feed, so a range that's 2 parts on IG may auto-suggest 3 on Stories; suggestions are accepted, never silently applied.

**Capacity meters.** Every day in the editor carries a fits / tight / over indicator per active channel — Thursday goes amber as you add its eighth event, before you ever open a preview.

**Auto-legend.** Legends list only codes/flags present in the rendered part's source. No `$` events → no `$` line.

**Thumb check.** Preview toggle rendering the active part at ~300px wide (WhatsApp/IG thumbnail). Day blocks and date range must read at thumb; rows read at full size.

## 7. Day colors — the locked palette, glued to weekdays

Year 2 locks 7 accents; the mapping is **keyed to the weekday, not the position** — a range starting Thursday reorders the sequence but THU stays THU-colored. Regulars learn the code; that recurring mapping *is* the navigation aid.

| MON | TUE | WED | THU | FRI | SAT | SUN |
|---|---|---|---|---|---|---|
| green `#43b02a` | blue `#18a7e0` | purple `#6e3179` | pink `#ed1b72` | red `#ed2224` | orange (amber) `#fdb515` | yellow `#fddf00` |

Ink text on all blocks except purple (Wednesday), which takes cream (`--on-ink` logic); Night theme uses the lifted purple (`#9a4faa`). Mapping is overridable per document but the default should almost never move. *(Shifted June 2026 — each day took the colour of the day after it in the original Year 2 mapping.)*

This is a deliberate, documented exception to the poster system's category-coding: on schedule surfaces, color codes **days**, not event categories.

## 8. Looks — the style system

Curated variation without poster-level control: a **Look** is a named preset bundling layout architecture, day-block treatment, type scale relationships, and footer composition — every Look defined for every channel, all token-true (palette, type roles, hard corners, down-shadows are never optional). Looks live in one config module (`schedule-looks.jsx`); adding one touches nothing else.

All weekly surfaces share the Year 2 **masthead**: canonical wordmark + ĐÀ NẴNG eyebrow, the header title as a tracked Montserrat label, the date range as a **stamped chip** (2px ink border, paper fill, down-shadow), under a **3px masthead rule**; footers sit on a 3px rule of their own. Carousel arrows are a consistent ink pair (forward right, back left) — feed only.

Launch set — four Looks spanning the brand's energy spectrum (**Ledger, Stack, and Grid shipped in v1**; Marquee is Phase 3):

- **Ledger** *(default — structured)*: the refined time-table. Day rail left, aligned time column, generous cream, quiet footer. The everyday workhorse; closest in spirit to what regulars know, executed properly.
- **Stack** *(structured-plus)*: full-width day banners — each day a color bar spanning the canvas with its date, events beneath. Bolder color presence, strong vertical rhythm; reads beautifully as a carousel where each part is a wall of color-coded bands.
- **Grid** *(modular)*: the brand's square-cell grid made literal — bordered day cells with color-strip headers (4×2 on landscape print, 2-up on digital), the odd cell carrying legend + wordmark + QR. Strongest on print and TV where the whole range shows at once; a cell that truly can't fit its day shows an ink **+ MORE** tab rather than hiding the cut silently.
- **Marquee** *(expressive — special weeks)*: oversized day typography as structure — Montserrat Thin 100 day names at display scale, ghosted behind or interlocked with the event stack, color blocking with multiply interactions. Anniversary weeks, festival runs, holiday programming.

Global style dials (the only ones — deliberately few):
- **Theme** *(shipped)*: Day (cream) / Night (cream-on-ink, purple lifts to `#9a4faa`) for digital channels; print always Day on white.
- **Footer density** *(shipped)*: auto / full / compact / minimal (§6).
- **Ink-saver** (print): day blocks render as 2px ink outlines with an accent edge instead of solid fills — toner-friendly A4 runs. *(Phase 2)*
- **Type density**: handled by the auto-fit ladder, surfaced read-only — not a knob to fiddle.

Per-event appearance is a three-step **emphasis ladder**, honored by every Look so a big party stands out in Ledger and Stack alike:
- `none` — standard row.
- `bold` — Montserrat 700 UPPERCASE row with a day-accent underline bar.
- `banner` — the row becomes a full-width day-accent block (ink text, stamped shadow) — the ANNIVERSARY PARTY treatment.

Beyond that ladder, per-event styling deliberately doesn't exist. If a week needs more art than Marquee provides, that's a Poster Studio job.

## 9. Interface

Three panes plus the day strip, same chrome family as Poster Studio (`rs-*` skin), desktop-first (≥1024px full editor; below that, read-only preview + export still work).

```
┌──────────────────────────────────────────────────────────────────────┐
│ TOPBAR  Reality SCHEDULE STUDIO · ‹ Jun 8 – Jun 14 › · Look: Ledger  │
│         [Last range ⟳] [Paste] [CSV] [Notion ⇣]    Export: PNG PDF ALL│
├──────────────────────────────────────────────────────────────────────┤
│ DAY STRIP  ◄█ MON █ TUE █ WED █ THU ║ FRI █ SAT █ SUN █►            │
│            drag ends = range (any start day, 1–10 days)              │
│            drag ║ handles = carousel splits · per-day capacity dots  │
├──────────────┬───────────────────────────────────┬───────────────────┤
│ DAYS (left)  │ PREVIEW (center)                  │ INSPECTOR (right) │
│              │                                   │                   │
│ ▾ MON 8.6 ●  │ tabs: IG · FB · Stories · WA ·    │ Selected event:   │
│   17:00 How  │       Print · Daily ▾ · (TV)      │  date · start·end │
│   19:00 Boa  │                                   │  title (+short)   │
│   + quick add│ [ live render of active channel,  │  locations chips  │
│ ▾ TUE 9.6 ●  │   part pager when carousel ]      │  flags · emphasis │
│   …          │                                   │  hide-on channels │
│ ▸ SUN 14.6 ⊘ │ zoom · thumb-check · capacity bar │ ── no selection:  │
│   CLOSED…    │ safe-zone overlay (Stories)       │ channel settings, │
│              │                                   │ theme, footer     │
└──────────────┴───────────────────────────────────┴───────────────────┘
```

- **Day strip — the range slider.** The whole range as a row of color-coded day chips: drag the ends to set start/length (any weekday, 1–10 days), drag the split handles between chips to set carousel parts. Capacity dots per chip, per active channel. This one control answers "start from any day" and "where does part 2 begin" in the same gesture.
- **Left — days as a list.** Status toggle (open/closed + note), event rows, quick-add input per day speaking the §4 grammar. Click to select; drag a row onto another day to move it.
- **Center — live preview** of the active channel at fit-to-stage scale, with part pager for carousels, safe-zone overlay on Stories, thumb-check toggle, capacity meter. Clicking an event in the preview selects it (interactive, not a drag canvas).
- **Right — inspector.** Selected event → full row editor. Nothing selected → active channel's settings + document style (Look, theme, footer toggles).
- **Keyboard path:** enter the whole week without the mouse — quick-add per day, `Tab` between fields, `Enter` commits, `Delete` removes selection (guarded while typing; a whole weekly series asks first).
- **Undo / redo** *(built 23.09.26)*: `Ctrl/⌘+Z`, `Ctrl/⌘+Shift+Z` or `Ctrl+Y`, and Undo/Redo in the topbar. 60 steps; edits less than 0.5s apart are one step (a typed title is one undo). Feed syncs and cloud loads are not steps — undo never "undoes a sync". Ignored while focus is in a field (the field keeps its own undo). *New blank* and *Delete series* confirm first and are undoable.
- **Week navigation:** `« ‹ › »` plus **This week**; every range change re-pulls the feed (§4). **NOT SAVED — storage full** shows in the topbar if the localStorage autosave fails (the quota is shared with Poster + Print Studio).
- Motion per tokens: parts stamp in with `--ease-stamp`/`--stagger`; `prefers-reduced-motion` ships end-states.

## 10. Architecture & delivery

Sibling of Poster Studio, same zero-build philosophy. *(As built, 24.09.26 — after the refactor: `schedule-data.jsx` re-exports `data-model` (rooms, dates, the doc, `eventsOn` — still the one place weekly projection happens), `data-parse` (quick-add, paste, CSV v1), `data-feed` (mapping + merge, tombstones), `data-edit`, `data-store` (IndexedDB + the localStorage coexistence copy) and `data-brand`; `schedule-render.jsx` is the dispatcher over a layout kernel (`render-config/fit/parts/footer`) and one module per output (`render-carousel`, `render-wa`, `render-print`, `render-daily(-kit)`, `render-cover(-kit)`); `schedule-app.jsx` is the shell over `app-*` hooks and panels. `main.jsx` is the esbuild entry; the cloud client is `studio-shared/cloud.js` (`window.RCloud`). The original plan below is kept as history; `schedule-import/layout/looks/channels.jsx`, the `/api/notion` proxy and `schedule-notion.config.json` were never built.)*

```
public/schedule/
  index.html             ← React 18 UMD + Babel standalone + CDN libs (noindex, like /studio)
  schedule-data.jsx      ← model, parsers (quick-add/paste/CSV), registry, defaults
  schedule-import.jsx    ← CSV mapper UI, Notion pull + diff view
  schedule-layout.jsx    ← measuring/auto-fit engine + part renderers
  schedule-looks.jsx     ← the Look definitions (Ledger/Stack/Grid/Marquee)
  schedule-channels.jsx  ← channel preset registry + per-channel frames
  schedule-app.jsx       ← shell: day strip, panes, inspector, export
  schedule.css           ← rs-* chrome + reality-tokens.css
tools/serve-schedule.cjs ← static server (port 4502) + /api/notion proxy
tools/schedule-notion.config.json  ← integration token + DB id (gitignored)
Schedule Studio.bat      ← launcher, clone of Poster Studio.bat
```

- **Deploys for free**: under `public/`, ships with the site build to `realitydn.com/schedule` (noindex/nofollow). The deployed copy has everything except Notion pull (local-proxy-only until/unless a `worker/` endpoint is wanted — Phase 3).
- **Shared brand assets**: `reality-tokens.css`, `reality-wordmark.svg`, real QR (matrix JS/SVG) — copied in, with a future `public/brand/` dedupe noted.
- **Export pipeline reused verbatim** from the Studio: html-to-image (`pixelRatio` 2 digital / 3 print), jsPDF (px_scaling), JSZip, the render-settle-capture loop for multi-part exports.
- **Persistence**: localStorage autosave (`reality-schedule-doc-v2`) + explicit JSON download/upload as the permanent archive. *(The planned recent-ranges list was never built — one working document, moved week to week.)* A failed autosave is shown, not swallowed.
- **Cloud draft** *(built, WP9)*: signed in, the working doc syncs to the hub (`studio_documents`, `schedule/working`). Nothing is pushed until the sign-in pull has compared the two copies, and then only after a real edit here; the compare is `savedAt` vs `savedAt` (last edit on each side). A newer cloud copy is **offered** (confirm, undoable) — never applied or overwritten silently.
- **Not in scope**: publishing schedule data into the site's pages. The document format + layout engine are the obvious feed/component if a styled site schedule is ever wanted (Phase 3+).

## 11. Phasing

**Phase 1 — shipped (replaces the current workflow end-to-end):**
data model + editor + day strip (any-start range, splits) · **Ledger / Stack / Grid** looks · Year 2 masthead + 3px rules + date stamp · **Day / Night theme** · IG/FB feed carousel (ink arrow pair) · Stories (filled, no arrows) · **WhatsApp share card** · print A4 PDF · daily story + feed cards · emphasis ladder · measured auto-fit + footer density ladder + balanced-column fallback + capacity meters + auto-legend · quick-add/paste + CSV import + last-range clone · PNG/PDF/ZIP export · localStorage + JSON archive · launcher + deploy.

**Phase 2 — the automation dividend:**
~~Notion pull via local proxy + diff view (schema mapping against the existing DB)~~ → **shipped instead as the REALITY app feed sync** (§4: automatic, no per-row approval) · counter card A5 · thumb-check · per-channel split suggestions · ink-saver print *(not built; `style.inkSaver` is inert)*.

**Phase 3 — reach:**
**Marquee** look · TV 16:9 · worker-based Notion endpoint for the deployed copy · shared `public/brand/` dedupe · site schedule page fed by the same documents.

## 12. Status

- **Events source** *(23.09.26)* — the REALITY app feed is the source of truth and syncs automatically (§4). CSV v1 stays the interchange/fallback format (a Claude-emitted calendar pull still imports). *Was:* "Notion — DB exists but isn't fully current yet … Phase 2 maps the pull against the real DB schema" — superseded.
- **WhatsApp** — confirmed priority channel; the share card shipped in Phase 1 (1:1 at first, 4:5 since 8e4d0c1). Posted twice a week by REALITYApp's routine through auto mode (§13, 10.12.26).
- **Looks** — Ledger / Stack / Grid / Marquee direction approved; per-event emphasis ladder (`bold` / `banner`) works in every Look. Ledger ships in v1.

## 13. Auto mode — the headless render *(built 10.12.26)*

For a machine, not a person: REALITYApp's WhatsApp routine renders the week's card with Puppeteer and posts it twice a week (Sunday + Thursday afternoon). Code: `app-auto.jsx` (the mode), `render-measure.jsx` (the read-back it shares with the editor's export). Tests: `scripts/test-studios/auto.mjs` (`npm run test:studios -- --only auto`). **The app side is built against exactly what follows — change the two together.**

**URL.** `/schedule/?auto=1&channel=wa&start=YYYY-MM-DD&days=N`
- `channel` — `wa` (default) or `daily` (the per-day story + FB cover, see *Daily* below). Anything else → `status:'error'`.
- `start` — a real calendar date. `days` — whole number 1–10 for `wa`, 1–14 for `daily` (default 7).
- `seed=stress` — start from the June stress week instead of a fresh doc (tests only).
- `hub=` — the usual localhost-only feed override (`studio-shared/cloud.js`); ignored on realitydn.com.

**The doc.** If `window.__SCHEDULE_AUTO_DOC__` is set before load (`page.evaluateOnNewDocument`), it is used: the bare Studio doc, `{ json: doc }` as the cloud's `schedule/working` row comes back, or a JSON string of either. Its `range` is replaced by `start`/`days`. With nothing injected, a fresh doc for that range. **Either way the public feed is then merged in**, exactly as the editor does on open (`applyFeedToDoc`): feed rows are refreshed, and the hand edits on them — short titles, emphasis, rows hidden on WhatsApp, deletions (tombstones), hand-set ends — are carried by series, so they hold on next week's occurrences too. CLOSED days, title, layout and palette come from the doc as given.

**What it never touches.** No IndexedDB, no saved doc in localStorage, no sign-in token, no cloud read or write: the feed is fetched from the hub directly with no credentials. An auto run cannot disturb anyone's saved schedule. (The shared control kit reads its UI-hint key on import — a read of a preference; nothing is ever written.) The test suite spies on storage and on every hub request to hold this.

**The page.** Only the card, at native 1080×1350, at 0,0. No editor, no "AUTO" marker, nothing else that could end up in a capture.

**`window.__scheduleAuto`** — set at once to `status:'loading'`, replaced once at the end. Poll until `status !== 'loading'` (or listen for the `schedule-auto` window event).

```js
{
  version: 1,
  status: 'loading' | 'ready' | 'error',
  error: null | 'the REALITY feed answered HTTP 503',   // human-readable
  range: { start: '2026-12-14', days: 7 },
  // — ready only ———————————————————————————————————————
  channel: 'wa', title: 'PUBLIC EVENTS', look: 'ledger', theme: 'day',
  size: { w: 1080, h: 1350 },
  source: 'injected' | 'fresh' | 'seed:stress',
  feed: { total: 61, rows: 37 },     // instances in the fetched window / rows for the range
  warnings: [],                       // e.g. an empty feed under an injected doc
  fit: {
    fontPx: 20,          // the row type size actually drawn (CSS px at 1×)
    step: 3,             // WA ladder 0–4 = 23, 23, 21.5, 20, 19 px (× the layout's factor)
    floorStep: 4, atFloor: false,
    shortTitles: true,   // step ≥ 3: rows with a short title draw it
    density: 'full',     // footer: full | compact | minimal
    clipped: false,      // any row cut, or any box overflowing > 3px
    moreBadge: false,    // a Grid cell is showing "+ MORE"
    overflowPx: 0,       // deepest overflow of any clipping box
    cutRows: 0,          // rows rendered but not wholly visible (not in events)
    fits: true,          // !clipped && !moreBadge — the one to gate a post on
  },
  events: [              // exactly what was DRAWN, in card order
    { date: '2026-12-14', time: '19:00', end: null | '21:00' | 'late',
      title: 'Monday Board Game Night',      // the title as drawn — short or full
      rooms: ['1L','2L','2E','3P'],          // location codes
      marks: ['prereg','fee','donation'],    // * $ + — any subset
      emphasis: 'none' | 'bold' | 'banner' },
  ],
  days: [ { date: '2026-12-20', status: 'open' | 'closed', note: null | 'CLOSED FOR STAFF TRIP' } ],
  doc: { … },            // the doc as drawn (after range + feed merge), a plain copy
  exportPng: ({ scale = 2 } = {}) => Promise<'data:image/png;base64,…'>,  // 2 → 2160×2700
}
```

- **Measured, not estimated.** `fit` and `events` are read off the rendered card's DOM after the fit has settled — the same node `exportPng` captures. Fonts are loaded and confirmed first, the card is laid out once, then remounted with every face in so the fit ladder starts from final metrics.
- **Errors are terminal.** A bad URL, a feed that can't be reached / isn't JSON / answers non-2xx, a fresh doc whose feed is empty, a font that didn't load, fonts that can't be embedded in the PNG, a render that throws, or no result within 60 s → `status:'error'` with `fit:null`, `events:[]`, and an `exportPng` that rejects. Never a half-rendered `ready`.
- **A short title shows only at step ≥ 3.** On a light week the card has room for full titles and draws them; `events[].title` always says which went out.

**Runner sketch.**
```js
await page.evaluateOnNewDocument(d => { window.__SCHEDULE_AUTO_DOC__ = d; }, workingDocJson);
await page.goto('https://realitydn.com/schedule/?auto=1&channel=wa&start=2026-12-14&days=7');
await page.waitForFunction(() => window.__scheduleAuto && window.__scheduleAuto.status !== 'loading', { timeout: 90000 });
const r = await page.evaluate(() => { const a = window.__scheduleAuto; return { ...a, exportPng: undefined }; });
if (r.status !== 'ready') throw new Error(r.error);
if (!r.fit.fits) { /* don't post a cut-off card — say what to shorten */ }
const png = await page.evaluate(() => window.__scheduleAuto.exportPng({ scale: 2 }));
```

**The editor uses the same read-back.** Exporting the WhatsApp channel, or Everything, first renders the WA card offscreen and measures it; a cut-off card asks before it exports ("The WhatsApp card is cut off: 8 rows cut off …"), instead of leaving the Studio in silence.

### Daily — `channel=daily` *(built 13.12.26)*

For the app's calendar-sync routine: when a day's events change, re-make that day's 9:16 story card and FB cover. `/schedule/?auto=1&channel=daily&start=YYYY-MM-DD&days=N` (N 1–14). Doc injection, the feed merge, the never-touches list, fonts and error handling are exactly as for `wa` above.

**The cards are the hand export's.** For every open date in the range the page draws the same `PartCanvas` (`channelId 'daily'`, variant `story` / `cover`) that Export → Everything captures and `pushDigestCards` sends, from the same doc — card style, cover layout, theme and the auto-fit ladders included. Closed days get no card (the export makes none); an open day with no events still gets one (so does the export). The test suite holds auto mode's stress-week captures to the exports suite's hand-export goldens, pixel for pixel.

**Cancelled events.** Drawn exactly as the hand export draws them — that is, **not at all**: the feed maps only published instances, and the merge drops a synced row the feed no longer has. They are *listed* on their day with `cancelled: true`, so a runner can see what left: a feed instance in the window whose `status` isn't `published` (`cancelReason: 'status:cancelled'` etc.), or a synced row the injected doc had on that date that the feed no longer carries and that wasn't deleted on purpose (`'gone from the feed'`).

```js
{
  version: 1, status: 'ready', error: null,
  range: { start: '2026-12-14', days: 7 },
  channel: 'daily', card: 'classic', cover: 'banner', theme: 'day',
  source, feed, warnings, doc,                  // as for wa
  days: [{
    date: '2026-12-19', status: 'open' | 'closed', note: null | 'CLOSED FOR STAFF TRIP',
    events: [{                                   // drawn events in time order, then the cancelled ones
      id: '009f03d8-…',          // the feed instance id (notionId); a hand-added row's own id
      rowId, seriesId, title, titleShort, start: '20:00', end: null | '23:00' | 'late',
      rooms: ['1L'], marks: ['fee'], emphasis: 'none',
      cancelled: false, cancelReason: null }],
    story: {                                     // null on a closed day
      size: { w: 1080, h: 1920 },
      fit: { fontPx: 50, step: 0, floorStep: 6, atFloor, shortTitles: false, density: 'full',
             clipped, moreBadge: false, overflowPx, cutRows, truncatedTitles, fits },
      problem: null | '1 row cut off',           // fitProblem(fit), the editor's wording
      cut: ['009f03d8-…'] },                     // ids of events not wholly on the card
    cover: { size: { w: 851, h: 315 }, fit: { … }, problem, cut },   // ladder 36 → 14 px
  }],
  exportDay: (date, 'story' | 'cover', { scale }?) => Promise<'data:image/png;base64,…'>,
}
```

- **`fit` per card** is measured off the rendered card like `wa`: `step` counts down that card's own ladder (story `DAILY_LAD.story` 50 → 29 px, step 0 = largest; cover `COVER_LAD` 36 → 14 px), `fits` is the one to gate a post on, and the cover's own overflow check (`CoverFitCtx`) is folded into `clipped`. `truncatedTitles` counts rows whose title is clamped or ellipsised (still drawn; not a clip).
- **`exportDay(date, kind)`** returns the bytes `pushDigestCards` sends for that date: captured at 2× as the export captures it, the story downsampled to 1080×1920 (`toStoryBlob`), the cover kept at 1702×630 (`toCoverBlob`). `{ scale: n }` returns the raw capture at n× instead. It rejects for a date outside the range or a closed day.
- The editor's export does **not** yet warn before pushing a clipped daily card — auto mode's `fit` is the only signal so far.

```js
await page.goto('https://realitydn.com/schedule/?auto=1&channel=daily&start=2026-12-14&days=7');
await page.waitForFunction(() => window.__scheduleAuto && window.__scheduleAuto.status !== 'loading', { timeout: 90000 });
const r = await page.evaluate(() => { const a = window.__scheduleAuto; return { ...a, exportDay: undefined }; });
const day = r.days.find(d => d.date === '2026-12-19');
if (day.story && !day.story.fit.fits) { /* day.story.problem, day.story.cut */ }
const story = await page.evaluate(() => window.__scheduleAuto.exportDay('2026-12-19', 'story'));   // 1080×1920
const cover = await page.evaluate(() => window.__scheduleAuto.exportDay('2026-12-19', 'cover'));   // 1702×630
```

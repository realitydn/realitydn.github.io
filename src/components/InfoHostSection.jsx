import React, { useState, useEffect, useRef } from 'react';
import { landingTarget } from '../hooks/useHashLanding';
import { reveal } from './deck/fold';
import { Link } from 'react-router-dom';
import { URLS } from '../data/translations';
import { pathFor } from '../data/languages';
import { ROOM_RATES, RATE_SLOTS } from '../data/room-rates';
import EventProposalForm from './EventProposalForm';
import ArtExhibitionForm from './ArtExhibitionForm';
import Reveal from './Reveal';
import { scrollBehavior } from '../hooks/motion';
import { tap } from '../lib/track';

// Wrap the public-events cross-references ("How REALITY Can Help with
// Promotion" and "brand guidelines") with links to the full Event Guidelines
// page — the homepage panels don't contain those sections themselves.
export function linkifyPhrases(text, links, color = 'var(--red-text)') {
  let parts = [text];
  links.forEach(({ phrase, to }, li) => {
    parts = parts.flatMap((part, pi) => {
      if (typeof part !== 'string') return [part];
      const idx = part.indexOf(phrase);
      if (idx === -1) return [part];
      return [
        part.slice(0, idx),
        <Link
          key={`lnk-${li}-${pi}`}
          to={to}
          className="underline font-semibold hover:opacity-70 transition-opacity"
          style={{ color }}
        >
          {phrase}
        </Link>,
        part.slice(idx + phrase.length),
      ];
    });
  });
  return parts.filter((p) => p !== '');
}

// NIGHT v2 ("Cream Tickets", 5.10.26; both themes since round 2): the panels
// are one neutral cream ticket (reading). The tabs, tab dots, swatches and
// room keys keep the Day look in both themes — the minors are allowed
// (Donald, 5.10.26 evening); the majors keep their jobs. They flip with the
// tokens, and inside the ticket they are the Day palette as-is.

// Main panels
const MAIN_PANELS = ['welcome', 'rules', 'host'];

// Sub-panels within the "host" panel
const EVENT_TYPES = ['public', 'private', 'art'];

// Year 2 accents. Top-level nav rides the majors; the event-type sub-nav
// is where the minors play second fiddle.
const NAV_ACCENTS = {
  welcome: 'var(--yellow)',
  rules:   'var(--blue)',
  host:    'var(--red)',    // imperative
};
export const EVENT_ACCENTS = {
  public:  'var(--amber)',
  private: 'var(--purple)',
  art:     'var(--pink)',
};

// Bullet/decoration cycle — majors lead, minors trail.
const CHROMATIC = [
  'var(--red)',
  'var(--blue)',
  'var(--yellow)',
  'var(--amber)',
  'var(--green)',
  'var(--pink)',
  'var(--purple)',
];

// THE DECK'S HOST CARD IS NOT THIS FILE ANY MORE (1.12.26): "06 · Host an
// event" is components/deck/sections/HostCard.jsx, built round the choice of
// kind. It borrows the pieces exported from here (the lists, the rate card,
// the thank-you). On the deck page this component now only supplies the rules
// of the space (only="rules").
//
// `only` (the deck home page, 23.11.26) — 'welcome' | 'rules' | 'host': render
// just that one panel, with no frame, no section heading and no main tabs.
// The deck deals the panels onto cards (rules → the foot of "First time
// here?", host → "Host an event"; the welcome panel is not on the deck page
// since 25.11.26, its card has its own words), each of which supplies
// its own frame and anchor. The panel contents, the event-type tabs, the rate
// card and both forms are exactly the ones below. Without `only` this is the
// original tabbed section.
// Where each panel lives on the deck page — the "general rules" link inside a
// host panel can't switch tabs there, so it scrolls to the rules instead.
const ONLY_ANCHOR = { welcome: 'info', rules: 'rules', host: 'host' };

// `titled={false}` (with `only`): leave the panel's own heading out. On the
// deck page the welcome text and the rules each sit in a fold whose bar already
// carries that heading.
//
// THE HOST CARD'S RED ACTION (only="host", 25.11.26 — Donald: "'Propose an
// event' button needs to be more prominent and not at the bottom of its
// card"). The invitation and the button open the card, above the rules, so
// they are on screen the moment the card lands. The button is the card
// body's one red thing: there the links are ink and the list markers start
// at blue. It opens the form for the event type picked (where the form has
// always been, under that type's rules) and goes to it. An ink copy of the
// button stays at the foot of the rules for whoever has read down to it.
// `intro`: what the host card says under the action (its lede).
export default function InfoHostSection({ t, lang, only = null, titled = true, intro = null }) {
  const ih = (k) => t.use(`infoHost.${k}`);
  const hostCard = only === 'host';
  const linkColor = hostCard ? 'var(--fg)' : 'var(--red-text)';
  const listStart = hostCard ? 1 : 0; // CHROMATIC[0] is red

  // Public-events copy references the branding + promotion sections, which live
  // on the full Event Guidelines page (not in these panels) — link to them.
  // The exact phrases per language live in eventGuidelines.crossRefs (locales/*.js).
  const guidelinesBase = pathFor(lang, '/event-guidelines');
  const publicCrossRefs = [
    { phrase: t.use('eventGuidelines.crossRefs.promote'), to: `${guidelinesBase}#promote` },
    { phrase: t.use('eventGuidelines.crossRefs.branding'), to: `${guidelinesBase}#branding` },
  ];
  const publicRulesItems = ih('publicRules').map((it) =>
    typeof it === 'string' ? linkifyPhrases(it, publicCrossRefs, linkColor) : it
  );

  const [activeMain, setActiveMain] = useState(only || 'welcome');
  const [activeEventType, setActiveEventType] = useState('public');
  // The proposal forms are folded away until asked for — the panel reads as
  // information first, and the page keeps a single scroll. Open state is PER
  // event type and survives tab switches: every panel stays mounted (just
  // hidden), so a half-filled form is still there after a detour to the
  // rules (the "general rules" link sits right above the form) — and each
  // form also keeps a localStorage draft (useProposalForm).
  const [openForms, setOpenForms] = useState({});
  const [submittedFlavor, setSubmittedFlavor] = useState(null);

  const panelRef = useRef(null);
  const formAreaRef = useRef(null);

  const goTo = (panel, eventType) => {
    if (only && panel !== only) {
      const el = document.getElementById(ONLY_ANCHOR[panel]);
      // The target may be a fold (the rules are, on the deck page): open it.
      if (el) {
        reveal(el);
        el.scrollIntoView({ block: 'start', behavior: scrollBehavior() });
      }
      return;
    }
    setActiveMain(panel);
    if (eventType) setActiveEventType(eventType);
    // Panels are natural height, so switching from a tall panel while
    // scrolled deep can leave the viewport stranded below the new, shorter
    // one. If the panel top is no longer on screen, re-anchor to it
    // instantly — the content cascade carries the motion. (Suspend
    // scroll-behavior:smooth so the snap really is a snap.)
    requestAnimationFrame(() => {
      const el = panelRef.current;
      if (!el) return;
      if (el.getBoundingClientRect().top < 80) {
        const root = document.documentElement;
        const prev = root.style.scrollBehavior;
        root.style.scrollBehavior = 'auto';
        el.scrollIntoView({ block: 'start' });
        root.style.scrollBehavior = prev;
      }
    });
  };

  // Deep link: /#proposal (the app's "hold an event" button, the Event
  // Guidelines CTA) opens the host panel with the form unfolded; /#host and
  // /#rules pick their panel. The scrolling itself is useHashLanding's job
  // (App.jsx) — it waits for the #proposal element to exist and re-anchors
  // after the calendar feed lands, so this only sets the state.
  useEffect(() => {
    const target = landingTarget(window.location.hash);
    if (!target || !target.panel) return;
    if (!only) setActiveMain(target.panel);
    if (target.form && (!only || only === 'host')) setOpenForms((o) => ({ ...o, public: true }));
  }, []);

  // `block`: 'nearest' from the button beside the form; 'start' from the
  // action at the top of the host card, which is a screen or two above it.
  const openForm = (type, block = 'nearest') => {
    tap(`proposal_open:${type}`); // counting (lib/track.js)
    setSubmittedFlavor(null);
    setOpenForms((o) => ({ ...o, [type]: true }));
    requestAnimationFrame(() => {
      formAreaRef.current?.scrollIntoView({ block, behavior: scrollBehavior() });
    });
  };

  const handleSuccess = (flavor) => {
    // counting (lib/track.js): the form was accepted
    tap(`proposal_sent:${flavor === 'event' ? 'public' : flavor === 'event-private' ? 'private' : 'art'}`);
    setSubmittedFlavor(flavor);
    requestAnimationFrame(() => {
      formAreaRef.current?.scrollIntoView({ block: 'center', behavior: scrollBehavior() });
    });
  };
  const resetThanks = () => {
    setSubmittedFlavor(null);
  };

  // Nav button label helper
  const navLabel = (panel) => {
    if (panel === 'welcome') return ih('navWelcome');
    if (panel === 'rules') return ih('navRules');
    return ih('navHost');
  };
  const eventLabel = (type) => {
    if (type === 'public') return ih('navPublic');
    if (type === 'private') return ih('navPrivate');
    return ih('navArt');
  };

  // ── Tabs ───────────────────────────────────────────────────────────────
  // WAI-ARIA tabs: one tab stop per list (roving tabIndex), arrows move and
  // select, Home/End jump. Panel ids are fixed; the desktop sidebar and the
  // mobile stack are two renderings of the same lists (only one is ever
  // displayed), told apart by an id prefix.
  const panelId = (key) => `info-panel-${key}`;
  const hostPanelKey = `host-${activeEventType}`;
  const onTabKeys = (e, list, current, select, idOf) => {
    const i = list.indexOf(current);
    let n = -1;
    if (e.key === 'ArrowDown' || e.key === 'ArrowRight') n = (i + 1) % list.length;
    else if (e.key === 'ArrowUp' || e.key === 'ArrowLeft') n = (i - 1 + list.length) % list.length;
    else if (e.key === 'Home') n = 0;
    else if (e.key === 'End') n = list.length - 1;
    if (n < 0) return;
    e.preventDefault();
    select(list[n]);
    const el = document.getElementById(idOf(list[n]));
    if (el) el.focus();
  };

  const mainTabClasses = (active) =>
    `text-left px-4 py-3 border-2 font-title font-bold uppercase tracking-[0.12em] text-xs transition-all flex items-center gap-3 ${
      active
        ? 'bg-ink text-cream border-ink'
        : 'bg-transparent text-ink border-ink/20 hover:border-ink/60'
    }`;

  // Active tab carries a misregistered echo in its accent — the chip-pop
  // end-state from the motion library.
  const mainTabStyle = (panel, active) =>
    active ? { boxShadow: `5px 6px 0 ${NAV_ACCENTS[panel]}` } : undefined;

  const subTabStyle = (type, active) =>
    active
      ? {
          borderColor: EVENT_ACCENTS[type],
          backgroundColor: `color-mix(in srgb, ${EVENT_ACCENTS[type]} 16%, transparent)`,
          color: 'var(--fg)',
        }
      : {
          borderColor: 'transparent',
          backgroundColor: 'transparent',
          color: 'var(--fg-dim)',
        };

  const mainNav = (idPrefix) => (
    <div
      className="flex flex-col gap-2"
      role="tablist"
      aria-label={ih('sectionTitle')}
      aria-orientation="vertical"
      onKeyDown={(e) =>
        onTabKeys(e, MAIN_PANELS, activeMain, (p) => goTo(p), (p) => `${idPrefix}-tab-${p}`)
      }
    >
      {MAIN_PANELS.map((panel) => (
        <button
          key={panel}
          type="button"
          id={`${idPrefix}-tab-${panel}`}
          role="tab"
          aria-selected={activeMain === panel}
          aria-controls={panelId(panel === 'host' ? hostPanelKey : panel)}
          tabIndex={activeMain === panel ? 0 : -1}
          onClick={() => goTo(panel, panel === 'host' ? activeEventType : undefined)}
          className={mainTabClasses(activeMain === panel)}
          style={mainTabStyle(panel, activeMain === panel)}
        >
          <span
            className="w-2.5 h-2.5 shrink-0"
            style={{ backgroundColor: NAV_ACCENTS[panel] }}
            aria-hidden="true"
          />
          {navLabel(panel)}
        </button>
      ))}
    </div>
  );

  // 12px floor (canon): these were 10px.
  const subNav = (idPrefix, row = false) => (
    <div
      className={row ? 'flex gap-2 mt-2 pl-5 flex-wrap' : 'flex flex-col gap-1.5 mt-1'}
      role="tablist"
      aria-label={t.use('a11y.eventTypes')}
      aria-orientation={row ? 'horizontal' : 'vertical'}
      onKeyDown={(e) =>
        onTabKeys(e, EVENT_TYPES, activeEventType, (tp) => goTo('host', tp), (tp) => `${idPrefix}-sub-${tp}`)
      }
    >
      {EVENT_TYPES.map((type) => (
        <button
          key={type}
          type="button"
          id={`${idPrefix}-sub-${type}`}
          role="tab"
          aria-selected={activeEventType === type}
          aria-controls={panelId(`host-${type}`)}
          tabIndex={activeEventType === type ? 0 : -1}
          onClick={() => goTo('host', type)}
          className="text-left px-4 py-2.5 border-2 font-title font-bold uppercase tracking-[0.12em] text-xs transition-all flex items-center gap-2.5"
          style={subTabStyle(type, activeEventType === type)}
        >
          <span
            className="w-2 h-2 shrink-0"
            style={{ backgroundColor: EVENT_ACCENTS[type] }}
            aria-hidden="true"
          />
          {eventLabel(type)}
        </button>
      ))}
    </div>
  );

  // ---- The proposal area (host panel only) ----
  const formFor = (type) => {
    const flavor = type === 'public' ? 'event' : type === 'private' ? 'event-private' : 'art';
    if (submittedFlavor === flavor) {
      return <ThankYou ih={ih} onReset={resetThanks} />;
    }
    if (!openForms[type]) {
      return (
        <ProposalCTA
          t={t}
          slim={hostCard}
          accent={EVENT_ACCENTS[type]}
          label={type === 'art' ? t.use('proposal.artTab') : t.use('proposal.eventTab')}
          onOpen={() => openForm(type)}
        />
      );
    }
    // The private tab reuses the event form with type="private" — it keys
    // its own draft and tags the payload (eventType) for the inbox.
    const form = type === 'art'
      ? <ArtExhibitionForm t={t} lang={lang} onSuccess={() => handleSuccess('art')} />
      : <EventProposalForm t={t} lang={lang} type={type} onSuccess={() => handleSuccess(flavor)} />;
    return <div className="stamp-in">{form}</div>;
  };

  // Which panels to render: all three (tabbed), or just the `only` one.
  const show = (panel) => !only || only === panel;
  const Wrap = only ? 'div' : 'section';

  return (
    // A paper band in the canon stack (ink pass 22.08.26): full-bleed field on
    // var(--bg), 3px ink top rule from .band, content constrained by the inner
    // max-w wrappers. The accent squares on tabs/titles stay — they're eyebrow
    // furniture, not parallax décor.
    <Wrap id={only ? undefined : 'info'} className={only ? 'ih-embed text-ink' : 'band b-paper section text-ink'}>
      {!only && (
        <Reveal stagger className="max-w-7xl mx-auto px-4 pt-12">
          <div className="eyebrow mb-2" style={{ color: 'var(--blue-text)' }}>
            {ih('sectionEyebrow')}
          </div>
          <h2 className="h-section text-3xl md:text-5xl">
            {ih('sectionTitle')}
          </h2>
        </Reveal>
      )}

      <div className={only ? undefined : 'max-w-7xl mx-auto px-4 mt-6 grid grid-cols-12 gap-6'}>
        {/* Desktop sidebar */}
        {!only && (
          <aside className="hidden md:block md:col-span-3 sticky top-24 self-start">
            <nav>
              {mainNav('info-desktop')}
              {activeMain === 'host' && subNav('info-desktop')}
            </nav>
          </aside>
        )}

        {/* Main content area */}
        <div className={only ? undefined : 'col-span-12 md:col-span-9'}>
          {/* Mobile nav — vertical stack */}
          {!only && (
            <div className="md:hidden mb-4">
              {mainNav('info-mobile')}
              {activeMain === 'host' && subNav('info-mobile', true)}
            </div>
          )}
          {/* On its own card the host panel keeps its three event types as
              one row of tabs, at every width. */}
          {hostCard && (
            <div className="dk-host-top">
              <p className="dk-host-ask">{t.use('proposal.subtitle')}</p>
              <button
                type="button"
                className="btn-action dk-btn dk-propose"
                onClick={() => openForm(activeEventType, 'start')}
              >
                {activeEventType === 'art' ? t.use('proposal.artTab') : t.use('proposal.eventTab')}
              </button>
            </div>
          )}
          {hostCard && intro}
          {hostCard && <div className="ih-embed-tabs">{subNav('info-desktop', true)}</div>}

          {/* Panels — natural height, the page is the only thing that
              scrolls. Every panel stays in the DOM (hidden when inactive)
              so the full info content lands in the pre-rendered HTML.
              Rules-on-paper: the card-static shell existed to ground the
              panel against the parallax collage; on the flat band a 2px
              ink section rule replaces it. */}
          <div
            className={only ? 'ih-panels-embed scroll-mt-24' : 'ih-panels tkt scroll-mt-24'}
            ref={panelRef}
          >
            {show('welcome') && (
            <Panel id={panelId('welcome')} labelledBy="info-desktop-tab-welcome" active={activeMain === 'welcome'} plain={!!only}>
              {titled && <PanelTitle accent={NAV_ACCENTS.welcome}>{ih('welcomeTitle')}</PanelTitle>}
              <p className="mb-4">{ih('welcomeBody')}</p>
              <ColorList items={ih('welcomeMissions')} />
              <p>
                {ih('welcomeFooter')}{' '}
                <a href={URLS.WA} target="_blank" rel="noreferrer" className="underline hover:opacity-70" style={{ color: 'var(--red-text)' }}>
                  {ih('welcomeWA')}
                </a>{' '}
                {ih('welcomeOr')}{' '}
                <a href={URLS.IG} target="_blank" rel="noreferrer" className="underline hover:opacity-70" style={{ color: 'var(--red-text)' }}>
                  {ih('welcomeIG')}
                </a>{' '}
                {ih('welcomeFBOr')}{' '}
                <a href={URLS.FB} target="_blank" rel="noreferrer" className="underline hover:opacity-70" style={{ color: 'var(--red-text)' }}>
                  {ih('welcomeFB')}
                </a>{' '}
                {ih('welcomePages')}
              </p>
            </Panel>
            )}

            {show('rules') && (
            <Panel id={panelId('rules')} labelledBy="info-desktop-tab-rules" active={activeMain === 'rules'} plain={!!only}>
              {titled && <PanelTitle accent={NAV_ACCENTS.rules}>{ih('rulesTitle')}</PanelTitle>}
              <ColorList items={ih('rules')} />
            </Panel>
            )}

            {show('host') && (<>
            <Panel id={panelId('host-public')} labelledBy="info-desktop-sub-public" active={activeMain === 'host' && activeEventType === 'public'}>
              <PanelTitle accent={EVENT_ACCENTS.public}>{ih('publicTitle')}</PanelTitle>
              <GeneralRulesLink ih={ih} goTo={goTo} color={linkColor} />
              <ColorList items={publicRulesItems} className="mb-6" startIndex={listStart} />
              <div
                id={activeMain === 'host' && activeEventType === 'public' ? 'proposal' : undefined}
                ref={activeEventType === 'public' ? formAreaRef : undefined}
                className="scroll-mt-24 mt-8"
              >
                {formFor('public')}
              </div>
            </Panel>

            <Panel id={panelId('host-private')} labelledBy="info-desktop-sub-private" active={activeMain === 'host' && activeEventType === 'private'}>
              <PanelTitle accent={EVENT_ACCENTS.private}>{ih('privateTitle')}</PanelTitle>
              <GeneralRulesLink ih={ih} goTo={goTo} color={linkColor} />
              <ColorList items={ih('privateRules')} className="mb-6" startIndex={listStart} />
              <PricingTable ih={ih} roomLabel={t.use('a11y.room')} />
              <div
                id={activeMain === 'host' && activeEventType === 'private' ? 'proposal' : undefined}
                ref={activeEventType === 'private' ? formAreaRef : undefined}
                className="scroll-mt-24 mt-8"
              >
                {formFor('private')}
              </div>
            </Panel>

            <Panel id={panelId('host-art')} labelledBy="info-desktop-sub-art" active={activeMain === 'host' && activeEventType === 'art'}>
              <PanelTitle accent={EVENT_ACCENTS.art}>{ih('artTitle')}</PanelTitle>
              <GeneralRulesLink ih={ih} goTo={goTo} color={linkColor} />
              <p className="mb-3">{ih('artIntro')}</p>
              <p className="mb-4">{ih('artNote')}</p>
              <SectionLabel accent="var(--pink)">{ih('artGuidelinesLabel')}</SectionLabel>
              <ColorList items={ih('artGuidelines')} className="mb-6" startIndex={listStart} />
              <div
                id={activeMain === 'host' && activeEventType === 'art' ? 'proposal' : undefined}
                ref={activeEventType === 'art' ? formAreaRef : undefined}
                className="scroll-mt-24 mt-8"
              >
                {formFor('art')}
              </div>
            </Panel>
            </>)}
          </div>
        </div>
      </div>
      {!only && <div className="h-6" />}
    </Wrap>
  );
}

// --- Sub-components ---

// One tab panel. Inactive panels stay mounted but hidden so crawlers see
// everything; the active one builds itself — children lay down in a
// 90ms cascade (panel-swap).
// labelledBy points at the desktop tab; the name still resolves when that
// sidebar is display:none (aria-labelledby reads hidden referents).
// `plain`: the panel stands alone on a card with no tab pointing at it, so
// it is an ordinary block, not a tabpanel.
function Panel({ id, labelledBy, active, plain = false, children }) {
  return (
    <div
      id={id}
      hidden={!active}
      className="py-6 md:py-8"
      role={plain ? undefined : 'tabpanel'}
      aria-labelledby={plain ? undefined : labelledBy}
    >
      <div className={`font-body text-sm md:text-base text-gray-700 leading-relaxed ${active ? 'panel-swap' : ''}`}>
        {children}
      </div>
    </div>
  );
}

function PanelTitle({ children, accent }) {
  return (
    <div className="flex items-start gap-3 md:gap-4 mb-6">
      {accent && (
        <span
          className="inline-block w-5 h-5 md:w-6 md:h-6 mt-1 md:mt-1.5 shrink-0"
          style={{
            backgroundColor: accent,
            border: '2px solid var(--fg)',
            boxShadow: 'var(--sh-light)',
          }}
          aria-hidden="true"
        />
      )}
      <h3 className="h-section text-2xl md:text-3xl text-ink">
        {children}
      </h3>
    </div>
  );
}

// A small uppercase eyebrow label paired with a colored square.
export function SectionLabel({ children, accent = 'var(--fg)' }) {
  return (
    <div className="flex items-center gap-2.5 mb-3 mt-6">
      <span
        className="inline-block w-2.5 h-2.5 shrink-0"
        style={{ backgroundColor: accent }}
        aria-hidden="true"
      />
      <p className="font-title font-bold uppercase tracking-[0.15em] text-xs text-gray-600 m-0">
        {children}
      </p>
    </div>
  );
}

// A numbered list that uses a colored square + 2-digit index in place of
// the default decimal marker. Items can be strings or React nodes.
export function ColorList({ items, className = '', palette = CHROMATIC, startIndex = 0 }) {
  return (
    <ol className={`space-y-3 ${className}`}>
      {items.map((item, i) => {
        const color = palette[(i + startIndex) % palette.length];
        return (
          <li key={i} className="flex gap-3 items-start">
            <span className="flex items-center gap-2 shrink-0 mt-[3px]">
              <span
                className="inline-block w-3 h-3 shrink-0"
                style={{ backgroundColor: color }}
                aria-hidden="true"
              />
              <span
                className="font-title text-[11px] font-bold tabular-nums text-ink/70"
              >
                {String(i + 1).padStart(2, '0')}
              </span>
            </span>
            <span className="flex-1">{item}</span>
          </li>
        );
      })}
    </ol>
  );
}

// Room rental rate card. Each room and time slot gets its own swatch so the
// table reads as a colored grid rather than a wall of numbers. A real <table>
// (a11y pass 23.09.26): a screen reader announces "Peak, 18:00 – 22:00" with
// every price, which the old grid of divs couldn't. border-spacing keeps the
// grid's 6px gutters.
export function PricingTable({ ih, roomLabel }) {
  const slots = [
    { id: 'day',   accent: 'var(--yellow)' },
    { id: 'peak',  accent: 'var(--red)' },
    { id: 'night', accent: 'var(--blue)' },
  ];
  // Text on an accent fill is a literal, never the theme's --fg. The fill
  // rule (Donald, 5.10.26, settled by APCA — both themes): INK on yellow and
  // amber, CREAM on red, pink, blue, green and purple. So Day (yellow) takes
  // ink, Peak (red) and Night (blue) take cream.
  const onAccent = { day: '#0d0905', peak: '#fffbf1', night: '#fffbf1' };
  const rooms = [
    { id: '2e', color: 'var(--pink)' },
    { id: '2l', color: 'var(--purple)' },
    { id: '1l', color: 'var(--green)' },
    { id: '3p', color: 'var(--amber)' },
  ];
  // One source of truth with the FAQ JSON-LD + llms files: data/room-rates.
  const prices = Object.fromEntries(
    ROOM_RATES.map(({ id, rates }) => [id, RATE_SLOTS.map((s) => (rates[s] == null ? null : String(rates[s])))])
  );
  const unit = ih('pricing.unit');
  const unavailable = ih('pricing.unavailable');

  return (
    <div className="my-8">
      <div className="flex items-center gap-2.5 mb-2">
        <span
          className="inline-block w-3.5 h-3.5 shrink-0"
          style={{ backgroundColor: 'var(--red)' }}
          aria-hidden="true"
        />
        <h4 id="pricing-title" className="h-section text-lg md:text-xl m-0">
          {ih('pricing.title')}
        </h4>
      </div>
      <p id="pricing-sub" className="font-body text-xs md:text-sm text-gray-600 mb-4 ml-6">
        {ih('pricing.subtitle')}
      </p>

      {/* Rate grid */}
      <div className="overflow-x-auto -mx-1">
        <div className="inline-block min-w-full align-middle px-1">
          <table
            className="w-full"
            aria-labelledby="pricing-title"
            aria-describedby="pricing-sub"
            style={{ borderCollapse: 'separate', borderSpacing: '6px', minWidth: '404px', tableLayout: 'fixed' }}
          >
            <colgroup>
              <col style={{ width: '31%' }} />
              <col />
              <col />
              <col />
            </colgroup>
            <thead>
              <tr>
                <th scope="col" className="p-0">
                  <span className="sr-only">{roomLabel}</span>
                </th>
                {slots.map((slot) => (
                  <th
                    key={slot.id}
                    scope="col"
                    className="text-center px-2 py-2 align-middle"
                    style={{ backgroundColor: slot.accent, color: onAccent[slot.id] }}
                  >
                    {/* 12px floor (canon): these were 9–10px. */}
                    <span className="block font-title uppercase tracking-[0.1em] text-xs font-bold leading-tight">
                      {ih(`pricing.slotsLabel.${slot.id}`)}
                    </span>
                    <span className="block font-body font-normal text-xs mt-0.5 tabular-nums">
                      {ih(`pricing.slots.${slot.id}`)}
                    </span>
                  </th>
                ))}
              </tr>
            </thead>

            <tbody>
            {rooms.map((room) => (
              <tr key={room.id}>
                <th scope="row" className="py-2 pr-2 text-left font-normal align-middle">
                  <span className="flex items-center gap-2.5">
                    <span
                      className="inline-block w-3.5 h-3.5 shrink-0"
                      style={{ backgroundColor: room.color }}
                      aria-hidden="true"
                    />
                    <span className="font-body text-sm font-semibold text-ink leading-tight">
                      {ih(`pricing.spaces.${room.id}`)}
                    </span>
                  </span>
                </th>
                {prices[room.id].map((price, i) => (
                  <td
                    key={i}
                    className="py-3 px-2 text-center align-middle"
                    style={{
                      borderTop: `2px solid ${slots[i].accent}`,
                      backgroundColor: 'var(--surface-2)',
                      border: '1px solid var(--hairline)',
                      borderTopWidth: '2px',
                      borderTopColor: slots[i].accent,
                    }}
                  >
                    {/* 12px floor (canon): availability + the price unit are
                        facts you act on; 45%-ink at 10px was the exact pair
                        the fg-faint AA correction outlawed. */}
                    {price === null ? (
                      <span className="font-body text-[12px] uppercase tracking-[0.1em] text-gray-600">
                        {unavailable}
                      </span>
                    ) : (
                      <span className="font-title font-bold text-base md:text-lg text-ink leading-none tabular-nums">
                        {price}
                        <span className="font-body font-normal text-[12px] text-gray-600 ml-0.5">
                          {unit}
                        </span>
                      </span>
                    )}
                  </td>
                ))}
              </tr>
            ))}
            </tbody>
          </table>
        </div>
      </div>

      {/* Fine print */}
      <SectionLabel accent="var(--blue)">{ih('pricing.notesLabel')}</SectionLabel>
      <ul className="space-y-2">
        {ih('pricing.notes').map((note, i) => {
          const palette = ['var(--red)', 'var(--blue)', 'var(--yellow)'];
          const color = palette[i % palette.length];
          return (
            <li key={i} className="flex gap-3 items-start text-sm text-gray-700">
              <span
                className="inline-block w-2 h-2 mt-2 shrink-0"
                style={{ backgroundColor: color }}
                aria-hidden="true"
              />
              <span className="flex-1">{note}</span>
            </li>
          );
        })}
      </ul>
    </div>
  );
}

export function GeneralRulesLink({ ih, goTo, color = 'var(--red-text)' }) {
  return (
    <p className="mb-4">
      {ih('allEventsPrefix')}{' '}
      <button
        type="button"
        onClick={() => goTo('rules')}
        className="underline font-semibold hover:opacity-70 transition-opacity"
        style={{ color }}
      >
        {ih('generalRulesLink')}
      </button>
      .
    </p>
  );
}

// The folded-away proposal form, presented as a clear next step. Clicking
// expands the form in place (stamp, don't float) — no inner scrollbars.
// Rules-on-paper (ink pass): the card shell was collage furniture; a 2px
// ink rule marks off the proposal step on the flat band.
// `slim` (the host card on the deck page): the invitation and the red action
// are at the top of the card, so this is only the button again, in ink.
function ProposalCTA({ t, accent, label, onOpen, slim = false }) {
  if (slim) {
    return (
      <div className="pt-6" style={{ borderTop: '2px solid var(--fg)' }}>
        <button type="button" onClick={onOpen} className="btn-primary dk-btn">
          {label}
        </button>
      </div>
    );
  }
  return (
    <div
      className="pt-6 md:pt-8"
      style={{ borderTop: '2px solid var(--fg)' }}
    >
      <div
        className="eyebrow mb-2"
        style={{ color: 'var(--blue-text)' }}
      >
        {t.use('proposal.title')}
      </div>
      <p className="font-body text-ink/80 mb-5 max-w-xl">
        {t.use('proposal.subtitle')}
      </p>
      <button
        type="button"
        onClick={onOpen}
        className="btn-primary px-6 py-4 text-sm inline-flex items-center gap-3"
      >
        <span
          className="inline-block w-2.5 h-2.5"
          style={{ backgroundColor: accent }}
          aria-hidden="true"
        />
        {label}
      </button>
    </div>
  );
}

// Rules-on-paper like the CTA it replaces — the stamp-in motion carries the
// arrival; the confirmation doesn't need a floating card to read as one.
export function ThankYou({ ih, onReset }) {
  return (
    <div
      className="stamp-in pt-8 md:pt-10 pb-4 max-w-2xl text-center"
      style={{ borderTop: '2px solid var(--fg)' }}
      role="status"
      aria-live="polite"
    >
      <div
        className="mx-auto w-14 h-14 bg-ink text-cream flex items-center justify-center mb-6"
        style={{ boxShadow: 'var(--sh-default)' }}
        aria-hidden="true"
      >
        <svg
          width="24"
          height="24"
          viewBox="0 0 24 24"
          fill="none"
          stroke="currentColor"
          strokeWidth="2.5"
          strokeLinecap="square"
          strokeLinejoin="miter"
        >
          <path d="M20 6L9 17l-5-5" />
        </svg>
      </div>
      <h3 className="h-section text-3xl md:text-4xl text-ink mb-4">
        {ih('thanksTitle')}
      </h3>
      <p className="font-body text-gray-700 text-lg max-w-md mx-auto">
        {ih('thanksBody')}
      </p>
      <button
        type="button"
        onClick={onReset}
        className="btn-secondary mt-8 px-6 py-3 text-sm"
      >
        {ih('thanksAction')}
      </button>
    </div>
  );
}

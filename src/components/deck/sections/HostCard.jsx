import React, { useEffect, useRef, useState } from 'react';
import Expand from '../Expand';
import { fill } from '../parts';
import { reveal } from '../fold';
import { lowestRoomRate } from '../faces/HostFace';
import { vnd } from '../../../data/deck/fundraisers';
import { pathFor } from '../../../data/languages';
import { landingTarget } from '../../../hooks/useHashLanding';
import { scrollBehavior } from '../../../hooks/motion';
import { hasDraft } from '../../../hooks/useProposalForm';
import { tap } from '../../../lib/track';
import EventProposalForm from '../../EventProposalForm';
import ArtExhibitionForm from '../../ArtExhibitionForm';
import {
  EVENT_ACCENTS, ColorList, GeneralRulesLink, PricingTable, SectionLabel, ThankYou, linkifyPhrases,
} from '../../InfoHostSection';

// HostCard — the body of "06 · Host an event" (1.12.26).
//
// The owner's note: "When I go to propose an event, it is hard to find the
// choice for Public/Private/Art Show, as it's well above the proposal. That
// slide needs better organization, to make it very clear that there are other
// event type options and for which one you're proposing for."
//
// So the card is built round ONE CHOICE, and everything else follows it:
//
//   1  the invitation, then the three kinds as a choice (a radio group): what
//      each is, what it costs, who it is for. `#proposal` is this block.
//   2  ONE action, directly under the choice, the card body's one red thing:
//      "Propose a public event". Once pressed, the form's HEADER stands in
//      its place: it says which kind the proposal is for and offers the other
//      two there, so the kind can be changed with the choice off screen.
//   3  that kind's rules (and, for a private event, the room rates): behind a
//      bar on a phone and a tablet, laid out beside the form on a desktop.
//   4  the form.
//
// NOTHING TYPED IS LOST BY CHANGING KIND. A public and a private event are
// the same questions, so they are one form (EventProposalForm, one instance):
// what was typed carries straight over. An art show has different questions
// (ArtExhibitionForm); both forms stay mounted once opened, each keeps its own
// saved draft, and a line under the header says the other one's answers are
// saved when there are any.
//
// `/#proposal` (the webapp's "hold an event" link) lands on the choice with
// the public form already open under it.
//
// Counting (lib/track.js): proposal_open:<kind> when a kind's form is opened
// by a tap, proposal_sent:<kind> when one is accepted.

const KINDS = ['public', 'private', 'art'];
const groupOf = (kind) => (kind === 'art' ? 'art' : 'event'); // which form, which saved draft

export default function HostCard({ t, lang }) {
  const ih = (k) => t.use(`infoHost.${k}`);
  const S = (k) => t.use(`deck.host.${k}`);

  const [kind, setKind] = useState('public');
  // The event form is one instance for public and private; while an art show
  // is picked it keeps the kind it last had.
  const [eventKind, setEventKind] = useState('public');
  const [open, setOpen] = useState(false); // has the form been asked for?
  const [mounted, setMounted] = useState({}); // { event, art }: forms opened so far (they stay)
  const [sent, setSent] = useState(null); // the kind just sent → the thank-you
  const [kept, setKept] = useState(null); // 'event' | 'art': that form's answers are saved
  const topRef = useRef(null); // the action, or the form's header in its place
  const formRef = useRef(null);
  const headRef = useRef(null);
  const fromHeader = useRef(false);

  // /#proposal: the form is open on arrival. (Where the page lands is
  // useHashLanding's and the seam's job; this only sets the state.)
  useEffect(() => {
    const target = landingTarget(window.location.hash);
    if (target && target.form) {
      setOpen(true);
      setMounted((m) => ({ ...m, event: true }));
    }
  }, []);

  // Changing kind from the form's own header: the button just pressed is gone
  // (it named the other kind), so focus goes to the header's heading.
  useEffect(() => {
    if (!fromHeader.current) return;
    fromHeader.current = false;
    if (headRef.current) headRef.current.focus({ preventScroll: true });
  }, [kind]);

  const choose = (next) => {
    if (next === kind) return;
    const leaving = groupOf(kind);
    setKind(next);
    if (next !== 'art') setEventKind(next);
    setSent(null);
    if (!open) return;
    setMounted((m) => ({ ...m, [groupOf(next)]: true }));
    // Leaving a form with something typed in it for the other form: say it is kept.
    setKept(groupOf(next) !== leaving && hasDraft(leaving) ? leaving : null);
    tap(`proposal_open:${next}`);
  };

  const propose = () => {
    tap(`proposal_open:${kind}`);
    setSent(null);
    setKept(null);
    setOpen(true);
    setMounted((m) => ({ ...m, [groupOf(kind)]: true }));
    requestAnimationFrame(() => {
      if (topRef.current) topRef.current.scrollIntoView({ block: 'nearest', behavior: scrollBehavior() });
    });
  };

  const onSent = (which) => {
    tap(`proposal_sent:${which}`);
    setKept(null);
    setSent(which);
    requestAnimationFrame(() => {
      if (formRef.current) formRef.current.scrollIntoView({ block: 'center', behavior: scrollBehavior() });
    });
  };

  // The rules of the space are on another card (the foot of "First time
  // here?"), behind a bar there: open it and go.
  const toRules = () => {
    const el = document.getElementById('rules');
    if (!el) return;
    reveal(el);
    el.scrollIntoView({ block: 'start', behavior: scrollBehavior() });
  };

  // The public rules name two sections of the full Event Guidelines page.
  const guidelines = pathFor(lang, '/event-guidelines');
  const crossRefs = [
    { phrase: t.use('eventGuidelines.crossRefs.promote'), to: `${guidelines}#promote` },
    { phrase: t.use('eventGuidelines.crossRefs.branding'), to: `${guidelines}#branding` },
  ];
  const publicRules = ih('publicRules').map((it) => (typeof it === 'string' ? linkifyPhrases(it, crossRefs, 'var(--fg)') : it));

  const price = vnd(lowestRoomRate());
  const priceOf = (k) => (k === 'private' ? fill(S('kinds.private.price'), { price }) : S(`kinds.${k}.price`));
  // In the card's body the one red thing is the action: links are ink, and
  // the numbered lists' markers start at blue.
  const rulesLink = <GeneralRulesLink ih={ih} goTo={toRules} color="var(--fg)" />;
  const rules = {
    public: (
      <>
        {rulesLink}
        <ColorList items={publicRules} startIndex={1} />
      </>
    ),
    private: (
      <>
        {rulesLink}
        <ColorList items={ih('privateRules')} startIndex={1} />
        <PricingTable ih={ih} roomLabel={t.use('a11y.room')} />
      </>
    ),
    art: (
      <>
        {rulesLink}
        <p className="mb-3">{ih('artIntro')}</p>
        <p className="mb-4">{ih('artNote')}</p>
        <SectionLabel accent="var(--pink)">{ih('artGuidelinesLabel')}</SectionLabel>
        <ColorList items={ih('artGuidelines')} startIndex={1} />
      </>
    ),
  };

  return (
    <div className="dk-host text-ink">
      <p className="dk-host-ask">{t.use('proposal.subtitle')}</p>

      {/* 1 · the choice. `#proposal` is here, so the webapp's link lands on it. */}
      <div id="proposal" className="dk-host-pick">
        <fieldset className="dk-hks">
          <legend className="dk-hks-q">{ih('hostPrompt')}</legend>
          <div className="dk-hks-row">
            {KINDS.map((k) => (
              <label key={k} className={`dk-hk${k === kind ? ' is-on' : ''}`} style={{ '--kind': EVENT_ACCENTS[k] }}>
                <input
                  type="radio"
                  name="host-kind"
                  value={k}
                  checked={k === kind}
                  onChange={() => choose(k)}
                  className="dk-hk-in"
                />
                <span className="dk-hk-n">{S(`kinds.${k}.name`)}</span>
                <span className="dk-hk-p">{priceOf(k)}</span>
                <span className="dk-hk-f">{S(`kinds.${k}.for`)}</span>
              </label>
            ))}
          </div>
        </fieldset>

        <div className="dk-host-work">
          {/* 2 · the action; once pressed, the form's header in its place */}
          <div className="dk-host-top" ref={topRef}>
            {!open ? (
              <button type="button" className="btn-action dk-btn dk-propose" onClick={propose}>
                {S(`propose.${kind}`)}
              </button>
            ) : (
              <div className="dk-host-for" style={{ '--kind': EVENT_ACCENTS[kind] }}>
                <p className="dk-host-for-l">{S('proposing')}</p>
                <h3 className="dk-host-for-k" ref={headRef} tabIndex={-1}>{S(`kinds.${kind}.name`)}</h3>
                <p className="dk-host-for-p">{priceOf(kind)}</p>
                <div className="dk-host-sw" role="group" aria-label={S('changeTo')}>
                  <span className="dk-host-sw-l" aria-hidden="true">{S('changeTo')}</span>
                  {KINDS.filter((k) => k !== kind).map((k) => (
                    <button
                      key={k}
                      type="button"
                      className="dk-host-sw-b"
                      onClick={() => { fromHeader.current = true; choose(k); }}
                    >
                      {S(`kinds.${k}.name`)}
                    </button>
                  ))}
                </div>
                {kept ? <p className="dk-host-kept" role="status">{S(`kept.${kept}`)}</p> : null}
              </div>
            )}
          </div>

          {/* 3 · the rules of the kind picked. All three are in the page (and
              in the static HTML); the other two are hidden. */}
          {KINDS.map((k) => (
            <div key={k} className="dk-host-rules" hidden={k !== kind}>
              <Expand id={`host-rules-${k}`} label={S(`rules.${k}`)} flatFrom="l" heading>
                <div className="dk-host-rules-in font-body text-sm md:text-base text-gray-700 leading-relaxed">
                  {k === kind ? <p className="dk-host-lede">{ih('hostIntro')}</p> : null}
                  {rules[k]}
                </div>
              </Expand>
            </div>
          ))}

          {/* 4 · the form */}
          <div className="dk-host-form" ref={formRef} hidden={!open}>
            {open ? (
              <>
                {sent ? <ThankYou ih={ih} onReset={() => setSent(null)} /> : null}
                {/* Both forms stay once opened, so what was typed in one is
                    still there after a look at the other. */}
                {mounted.event ? (
                  <div hidden={kind === 'art' || !!sent}>
                    <EventProposalForm t={t} lang={lang} type={eventKind} onSuccess={() => onSent(eventKind)} />
                  </div>
                ) : null}
                {mounted.art ? (
                  <div hidden={kind !== 'art' || !!sent}>
                    <ArtExhibitionForm t={t} lang={lang} onSuccess={() => onSent('art')} />
                  </div>
                ) : null}
              </>
            ) : null}
          </div>
        </div>
      </div>
    </div>
  );
}


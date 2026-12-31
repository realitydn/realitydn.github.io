import React from 'react';
import DeckSection from '../DeckSection';
import Expand from '../Expand';
import KeepDates from '../../KeepDates';
import { fill, Gap } from '../parts';
import useFundraisers from '../../../hooks/useFundraisers';
import { vnd, rowText } from '../../../data/deck/fundraisers';
import { dmy } from '../../../data/deck/event-audit';
import { webappUrl } from '../../../lib/webapp-url';

// 07 · Charitable giving, opened — one ticket per fundraiser, newest first:
// what it was and when, what it raised (in full), and who it went to. The
// story (when it was handed over, and what the money became) is behind a tap
// on each ticket (16.12.26: on a phone the stories ran to three screens,
// longer than the menu). The total raised is in the header.
//
// From the app's fundraisers feed (read when the site is built, and again in
// the browser). With no rows from either: the stand-in list
// (data/deck/fundraisers.js), which carries the owner's exact figures. A fact
// a row doesn't have prints as a dashed GAP tag, never as a guess. The story
// is the feed's own words (its `summary`), as the webapp has them.
export default function GivingSection({ card, no, t, lang }) {
  const { live, rows, totalVnd, page } = useFundraisers();
  const S = (k) => t.use(`deck.giving.${k}`);
  const day = (iso) => dmy(String(iso).slice(0, 10), lang);
  return (
    <DeckSection card={card} no={no} t={t} live={fill(S('raised'), { total: vnd(totalVnd) })}>
      <p className="dk-lede">{S('lede')}</p>
      <div className="dk-g3">
        {rows.map((r, i) => {
          const title = rowText(r, 'title', lang);
          const recipient = rowText(r, 'recipient', lang);
          const summary = rowText(r, 'summary', lang);
          return (
            <article key={`${r.title}-${r.heldOn || i}`} className="tkt dk-fund">
              <div className="tkt-top">
                <span>{S('fundraiser')}</span>
                <span>{r.heldOn ? day(r.heldOn) : <Gap>{S('gapDate')}</Gap>}</span>
              </div>
              <div className="dk-pad">
                <h3 className="dk-name">
                  {r.url ? <a href={webappUrl(r.url, lang)} target="_blank" rel="noreferrer">{title}</a> : title}
                </h3>
                <p className="dk-amt">{vnd(r.amountVnd)}</p>
                <p className="dk-small">
                  {S('givenTo')}: {recipient || <Gap>{S('gapRecipient')}</Gap>}
                </p>
                {/* the story: in the page (and the static HTML) whole, shut */}
                {r.handedOverOn || summary ? (
                  <Expand id={`giving-${r.slug || i + 1}`} label={t.use('deck.added.story')} sub className="dk-fund-ex">
                    {r.handedOverOn ? (
                      <p className="dk-small dk-dim"><KeepDates lang={lang}>{fill(S('handedOver'), { date: day(r.handedOverOn) })}</KeepDates></p>
                    ) : null}
                    {summary ? <p className="dk-small"><KeepDates lang={lang}>{summary}</KeepDates></p> : null}
                  </Expand>
                ) : null}
              </div>
            </article>
          );
        })}
      </div>
      {live && page ? (
        <p className="dk-gap-top">
          <a className="dk-lk" href={webappUrl(page, lang)} target="_blank" rel="noreferrer">{S('all')}</a>
        </p>
      ) : null}
    </DeckSection>
  );
}

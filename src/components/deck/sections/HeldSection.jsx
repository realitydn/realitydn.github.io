import React from 'react';
import DeckSection from '../DeckSection';
import Expand from '../Expand';
import KeepDates from '../../KeepDates';
import { fill, decimal, count } from '../parts';
import { AUDIT, dmy } from '../../../data/deck/event-audit';
import { chartDate, tightDmy } from '../../../data/dates';

// 04 · Events we've held, opened.
//
// WHO IT IS FOR: someone deciding whether to come for the first time, or
// whether to host here. The card says ONE THING to them (16.12.26): one
// sentence, how many events since the doors opened and about how many a week
// (the last three months, rounded: "about 35", never "34.4"), over a strip of
// bars that is the pace growing (the face's chart, large: Donald, 25.11.26,
// "I'm missing the graphical element to this slide").
//
// "More figures" (a fold at every size) holds the rest, for whoever wants
// it: the chart itself with its axes and peak, how many series are running,
// how many different ones there have been and how many started in the last
// 30 days, the series that have run most, the ones that ran once, the span
// the count covers, where the numbers come from, and the door to the full
// Event Audit page. The count by day of the week is on the audit page.
//
// THE FIGURES are the weekly event report's (public/event-report/stats.json),
// read when the site is built: data/deck/event-audit.js. They are a week old
// at most, not live, and the page says so: "as of" in the header and beside
// the figures. Series names are printed as the report gives them, which is
// as the webapp has them.

// The audit page exists in English and Vietnamese; the other languages read
// the English one.
const REPORT = { VN: '/event-report/vn/' };

// The trend as plain bars: one per sample of "events in the trailing 30
// days", a gridline every 50, four dates along the foot. HTML, not SVG, so
// the numbers stay readable when the chart is 330px wide.
function TrendChart({ label, alt, lang }) {
  const data = AUDIT.trend30;
  const top = Math.ceil(Math.max(...data) / 50) * 50;
  // each count's own date, as the report gives it
  const dateAt = (i) => chartDate(AUDIT.trendDates[i], lang);
  const last = data.length - 1;
  const ticks = [0, Math.round(last / 3), Math.round((last * 2) / 3), last];
  const lines = [];
  for (let v = 50; v <= top; v += 50) lines.push(v);
  return (
    <figure className="dk-chart" style={{ margin: 0 }}>
      <figcaption className="dk-label">{label}</figcaption>
      <div className="dk-trend" role="img" aria-label={alt}>
        <div className="dk-trend-plot">
          {lines.map((v) => (
            <div key={v} className="dk-trend-gl" style={{ bottom: `${(v / top) * 100}%` }}>
              <span>{v}</span>
            </div>
          ))}
          {data.map((v, i) => (
            <i key={i} className={i === last ? 'last' : undefined} style={{ height: `${(v / top) * 100}%` }} />
          ))}
        </div>
        <div className="dk-trend-x" aria-hidden="true">
          {ticks.map((i) => <span key={i}>{dateAt(i)}</span>)}
        </div>
      </div>
    </figure>
  );
}

export default function HeldSection({ card, no, t, lang }) {
  const S = (k) => t.use(`deck.held.${k}`);
  const N = (n) => count(n, lang);
  const max = Math.max(...AUDIT.trend30);
  const row = (label, value) => (
    <div className="dk-rl">
      <span>{label}</span>
      <u aria-hidden="true" />
      <b>{value}</b>
    </div>
  );
  return (
    <DeckSection card={card} no={no} t={t} live={fill(S('asOf'), { date: dmy(AUDIT.asOf, lang) })}>
      <p className="dk-lede">{S('intro')}</p>
      {/* The one sentence, and the pace as a strip of bars (a picture: the
          chart in the fold below says it with numbers). */}
      <p className="dk-held-say">
        <KeepDates lang={lang}>{fill(t.use('deck.added.heldLead'), {
          total: N(AUDIT.total),
          date: dmy(AUDIT.from, lang),
          n: N(Math.round(AUDIT.perWeek90)),
        })}</KeepDates>
      </p>
      <span className="dk-held-spark" aria-hidden="true">
        {AUDIT.trend30.map((v, i) => (
          <i key={i} style={{ height: `${Math.max(3, Math.round((v / max) * 100))}%` }} />
        ))}
      </span>

      <Expand id="held-more" label={S('more')}>
        <div className="dk-held dk-held-more">
          <div className="dk-held-chart">
            <TrendChart
              lang={lang}
              label={S('trend')}
              alt={fill(S('trendAlt'), {
                first: AUDIT.trend30[0],
                last: AUDIT.trend30[AUDIT.trend30.length - 1],
                date: dmy(AUDIT.to, lang),
              })}
            />
            <p className="dk-fact dk-dim">
              {fill(S('peak'), { n: AUDIT.trendPeak.value, date: dmy(AUDIT.trendPeak.on, lang) })}
            </p>
          </div>
          <div className="dk-rc">
            {row(S('rowRunning'), N(AUDIT.running))}
            {row(S('rowSeries'), N(AUDIT.series))}
            {row(S('rowNew'), N(AUDIT.debuted30))}
            {row(S('rowOnce'), N(AUDIT.oneOffs))}
            <hr />
            <h3 className="dk-label">{S('mostRun')}</h3>
            {/* Series names are names: printed as the audit prints them. */}
            {AUDIT.mostRun.map((m) => (
              <React.Fragment key={m.name}>{row(m.name, N(m.runs))}</React.Fragment>
            ))}
            <hr />
            {row(S('rowSpan'), `${tightDmy(AUDIT.from, lang)} – ${tightDmy(AUDIT.to, lang)}`)}
            {row(S('rowWeeks'), decimal(AUDIT.weeks, lang))}
            <p className="dk-small dk-dim dk-gap-top">{S('source')}</p>
            <p>
              <a className="dk-lk" href={REPORT[lang] || '/event-report/'}>{S('link')}</a>
            </p>
          </div>
        </div>
      </Expand>
    </DeckSection>
  );
}

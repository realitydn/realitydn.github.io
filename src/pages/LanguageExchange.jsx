import React, { useEffect, useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import PageFrame from '../components/PageFrame';
import KeepDates from '../components/KeepDates';
import SEO from '../components/SEO';
import { langByCode, pathFor } from '../data/languages';
import { URLS } from '../data/translations';
import { webappUrl } from '../lib/webapp-url';
// Built from the feed snapshot when the site is built (vite.config.js,
// `reality-language-exchange`): the rows, and the day they were read.
import GUIDE from 'virtual:language-exchange';
import { BUSINESS_ID, LX_PATHS, rowsFor } from '../data/guides/language-exchange';
import {
  COPY, KEYWORDS, cadenceText, chipDate, chipTime, dmy, faq, lede, priceText, timeText,
} from '../data/guides/language-exchange-copy';

// The language exchange guide (plan B2, 18.12.26): /language-exchange/ in
// English, /vn/giao-luu-tieng-anh/ in Vietnamese, and /ko/ and /ja/
// language-exchange/ (31.12.26), each written for its own readers. Its rows come from the webapp's feed at build
// time, and the nightly rebuild keeps them current: a series with no date
// ahead is simply not here. The words are in data/guides/language-exchange-copy.js.

const SITE = 'https://realitydn.com';
const MAP = 'https://maps.google.com/?cid=9022999249739857995';
const ext = { target: '_blank', rel: 'noreferrer' };

// A date that has ended is dropped on the running page too, so a page built
// at midnight doesn't offer this evening's date tomorrow morning. The static
// HTML keeps what the build saw.
function upcoming(rows, now) {
  if (!now) return rows;
  return rows
    .map((r) => ({ ...r, dates: r.dates.filter((d) => Date.parse(d.endsAt || d.startsAt) > now) }))
    .filter((r) => r.dates.length);
}

export default function LanguageExchange({ lang, t }) {
  const C = COPY[lang];
  // Read once per visit; null in the prerender, which keeps every date the build saw.
  const [now] = useState(() => (typeof window !== 'undefined' && !window.__PRERENDER__ ? Date.now() : null));
  const rows = useMemo(() => upcoming(rowsFor(GUIDE, lang), now), [lang, now]);
  const [line1, line2] = useMemo(() => lede(rows, lang), [rows, lang]);
  const questions = useMemo(() => faq(rows, lang), [rows, lang]);

  return (
    <PageFrame lang={lang} t={t} twins={LX_PATHS}>
      <SEO lang={lang} title={C.title} description={line1} alternates={LX_PATHS} />
      <GuideSchema lang={lang} title={C.title} description={line1} crumb={C.crumb} rows={rows} questions={questions} asOf={GUIDE && GUIDE.asOf} />
      <main id="main-content" tabIndex={-1} className="py-12 md:py-16 lx">
        <article className="section max-w-3xl mx-auto px-4 space-y-12">
          <header>
            <h1 className="h-section text-4xl md:text-5xl text-ink mb-5">{C.h1}</h1>
            <p className="font-body text-ink text-lg md:text-xl leading-relaxed">{line1}</p>
            <p className="mt-3 font-body text-gray-700 leading-relaxed">{line2}</p>
            {GUIDE && GUIDE.asOf ? <p className="mt-3 type-sub"><KeepDates lang={lang}>{C.asOf(dmy(GUIDE.asOf, lang))}</KeepDates></p> : null}
          </header>

          {C.angle ? (
            <section className="space-y-3 font-body text-gray-700 leading-relaxed">
              {C.angle.map((p, i) => <p key={i}>{p}</p>)}
            </section>
          ) : null}

          <section aria-labelledby="lx-list">
            <h2 id="lx-list" className="h-section text-2xl md:text-3xl text-ink mb-6">{C.listTitle}</h2>
            {rows.length ? (
              <ol className="space-y-8">
                {rows.map((r) => <SeriesTicket key={r.slug} row={r} lang={lang} C={C} />)}
              </ol>
            ) : (
              <p className="font-body text-gray-700">
                {C.none}{' '}
                <a href={webappUrl(`${URLS.APP}/?utm_source=website&utm_medium=guide`, lang)} {...ext} className="underline underline-offset-4">{C.webapp}</a>
              </p>
            )}
          </section>

          <section aria-labelledby="lx-faq">
            <h2 id="lx-faq" className="h-section text-2xl md:text-3xl text-ink mb-6">{C.faqTitle}</h2>
            <div className="space-y-6">
              {questions.map((x) => (
                <div key={x.q}>
                  <h3 className="font-title lx-name text-lg text-ink mb-1">{x.q}</h3>
                  <p className="font-body text-gray-700 leading-relaxed">{x.a}</p>
                </div>
              ))}
            </div>
          </section>

          <section aria-labelledby="lx-else">
            <h2 id="lx-else" className="h-section text-2xl md:text-3xl text-ink mb-6">{C.elseTitle}</h2>
            <ul className="space-y-4 font-body text-gray-700 leading-relaxed">
              {C.else.map((x) => (
                <li key={x.lead}>
                  <span className="font-title lx-name text-ink">{x.lead}</span> {x.body}
                  {x.href ? <> <a href={webappUrl(x.href, lang)} {...ext} className="underline underline-offset-4">{x.link}</a></> : null}
                </li>
              ))}
            </ul>
          </section>

          <section aria-labelledby="lx-find">
            <h2 id="lx-find" className="h-section text-2xl md:text-3xl text-ink mb-4">{C.findTitle}</h2>
            <p className="font-body text-gray-700 leading-relaxed">{C.find}</p>
            <p className="mt-4 flex flex-wrap gap-3">
              <a href={MAP} {...ext} className="btn-secondary px-5 py-3 text-sm">{C.map}</a>
              <a href={webappUrl(`${URLS.APP}/?utm_source=website&utm_medium=guide`, lang)} {...ext} className="btn-secondary px-5 py-3 text-sm">{C.webapp}</a>
              <Link to={pathFor(lang, '/')} className="btn-secondary px-5 py-3 text-sm">{C.home}</Link>
            </p>
          </section>
        </article>
      </main>
    </PageFrame>
  );
}

// One series: a ticket in its category's colour. The top bar says when, the
// body what it is, then the facts and the next dates, each a link to its page
// in the webapp.
function SeriesTicket({ row, lang, C }) {
  const facts = [
    row.speaks ? [C.speaks, row.speaks[lang]] : null,
    row.room[lang] ? [C.room, row.room[lang]] : null,
    row.host ? [C.host, row.host] : null,
  ].filter(Boolean);
  return (
    <li className="tkt card-lg" data-cat={row.category}>
      <div className="tkt-top">
        <span>{cadenceText(row, lang)} · {timeText(row, lang)}</span>
        <span>{priceText(row, lang)}</span>
      </div>
      <div className="p-5 md:p-6">
        <h3 className="font-title lx-name text-xl text-ink">
          <a href={webappUrl(row.url, lang)} {...ext} className="underline-offset-4 hover:underline">{row.name[lang]}</a>
        </h3>
        {row.what ? <p className="mt-2 font-body text-gray-700 leading-relaxed">{row.what[lang]}</p> : null}
        {facts.length ? (
          <dl className="mt-4 grid grid-cols-[auto_1fr] gap-x-4 gap-y-1 font-body text-sm">
            {facts.map(([k, v]) => (
              <React.Fragment key={k}>
                <dt className="eyebrow text-[12px] text-gray-600 pt-px">{k}</dt>
                <dd className="text-ink">{v}</dd>
              </React.Fragment>
            ))}
          </dl>
        ) : null}
        {row.rsvp ? <p className="mt-3 font-body text-sm text-ink">{C.rsvp}</p> : null}
        <div className="mt-4">
          <div className="eyebrow text-[12px] text-gray-600 mb-2">{C.next}</div>
          <ul className="flex flex-wrap gap-2">
            {row.dates.map((d) => (
              <li key={d.startsAt}>
                <a href={webappUrl(d.url, lang)} {...ext} className="ev-date">
                  <span className="font-semibold">{chipDate(d.startsAt, lang)}</span>
                  {chipTime(d.startsAt) !== row.start ? <span>&nbsp;·&nbsp;{chipTime(d.startsAt)}</span> : null}
                  {d.special ? <span className="lx-special">&nbsp;·&nbsp;{d.special[lang]}</span> : null}
                </a>
              </li>
            ))}
          </ul>
          <a href={webappUrl(row.url, lang)} {...ext} className="mt-3 inline-block font-body text-sm underline underline-offset-4">{C.seriesLink}</a>
        </div>
      </div>
    </li>
  );
}

// WebPage + BreadcrumbList + FAQPage (the visible FAQ, word for word) + the
// series as an ItemList of EventSeries. Each series node carries the @id of
// its full description on the webapp (the plain address in every language: it
// is one series; the url is the page's own language), and Reality (the LocalBusiness in
// index.html, on every page) as location and organizer. ASCII "Da Nang" only
// here (D1).
function GuideSchema({ lang, title, description, crumb, rows, questions, asOf, id = 'guide-schema' }) {
  useEffect(() => {
    const url = SITE + LX_PATHS[lang];
    const home = SITE + pathFor(lang, '/');
    const schema = {
      '@context': 'https://schema.org',
      '@graph': [
        {
          '@type': 'WebPage',
          '@id': url + '#webpage',
          url,
          name: title,
          description,
          inLanguage: langByCode(lang).iso,
          isPartOf: { '@id': SITE + '/#website' },
          about: { '@id': BUSINESS_ID },
          ...(asOf ? { dateModified: asOf } : {}),
          keywords: KEYWORDS[lang],
          breadcrumb: { '@id': url + '#breadcrumb' },
          mainEntity: { '@id': url + '#faq' },
          mentions: { '@id': url + '#series' },
        },
        {
          '@type': 'BreadcrumbList',
          '@id': url + '#breadcrumb',
          itemListElement: [
            { '@type': 'ListItem', position: 1, name: 'Reality', item: home },
            { '@type': 'ListItem', position: 2, name: crumb, item: url },
          ],
        },
        {
          '@type': 'FAQPage',
          '@id': url + '#faq',
          inLanguage: langByCode(lang).iso,
          mainEntity: questions.map((x) => ({
            '@type': 'Question',
            name: x.q,
            acceptedAnswer: { '@type': 'Answer', text: x.a },
          })),
        },
        {
          '@type': 'ItemList',
          '@id': url + '#series',
          name: crumb,
          numberOfItems: rows.length,
          itemListElement: rows.map((r, i) => ({
            '@type': 'ListItem',
            position: i + 1,
            item: {
              '@type': 'EventSeries',
              '@id': r.url + '#series',
              name: r.name[lang],
              url: webappUrl(r.url, lang),
              ...(r.what ? { description: r.what[lang] } : {}),
              eventAttendanceMode: 'https://schema.org/OfflineEventAttendanceMode',
              location: { '@id': BUSINESS_ID },
              organizer: { '@id': BUSINESS_ID },
              isAccessibleForFree: r.price.kind !== 'entry',
              ...(r.cadence ? {
                eventSchedule: {
                  '@type': 'Schedule',
                  repeatFrequency: r.cadence === 'fortnightly' ? 'P2W' : 'P1W',
                  byDay: `https://schema.org/${r.weekday}`,
                  startTime: r.start,
                  ...(r.end ? { endTime: r.end } : {}),
                  scheduleTimezone: 'Asia/Ho_Chi_Minh',
                },
              } : {}),
              subEvent: r.dates.map((d) => ({
                '@type': 'Event',
                name: (d.special && d.special[lang]) || r.name[lang],
                startDate: d.startsAt,
                ...(d.endsAt ? { endDate: d.endsAt } : {}),
                url: webappUrl(d.url, lang),
                eventStatus: 'https://schema.org/EventScheduled',
                eventAttendanceMode: 'https://schema.org/OfflineEventAttendanceMode',
                location: { '@id': BUSINESS_ID },
                organizer: { '@id': BUSINESS_ID },
              })),
            },
          })),
        },
      ],
    };
    let tag = document.getElementById(id);
    if (!tag) {
      tag = document.createElement('script');
      tag.id = id;
      tag.type = 'application/ld+json';
      document.head.appendChild(tag);
    }
    tag.textContent = JSON.stringify(schema).replace(/</g, '\\u003c');
    return () => {
      const existing = document.getElementById(id);
      if (existing) existing.remove();
    };
  }, [lang, title, description, crumb, rows, questions, asOf, id]);
  return null;
}

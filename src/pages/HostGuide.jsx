import React from 'react';
import { Link } from 'react-router-dom';
import PageFrame from '../components/PageFrame';
import { pathFor } from '../data/languages';

export default function HostGuide({ lang, t }) {
  const homeHref = pathFor(lang, '/');

  return (
    <PageFrame lang={lang} t={t}>
      <main id="main-content" tabIndex={-1} className="py-12 md:py-16">
        <section className="section max-w-3xl mx-auto px-4 text-center">
          {/* Page Title */}
          <h1 className="h-section text-4xl md:text-5xl text-ink mb-6">
            {t.use('hostGuide.title')}
          </h1>

          {/* Coming Soon Message */}
          <div className="py-12 md:py-20">
            <p className="font-body text-xl text-gray-700 mb-8">
              {t.use('hostGuide.message')}
            </p>
            <Link
              to={homeHref}
              className="btn-primary px-6 py-3 text-sm inline-block"
            >
              {t.use('hostGuide.backButton')}
            </Link>
          </div>
        </section>
      </main>
    </PageFrame>
  );
}

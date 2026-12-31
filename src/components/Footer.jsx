import React from 'react';
import { Link } from 'react-router-dom';
import { Icons } from './Icons';
import Logo from './Logo';
import InkMotionMark from './InkMotionMark';
import { URLS, STR } from '../data/translations';
import { langByCode } from '../data/languages';
import { webappUrl } from '../lib/webapp-url';
import { LX_PATHS } from '../data/guides/language-exchange';
import { COPY as LX_COPY } from '../data/guides/language-exchange-copy';

export default function Footer({ lang }) {
  const S = STR[lang];
  // New footer strings fall back to EN if a locale ever lacks the block.
  const F = S.footer || STR.EN.footer;
  return (
    <footer className="section mt-10 bg-cream" style={{ borderTop: '3px solid var(--fg)' }}>
      {/* Main footer content */}
      <div className="max-w-7xl mx-auto px-4 py-12 grid grid-cols-12 gap-6">
        <div className="col-span-12 md:col-span-6">
          <Logo className="h-7 w-auto mb-3" color="var(--fg)" />
          <p className="text-gray-700 font-body">86 Mai Thúc Lân, Đà Nẵng</p>
          <p className="text-gray-700 font-body">{S.hours}</p>
          <p className="text-gray-700 font-body">realitydn.com</p>
          <p className="text-gray-700 font-body">
            <a href="mailto:reality.dn@gmail.com" className="underline underline-offset-4">reality.dn@gmail.com</a>
          </p>
          {/* The audience guides (plan B2): the nav stays frozen, so they are
              reached from here, the sitemap and llms.txt. A language with no
              guide of its own links the English one, saying so in its own
              words (footer.lxGuide). */}
          <p className="text-gray-700 font-body mt-3">
            {(() => {
              const code = LX_PATHS[lang] ? lang : 'EN';
              return (
                <Link to={LX_PATHS[code]} hrefLang={langByCode(code).iso} className="underline underline-offset-4">
                  {code === lang ? LX_COPY[code].footer : F.lxGuide || LX_COPY.EN.footer}
                </Link>
              );
            })()}
          </p>
        </div>
        <div className="col-span-12 md:col-span-6 md:text-right">
          <div className="eyebrow text-gray-600">
            {F.stayInTouch}
          </div>
          <div className="mt-4 flex md:justify-end gap-3 flex-wrap">
            <a
              href={webappUrl(`${URLS.APP}/?utm_source=website&utm_medium=footer`, lang)}
              target="_blank"
              rel="noreferrer"
              className="btn-primary px-5 py-3 text-sm flex items-center gap-2"
            >
              {Icons.app()} {S.getApp.button}
            </a>
            <a
              href={URLS.WA}
              target="_blank"
              rel="noreferrer"
              className="btn-secondary px-5 py-3 text-sm flex items-center gap-2"
            >
              {Icons.whatsapp()} WhatsApp
            </a>
            <a
              href={URLS.IG}
              target="_blank"
              rel="noreferrer"
              className="btn-secondary px-5 py-3 text-sm flex items-center gap-2"
            >
              {Icons.instagram()} Instagram
            </a>
            <a
              href={URLS.FB}
              target="_blank"
              rel="noreferrer"
              className="btn-secondary px-5 py-3 text-sm flex items-center gap-2"
            >
              {Icons.facebook()} Facebook
            </a>
          </div>
        </div>
      </div>

      {/* Ticket strip — wordmark · tagline · QR, always in the Night scope */}
      <div
        className="scope-night"
        style={{
          backgroundColor: 'var(--bg)',
          color: 'var(--fg)',
          borderTop: '3px solid var(--fg)',
        }}
      >
        <div className="max-w-7xl mx-auto px-4 py-6">
          <div className="flex flex-col md:flex-row items-center justify-between gap-6">
            {/* Left side - Logo and tagline */}
            <div className="flex flex-col md:flex-row items-center gap-4 md:gap-8">
              <Logo className="h-8 md:h-10 w-auto" color="var(--fg)" />
              <div className="font-body text-sm md:text-base" style={{ color: 'var(--fg-dim)' }}>
                {S.heroTitle}
              </div>
            </div>

            {/* Right side - QR Code + its ink square, the hero strip's
                sanctioned partner. The code is also a LINK to the same
                community (a phone can't scan its own screen). The square butts FLUSH against the code —
                the QR's own quiet zone is the gap, no rule between them —
                and its 4 modules must equal the QR's rendered height, so the
                QR box is pinned at 96px (module 24) on every width. Ink
                cells dropping out against the Night ground IS the Night
                form — no plate behind it. The QR box itself is a small cream
                TICKET (Night v2 round 2): cream edge on the ink strip and the
                faint neutral print, in both themes — the strip is always
                .scope-night, so it reads the same by Day and at Night. */}
            <a
              href={URLS.WA}
              target="_blank"
              rel="noreferrer"
              className="flex items-center gap-4 min-w-0"
              style={{ color: 'inherit' }}
            >
              {/* min-w-0: the words may wrap. At 768 the Russian line was
                  22px too long for the row and pushed the page sideways. */}
              <div className="text-right hidden sm:block min-w-0">
                <div className="eyebrow text-[11px]" style={{ color: 'var(--fg-dim)' }}>
                  {F.joinCommunity}
                </div>
                <div className="font-body text-sm" style={{ color: 'var(--fg-dim)' }}>
                  {F.scanWA}
                </div>
              </div>
              <div className="flex items-center flex-none">
                <InkMotionMark form="square" module={24} />
                <div className="tkt qr-tkt w-24 h-24 flex items-center justify-center">
                  <img
                    src="/images/whatsapp-qr.png"
                    alt={F.qrAlt}
                    className="w-full h-full object-contain p-1"
                    loading="lazy"
                    decoding="async"
                    width="96"
                    height="96"
                    onError={(e) => {
                      e.target.style.display = 'none';
                      e.target.parentElement.innerHTML = '<span style="color:#0d0905" class="text-xs font-body text-center px-2">QR Code</span>';
                    }}
                  />
                </div>
              </div>
            </a>
          </div>
        </div>

        {/* Copyright */}
        <div style={{ borderTop: '1px solid var(--hairline)' }}>
          <div className="max-w-7xl mx-auto px-4 py-4">
            <p className="text-center text-xs font-body" style={{ color: 'var(--fg-faint)' }}>
              © {new Date().getFullYear()} Reality · 86 Mai Thúc Lân, Đà Nẵng · realitydn.com
            </p>
            {/* What the site counts (lib/track.js + Cloudflare Web Analytics):
                the one place the site says so. */}
            <p className="text-center text-xs font-body mt-1" style={{ color: 'var(--fg-faint)' }}>
              {F.counting || STR.EN.footer.counting}
            </p>
          </div>
        </div>
      </div>
    </footer>
  );
}

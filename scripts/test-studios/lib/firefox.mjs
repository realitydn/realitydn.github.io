// A Firefox-family browser for the suites that need one: Firefox itself, or a
// browser built on it (Zen). Always headless and always on a fresh profile in
// the temp folder, so it never touches a profile somebody uses.
//
// Driven over WebDriver BiDi, so the Chrome-only parts of common.mjs
// (preparePage's request blocking, the timezone) are not available: a suite
// says it can run here by exporting `firefox = true`.

import fs from 'node:fs';
import { registerHooks } from 'node:module';
import os from 'node:os';
import path from 'node:path';

export async function launchFirefox(exe) {
  if (!fs.existsSync(exe)) throw new Error('no browser at ' + exe);
  // Puppeteer asks the browser its name and takes anything but "firefox" for a
  // Chrome. Zen says "zen". Changed as the module loads, not on disk.
  registerHooks({
    load(url, ctx, next) {
      const r = next(url, ctx);
      if (!/\/bidi\/Browser\.js$/.test(url)) return r;
      const src = String(r.source), was = "browserName.toLocaleLowerCase().includes('firefox')";
      if (!src.includes(was)) throw new Error('puppeteer changed: see lib/firefox.mjs');
      return { ...r, source: src.replace(was, 'browserName.match(/firefox|zen/i)') };
    },
  });
  const { default: puppeteer } = await import('puppeteer');
  const profile = fs.mkdtempSync(path.join(os.tmpdir(), 'studio-fx-'));
  const browser = await puppeteer.launch({ browser: 'firefox', executablePath: exe, headless: true,
    userDataDir: profile, args: ['--no-remote'], defaultViewport: null });
  const close = browser.close.bind(browser);
  browser.close = async () => { await close(); try { fs.rmSync(profile, { recursive: true, force: true, maxRetries: 5 }); } catch { /* the OS clears it */ } };
  return browser;
}

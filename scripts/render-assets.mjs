#!/usr/bin/env node
/**
 * Re-render the README banner, GitHub social preview, store promo tile and store screenshots
 * from docs/banner.html and store/shot.html (which frame the demo pages in demo/).
 *
 * Usage:
 *   npm run build                                  # the demo pages load dist/chrome/
 *   python3 -m http.server 5179 --bind 127.0.0.1   # serve the repo root, in another terminal
 *   CHROME_PATH=/path/to/chrome-for-testing npm run assets
 */
import { existsSync } from 'node:fs';
import { resolve } from 'node:path';
import puppeteer from 'puppeteer-core';

const ROOT = resolve(import.meta.dirname, '..');
const BASE = process.env.BASE_URL ?? 'http://127.0.0.1:5179';

const shot = (params) => `/store/shot.html?${new URLSearchParams(params)}`;
const ASSETS = [
  ['docs/banner.png', '/docs/banner.html', 1280, 420],
  ['docs/social-preview.png', '/docs/banner.html?social', 1280, 640],
  [
    'store/promo-tile-440x280.png',
    `/store/shot.html?tile&${new URLSearchParams({ sub: 'Your tabs and extensions, synced between Chrome and Firefox. Encrypted, no server.' })}`,
    440,
    280,
  ],
  [
    'store/screenshots/1-tabs.png',
    shot([
      ['src', 'popup.html'],
      ['title', 'Your tabs, on *every* browser.'],
      ['sub', 'See and reopen the tabs open on your other devices, between Chrome and Firefox.'],
      ['point', 'End-to-end encrypted, no server'],
      ['point', 'Stored in your own private GitHub Gist'],
      ['point', 'Open one tab or a whole window'],
    ]),
    1280,
    800,
    // Show the tabs of the first remote device's first window.
    (doc) => [...doc.querySelectorAll('#content summary')].find((s) => s.textContent.startsWith('Window'))?.click(),
  ],
  [
    'store/screenshots/2-extensions.png',
    shot([
      ['src', 'popup.html'],
      ['title', 'Missing an *extension*?'],
      ['sub', 'See which extensions from your other devices are not installed here, and get them in one click.'],
      ['point', 'Matches Chrome and Firefox versions by name'],
      ['point', 'Opens the right store page'],
      ['point', "Ignore or link what doesn't match"],
    ]),
    1280,
    800,
  ],
  [
    'store/screenshots/3-private.png',
    shot([
      ['src', 'options.html?sync=off&theme=light'],
      ['title', '*Private* by design.'],
      ['sub', 'Your tabs are encrypted on your device with your passphrase before they reach your own GitHub Gist.'],
      ['point', 'No account, no server, no tracking'],
      ['point', 'Dark and light themes'],
      ['point', 'English and French'],
    ]),
    1280,
    800,
  ],
];

const executablePath = process.env.CHROME_PATH;
if (!executablePath || !existsSync(executablePath)) {
  console.error('Set CHROME_PATH to a Chrome binary (npx @puppeteer/browsers install chrome@stable).');
  process.exit(2);
}

const browser = await puppeteer.launch({ executablePath, headless: true });
try {
  for (const [out, path, width, height, prepare] of ASSETS) {
    const page = await browser.newPage();
    await page.setViewport({ width, height, deviceScaleFactor: 1 });
    // The demo pages follow the system theme unless ?theme= says otherwise: shoot them dark.
    await page.emulateMediaFeatures([{ name: 'prefers-color-scheme', value: 'dark' }]);
    await page.goto(BASE + path, { waitUntil: 'networkidle0' });
    if (prepare) {
      const frame = page.frames().find((f) => f !== page.mainFrame());
      await new Promise((r) => setTimeout(r, 500));
      await (frame ?? page.mainFrame()).evaluate(`(${prepare.toString()})(document)`);
    }
    await new Promise((r) => setTimeout(r, 800)); // fonts and the framed demo page settle
    await page.screenshot({ path: resolve(ROOT, out) });
    console.log(`wrote ${out}`);
    await page.close();
  }
} finally {
  await browser.close();
}

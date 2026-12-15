#!/usr/bin/env node
/**
 * Smoke test: load the built extension (dist/) in a real Chrome for Testing and check that the
 * background service worker actually runs. Unit tests cannot see a worker that dies on start
 * (that is how a top-level throw once shipped unnoticed).
 *
 * Checks: worker target exists · settings page opens on install · storage gets a device id and a
 * snapshot · "sync now" from an extension page gets an answer · popup renders without the
 * "background did not answer" error.
 *
 * Usage: CHROME_PATH=/path/to/chrome-for-testing npm run smoke
 * Get one with: npx @puppeteer/browsers install chrome@stable
 * (Branded Google Chrome refuses to load unpacked extensions from automation; use Chrome for Testing.)
 */
import { resolve } from 'node:path';
import { existsSync } from 'node:fs';
import puppeteer from 'puppeteer-core';

const DIST = resolve(import.meta.dirname, '..', 'dist');
const TIMEOUT = 20_000;

const executablePath = process.env.CHROME_PATH;
if (!executablePath || !existsSync(executablePath)) {
  console.error('Set CHROME_PATH to a Chrome for Testing binary (npx @puppeteer/browsers install chrome@stable).');
  process.exit(2);
}
if (!existsSync(resolve(DIST, 'manifest.json'))) {
  console.error('dist/ is missing: run npm run build first.');
  process.exit(2);
}

const failures = [];
function check(name, ok, detail = '') {
  console.log(`${ok ? '✓' : '✗'} ${name}${detail ? ` (${detail})` : ''}`);
  if (!ok) failures.push(name);
}

const browser = await puppeteer.launch({
  executablePath,
  headless: true,
  pipe: true,
  enableExtensions: [DIST],
  args: process.env.CI ? ['--no-sandbox'] : [],
});

try {
  // 1. The background service worker starts.
  const workerTarget = await browser
    .waitForTarget((t) => t.type() === 'service_worker' && t.url().endsWith('/background/background.js'), {
      timeout: TIMEOUT,
    })
    .catch(() => undefined);
  check('background service worker is running', !!workerTarget);
  if (!workerTarget) throw new Error('no service worker: the background script crashed or was not registered');
  // URL.origin is "null" for non-special schemes such as chrome-extension:, so build it by hand.
  const { protocol, host } = new URL(workerTarget.url());
  const base = `${protocol}//${host}`;

  // 2. First install opens the settings page (welcome steps).
  const optionsTarget = await browser
    .waitForTarget((t) => t.url() === `${base}/options/options.html`, { timeout: TIMEOUT })
    .catch(() => undefined);
  check('settings page opens on install', !!optionsTarget);

  // 3. The worker writes its state: device id + first snapshot.
  const worker = await workerTarget.worker();
  const stored = await worker.evaluate(async (timeout) => {
    const end = Date.now() + timeout;
    for (;;) {
      const s = await chrome.storage.local.get(['deviceId', 'snapshot']);
      if ((s.deviceId && s.snapshot) || Date.now() > end) return { deviceId: !!s.deviceId, snapshot: !!s.snapshot };
      await new Promise((r) => setTimeout(r, 200));
    }
  }, TIMEOUT);
  check('device id stored', stored.deviceId);
  check('first snapshot stored', stored.snapshot);

  // 4. Extension pages can reach the worker, and the popup renders cleanly.
  const page = await browser.newPage();
  await page.goto(`${base}/popup/popup.html`);
  const answer = await page.evaluate(
    (timeout) =>
      Promise.race([
        chrome.runtime.sendMessage({ type: 'tandem/sync-now' }),
        new Promise((r) => setTimeout(() => r('timeout'), timeout)),
      ]),
    TIMEOUT,
  );
  check('"sync now" gets an answer', answer?.ok === true, JSON.stringify(answer));
  const popup = await page.evaluate(() => ({
    buttons: document.querySelectorAll('header button').length,
    error: !!document.querySelector('.error-box'),
    content: document.getElementById('content')?.textContent?.trim().length ?? 0,
  }));
  check('popup renders', popup.buttons === 2 && popup.content > 0 && !popup.error, JSON.stringify(popup));
} catch (err) {
  failures.push(String(err));
  console.error(err);
} finally {
  await browser.close();
}

if (failures.length) {
  console.error(`\nSmoke test failed: ${failures.length} check(s).`);
  process.exit(1);
}
console.log('\nSmoke test passed.');

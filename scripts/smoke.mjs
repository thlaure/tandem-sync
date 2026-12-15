#!/usr/bin/env node
/**
 * Smoke test: load the built extension in a real browser and check that its background actually
 * runs. Unit tests cannot see a background that dies on start (that is how a top-level throw once
 * shipped unnoticed).
 *
 * Checks: settings page opens on install (proof the background ran its install handler) ·
 * storage gets a device id and a snapshot · "sync now" from an extension page gets an answer ·
 * Chrome only: the service worker target exists and the popup renders without the
 * "background did not answer" error.
 *
 * Usage:
 *   CHROME_PATH=/path/to/chrome-for-testing npm run smoke             # dist/chrome/
 *   FIREFOX_PATH=/path/to/firefox npm run smoke -- --firefox          # dist/firefox/
 * Get browsers with: npx @puppeteer/browsers install chrome@stable | firefox@stable
 * Branded Google Chrome refuses to load unpacked extensions from automation: use Chrome for Testing.
 * Any Firefox-based browser works (Firefox, Zen…).
 */
import { existsSync } from 'node:fs';
import { resolve } from 'node:path';
import puppeteer from 'puppeteer-core';

const FIREFOX = process.argv.includes('--firefox');
const NAME = FIREFOX ? 'firefox' : 'chrome';
const DIST = resolve(import.meta.dirname, '..', 'dist', NAME);
const TIMEOUT = 20_000;
// Fixed moz-extension:// host so the pages have a known URL (Firefox otherwise picks a random one).
const GECKO_ID = 'tandem-sync@tandem-sync.dev';
const GECKO_UUID = '00000000-7a4d-4e5b-9c6d-736d6f6b6521';

const executablePath = FIREFOX ? process.env.FIREFOX_PATH : process.env.CHROME_PATH;
if (!executablePath || !existsSync(executablePath)) {
  console.error(`Set ${FIREFOX ? 'FIREFOX_PATH' : 'CHROME_PATH'} (npx @puppeteer/browsers install ${NAME}@stable).`);
  process.exit(2);
}
if (!existsSync(resolve(DIST, 'manifest.json'))) {
  console.error(`dist/${NAME}/ is missing: run npm run build first.`);
  process.exit(2);
}

const failures = [];
function check(name, ok, detail = '') {
  console.log(`${ok ? '✓' : '✗'} ${name}${detail ? ` (${detail})` : ''}`);
  if (!ok) failures.push(name);
}
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

/** Runs in an extension page: wait for the background's first snapshot, then ask for a sync. */
async function probe(timeout) {
  const api = globalThis.browser ?? globalThis.chrome;
  const end = Date.now() + timeout;
  let stored;
  for (;;) {
    stored = await api.storage.local.get(['deviceId', 'snapshot']);
    if ((stored.deviceId && stored.snapshot) || Date.now() > end) break;
    await new Promise((r) => setTimeout(r, 200));
  }
  const answer = await Promise.race([
    api.runtime.sendMessage({ type: 'tandem/sync-now' }),
    new Promise((r) => setTimeout(() => r('timeout'), timeout)),
  ]);
  return { deviceId: !!stored.deviceId, snapshot: !!stored.snapshot, answer };
}

function report(result) {
  check('device id stored', result.deviceId);
  check('first snapshot stored', result.snapshot);
  check('"sync now" gets an answer', result.answer?.ok === true, JSON.stringify(result.answer));
}

async function chrome() {
  const browser = await puppeteer.launch({
    executablePath,
    headless: true,
    pipe: true,
    // Chrome for Testing builds predating Extensions.loadUnpacked support the startup flag.
    enableExtensions: true,
    args: [`--load-extension=${DIST}`, ...(process.env.CI ? ['--no-sandbox'] : [])],
  });
  try {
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

    const optionsTarget = await browser
      .waitForTarget((t) => t.url() === `${base}/options/options.html`, { timeout: TIMEOUT })
      .catch(() => undefined);
    check('settings page opens on install', !!optionsTarget);

    const page = await browser.newPage();
    await page.goto(`${base}/popup/popup.html`);
    report(await page.evaluate(probe, TIMEOUT));
    const popup = await page.evaluate(() => ({
      buttons: document.querySelectorAll('header button').length,
      error: !!document.querySelector('.error-box'),
      content: document.getElementById('content')?.textContent?.trim().length ?? 0,
    }));
    check('popup renders', popup.buttons === 2 && popup.content > 0 && !popup.error, JSON.stringify(popup));
  } finally {
    await browser.close();
  }
}

async function firefox() {
  const browser = await puppeteer.launch({
    browser: 'firefox',
    executablePath,
    headless: true,
    extraPrefsFirefox: { 'extensions.webextensions.uuids': JSON.stringify({ [GECKO_ID]: GECKO_UUID }) },
    // WebDriver BiDi only reaches extension pages with system access.
    env: { ...process.env, MOZ_REMOTE_ALLOW_SYSTEM_ACCESS: '1' },
  });
  try {
    await browser.installExtension(DIST);
    // BiDi cannot navigate to moz-extension:// pages, and reports their URL as about:blank:
    // find the settings tab the background opens on install by asking each tab where it is.
    const settingsUrl = `moz-extension://${GECKO_UUID}/options/options.html`;
    let page;
    for (const end = Date.now() + TIMEOUT; !page && Date.now() < end; await sleep(250)) {
      for (const candidate of await browser.pages()) {
        if ((await candidate.evaluate(() => location.href).catch(() => '')) === settingsUrl) page = candidate;
      }
    }
    check('settings page opens on install', !!page);
    if (!page) throw new Error('no settings tab: the background script crashed or never ran');
    report(await page.evaluate(probe, TIMEOUT));
  } finally {
    await browser.close();
  }
}

try {
  await (FIREFOX ? firefox() : chrome());
} catch (err) {
  failures.push(String(err));
  console.error(err);
}

if (failures.length) {
  console.error(`\nSmoke test (${NAME}) failed: ${failures.length} check(s).`);
  process.exit(1);
}
console.log(`\nSmoke test (${NAME}) passed.`);

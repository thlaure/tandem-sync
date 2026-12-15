import assert from 'node:assert/strict';
import { After, Given, Then, When, setDefaultTimeout } from '@cucumber/cucumber';
import { profiles, token, pass } from '../scripts/test-profiles.mjs';

setDefaultTimeout(60000);

async function sync(page) {
  return page.evaluate(async () => {
    const reply = await chrome.runtime.sendMessage({ type: 'tandem/sync-now' });
    if (!reply.ok) throw new Error(reply.error);
    return chrome.storage.local.get(['deviceId', 'remoteDevices', 'syncStatus']);
  });
}

async function popup(page) {
  const view = await page.browser().newPage();
  await view.goto(new URL('/popup/popup.html', page.url()).href);
  await view.waitForSelector('.device');
  return view;
}

Given('I connected my first browser to a new sync account', async function () {
  this.env = await profiles();
  this.first = await this.env.connect('alpha');
  const state = await sync(this.first);
  assert(!state.syncStatus.lastError);
  this.file = 'device-' + state.deviceId + '.json';
});

After(async function () {
  await this.env?.close();
});

Then('the private Gist has one encrypted device file and no readable credentials or URLs', function () {
  const { gist, origin } = this.env;
  assert.equal(gist.public, false);
  assert.deepEqual(Object.keys(gist.files).sort(), [this.file, 'tandem.json']);
  const envelope = JSON.parse(gist.files[this.file].content);
  assert(envelope.ct && envelope.iv);
  for (const secret of [pass, token, origin, 'https://example.org/']) assert(!JSON.stringify(gist).includes(secret));
});

When(/^another browser tries to connect with (the wrong passphrase|an expired token)$/, async function (problem) {
  this.before = structuredClone(this.env.gist);
  const credentials = problem === 'an expired token' ? { token: 'expired' } : { pass: 'incorrect-passphrase' };
  this.second = await this.env.connect('beta', 'chrome', { ...credentials, expectError: true });
});

Then(/^setup reports (a passphrase mismatch|an authentication error) and leaves the Gist unchanged$/, async function (reason) {
  const error = await this.second.$eval('#setup-error', (el) => el.textContent);
  assert.match(error, reason === 'a passphrase mismatch' ? /passphrase/i : /token/i);
  assert.deepEqual(this.env.gist, this.before);
  assert.equal(await this.second.$eval('#sync-setup', (el) => el.hidden), false);
});

When('I synchronize during an outage', async function () {
  this.env.fault.status = 503;
  this.failure = await sync(this.first);
});

const retry = (page) => page.evaluate(() => chrome.alarms.get('tandem/sync-retry'));
Then('the browser schedules a retry', async function () {
  assert(this.failure.syncStatus.lastError.retryable);
  assert(await retry(this.first));
});

When('the server recovers and I synchronize again', async function () {
  this.env.fault.status = 0;
  this.recovered = await sync(this.first);
});

Then('sync succeeds and the retry is cleared', async function () {
  assert.equal(this.recovered.syncStatus.lastError, undefined);
  assert.equal(this.recovered.syncStatus.retryAttempt, 0);
  assert.equal(await retry(this.first), undefined);
});

Given('I open a private tab and a regular tab matching an exclusion', async function () {
  const browser = this.first.browser();
  const privateContext = await browser.createBrowserContext();
  const privateTab = await privateContext.newPage();
  await privateTab.goto(this.env.origin + '/beta?private');
  const excluded = await browser.newPage();
  await excluded.goto(this.env.origin + '/beta');
  await this.first.bringToFront();
  await this.first.type('#exclusions', this.env.origin + '/beta');
  await this.first.click('#settings button[type=submit]');
  await this.first.waitForSelector('#settings .done');
  await sync(this.first);
});

When('I connect my second browser', async function () {
  this.second = await this.env.connect('beta');
  const state = await sync(this.second);
  assert(!state.syncStatus.lastError);
  assert.equal(state.remoteDevices.length, 1);
});

Then('the second browser sees only the allowed tab from the first browser', async function () {
  const [remote] = (await sync(this.second)).remoteDevices;
  const urls = remote.snapshot.windows.flatMap((w) => w.tabs.map((t) => t.url));
  assert.deepEqual(urls, [this.env.origin + '/alpha']);
});

Then("each browser can find the other browser's tab in the popup", async function () {
  for (const [page, name] of [[this.first, 'beta'], [this.second, 'alpha']]) {
    await sync(page);
    const view = await popup(page);
    await view.type('#filter', 'Tab ' + name);
    await view.waitForSelector('.remote + details[open] .tab-title');
    assert.equal(await view.$eval('.remote + details .tab-title', (el) => el.textContent), 'Tab ' + name);
  }
});

async function copies(page) {
  return page.evaluate(async () => (await chrome.bookmarks.search({ url: 'https://example.org/alpha' })).length);
}

Then('the remote bookmark is visible but has no local copy', async function () {
  this.view = await popup(this.second);
  await this.view.type('#filter', 'alpha');
  await this.view.waitForSelector('.bookmark .bm-copy');
  assert.equal(await copies(this.second), 0);
});

When('I copy the bookmark twice', async function () {
  for (const expected of [0, 1]) {
    assert.equal(await copies(this.second), expected);
    await this.view.$eval('.bookmark .bm-copy', (button) => button.click());
    await this.view.waitForFunction(() => document.querySelector('.bookmark .bm-copy')?.disabled);
    await this.view.waitForFunction(() => document.querySelector('.bookmark .bm-copy')?.textContent.match(/added|already here/));
    if (!expected) {
      await this.view.$eval('#filter', (input) => input.dispatchEvent(new Event('input')));
    }
  }
});

Then('there is exactly one local copy', async function () {
  assert.equal(await copies(this.second), 1);
});

When('I disconnect my second browser', async function () {
  this.second.once('dialog', (dialog) => dialog.accept());
  await this.second.click('#disconnect');
  await this.second.waitForSelector('#sync-setup', { visible: true });
});

Then('only the first device remains in the Gist', async function () {
  assert.deepEqual(Object.keys(this.env.gist.files).sort(), [this.file, 'tandem.json']);
  assert.deepEqual((await sync(this.first)).remoteDevices, []);
});

When('I export my settings and change my device name', async function () {
  this.backup = await this.first.evaluate(async () => {
    // Capture the downloadable Blob without creating files in the user's Downloads folder.
    const download = new Promise((resolve) => {
      HTMLAnchorElement.prototype.click = function () { resolve(fetch(this.href).then((r) => r.text())); };
    });
    document.querySelector('#export').click();
    return download;
  });
  await this.first.type('#device-name', 'Temporary');
  await this.first.click('#settings button[type=submit]');
  await this.first.waitForSelector('#settings .done');
});

Then('importing the export restores the name without exposing credentials', async function () {
  assert(!this.backup.includes(token) && !this.backup.includes(pass));
  assert.equal(JSON.parse(this.backup).sync, undefined);
  await this.first.evaluate((text) => {
    const transfer = new DataTransfer();
    transfer.items.add(new File([text], 'backup.json', { type: 'application/json' }));
    const input = document.querySelector('#import-file');
    input.files = transfer.files;
    input.dispatchEvent(new Event('change'));
  }, this.backup);
  await this.first.waitForFunction(() => document.querySelector('#backup-status').textContent.includes('imported'));
  assert.equal(await this.first.$eval('#device-name', (el) => el.value), JSON.parse(this.backup).settings.deviceName);
});

Given('a Firefox inventory lists Dark Reader', async function () {
  // Seed the cached inventories only. No external extension or store request is needed.
  this.view = await popup(this.first);
  await this.view.evaluate(async () => {
    const { snapshot } = await chrome.storage.local.get('snapshot');
    const remote = { ...snapshot, browser: 'firefox', deviceId: 'away', extensions: [
      { id: 'addon@darkreader.org', name: 'Dark Reader', version: '1', enabled: true },
    ] };
    await chrome.storage.local.set({ snapshot: { ...snapshot, extensions: [] },
      remoteDevices: [{ ok: true, deviceId: 'away', snapshot: remote }] });
  });
});

Then('the popup offers its Chrome Web Store listing', async function () {
  await this.view.waitForSelector('.get');
  const title = await this.view.$eval('.get', (el) => el.title);
  assert(title.includes('https://chromewebstore.google.com/detail/eimadpbcbfnmbkopoojfekhnkhdbieeh'));
});

When('Chrome reports the corresponding extension installed', async function () {
  await this.view.evaluate(async () => {
    const { snapshot } = await chrome.storage.local.get('snapshot');
    snapshot.extensions = [{ id: 'eimadpbcbfnmbkopoojfekhnkhdbieeh', name: 'Localized', version: '1', enabled: true }];
    await chrome.storage.local.set({ snapshot });
  });
});

Then('the popup no longer offers the installation', async function () {
  await this.view.waitForSelector('.extensions-ok');
  assert.equal(await this.view.$('.get'), null);
});

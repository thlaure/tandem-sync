import assert from 'node:assert/strict';
import { profiles, token, pass } from './test-profiles.mjs';

async function verify(page, origin, other) {
  const { deviceId, remoteDevices, syncStatus } = await page.evaluate(async () => {
    const api = globalThis.browser ?? chrome;
    const result = await api.runtime.sendMessage({ type: 'tandem/sync-now' });
    if (!result.ok) throw new Error(result.error);
    return api.storage.local.get(['deviceId', 'remoteDevices', 'syncStatus']);
  });
  assert.equal(syncStatus.lastError, undefined);
  assert.equal(remoteDevices.length, 1);
  const remote = remoteDevices[0];
  assert(remote.ok && remote.deviceId !== deviceId);
  assert(remote.snapshot.windows.some((w) => w.tabs.some((t) => t.url === `${origin}/${other}`)));
  assert(JSON.stringify(remote.snapshot.bookmarks.roots).includes(`https://example.org/${other}`));
  await page.evaluate(() => { location.href = (globalThis.browser ?? chrome).runtime.getURL('popup/popup.html'); });
  // BiDi's waitForFunction can stay attached to the previous document after navigation.
  const end = Date.now() + 15000;
  while (Date.now() < end) {
    const title = await page.evaluate(() => document.querySelector('.remote + details .tab-title')?.textContent).catch(() => undefined);
    if (title) {
      assert.equal(title, 'Tab ' + other);
      return;
    }
    await new Promise((resolve) => setTimeout(resolve, 100));
  }
  throw new Error('Remote tab missing from popup');
}

const { connect, close, gist, origin } = await profiles({ firefox: true });
try {
  const a = await connect('alpha');
  const b = await connect('beta', 'firefox');
  await verify(a, origin, 'beta');
  await verify(b, origin, 'alpha');
  assert.equal(gist.public, false);
  assert(gist.files['tandem.json']);
  const devices = Object.keys(gist.files).filter((key) => key.startsWith('device-'));
  assert.equal(devices.length, 2);
  for (const key of devices) assert(JSON.parse(gist.files[key].content).ct);
  for (const value of [pass, token, origin, 'https://example.org/']) assert(!JSON.stringify(gist).includes(value));
  console.log('Two profiles exchanged encrypted tabs and bookmarks through the local Gist fixture.');
} finally {
  await close();
}

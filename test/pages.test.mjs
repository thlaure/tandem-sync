import { readFileSync } from 'node:fs';
import { JSDOM } from 'jsdom';
import { afterEach, expect, it, vi } from 'vitest';
import { profile, snapshot } from './profile.mjs';

const $ = (selector) => document.querySelector(selector);
const tick = () => vi.advanceTimersByTimeAsync(0);
const change = (selector, value, type = 'change') => {
  const input = $(selector);
  input.value = value;
  input.dispatchEvent(new window.Event(type));
};

let dom;
async function page(name, data = {}) {
  const api = profile(data);
  dom = new JSDOM(readFileSync(`src/${name}/${name}.html`, 'utf8'), { url: 'https://test.invalid/' });
  for (const key of ['window', 'document', 'localStorage']) vi.stubGlobal(key, dom.window[key]);
  localStorage.setItem('tandem-theme', 'dark');
  vi.spyOn(window, 'close').mockImplementation(() => {});
  vi.stubGlobal('confirm', vi.fn(() => true));
  vi.stubGlobal('fetch', vi.fn());
  vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] });
  if (name === 'popup') await import('../src/popup/popup');
  else await import('../src/options/options');
  await tick();
  return api;
}

afterEach(() => {
  vi.useRealTimers();
  vi.restoreAllMocks();
  dom?.window.close();
  vi.unstubAllGlobals();
});

it('saves settings, updates theme, handles rejected grants and resets links', async () => {
  const data = { extensionPrefs: { ignored: ['something'], links: {} } };
  const api = await page('options', data);
  expect($('#ext-prefs').hidden).toBe(false);
  $('#reset-ext-prefs').click();
  change('#theme', 'light');
  await tick();
  expect(document.documentElement.dataset.theme).toBe('light');
  expect($('#ext-prefs').hidden).toBe(true);
  $('#include-bookmarks').click();
  await tick();
  expect(api.permissions.remove).toHaveBeenCalledWith({ permissions: ['bookmarks'] });
  api.permissions.request.mockResolvedValueOnce(false);
  $('#include-bookmarks').click();
  await tick();
  expect($('#include-bookmarks').checked).toBe(false);
  $('#include-bookmarks').click();
  await tick();
  expect($('#include-bookmarks').checked).toBe(true);
  $('#device-name').value = ' Desk ';
  $('#exclusions').value = 'private.test\n';
  $('#settings').requestSubmit();
  await tick();
  expect(data.settings).toEqual({ exclusions: ['private.test'], deviceName: 'Desk', theme: 'light' });
  expect($('#settings .done')).toBeTruthy();
  await vi.advanceTimersByTimeAsync(3100);
  expect($('#status').textContent).toBe('');
  api.storage.local.set.mockRejectedValueOnce(new Error('quota'));
  $('#settings').requestSubmit();
  await tick();
  expect($('#status').textContent).toContain('quota');
  expect($('#settings button[type=submit]').disabled).toBe(false);
});

it('exports settings without secrets and imports preferences without connecting', async () => {
  const data = { snapshot, sync: { token: 'never-export', gistId: 'test' } };
  const api = await page('options', data);
  const create = vi.spyOn(URL, 'createObjectURL').mockReturnValue('blob:mock');
  const revoke = vi.spyOn(URL, 'revokeObjectURL').mockImplementation(() => {});
  vi.spyOn(window.HTMLAnchorElement.prototype, 'click').mockImplementation(() => {});
  $('#export').click();
  await tick();
  const text = await create.mock.calls[0][0].text();
  expect(text).not.toContain('never-export');
  await vi.advanceTimersByTimeAsync(10000);
  expect(revoke).toHaveBeenCalledWith('blob:mock');
  $('#import').click();
  const file = $('#import-file');
  const upload = async (value) => {
    Object.defineProperty(file, 'files', { configurable: true, value: [{ text: async () => value }] });
    file.dispatchEvent(new window.Event('change'));
    await tick();
  };
  await upload('bad json');
  const error = $('#backup-status').textContent;
  expect(error).toBeTruthy();
  const backup = JSON.parse(text);
  backup.settings.theme = 'light';
  await upload(JSON.stringify(backup));
  expect($('#backup-status').textContent).not.toBe(error);
  expect(data.settings.theme).toBe('light');
  expect(data.extensionPrefs).toEqual(backup.extensionPrefs);
  expect(api.runtime.sendMessage).toHaveBeenCalledWith({ type: 'tandem/sync-now' });
});

function submit(pass, repeat = pass) {
  $('#token').value = 'fake';
  $('#passphrase').value = pass;
  $('#passphrase2').value = repeat;
  $('#sync-setup').dispatchEvent(new window.Event('submit', { cancelable: true }));
}

it('validates setup before writing credentials or requesting access', async () => {
  const data = {};
  const api = await page('options', data);
  submit('short');
  const short = $('#setup-error').textContent;
  expect(short).toBeTruthy();
  submit('long-enough', 'different');
  expect($('#setup-error').textContent).not.toBe(short);
  expect(api.permissions.request).not.toHaveBeenCalled();
  api.permissions.request.mockResolvedValueOnce(false);
  submit('long-enough');
  await tick();
  expect(fetch).not.toHaveBeenCalled();
  fetch.mockResolvedValueOnce(new Response(null, { status: 401 }));
  submit('long-enough');
  await tick();
  expect($('#setup-error').textContent).toContain('GitHub');
  expect(data.sync).toBeUndefined();
});

it.each([true, false])('connects through the form, existing Gist = %s', async (existing) => {
  const data = { deviceId: 'abc' };
  const api = await page('options', data);
  vi.useRealTimers();
  const { createMeta } = await import('../src/lib/sync');
  const { meta } = await createMeta('test-secret', 10);
  const gist = { id: 'one', description: 'tandem:v1', files: { 'tandem.json': { content: JSON.stringify(meta) } } };
  fetch.mockResolvedValueOnce(Response.json(existing ? [gist] : [])).mockResolvedValueOnce(Response.json(gist));
  submit('test-secret');
  await vi.waitFor(() => expect(data.sync?.gistId).toBe('one'));
  expect($('#passphrase').value).toBe('');
  expect($('#gist-link').href).toBe('https://gist.github.com/one');
  await api.storage.local.set({ syncStatus: { lastPullAt: 1, lastPushAt: 2, lastError: { at: 3, retryable: true, message: 'outage' } } });
  await vi.waitFor(() => expect($('#sync-error').textContent).toContain('outage'));
  $('#sync-now').click();
  expect(api.runtime.sendMessage).toHaveBeenCalled();
  vi.spyOn(console, 'warn').mockImplementation(() => {});
  fetch.mockRejectedValueOnce(new Error('offline'));
  $('#disconnect').click();
  await vi.waitFor(() => expect(data.sync).toBeUndefined());
  expect($('#sync-setup').hidden).toBe(false);
});

function devices() {
  const link = { title: 'Guide', url: 'https://guide.test' };
  const remote = {
    ...snapshot, browser: 'firefox', deviceId: 'away', deviceName: 'Laptop',
    windows: [{ tabs: [{ title: 'Remote', url: 'https://remote.test', pinned: false }] }],
    extensions: [{ id: 'addon@darkreader.org', name: 'Dark Reader', enabled: false }],
    bookmarks: { count: 1, truncated: true, roots: [{ kind: 'toolbar', children: [{ title: 'Docs', children: [link] }] }] },
  };
  return {
    sync: {}, syncStatus: { lastPullAt: Date.now() },
    snapshot: { ...snapshot, extensions: [{ id: 'local', name: 'Local Tool', enabled: true }], bookmarks: { count: 0 } },
    remoteDevices: [{ ok: true, deviceId: 'away', snapshot: remote }, { ok: false, deviceId: 'broken', error: 'bad data' }],
  };
}

it('shows cached errors, offers setup and recovers after a missing worker response', async () => {
  const api = await page('popup');
  $('.sync-banner a').click();
  $('#open-options').click();
  expect(api.runtime.openOptionsPage).toHaveBeenCalledTimes(2);
  api.runtime.sendMessage.mockRejectedValueOnce(new Error('asleep'));
  $('.empty button').click();
  await tick();
  expect($('.error-box')).toBeTruthy();
  $('#refresh').click();
  await tick();
  expect($('.error-box')).toBeNull();
  await api.storage.local.set({ snapshot, sync: {}, syncStatus: { lastError: { message: 'offline' } } });
  await tick();
  expect($('.sync-banner.err').textContent).toContain('offline');
  expect($('.status-err')).toBeTruthy();
  expect($('.extensions-off a')).toBeTruthy();
});

it('opens remote tabs, focuses local tabs, and requires confirmation for removal', async () => {
  const api = await page('popup', devices());
  expect($('.device-error').textContent).toBe('bad data');
  const [remote, local] = document.querySelectorAll('li.tab');
  remote.dispatchEvent(new window.MouseEvent('auxclick', { button: 1 }));
  expect(api.tabs.create).toHaveBeenCalledWith({ url: 'https://remote.test', active: false });
  remote.dispatchEvent(new window.KeyboardEvent('keydown', { key: 'Enter' }));
  local.click();
  await tick();
  expect(api.tabs.query).toHaveBeenCalled();
  $('.remote + details summary button').click();
  expect(api.runtime.sendMessage).toHaveBeenCalledWith(expect.objectContaining({ type: 'tandem/open-window' }));
  const remove = $('.stale .danger');
  remove.click();
  await vi.advanceTimersByTimeAsync(3100);
  remove.click();
  expect(remove.disabled).toBe(false);
  remove.click();
  expect(api.runtime.sendMessage).toHaveBeenCalledWith({ type: 'tandem/remove-device', deviceId: 'away' });
});

it('opens the destination store, ignores, restores and manually matches an extension', async () => {
  const data = devices();
  const api = await page('popup', data);
  $('.get').click();
  expect(api.tabs.create).toHaveBeenCalledWith({ active: true, url: 'https://chromewebstore.google.com/detail/eimadpbcbfnmbkopoojfekhnkhdbieeh' });
  $('.ext-missing button').click();
  await tick();
  expect(data.extensionPrefs.ignored).toHaveLength(1);
  expect($('.extensions-ok')).toBeTruthy();
  $('.ext-missing button').click();
  await tick();
  expect(data.extensionPrefs.ignored).toEqual([]);
  change('.ext-missing select', 'local');
  await tick();
  expect(data.extensionPrefs.links['firefox:addon@darkreader.org']).toBe('local');
  expect($('.ext-missing')).toBeNull();
});

it('expands folders on demand and searches and copies bookmarks without opening tabs', async () => {
  const api = await page('popup', devices());
  const details = [...document.querySelectorAll('details')].find((d) => /Bookmarks/.test(d.firstChild.textContent));
  details.open = true;
  details.dispatchEvent(new window.Event('toggle'));
  $('.folder .bm-copy').click();
  await tick();
  expect(api.bookmarks.create).toHaveBeenCalledTimes(2);
  change('#filter', 'guide', 'input');
  expect($('.bookmark .host').textContent).toContain('Docs');
  api.bookmarks.search.mockRejectedValueOnce(new Error('denied'));
  $('.bookmark .bm-copy').click();
  await tick();
  expect($('.bookmark .bm-copy').title).toContain('denied');
  $('.bookmark .bm-copy').click();
  await tick();
  expect(api.tabs.create).not.toHaveBeenCalled();
  expect($('.bookmark .bm-copy').disabled).toBe(true);
  change('#filter', 'absent', 'input');
  expect($('.bookmark')).toBeNull();
});

it('stays usable when sync requests fail and restores the sync button label', async () => {
  const api = await page('options', { sync: { gistId: 'test' } });
  api.runtime.sendMessage.mockRejectedValueOnce(new Error('worker restart'));
  $('#sync-now').click();
  await tick();
  expect($('#sync-status').textContent).toBe('');
  confirm.mockReturnValueOnce(false);
  $('#disconnect').click();
  expect(api.storage.local.remove).not.toHaveBeenCalled();
  api.runtime.sendMessage.mockRejectedValueOnce(new Error('offline'));
  $('#settings').requestSubmit();
  await tick();
  expect($('#settings .done')).toBeTruthy();
});

it('labels every root and explains when comparison is disabled', async () => {
  const data = devices();
  delete data.snapshot.extensions;
  data.remoteDevices[0].snapshot.bookmarks.roots = ['menu', 'mobile', 'other'].map((kind) => ({
    kind, children: [{ title: 'Link', url: 'https://link.test' }],
  }));
  const api = await page('popup', data);
  expect($('.extensions-off a')).toBeTruthy();
  const details = [...document.querySelectorAll('details')].find((d) => /Bookmarks/.test(d.firstChild.textContent));
  details.open = true;
  details.dispatchEvent(new window.Event('toggle'));
  expect(document.querySelectorAll('.bookmark-roots summary')).toHaveLength(3);
  const root = $('.bookmark-roots details');
  root.open = true;
  root.dispatchEvent(new window.Event('toggle'));
  expect($('.bookmark').textContent).toContain('Link');
  api.runtime.sendMessage.mockReturnValueOnce(new Promise(() => {}));
  $('#refresh').click();
  await vi.advanceTimersByTimeAsync(30001);
  expect($('.error-box')).toBeTruthy();
});

it('stops setup on missing metadata and handles a cancelled or partial import', async () => {
  const state = {};
  const api = await page('options', state);
  fetch.mockResolvedValueOnce(Response.json([{ id: 'a', description: 'tandem:v1' }]))
    .mockResolvedValueOnce(Response.json({ files: {} }));
  submit('test-secret');
  await tick();
  expect($('#setup-error').textContent).toContain('tandem.json');
  expect(state.sync).toBeUndefined();
  const file = $('#import-file');
  file.dispatchEvent(new window.Event('change'));
  expect($('#backup-status').textContent).toBe('');
  const text = JSON.stringify({ format: 'tandem-sync-export', v: 1, settings: { deviceName: 'Imported' } });
  Object.defineProperty(file, 'files', { value: [{ text: async () => text }] });
  api.runtime.sendMessage.mockRejectedValueOnce(new Error('worker stopped'));
  file.dispatchEvent(new window.Event('change'));
  await tick();
  expect(state.settings.deviceName).toBe('Imported');
  expect($('#backup-status').textContent).toContain('imported');
});

it('shows partial and older snapshots and allows searching unknown extensions', async () => {
  const data = devices();
  delete data.syncStatus;
  data.snapshot.extensions = [];
  data.snapshot.windows = [];
  data.remoteDevices[0].snapshot.extensions[0].id = 'unknown';
  data.remoteDevices.push({ deviceId: 'old', ok: true, snapshot: { ...snapshot, deviceId: 'old' } });
  const api = await page('popup', data);
  expect($('.status-off')).toBeTruthy();
  expect($('.ext-missing select')).toBeNull();
  $('.get').click();
  expect(api.tabs.create).toHaveBeenCalledWith({ url: 'https://chromewebstore.google.com/search/Dark%20Reader', active: true });
  api.permissions.contains.mockResolvedValue(false);
  await api.storage.local.set({ syncStatus: { lastPushAt: Date.now() } });
  await tick();
  expect($('.status-ok')).toBeTruthy();
  change('#filter', 'guide', 'input');
  expect($('.bookmark')).toBeTruthy();
  expect($('.bm-copy')).toBeNull();
  const tab = $('.bookmark');
  tab.dispatchEvent(new window.KeyboardEvent('keydown', { key: 'Escape' }));
  tab.dispatchEvent(new window.MouseEvent('auxclick', { button: 2 }));
  expect(api.tabs.create).toHaveBeenCalledOnce();
});

it('handles a failed refresh and an already-saved bookmark without duplicating it', async () => {
  const api = await page('popup', devices());
  const error = vi.spyOn(console, 'error').mockImplementation(() => {});
  api.runtime.sendMessage.mockResolvedValueOnce({ ok: false, error: 'closed' });
  $('#refresh').click();
  $('#refresh').dispatchEvent(new window.Event('click'));
  await tick();
  expect(error).toHaveBeenCalledWith('[tandem] refresh failed', 'closed');
  change('.ext-missing select', '');
  expect(api.storage.local.set).not.toHaveBeenCalled();
  api.bookmarks.search.mockResolvedValueOnce([{}]);
  change('#filter', 'guide', 'input');
  $('.bm-copy').click();
  await tick();
  expect($('.bm-copy').textContent).toContain('already here');
  expect(api.bookmarks.create).not.toHaveBeenCalled();
});

it('offers support links without embedding third-party content or sending a referrer', async () => {
  await page('options');
  const footer = $('.support');
  expect(footer.textContent).toContain('Support development');
  const links = [...footer.querySelectorAll('a')];
  expect(links.map((link) => link.href)).toEqual(['https://github.com/sponsors/thlaure', 'https://ko-fi.com/thomaslaure']);
  for (const link of links) {
    expect(link.target).toBe('_blank');
    expect(link.relList.contains('noreferrer')).toBe(true);
    expect(link.relList.contains('noopener')).toBe(true);
  }
  expect(footer.querySelector('[src]')).toBeNull();
  expect(fetch).not.toHaveBeenCalled();
});

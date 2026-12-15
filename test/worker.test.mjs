import { afterEach, expect, it, vi } from 'vitest';
import { profile, snapshot } from './profile.mjs';

afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

it('collects with a stable identity, skips unchanged writes and respects permission removal', async () => {
  const state = {};
  const api = profile(state);
  const { collectAndStore } = await import('../src/background/collect');
  const first = await collectAndStore();
  expect(first.snapshot.deviceId).toBe(state.deviceId);
  expect(first.snapshot.bookmarks.count).toBe(0);
  expect((await collectAndStore()).changed).toBe(false);
  api.permissions.contains.mockResolvedValue(false);
  state.settings = { deviceName: ' Office ' };
  const next = await collectAndStore();
  expect(next.snapshot.deviceName).toBe('Office');
  expect(next.snapshot.extensions).toBeUndefined();
  expect(next.snapshot.bookmarks).toBeUndefined();
});

it('opens safe tabs, focuses existing ones and handles both lazy loading APIs', async () => {
  const api = profile();
  const { openWindow, openTab, focusTab } = await import('../src/background/open');
  const tabs = [...snapshot.windows[0].tabs, { url: 'https://two.test', pinned: false }];
  await openWindow([{ url: 'file:///local' }]);
  await openTab('about:config', true);
  expect(api.windows.create).not.toHaveBeenCalled();
  expect(api.tabs.create).not.toHaveBeenCalled();
  api.tabs.discard.mockRejectedValueOnce(new Error('busy'));
  await openWindow(tabs);
  expect(api.tabs.update).toHaveBeenCalledWith(3, { pinned: true });
  expect(api.tabs.discard).toHaveBeenCalledWith(8);
  api.runtime.getURL.mockReturnValue('moz-extension://test/');
  await openWindow(tabs);
  expect(api.tabs.create).toHaveBeenLastCalledWith({ active: false, discarded: true, url: tabs[1].url, windowId: 2 });
  await focusTab(tabs[0].url);
  expect(api.tabs.create).toHaveBeenLastCalledWith({ active: true, url: tabs[0].url });
  api.tabs.query.mockResolvedValue([{ id: 9, windowId: 7, url: tabs[0].url }]);
  await focusTab(tabs[0].url);
  expect(api.windows.update).toHaveBeenCalledWith(7, { focused: true });
});

it('copies nested folders in order and prevents duplicate single links', async () => {
  const api = profile();
  const { copyBookmark } = await import('../src/background/bookmarks');
  const link = { url: 'https://test.org', title: 'Test' };
  expect(await copyBookmark(link)).toBe('added');
  api.bookmarks.search.mockResolvedValue([link]);
  expect(await copyBookmark(link)).toBe('exists');
  expect(api.bookmarks.create).toHaveBeenCalledOnce();
  await copyBookmark({ title: 'Top', children: [{ title: 'Sub', children: [link] }] });
  expect(api.bookmarks.create.mock.calls.map(([item]) => item.title)).toEqual(['Test', 'Top', 'Sub', 'Test']);
  api.bookmarks.getTree.mockResolvedValue([]);
  await expect(copyBookmark(link)).rejects.toThrow('Other bookmarks');
});

it('records outages, retries, skips unchanged uploads and only removes other profiles', async () => {
  const state = { deviceId: 'home' };
  const api = profile(state);
  const fetch = vi.fn();
  vi.stubGlobal('fetch', fetch);
  vi.spyOn(console, 'warn').mockImplementation(() => {});
  const { runSync, removeDevice, clearBadge, remoteFor } = await import('../src/background/sync');
  await runSync(snapshot, 'hash');
  await removeDevice('away');
  expect(fetch).not.toHaveBeenCalled();
  state.sync = { gistId: 'abc', token: 'test', key: btoa('x'.repeat(32)) };
  expect(remoteFor(state.sync).url).toBe('https://gist.github.com/abc');
  fetch.mockRejectedValueOnce(new Error('offline'));
  await runSync(snapshot, 'hash');
  expect(state.syncStatus.retryAttempt).toBe(1);
  expect(api.alarms.create).toHaveBeenCalledWith('tandem/sync-retry', { delayInMinutes: 1 });
  expect(api.action.setBadgeText).toHaveBeenCalledWith({ text: '!' });
  fetch.mockResolvedValueOnce(Response.json({})).mockResolvedValueOnce(Response.json({ files: {} }));
  await runSync(snapshot, 'hash');
  expect(state.syncStatus.lastError.retryable).toBe(false);
  fetch.mockResolvedValueOnce(Response.json({ files: { 'tandem.json': { content: '{}' } } }, { headers: { etag: 'r1' } }));
  await runSync(snapshot, 'hash');
  expect(state.remoteVersion).toBe('r1');
  expect(state.syncStatus.lastError).toBeUndefined();
  fetch.mockResolvedValueOnce(new Response(null, { status: 304 }));
  await runSync(snapshot, 'hash');
  expect(fetch.mock.calls.at(-1)[1].headers['If-None-Match']).toBe('r1');
  expect(fetch.mock.calls.filter(([, init]) => init.method === 'PATCH')).toHaveLength(2);
  await expect(removeDevice('home')).rejects.toThrow();
  state.remoteDevices = [{ deviceId: 'away' }, { deviceId: 'third' }];
  fetch.mockResolvedValueOnce(Response.json({}));
  await removeDevice('away');
  expect(state.remoteDevices).toEqual([{ deviceId: 'third' }]);
  expect(JSON.parse(fetch.mock.calls.at(-1)[1].body).files).toEqual({ 'device-away.json': null });
  await clearBadge();
  expect(api.action.setTitle).toHaveBeenLastCalledWith({ title: 'Tandem Sync' });
});

it('resumes dirty work, handles alarms and routes messages only from this extension', async () => {
  const api = profile({ deviceId: 'saved' });
  vi.useFakeTimers();
  api.storage.session.get.mockResolvedValue({ dirty: true });
  vi.spyOn(console, 'error').mockImplementation(() => {});
  await import('../src/background/background');
  const send = async (type, props = {}) => new Promise((resolve) => {
    api.runtime.onMessage.emit({ type, ...props }, { id: 'test' }, resolve);
  });
  api.runtime.onInstalled.emit({ reason: 'install' });
  api.runtime.onStartup.emit();
  api.alarms.onAlarm.emit({ name: 'tandem/periodic-snapshot' });
  expect(await send('tandem/sync-now')).toMatchObject({ ok: true });
  expect(api.runtime.openOptionsPage).toHaveBeenCalledOnce();
  expect(api.windows.getAll).toHaveBeenCalledOnce();
  api.tabs.onUpdated.emit(1, { title: 'new' });
  api.storage.onChanged.emit({ settings: {} }, 'local');
  api.windows.getAll.mockRejectedValueOnce(new Error('closed'));
  await vi.advanceTimersByTimeAsync(10001);
  expect(console.error).toHaveBeenCalled();
  expect(await send('tandem/open-window', { tabs: [] })).toEqual({ ok: true, result: undefined });
  expect(await send('tandem/remove-device', { deviceId: 'other' })).toMatchObject({ ok: true });
  expect(api.runtime.onMessage.emit({ type: 'unknown' }, { id: 'test' })).toEqual([undefined]);
  api.windows.getAll.mockRejectedValueOnce(new Error('offline'));
  expect(await send('tandem/sync-now')).toEqual({ ok: false, error: 'offline' });
  api.storage.onChanged.emit({ sync: { newValue: {} } }, 'local');
  expect(await send('tandem/sync-now')).toMatchObject({ ok: true });
});

it('ignores status noise and unrelated alarms, but wakes for retries and pinned tabs', async () => {
  const api = profile({ deviceId: 'desk' });
  api.alarms.get.mockResolvedValue({ name: 'tandem/periodic-snapshot' });
  await import('../src/background/background');
  api.tabs.onUpdated.emit(1, { status: 'complete' });
  api.alarms.onAlarm.emit({ name: 'other' });
  expect(api.windows.getAll).not.toHaveBeenCalled();
  expect(api.storage.session.set).not.toHaveBeenCalled();
  api.tabs.onUpdated.emit(1, { pinned: true });
  expect(api.storage.session.set).toHaveBeenCalledWith({ dirty: true });
  api.alarms.onAlarm.emit({ name: 'tandem/sync-retry' });
  api.runtime.onInstalled.emit({ reason: 'update' });
  const reply = await new Promise((resolve) => {
    api.runtime.onMessage.emit({ type: 'tandem/sync-now' }, { id: 'test' }, resolve);
  });
  expect(reply.ok).toBe(true);
  expect(api.alarms.create).not.toHaveBeenCalled();
  expect(api.runtime.openOptionsPage).not.toHaveBeenCalled();
  expect(api.windows.getAll).toHaveBeenCalledOnce();
});

it('stops restoring when the browser returns no window or no tab id', async () => {
  const api = profile();
  const { openWindow } = await import('../src/background/open');
  const tabs = [...snapshot.windows[0].tabs, { url: 'https://other.test', pinned: false }];
  api.windows.create.mockResolvedValueOnce(undefined);
  await openWindow(tabs);
  expect(api.tabs.create).not.toHaveBeenCalled();
  api.tabs.create.mockResolvedValueOnce({});
  await openWindow(tabs);
  expect(api.tabs.discard).not.toHaveBeenCalled();
});

it('reports storage errors without scheduling network retries', async () => {
  const state = { sync: { key: btoa('x'.repeat(32)), gistId: 'test', token: 'fake' } };
  const api = profile(state);
  vi.stubGlobal('fetch', vi.fn().mockResolvedValue(Response.json({})));
  vi.spyOn(console, 'warn').mockImplementation(() => {});
  const { runSync, removeDevice } = await import('../src/background/sync');
  api.storage.local.get.mockResolvedValueOnce(state).mockRejectedValueOnce('quota');
  await runSync(snapshot, 'hash');
  expect(state.syncStatus.lastError).toMatchObject({ message: 'quota', retryable: false });
  expect(api.alarms.create).not.toHaveBeenCalled();
  await removeDevice('gone');
  expect(state.remoteDevices).toEqual([]);
});

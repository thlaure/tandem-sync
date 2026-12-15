/**
 * The background script registers every listener at top level. If any of that throws, the
 * whole service worker dies silently (no snapshot, no sync, popup gets no answer), so load it
 * against fake APIs shaped like each real browser and check it starts.
 */
import { afterEach, describe, expect, it, vi } from 'vitest';

type Listener = (...args: unknown[]) => unknown;

function event() {
  const listeners: Listener[] = [];
  return { listeners, addListener: vi.fn((fn: Listener) => listeners.push(fn)) };
}

/** Minimal promise-based WebExtension API covering what background.ts touches at startup. */
function fakeApi(management: unknown, bookmarks?: unknown) {
  const store: Record<string, unknown> = {};
  const area = () => ({
    get: vi.fn(async () => ({ ...store })),
    set: vi.fn(async (items: Record<string, unknown>) => void Object.assign(store, items)),
  });
  return {
    i18n: { getMessage: () => '', getUILanguage: () => 'en' },
    runtime: {
      id: 'tandem-test',
      getURL: (path: string) => `chrome-extension://tandem-test/${path}`,
      onInstalled: event(),
      onStartup: event(),
      onMessage: event(),
      openOptionsPage: vi.fn(async () => undefined),
    },
    tabs: {
      onCreated: event(),
      onRemoved: event(),
      onMoved: event(),
      onAttached: event(),
      onDetached: event(),
      onUpdated: event(),
    },
    windows: { onCreated: event(), onRemoved: event() },
    permissions: { onAdded: event(), onRemoved: event(), contains: vi.fn(async () => false) },
    storage: { local: area(), session: area(), onChanged: event() },
    alarms: { onAlarm: event(), get: vi.fn(async () => undefined), create: vi.fn(async () => undefined) },
    management,
    bookmarks,
  };
}

const bookmarkEvents = (chromeOnly: boolean) => ({
  getTree: vi.fn(async () => []),
  onCreated: event(),
  onRemoved: event(),
  onChanged: event(),
  onMoved: event(),
  ...(chromeOnly ? { onChildrenReordered: event() } : {}),
});

const managementEvents = () => ({
  getSelf: vi.fn(),
  getAll: vi.fn(async () => []),
  onInstalled: event(),
  onUninstalled: event(),
  onEnabled: event(),
  onDisabled: event(),
});

async function startBackground(api: ReturnType<typeof fakeApi>): Promise<void> {
  vi.resetModules();
  (globalThis as unknown as { browser?: unknown }).browser = api;
  await import('../src/background/background');
}

afterEach(() => {
  delete (globalThis as unknown as { browser?: unknown }).browser;
});

describe('background startup', () => {
  it('starts on Chrome without the management permission (object present, events missing)', async () => {
    const api = fakeApi({ getSelf: vi.fn(), uninstallSelf: vi.fn() });
    await expect(startBackground(api)).resolves.toBeUndefined();
    expect(api.runtime.onMessage.addListener).toHaveBeenCalledOnce();
    expect(api.runtime.onInstalled.addListener).toHaveBeenCalledOnce();
    expect(api.alarms.onAlarm.addListener).toHaveBeenCalledOnce();
  });

  it('starts on Firefox without the management permission (no object at all)', async () => {
    const api = fakeApi(undefined);
    await expect(startBackground(api)).resolves.toBeUndefined();
    expect(api.runtime.onMessage.addListener).toHaveBeenCalledOnce();
  });

  it('watches extension changes when the permission is already granted', async () => {
    const management = managementEvents();
    await startBackground(fakeApi(management));
    expect(management.onInstalled.addListener).toHaveBeenCalledOnce();
    expect(management.onDisabled.addListener).toHaveBeenCalledOnce();
  });

  it('starts watching extension changes once the permission is granted, only once', async () => {
    const api = fakeApi({ getSelf: vi.fn() });
    await startBackground(api);
    const management = managementEvents();
    api.management = management;
    for (const fn of api.permissions.onAdded.listeners) fn({ permissions: ['management'] });
    for (const fn of api.permissions.onAdded.listeners) fn({ permissions: ['management'] });
    expect(management.onInstalled.addListener).toHaveBeenCalledOnce();
  });

  it('ignores messages from other extensions', async () => {
    const api = fakeApi(undefined);
    await startBackground(api);
    const [listener] = api.runtime.onMessage.listeners;
    const sendResponse = vi.fn();
    expect(listener!({ type: 'tandem/sync-now' }, { id: 'someone-else' }, sendResponse)).toBeUndefined();
    expect(sendResponse).not.toHaveBeenCalled();
  });

  it('watches bookmark changes when the permission is granted (Chrome: incl. reorder)', async () => {
    const bookmarks = bookmarkEvents(true);
    await startBackground(fakeApi(undefined, bookmarks));
    expect(bookmarks.onCreated.addListener).toHaveBeenCalledOnce();
    expect(bookmarks.onMoved.addListener).toHaveBeenCalledOnce();
    expect(bookmarks.onChildrenReordered?.addListener).toHaveBeenCalledOnce();
  });

  it('watches bookmarks on Firefox, which has no onChildrenReordered', async () => {
    const bookmarks = bookmarkEvents(false);
    await expect(startBackground(fakeApi(undefined, bookmarks))).resolves.toBeUndefined();
    expect(bookmarks.onChanged.addListener).toHaveBeenCalledOnce();
  });

  it('starts watching bookmarks once the permission is granted later, only once', async () => {
    const api = fakeApi(undefined);
    await startBackground(api);
    const bookmarks = bookmarkEvents(true);
    api.bookmarks = bookmarks;
    for (const fn of api.permissions.onAdded.listeners) fn({ permissions: ['bookmarks'] });
    for (const fn of api.permissions.onAdded.listeners) fn({ permissions: ['bookmarks'] });
    expect(bookmarks.onCreated.addListener).toHaveBeenCalledOnce();
  });
});

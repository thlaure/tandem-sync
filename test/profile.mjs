import { vi } from 'vitest';

export function profile(state = {}) {
  vi.resetModules();
  const event = () => {
    const listeners = [];
    return {
      addListener: (fn) => listeners.push(fn),
      emit: (...args) => listeners.map((fn) => fn(...args)),
    };
  };
  const onChanged = event();
  function area(data, name) {
    return {
      get: vi.fn(async (keys) => Object.fromEntries([keys].flat().filter((k) => k in data).map((k) => [k, data[k]]))),
      set: vi.fn(async (values) => {
        Object.assign(data, values);
        onChanged.emit(Object.fromEntries(Object.entries(values).map(([k, newValue]) => [k, { newValue }])), name);
      }),
      remove: vi.fn(async (keys) => {
        for (const key of keys) delete data[key];
        onChanged.emit(Object.fromEntries(keys.map((k) => [k, {}])), name);
      }),
    };
  }
  const done = () => vi.fn().mockResolvedValue(undefined);
  const api = {
    i18n: chrome.i18n,
    storage: { local: area(state, 'local'), session: area({}, 'session'), onChanged },
    runtime: {
      id: 'test', getURL: vi.fn(() => 'chrome-extension://test/'), getPlatformInfo: async () => ({ os: 'mac' }),
      getManifest: () => ({ version: '1.2.0' }), sendMessage: vi.fn().mockResolvedValue({ ok: true }),
      openOptionsPage: done(), onInstalled: event(), onStartup: event(), onMessage: event(),
    },
    permissions: {
      contains: vi.fn().mockResolvedValue(true), request: vi.fn().mockResolvedValue(true),
      remove: vi.fn().mockResolvedValue(true), onAdded: event(), onRemoved: event(),
    },
    alarms: { create: done(), get: done(), clear: done(), onAlarm: event() },
    action: { setBadgeText: done(), setBadgeBackgroundColor: done(), setTitle: done() },
    management: { getAll: vi.fn().mockResolvedValue([]) },
    bookmarks: {
      getTree: vi.fn().mockResolvedValue([{ id: '0', children: [{ id: '2', children: [] }] }]),
      search: vi.fn().mockResolvedValue([]), create: vi.fn().mockResolvedValue({ id: 'folder' }),
    },
    tabs: {
      query: vi.fn().mockResolvedValue([]), update: done(), create: vi.fn().mockResolvedValue({ id: 8 }), discard: done(),
      onCreated: event(), onUpdated: event(), onRemoved: event(), onMoved: event(), onAttached: event(), onDetached: event(),
    },
    windows: {
      getAll: vi.fn().mockResolvedValue([]), create: vi.fn().mockResolvedValue({ id: 2, tabs: [{ id: 3 }] }),
      update: done(), onCreated: event(), onRemoved: event(),
    },
  };
  vi.stubGlobal('browser', api);
  return api;
}

export const snapshot = {
  schema: 1, deviceId: 'home', deviceName: 'Home', browser: 'chrome', updatedAt: 1,
  windows: [{ focused: true, tabs: [{ url: 'https://example.org/', pinned: true, title: 'Local page' }] }],
};

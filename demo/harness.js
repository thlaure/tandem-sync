// Demo harness: runs built extension pages (dist/chrome/) in a normal web page by faking the
// part of the `chrome.*` API they use, with sample data. Not shipped; demos/screenshots only.
const manifest = await fetch('../dist/chrome/manifest.json').then((r) => r.json());
// ?lang=fr shows the French UI.
const lang = new URLSearchParams(location.search).get('lang') ?? 'en';
const messages = await fetch(`../dist/chrome/_locales/${lang}/messages.json`).then((r) => r.json());

const now = Date.now();
const store = {
  settings: { deviceName: '', exclusions: ['*.bank.com'], theme: new URLSearchParams(location.search).get('theme') ?? 'system' },
  snapshot: {
    schema: 1,
    deviceId: 'demo-device',
    deviceName: 'Chrome on macOS',
    browser: 'chrome',
    updatedAt: now - 2 * 60_000,
    windows: [
      {
        focused: true,
        tabs: [
          { url: 'https://mail.google.com/mail/u/0/#inbox', title: 'Inbox (3) - Gmail', pinned: true },
          { url: 'https://github.com/thlaure/tandem-sync', title: 'thlaure/tandem-sync: Sync tabs and extensions', pinned: false },
          { url: 'https://developer.chrome.com/docs/extensions/reference/api/tabs', title: 'chrome.tabs | API | Chrome for Developers', pinned: false },
          { url: 'https://developer.mozilla.org/en-US/docs/Mozilla/Add-ons/WebExtensions', title: 'Browser extensions | MDN', pinned: false },
        ],
      },
      {
        focused: false,
        tabs: [
          { url: 'https://www.lemonde.fr/', title: 'Le Monde.fr - Actualités et Infos en France et dans le monde', pinned: false },
          { url: 'https://news.ycombinator.com/', title: 'Hacker News', pinned: false },
        ],
      },
    ],
    extensions: [
      { id: 'nngceckbapebfimnlniiiahkandclblb', name: 'Bitwarden Password Manager', version: '2026.11.0', enabled: true },
      { id: 'ddkjiahejlhfcafbddmgiahcphecmpfh', name: 'uBlock Origin Lite', version: '2026.1201.0', enabled: true },
      { id: 'fmkadmapgofadopljbjfkapdkoienihi', name: 'React Developer Tools', version: '6.1.5', enabled: false },
    ],
  },
};
// ?sync=off shows the setup form; ?sync=error shows a failing sync.
const syncMode = new URLSearchParams(location.search).get('sync');
if (syncMode !== 'off') {
  store.sync = { backend: 'gist', token: 'demo', gistId: 'demo-gist', key: '', connectedAt: now - 86_400_000 };
  store.syncStatus = { lastPushAt: now - 60_000, lastPullAt: now - 30_000, retryAttempt: 0 };
  if (syncMode === 'error') {
    store.syncStatus.lastError = { message: 'GitHub unreachable: Failed to fetch', at: now - 120_000, retryable: true };
  }
  store.remoteDevices = [
    {
      deviceId: 'b2', ok: true,
      snapshot: {
        schema: 1, deviceId: 'b2', deviceName: 'Home PC', browser: 'firefox', updatedAt: now - 3 * 3_600_000,
        windows: [
          { focused: true, tabs: [
            { url: 'https://www.youtube.com/watch?v=x', title: 'Lo-fi beats to code to', pinned: false },
            { url: 'https://www.marmiton.org/recettes/', title: 'Recette du gratin dauphinois', pinned: false },
            { url: 'https://addons.mozilla.org/firefox/', title: 'Add-ons for Firefox', pinned: true },
          ] },
        ],
        extensions: [
          { id: 'uBlock0@raymondhill.net', name: 'uBlock Origin', version: '1.62.0', enabled: true },
          { id: '{446900e4-71c2-419f-a6a7-df9c091e268b}', name: 'Bitwarden Password Manager', version: '2026.11.0', enabled: true },
          { id: 'addon@darkreader.org', name: 'Dark Reader', version: '4.9.99', enabled: true },
          { id: '@react-devtools', name: 'React Developer Tools', version: '6.1.5', enabled: true },
        ],
      },
    },
    {
      deviceId: 'old-laptop', ok: true,
      snapshot: {
        schema: 1, deviceId: 'old-laptop', deviceName: 'Old laptop', browser: 'chrome', updatedAt: now - 45 * 86_400_000,
        windows: [{ focused: true, tabs: [{ url: 'https://example.com/', title: 'Example Domain', pinned: false }] }],
        extensions: [
          { id: 'cjpalhdlnbpafiamejdnhcphjbkeiagm', name: 'uBlock Origin', version: '1.60.0', enabled: true },
          { id: 'eimadpbcbfnmbkopoojfekhnkhdbieeh', name: 'Dark Reader', version: '4.9.96', enabled: true },
          { id: 'gighmmpiobklfepjocnamgkkbiglidom', name: 'AdBlock — block ads across the web', version: '6.10.0', enabled: true },
        ],
      },
    },
    { deviceId: 'c3d4e5f6-0000', ok: false, error: 'Cannot decrypt (different passphrase?)' },
  ];
}
let managementGranted = true;
const changeListeners = [];
// Browser actions are recorded instead of performed (inspect window.__calls).
const calls = (globalThis.__calls = []);
const record = (name) => async (...args) => {
  calls.push([name, ...args]);
  return { id: calls.length, windowId: 1, tabs: [{ id: 99 }] };
};
const listenerApi = (list) => ({ addListener: (fn) => list.push(fn) });

globalThis.chrome = {
  runtime: {
    id: 'demo',
    getManifest: () => manifest,
    getURL: (path = '') => `chrome-extension://demo/${path}`,
    getPlatformInfo: async () => ({ os: 'mac' }),
    openOptionsPage: async () => {
      location.href = 'options.html';
    },
    sendMessage: async (message) => {
      if (message?.type !== 'tandem/sync-now') {
        calls.push(['sendMessage', message]);
        if (message?.type === 'tandem/remove-device') {
          store.remoteDevices = store.remoteDevices.filter((d) => d.deviceId !== message.deviceId);
          changeListeners.forEach((fn) => fn({ remoteDevices: {} }, 'local'));
        }
        return { ok: true };
      }
      store.snapshot = { ...store.snapshot, updatedAt: Date.now() };
      changeListeners.forEach((fn) => fn({ snapshot: {} }, 'local'));
      return { ok: true, changed: true };
    },
  },
  storage: {
    local: {
      get: async (keys) => Object.fromEntries([keys].flat().filter((k) => k in store).map((k) => [k, store[k]])),
      set: async (values) => {
        Object.assign(store, values);
        changeListeners.forEach((fn) => fn(Object.fromEntries(Object.keys(values).map((k) => [k, {}])), 'local'));
      },
    },
    onChanged: listenerApi(changeListeners),
  },
  action: { setBadgeText: async () => {} },
  i18n: { getMessage: (key) => messages[key]?.message ?? '', getUILanguage: () => lang },
  tabs: { create: record('tabs.create'), update: record('tabs.update'), query: async () => [] },
  windows: { update: record('windows.update') },
  permissions: {
    contains: async () => managementGranted,
    request: async () => (managementGranted = true),
    remove: async () => !(managementGranted = false),
  },
};

// A real popup closes itself; here that would cancel the fake openOptionsPage navigation.
window.close = () => {};

const page = document.documentElement.dataset.page;
await import(`../dist/chrome/${page}/${page}.js`);

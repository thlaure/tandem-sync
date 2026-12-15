// Demo harness: runs built extension pages (dist/) in a normal web page by faking the
// part of the `chrome.*` API they use, with sample data. Not shipped; demos/screenshots only.
const manifest = await fetch('../dist/manifest.json').then((r) => r.json());

const now = Date.now();
const store = {
  settings: { deviceName: '', exclusions: ['*.bank.com'] },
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
let managementGranted = true;
const changeListeners = [];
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
    sendMessage: async () => {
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
  permissions: {
    contains: async () => managementGranted,
    request: async () => (managementGranted = true),
    remove: async () => !(managementGranted = false),
  },
};

// A real popup closes itself; here that would cancel the fake openOptionsPage navigation.
window.close = () => {};

const page = document.documentElement.dataset.page;
await import(`../dist/${page}/${page}.js`);

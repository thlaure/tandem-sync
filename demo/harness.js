// Demo harness: runs built extension pages (dist/) in a normal web page by faking the
// small part of the `chrome.*` API they use. Not shipped; for UI demos/screenshots only.
const manifest = await fetch('../dist/manifest.json').then((r) => r.json());

globalThis.chrome = {
  runtime: {
    getManifest: () => manifest,
    getURL: (path = '') => `chrome-extension://demo/${path}`,
    openOptionsPage: async () => {
      location.href = 'options.html';
    },
  },
};

// A real popup closes itself; here that would cancel the fake openOptionsPage navigation.
window.close = () => {};

const page = document.documentElement.dataset.page;
await import(`../dist/${page}/${page}.js`);

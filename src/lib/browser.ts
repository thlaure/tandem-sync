/**
 * Cross-browser WebExtension API handle.
 *
 * Firefox exposes promise-based `browser.*`; Chrome MV3 exposes promise-based `chrome.*`
 * (Firefox also aliases `chrome`). We prefer `browser` when present and type everything
 * against `@types/chrome`, which covers the API surface we use on both.
 * No polyfill: keeps the bundle dependency-free.
 */
type Api = typeof chrome;

const g = globalThis as unknown as { browser?: Api; chrome?: Api };

export const api: Api = (g.browser ?? g.chrome) as Api;

export type BrowserFamily = 'chrome' | 'firefox' | 'other';

/** Detect the browser family from a URL scheme of our own pages (works in SW and pages). */
export function detectBrowser(extensionUrl: string = api.runtime.getURL('')): BrowserFamily {
  if (extensionUrl.startsWith('moz-extension://')) return 'firefox';
  if (extensionUrl.startsWith('chrome-extension://')) return 'chrome';
  return 'other';
}

/**
 * Permission needed to include the installed extensions in the snapshot: `management`, plus on
 * Firefox the optional `technicalAndInteraction` data-collection consent (Firefox 140+ built-in
 * data consent; the list leaves the browser, encrypted, to the user's gist). Chrome rejects the
 * unknown `data_collection` key, so it is only added on Firefox.
 */
export function extensionsPermission(browser: BrowserFamily = detectBrowser()): chrome.permissions.Permissions {
  const permission: chrome.permissions.Permissions & { data_collection?: string[] } = { permissions: ['management'] };
  if (browser === 'firefox') permission.data_collection = ['technicalAndInteraction'];
  return permission;
}

/**
 * Permission needed to include this browser's bookmarks in the snapshot (and to copy a remote
 * bookmark here): `bookmarks`, plus on Firefox the optional `bookmarksInfo` data-collection consent.
 */
export function bookmarksPermission(browser: BrowserFamily = detectBrowser()): chrome.permissions.Permissions {
  const permission: chrome.permissions.Permissions & { data_collection?: string[] } = { permissions: ['bookmarks'] };
  if (browser === 'firefox') permission.data_collection = ['bookmarksInfo'];
  return permission;
}

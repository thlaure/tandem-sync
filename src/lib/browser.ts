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

import type { BrowserFamily } from './browser';

/** "just now", "5 min ago", "3 h ago", "2 d ago". */
export function timeAgo(then: number, now: number = Date.now()): string {
  const s = Math.max(0, Math.round((now - then) / 1000));
  if (s < 60) return 'just now';
  const m = Math.floor(s / 60);
  if (m < 60) return `${m} min ago`;
  const h = Math.floor(m / 60);
  if (h < 24) return `${h} h ago`;
  return `${Math.floor(h / 24)} d ago`;
}

/** Hostname without "www.", or the raw string if it is not a URL. */
export function shortHost(url: string): string {
  try {
    return new URL(url).hostname.replace(/^www\./, '');
  } catch {
    return url;
  }
}

const BROWSER_LABEL: Record<BrowserFamily, string> = { chrome: 'Chrome', firefox: 'Firefox', other: 'Browser' };
const OS_LABEL: Record<string, string> = {
  mac: 'macOS',
  win: 'Windows',
  linux: 'Linux',
  cros: 'ChromeOS',
  android: 'Android',
  openbsd: 'OpenBSD',
  fuchsia: 'Fuchsia',
};

export function browserLabel(browser: BrowserFamily): string {
  return BROWSER_LABEL[browser];
}

/** Default device name, e.g. "Chrome on macOS". */
export function defaultDeviceName(browser: BrowserFamily, os: string): string {
  return `${BROWSER_LABEL[browser]} on ${OS_LABEL[os] ?? os}`;
}

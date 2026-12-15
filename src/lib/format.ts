import type { BrowserFamily } from './browser';
import { t } from './i18n';

/** "just now", "5 min ago", "3 h ago", "2 d ago". */
export function timeAgo(then: number, now: number = Date.now()): string {
  const s = Math.max(0, Math.round((now - then) / 1000));
  if (s < 60) return t('timeJustNow');
  const m = Math.floor(s / 60);
  if (m < 60) return t('timeMinutes', m);
  const h = Math.floor(m / 60);
  if (h < 24) return t('timeHours', h);
  return t('timeDays', Math.floor(h / 24));
}

/** Hostname without "www.", or the raw string if it is not a URL. */
export function shortHost(url: string): string {
  try {
    return new URL(url).hostname.replace(/^www\./, '');
  } catch {
    return url;
  }
}

const BROWSER_LABEL: Record<BrowserFamily, string> = { chrome: 'Chrome', firefox: 'Firefox', other: '' };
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
  return BROWSER_LABEL[browser] || t('browserOther');
}

/** Default device name, e.g. "Chrome on macOS". */
export function defaultDeviceName(browser: BrowserFamily, os: string): string {
  return t('deviceDefaultName', browserLabel(browser), OS_LABEL[os] ?? os);
}

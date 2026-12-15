/** Pure helpers for opening remote tabs/windows and device staleness (SPEC §6.2, §6.4). */
import type { TabSnap } from './snapshot';

export const STALE_AFTER_MS = 30 * 24 * 60 * 60 * 1000;

export function isStale(updatedAt: number, now: number = Date.now()): boolean {
  return now - updatedAt > STALE_AFTER_MS;
}

export interface TabToOpen {
  url: string;
  pinned: boolean;
  /** Create unloaded (no network/memory until the user clicks it). */
  lazy: boolean;
}

/**
 * Order for recreating a remote window: pinned tabs first (browsers keep pinned tabs at the
 * start anyway), the first tab loads normally and becomes active, the rest load lazily.
 * Pinned tabs are never lazy: some browsers refuse discarded pinned tabs.
 */
export function planWindow(tabs: readonly TabSnap[]): TabToOpen[] {
  const ordered = [...tabs.filter((t) => t.pinned), ...tabs.filter((t) => !t.pinned)];
  return ordered.map((tab, i) => ({ url: tab.url, pinned: tab.pinned, lazy: i > 0 && !tab.pinned }));
}

/** Only re-open URLs that are safe to hand to tabs.create (snapshots from other devices are untrusted). */
export function isOpenableUrl(url: string): boolean {
  try {
    const { protocol } = new URL(url);
    return protocol === 'http:' || protocol === 'https:';
  } catch {
    return false;
  }
}

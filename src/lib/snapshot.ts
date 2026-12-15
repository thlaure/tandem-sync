/**
 * Snapshot model: what one device publishes about itself (SPEC §5).
 * Pure functions only — no browser API access — so everything here is unit-testable.
 */
import { buildBookmarks, type BookmarksSnap, type RawBookmarkNode } from './bookmarks';
import type { BrowserFamily } from './browser';
import type { UrlFilter } from './exclusions';
import { storePage } from './extensions';

export const SNAPSHOT_SCHEMA = 1;

export interface TabSnap {
  url: string;
  title: string;
  pinned: boolean;
  lastAccessed?: number;
}

export interface WindowSnap {
  focused: boolean;
  tabs: TabSnap[];
}

export interface ExtensionSnap {
  id: string;
  name: string;
  version: string;
  enabled: boolean;
  homepageUrl?: string;
  storeUrl?: string;
}

export interface Snapshot {
  schema: typeof SNAPSHOT_SCHEMA;
  deviceId: string;
  deviceName: string;
  browser: BrowserFamily;
  updatedAt: number;
  windows: WindowSnap[];
  /** `undefined` = not collected (permission not granted), as opposed to "no extensions". */
  extensions?: ExtensionSnap[];
  /** `undefined` = not collected (permission not granted). Optional: older versions ignore it. */
  bookmarks?: BookmarksSnap;
}

// Minimal shapes of the browser objects we read. `chrome.tabs.Tab` etc. are structurally compatible.
export interface RawTab {
  url?: string;
  title?: string;
  pinned: boolean;
  incognito: boolean;
  /** Firefox only: tabs hidden by tab-management extensions. */
  hidden?: boolean;
  lastAccessed?: number;
  index: number;
}

export interface RawWindow {
  focused: boolean;
  incognito: boolean;
  type?: string;
  tabs?: RawTab[];
}

export interface RawExtension {
  id: string;
  name: string;
  version: string;
  enabled: boolean;
  type: string;
  installType: string;
  homepageUrl?: string;
}

export interface BuildInput {
  device: { id: string; name: string };
  browser: BrowserFamily;
  windows: readonly RawWindow[];
  /** `null` when the `management` permission is not granted. */
  extensions: readonly RawExtension[] | null;
  /** `bookmarks.getTree()`, or `null` when the `bookmarks` permission is not granted. */
  bookmarks?: readonly RawBookmarkNode[] | null;
  /** Our own extension id, excluded from the list. */
  selfId: string;
  isExcluded: UrlFilter;
  now: number;
}

export function buildSnapshot(input: BuildInput): Snapshot {
  const windows: WindowSnap[] = [];
  for (const win of input.windows) {
    if (win.incognito || (win.type !== undefined && win.type !== 'normal')) continue;
    const tabs = [...(win.tabs ?? [])]
      .sort((a, b) => a.index - b.index)
      .filter((tab) => !tab.incognito && !tab.hidden && !input.isExcluded(tab.url))
      .map(toTabSnap);
    if (tabs.length > 0) windows.push({ focused: win.focused, tabs });
  }
  // Focused window first: it is the most relevant one when looking from another device.
  windows.sort((a, b) => Number(b.focused) - Number(a.focused));

  const snapshot: Snapshot = {
    schema: SNAPSHOT_SCHEMA,
    deviceId: input.device.id,
    deviceName: input.device.name,
    browser: input.browser,
    updatedAt: input.now,
    windows,
  };
  if (input.extensions) {
    snapshot.extensions = input.extensions
      .filter((ext) => ext.type === 'extension' && ext.id !== input.selfId && ext.installType !== 'development')
      .map((ext) => toExtensionSnap(ext, input.browser))
      .sort((a, b) => a.name.localeCompare(b.name));
  }
  if (input.bookmarks) snapshot.bookmarks = buildBookmarks(input.bookmarks, input.isExcluded);
  return snapshot;
}

function toTabSnap(tab: RawTab): TabSnap {
  const url = tab.url ?? '';
  const snap: TabSnap = { url, title: tab.title?.trim() || url, pinned: tab.pinned };
  if (tab.lastAccessed !== undefined) snap.lastAccessed = Math.round(tab.lastAccessed);
  return snap;
}

function toExtensionSnap(ext: RawExtension, browser: BrowserFamily): ExtensionSnap {
  const snap: ExtensionSnap = { id: ext.id, name: ext.name, version: ext.version, enabled: ext.enabled };
  if (ext.homepageUrl) snap.homepageUrl = ext.homepageUrl;
  const store = storePage(ext.id, browser);
  if (store) snap.storeUrl = store;
  return snap;
}

/** Store page for an extension id on its own browser's store. */
export const storeUrl = storePage;

/**
 * Content fingerprint used to skip uploads when nothing changed.
 * Ignores `updatedAt` and `lastAccessed` (they change on every tab switch, which is noise for sync).
 */
export async function hashSnapshot(snapshot: Snapshot): Promise<string> {
  const stable = {
    ...snapshot,
    updatedAt: 0,
    windows: snapshot.windows.map((w) => ({ ...w, tabs: w.tabs.map(({ lastAccessed: _, ...t }) => t) })),
  };
  const bytes = new TextEncoder().encode(JSON.stringify(stable));
  const digest = await crypto.subtle.digest('SHA-256', bytes);
  return Array.from(new Uint8Array(digest), (b) => b.toString(16).padStart(2, '0')).join('');
}

export function countTabs(snapshot: Snapshot): number {
  return snapshot.windows.reduce((sum, w) => sum + w.tabs.length, 0);
}

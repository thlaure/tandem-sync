/**
 * Extensions diff (SPEC §6.3): which extensions installed on other devices are missing here,
 * and which ones only this device has. Pure functions, no browser API access.
 *
 * Matching an extension across devices:
 *  1. same browser family → exact id;
 *  2. otherwise → normalised name (see `matchKey`), because ids differ between stores;
 *  3. the user can link a remote extension to a local one, or ignore it, when 1–2 get it wrong.
 */
import type { BrowserFamily } from './browser';
import type { ExtensionSnap, Snapshot } from './snapshot';

/** Per-device choices, kept in storage.local (they answer "what do I want on *this* device"). */
export interface ExtensionPrefs {
  /** Ignored match keys (see `matchKey`): never reported as missing here. */
  ignored: string[];
  /** Remote extension (`sourceKey`) → id of the local extension it is the same as. */
  links: Record<string, string>;
}

export const EMPTY_PREFS: ExtensionPrefs = { ignored: [], links: {} };

/** One copy of an extension seen on another device. */
export interface ExtensionSource {
  deviceId: string;
  deviceName: string;
  browser: BrowserFamily;
  ext: ExtensionSnap;
}

export interface MissingExtension {
  /** Match key, also the ignore key. */
  key: string;
  /** Display name (from a same-browser copy when there is one). */
  name: string;
  sources: ExtensionSource[];
  /** Where to install it on this browser: the exact store page, or a store search by name. */
  installUrl: string;
  /** `true` when installUrl is an exact store page (same browser family), `false` for a search. */
  exact: boolean;
}

export interface ExtensionsDiff {
  missing: MissingExtension[];
  /** Missing here, but the user chose to ignore them. */
  ignored: MissingExtension[];
  /** Installed here and on no other device. */
  onlyHere: ExtensionSnap[];
}

const BROWSER_WORDS = '(?:google\\s+)?(?:chrome|chromium|firefox|mozilla\\s+firefox|edge|microsoft\\s+edge|browser)';
const NOISE = [
  new RegExp(`\\b(?:for|pour|für|para|per)\\s+${BROWSER_WORDS}\\b`, 'g'),
  new RegExp(`\\b${BROWSER_WORDS}\\s+(?:extension|add-?on|addon|edition)\\b`, 'g'),
  /\b(?:extension|add-?on)\b$/g,
];

/**
 * Store-independent key for an extension name: "uBlock Origin" and "uBlock Origin for Firefox"
 * match, as do "Grammarly: AI Writing…" and "Grammarly: Grammar Checker…" (text before a
 * `:` / ` - ` / ` | ` separator is the product name when it is long enough to be meaningful).
 */
export function matchKey(name: string): string {
  let n = name
    .normalize('NFKD')
    .replace(/[̀-ͯ]/g, '')
    .toLowerCase()
    .replace(/[™®©]/g, '');
  const head = n.split(/\s*[:|]\s*|\s+[-–—]\s+/)[0] ?? n;
  if (clean(head).length >= 4) n = head;
  for (const re of NOISE) n = n.replace(re, ' ');
  return clean(n) || clean(name.toLowerCase());
}

function clean(s: string): string {
  return s.replace(/[^\p{L}\p{N}]+/gu, ' ').trim();
}

/** Key of one remote copy, used by `ExtensionPrefs.links`. */
export function sourceKey(browser: BrowserFamily, id: string): string {
  return `${browser}:${id}`;
}

/** Exact store page for an id on its own browser's store. */
export function storePage(id: string, browser: BrowserFamily): string | undefined {
  if (browser === 'chrome') return `https://chromewebstore.google.com/detail/${encodeURIComponent(id)}`;
  // AMO resolves add-on GUIDs (e.g. uBlock0@raymondhill.net) as well as slugs.
  if (browser === 'firefox') return `https://addons.mozilla.org/firefox/addon/${encodeURIComponent(id)}/`;
  return undefined;
}

/** Store search by name, for extensions seen only on another browser family. */
export function storeSearch(name: string, browser: BrowserFamily): string {
  const q = encodeURIComponent(name);
  if (browser === 'firefox') return `https://addons.mozilla.org/firefox/search/?q=${q}`;
  return `https://chromewebstore.google.com/search/${q}`;
}

export function diffExtensions(
  local: { browser: BrowserFamily; extensions: readonly ExtensionSnap[] },
  remotes: readonly Snapshot[],
  prefs: ExtensionPrefs = EMPTY_PREFS,
): ExtensionsDiff {
  const localIds = new Set(local.extensions.map((e) => e.id));
  const localKeys = new Set(local.extensions.map((e) => matchKey(e.name)));
  const ignored = new Set(prefs.ignored);

  const isHere = (browser: BrowserFamily, ext: ExtensionSnap): boolean => {
    const linked = prefs.links[sourceKey(browser, ext.id)];
    if (linked !== undefined && localIds.has(linked)) return true;
    if (browser === local.browser && localIds.has(ext.id)) return true;
    return localKeys.has(matchKey(ext.name));
  };

  // Group missing copies by match key, so one extension on 3 devices is listed once.
  const groups = new Map<string, ExtensionSource[]>();
  // Local extensions seen elsewhere (by id, name or link), to compute "only here".
  const seenElsewhere = new Set<string>();

  for (const snapshot of remotes) {
    for (const ext of snapshot.extensions ?? []) {
      if (isHere(snapshot.browser, ext)) {
        markSeen(local, snapshot.browser, ext, prefs, seenElsewhere);
        continue;
      }
      const key = matchKey(ext.name);
      const source = { deviceId: snapshot.deviceId, deviceName: snapshot.deviceName, browser: snapshot.browser, ext };
      const list = groups.get(key);
      if (list) list.push(source);
      else groups.set(key, [source]);
    }
  }

  const diff: ExtensionsDiff = { missing: [], ignored: [], onlyHere: [] };
  for (const [key, sources] of groups) {
    const item = toMissing(key, sources, local.browser);
    (ignored.has(key) ? diff.ignored : diff.missing).push(item);
  }
  const byName = (a: { name: string }, b: { name: string }) => a.name.localeCompare(b.name);
  diff.missing.sort(byName);
  diff.ignored.sort(byName);
  diff.onlyHere = local.extensions.filter((e) => !seenElsewhere.has(e.id)).sort(byName);
  return diff;
}

function markSeen(
  local: { browser: BrowserFamily; extensions: readonly ExtensionSnap[] },
  browser: BrowserFamily,
  ext: ExtensionSnap,
  prefs: ExtensionPrefs,
  seen: Set<string>,
): void {
  const linked = prefs.links[sourceKey(browser, ext.id)];
  if (linked !== undefined) seen.add(linked);
  if (browser === local.browser) seen.add(ext.id);
  const key = matchKey(ext.name);
  for (const mine of local.extensions) if (matchKey(mine.name) === key) seen.add(mine.id);
}

function toMissing(key: string, sources: ExtensionSource[], here: BrowserFamily): MissingExtension {
  const sameBrowser = sources.find((s) => s.browser === here);
  const page = sameBrowser && storePage(sameBrowser.ext.id, here);
  const name = (sameBrowser ?? sources[0]!).ext.name;
  return page
    ? { key, name, sources, installUrl: page, exact: true }
    : { key, name, sources, installUrl: storeSearch(name, here), exact: false };
}

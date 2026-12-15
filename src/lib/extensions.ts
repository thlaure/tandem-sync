/**
 * Extensions diff (SPEC §6.3): which extensions installed on other devices are missing here,
 * and which ones only this device has. Pure functions, no browser API access.
 *
 * Matching an extension across devices:
 *  1. same browser family → exact id;
 *  2. known store pair → corresponding installed id; otherwise → normalised name (see `matchKey`), because ids differ between stores;
 *  3. the user can link a remote extension to a local one, or ignore it, when 1–2 get it wrong.
 */
import { storePair } from './storePairs';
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
  /** `true` when installUrl is an exact store page (same family or a known pair), `false` for a search. */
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
  const byKey = new Map<string, string[]>();
  for (const mine of local.extensions) {
    const key = matchKey(mine.name);
    const ids = byKey.get(key) ?? [];
    ids.push(mine.id);
    byKey.set(key, ids);
  }
  const ignored = new Set(prefs.ignored);
  const seenElsewhere = new Set<string>();
  const groups = new Map<string, ExtensionSource[]>();

  for (const snapshot of remotes) {
    for (const ext of snapshot.extensions ?? []) {
      const pair = storePair(snapshot.browser, ext.id);
      const linked = prefs.links[sourceKey(snapshot.browser, ext.id)];
      const target = pair && local.browser !== 'other' ? pair[local.browser] : ext.id;
      if (linked && localIds.has(linked)) {
        seenElsewhere.add(linked);
        continue;
      }
      if ((pair || snapshot.browser === local.browser) && localIds.has(target)) {
        seenElsewhere.add(target);
        continue;
      }
      const nameKey = matchKey(ext.name);
      if (!pair || local.browser === 'other') {
        const matches = byKey.get(nameKey) ?? [];
        for (const id of matches) seenElsewhere.add(id);
        if (matches.length) continue;
      }
      const key = pair ? `pair:${pair.chrome}` : nameKey;
      const source = { deviceId: snapshot.deviceId, deviceName: snapshot.deviceName, browser: snapshot.browser, ext };
      const list = groups.get(key);
      if (list) list.push(source);
      else groups.set(key, [source]);
    }
  }

  const diff: ExtensionsDiff = { missing: [], ignored: [], onlyHere: [] };
  for (const [key, sources] of groups) {
    // Keep older name-based ignores reversible after upgrading.
    const oldKey = sources.map((s) => matchKey(s.ext.name)).find((k) => ignored.has(k));
    const item = toMissing(oldKey ?? key, sources, local.browser);
    (ignored.has(item.key) ? diff.ignored : diff.missing).push(item);
  }
  const byName = (a: { name: string }, b: { name: string }) => a.name.localeCompare(b.name);
  diff.missing.sort(byName);
  diff.ignored.sort(byName);
  diff.onlyHere = local.extensions.filter((e) => !seenElsewhere.has(e.id)).sort(byName);
  return diff;
}

function toMissing(key: string, sources: ExtensionSource[], here: BrowserFamily): MissingExtension {
  const sameBrowser = sources.find((s) => s.browser === here);
  const source = sameBrowser ?? sources[0]!;
  const name = source.ext.name;
  const pair = storePair(source.browser, source.ext.id);
  const page = pair && here !== 'other'
    ? storePage(here === 'firefox' ? pair.slug : pair.chrome, here)
    : sameBrowser && storePage(sameBrowser.ext.id, here);
  return page
    ? { key, name, sources, installUrl: page, exact: true }
    : { key, name, sources, installUrl: storeSearch(name, here), exact: false };
}

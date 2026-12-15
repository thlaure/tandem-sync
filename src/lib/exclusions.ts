/**
 * URL filtering: decides which tabs are never synced.
 *
 * - Only http(s) URLs are syncable. Browser-internal pages (chrome://, about:, moz-extension://,
 *   file://, data:, …) are always skipped: they are device-specific or meaningless elsewhere.
 * - User patterns (one per line in settings) use `*` as wildcard:
 *     `*.bank.com`                → matched against the hostname (also matches bank.com itself)
 *     `https://mail.google.com/*` → contains "://", matched against the full URL
 *   Blank lines and lines starting with `#` are ignored. Matching is case-insensitive.
 */
const SYNCABLE_PROTOCOLS = new Set(['http:', 'https:']);

export type UrlFilter = (url: string | undefined) => boolean;

function globToRegExp(glob: string): RegExp {
  const escaped = glob.replace(/[.+?^${}()|[\]\\]/g, '\\$&').replace(/\*/g, '.*');
  return new RegExp(`^${escaped}$`, 'i');
}

/** Returns a predicate that is `true` when the URL must NOT be synced. */
export function compileExclusions(patterns: readonly string[]): UrlFilter {
  const hostRules: RegExp[] = [];
  const urlRules: RegExp[] = [];

  for (const raw of patterns) {
    const pattern = raw.trim();
    if (!pattern || pattern.startsWith('#')) continue;
    if (pattern.includes('://')) {
      urlRules.push(globToRegExp(pattern));
    } else {
      hostRules.push(globToRegExp(pattern));
      // `*.example.com` should also cover the apex domain `example.com`.
      if (pattern.startsWith('*.')) hostRules.push(globToRegExp(pattern.slice(2)));
    }
  }

  return (url) => {
    if (!url) return true;
    let parsed: URL;
    try {
      parsed = new URL(url);
    } catch {
      return true;
    }
    if (!SYNCABLE_PROTOCOLS.has(parsed.protocol)) return true;
    if (hostRules.some((re) => re.test(parsed.hostname))) return true;
    return urlRules.some((re) => re.test(url));
  };
}

/** Split the settings textarea into patterns. */
export function parsePatterns(text: string): string[] {
  return text
    .split('\n')
    .map((line) => line.trim())
    .filter((line) => line.length > 0);
}

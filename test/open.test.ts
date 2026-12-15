import { describe, expect, it } from 'vitest';
import { isOpenableUrl, isStale, planWindow, STALE_AFTER_MS } from '../src/lib/open';
import type { TabSnap } from '../src/lib/snapshot';

const t = (url: string, pinned = false): TabSnap => ({ url, title: url, pinned });

describe('planWindow', () => {
  it('puts pinned tabs first, loads only the first tab, never lazies pinned tabs', () => {
    expect(planWindow([t('https://a'), t('https://p1', true), t('https://b'), t('https://p2', true)])).toEqual([
      { url: 'https://p1', pinned: true, lazy: false },
      { url: 'https://p2', pinned: true, lazy: false },
      { url: 'https://a', pinned: false, lazy: true },
      { url: 'https://b', pinned: false, lazy: true },
    ]);
  });

  it('first unpinned tab loads when there are no pinned tabs', () => {
    expect(planWindow([t('https://a'), t('https://b')]).map((x) => x.lazy)).toEqual([false, true]);
  });

  it('handles an empty window', () => {
    expect(planWindow([])).toEqual([]);
  });
});

describe('isOpenableUrl', () => {
  it('accepts http(s) only (remote snapshots are untrusted)', () => {
    expect(isOpenableUrl('https://example.com')).toBe(true);
    expect(isOpenableUrl('http://example.com')).toBe(true);
    for (const url of ['javascript:alert(1)', 'file:///etc/passwd', 'chrome://settings', 'data:text/html,x', 'nope']) {
      expect(isOpenableUrl(url), url).toBe(false);
    }
  });
});

describe('isStale', () => {
  it('flags devices not updated for more than 30 days', () => {
    const now = 100 * STALE_AFTER_MS;
    expect(isStale(now - STALE_AFTER_MS + 1, now)).toBe(false);
    expect(isStale(now - STALE_AFTER_MS - 1, now)).toBe(true);
  });
});

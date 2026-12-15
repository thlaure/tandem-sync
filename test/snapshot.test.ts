import { describe, expect, it } from 'vitest';
import { compileExclusions } from '../src/lib/exclusions';
import {
  buildSnapshot,
  countTabs,
  hashSnapshot,
  storeUrl,
  type BuildInput,
  type RawExtension,
  type RawTab,
  type RawWindow,
} from '../src/lib/snapshot';

const tab = (index: number, url: string, extra: Partial<RawTab> = {}): RawTab => ({
  index,
  url,
  title: `Tab ${index}`,
  pinned: false,
  incognito: false,
  ...extra,
});

const win = (tabs: RawTab[], extra: Partial<RawWindow> = {}): RawWindow => ({
  focused: false,
  incognito: false,
  type: 'normal',
  tabs,
  ...extra,
});

const ext = (id: string, name: string, extra: Partial<RawExtension> = {}): RawExtension => ({
  id,
  name,
  version: '1.0',
  enabled: true,
  type: 'extension',
  installType: 'normal',
  ...extra,
});

function input(overrides: Partial<BuildInput> = {}): BuildInput {
  return {
    device: { id: 'dev-1', name: 'Laptop' },
    browser: 'chrome',
    windows: [],
    extensions: null,
    selfId: 'self',
    isExcluded: compileExclusions([]),
    now: 1_000,
    ...overrides,
  };
}

describe('buildSnapshot', () => {
  it('copies device metadata', () => {
    const s = buildSnapshot(input());
    expect(s).toMatchObject({ schema: 1, deviceId: 'dev-1', deviceName: 'Laptop', browser: 'chrome', updatedAt: 1_000 });
  });

  it('keeps tab order by index and drops internal pages', () => {
    const s = buildSnapshot(
      input({
        windows: [win([tab(2, 'https://c.com'), tab(0, 'https://a.com'), tab(1, 'chrome://newtab')])],
      }),
    );
    expect(s.windows[0]?.tabs.map((t) => t.url)).toEqual(['https://a.com', 'https://c.com']);
  });

  it('skips incognito windows/tabs, popup windows, hidden tabs and empty windows', () => {
    const s = buildSnapshot(
      input({
        windows: [
          win([tab(0, 'https://private.com')], { incognito: true }),
          win([tab(0, 'https://popup.com')], { type: 'popup' }),
          win([tab(0, 'about:newtab')]),
          win([tab(0, 'https://ok.com'), tab(1, 'https://hidden.com', { hidden: true }), tab(2, 'https://p.com', { incognito: true })]),
        ],
      }),
    );
    expect(s.windows).toHaveLength(1);
    expect(s.windows[0]?.tabs.map((t) => t.url)).toEqual(['https://ok.com']);
  });

  it('applies user exclusions', () => {
    const s = buildSnapshot(
      input({
        windows: [win([tab(0, 'https://bank.com/x'), tab(1, 'https://news.com')])],
        isExcluded: compileExclusions(['*.bank.com']),
      }),
    );
    expect(countTabs(s)).toBe(1);
  });

  it('puts the focused window first and keeps pinned state', () => {
    const s = buildSnapshot(
      input({
        windows: [win([tab(0, 'https://one.com')]), win([tab(0, 'https://two.com', { pinned: true })], { focused: true })],
      }),
    );
    expect(s.windows.map((w) => w.focused)).toEqual([true, false]);
    expect(s.windows[0]?.tabs[0]).toMatchObject({ url: 'https://two.com', pinned: true });
  });

  it('falls back to the URL when a tab has no title', () => {
    const s = buildSnapshot(input({ windows: [win([tab(0, 'https://x.com/', { title: '  ' })])] }));
    expect(s.windows[0]?.tabs[0]?.title).toBe('https://x.com/');
  });

  it('leaves extensions undefined when not collected', () => {
    expect(buildSnapshot(input()).extensions).toBeUndefined();
  });

  it('lists real extensions only, sorted by name, without self/themes/dev builds', () => {
    const s = buildSnapshot(
      input({
        extensions: [
          ext('b', 'uBlock'),
          ext('a', 'Bitwarden', { enabled: false }),
          ext('self', 'Tandem Sync'),
          ext('t', 'Dark theme', { type: 'theme' }),
          ext('d', 'My dev build', { installType: 'development' }),
        ],
      }),
    );
    expect(s.extensions?.map((e) => e.name)).toEqual(['Bitwarden', 'uBlock']);
    expect(s.extensions?.[0]).toMatchObject({ id: 'a', enabled: false, storeUrl: storeUrl('a', 'chrome') });
  });
});

describe('storeUrl', () => {
  it('points to the store of the browser the extension comes from', () => {
    expect(storeUrl('abc', 'chrome')).toBe('https://chromewebstore.google.com/detail/abc');
    expect(storeUrl('ublock0@raymondhill.net', 'firefox')).toBe(
      'https://addons.mozilla.org/firefox/addon/ublock0%40raymondhill.net/',
    );
    expect(storeUrl('abc', 'other')).toBeUndefined();
  });
});

describe('hashSnapshot', () => {
  const base = input({ windows: [win([tab(0, 'https://a.com', { lastAccessed: 5 })])] });

  it('is stable across time and tab-switching', async () => {
    const a = await hashSnapshot(buildSnapshot(base));
    const b = await hashSnapshot(
      buildSnapshot({ ...base, now: 99_999, windows: [win([tab(0, 'https://a.com', { lastAccessed: 777 })])] }),
    );
    expect(a).toBe(b);
    expect(a).toMatch(/^[0-9a-f]{64}$/);
  });

  it('changes when content changes', async () => {
    const a = await hashSnapshot(buildSnapshot(base));
    const b = await hashSnapshot(buildSnapshot({ ...base, windows: [win([tab(0, 'https://b.com')])] }));
    expect(a).not.toBe(b);
  });
});

describe('buildSnapshot bookmarks', () => {
  const tree = [{ id: '0', title: '', children: [{ id: '1', title: 'Bar', children: [{ id: '2', title: 'A', url: 'https://a.com' }] }] }];

  it('omits bookmarks when the permission is not granted', () => {
    expect(buildSnapshot(input({ bookmarks: null }))).not.toHaveProperty('bookmarks');
    expect(buildSnapshot(input())).not.toHaveProperty('bookmarks');
  });

  it('includes them when collected, and a bookmark change changes the hash', async () => {
    const before = buildSnapshot(input({ bookmarks: tree }));
    expect(before.bookmarks).toEqual({ roots: [{ kind: 'toolbar', children: [{ title: 'A', url: 'https://a.com' }] }], count: 1 });
    const renamed = structuredClone(tree);
    renamed[0]!.children[0]!.children[0]!.title = 'A2';
    const after = buildSnapshot(input({ bookmarks: renamed }));
    expect(await hashSnapshot(after)).not.toBe(await hashSnapshot(before));
  });
});

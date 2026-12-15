import { describe, expect, it } from 'vitest';
import { buildBookmarks, countLinks, rootKind, searchBookmarks, type RawBookmarkNode } from '../src/lib/bookmarks';
import { compileExclusions } from '../src/lib/exclusions';

const none = compileExclusions([]);
const link = (id: string, title: string, url: string): RawBookmarkNode => ({ id, title, url });
const folder = (id: string, title: string, children: RawBookmarkNode[], extra: Partial<RawBookmarkNode> = {}): RawBookmarkNode => ({
  id,
  title,
  children,
  ...extra,
});

// Shapes returned by bookmarks.getTree() in each browser.
const chromeTree: RawBookmarkNode[] = [
  folder('0', '', [
    folder('1', 'Barre de favoris', [link('10', 'GitHub', 'https://github.com'), folder('11', 'Dev', [link('12', 'MDN', 'https://developer.mozilla.org')])], {
      folderType: 'bookmarks-bar',
    }),
    folder('2', 'Autres favoris', [link('20', 'News', 'https://news.ycombinator.com')], { folderType: 'other' }),
    folder('3', 'Mobile', [], { folderType: 'mobile' }),
  ]),
];

const firefoxTree: RawBookmarkNode[] = [
  folder('root________', '', [
    folder('menu________', 'Bookmarks Menu', [
      link('m1', 'Most Visited', 'place:sort=8&maxResults=10'),
      { id: 'sep', title: '', type: 'separator' },
      link('m2', 'Wikipedia', 'https://wikipedia.org'),
    ]),
    folder('toolbar_____', 'Bookmarks Toolbar', [link('t1', 'Bookmarklet', 'javascript:alert(1)'), link('t2', 'Docs', 'https://docs.rs')]),
    folder('unfiled_____', 'Other Bookmarks', [folder('u1', 'Empty after filtering', [link('u2', 'Local', 'file:///tmp/a.html')])]),
    folder('mobile______', 'Mobile Bookmarks', []),
  ]),
];

describe('rootKind', () => {
  it('maps Chrome folder types, legacy Chrome ids and Firefox ids to the same kinds', () => {
    expect(rootKind({ id: '7', title: '', folderType: 'bookmarks-bar' })).toBe('toolbar');
    expect(rootKind({ id: '1', title: '' })).toBe('toolbar');
    expect(rootKind({ id: '2', title: '' })).toBe('other');
    expect(rootKind({ id: '3', title: '' })).toBe('mobile');
    expect(rootKind({ id: 'toolbar_____', title: '' })).toBe('toolbar');
    expect(rootKind({ id: 'menu________', title: '' })).toBe('menu');
    expect(rootKind({ id: 'unfiled_____', title: '' })).toBe('other');
  });

  it('skips enterprise-managed bookmarks', () => {
    expect(rootKind({ id: '9', title: 'Managed', folderType: 'managed' })).toBeNull();
    expect(rootKind({ id: '9', title: 'Managed', unmodifiable: 'managed' })).toBeNull();
  });
});

describe('buildBookmarks', () => {
  it('keeps the Chrome tree, in toolbar/menu/other/mobile order, without empty roots', () => {
    const snap = buildBookmarks(chromeTree, none);
    expect(snap.count).toBe(3);
    expect(snap.roots.map((r) => r.kind)).toEqual(['toolbar', 'other']);
    expect(snap.roots[0]?.children).toEqual([
      { title: 'GitHub', url: 'https://github.com' },
      { title: 'Dev', children: [{ title: 'MDN', url: 'https://developer.mozilla.org' }] },
    ]);
    expect(snap.truncated).toBeUndefined();
  });

  it('drops Firefox separators, smart folders, bookmarklets, non-web links and folders left empty', () => {
    const snap = buildBookmarks(firefoxTree, none);
    expect(snap.roots).toEqual([
      { kind: 'toolbar', children: [{ title: 'Docs', url: 'https://docs.rs' }] },
      { kind: 'menu', children: [{ title: 'Wikipedia', url: 'https://wikipedia.org' }] },
    ]);
    expect(snap.count).toBe(2);
  });

  it('applies the exclusion list, like tabs', () => {
    const snap = buildBookmarks(chromeTree, compileExclusions(['github.com']));
    expect(searchBookmarks(snap, 'github')).toEqual([]);
    expect(snap.count).toBe(2);
  });

  it('merges roots of the same kind (Chrome local + account bookmarks)', () => {
    const tree = [
      folder('0', '', [
        folder('1', 'Bar', [link('a', 'A', 'https://a.com')], { folderType: 'bookmarks-bar' }),
        folder('5', 'Bar (account)', [link('b', 'B', 'https://b.com')], { folderType: 'bookmarks-bar' }),
      ]),
    ];
    expect(buildBookmarks(tree, none).roots).toEqual([
      { kind: 'toolbar', children: [{ title: 'A', url: 'https://a.com' }, { title: 'B', url: 'https://b.com' }] },
    ]);
  });

  it('stops at the limit and says so', () => {
    const many = Array.from({ length: 10 }, (_, i) => link(`l${i}`, `L${i}`, `https://e.com/${i}`));
    const snap = buildBookmarks([folder('0', '', [folder('1', 'Bar', many)])], none, 4);
    expect(snap.count).toBe(4);
    expect(snap.truncated).toBe(true);
  });

  it('uses the URL when a bookmark has no title', () => {
    const snap = buildBookmarks([folder('0', '', [folder('1', 'Bar', [link('a', '  ', 'https://a.com')])])], none);
    expect(snap.roots[0]?.children[0]).toEqual({ title: 'https://a.com', url: 'https://a.com' });
  });
});

describe('searchBookmarks / countLinks', () => {
  const snap = buildBookmarks(chromeTree, none);

  it('finds by title or URL, with the folder path', () => {
    expect(searchBookmarks(snap, 'mdn')).toEqual([{ link: { title: 'MDN', url: 'https://developer.mozilla.org' }, path: ['Dev'] }]);
    expect(searchBookmarks(snap, 'ycombinator').map((m) => m.link.title)).toEqual(['News']);
  });

  it('respects the result limit', () => {
    expect(searchBookmarks(snap, 'https', 2)).toHaveLength(2);
  });

  it('counts links recursively', () => {
    expect(countLinks(snap.roots[0]!.children)).toBe(2);
  });
});

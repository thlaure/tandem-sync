/**
 * Bookmarks in a snapshot: a read-only copy of this browser's bookmark tree, so other devices can
 * browse, search, open and copy it ("devices view", same model as tabs). Pure functions only.
 *
 * Chrome and Firefox name and identify their top-level folders differently; both are mapped to
 * four kinds so a Firefox device shows "Bookmarks bar" in Chrome and the other way round.
 */
import type { UrlFilter } from './exclusions';
import { isOpenableUrl } from './open';

export type RootKind = 'toolbar' | 'menu' | 'other' | 'mobile';
export const ROOT_ORDER: readonly RootKind[] = ['toolbar', 'menu', 'other', 'mobile'];

export interface BookmarkLink {
  title: string;
  url: string;
}

export interface BookmarkFolder {
  title: string;
  children: BookmarkItem[];
}

export type BookmarkItem = BookmarkLink | BookmarkFolder;

export interface BookmarkRoot {
  kind: RootKind;
  children: BookmarkItem[];
}

export interface BookmarksSnap {
  roots: BookmarkRoot[];
  /** Number of links kept. */
  count: number;
  /** Set when links were dropped to stay within MAX_BOOKMARKS or the remote file size limit. */
  truncated?: boolean;
}

/** Minimal shape of `chrome.bookmarks.BookmarkTreeNode` / Firefox `bookmarks.BookmarkTreeNode`. */
export interface RawBookmarkNode {
  id: string;
  title: string;
  url?: string;
  /** Firefox: 'bookmark' | 'folder' | 'separator'. */
  type?: string;
  /** Chrome 134+: 'bookmarks-bar' | 'other' | 'mobile' | 'managed'. */
  folderType?: string;
  /** Chrome: set on enterprise-managed bookmarks. */
  unmodifiable?: string;
  children?: RawBookmarkNode[];
}

/** Upper bound on synced links: keeps the encrypted device file well under GitHub's 1 MB limit. */
export const MAX_BOOKMARKS = 5000;

const FIREFOX_ROOTS: Record<string, RootKind> = {
  toolbar_____: 'toolbar',
  menu________: 'menu',
  unfiled_____: 'other',
  mobile______: 'mobile',
};
const CHROME_FOLDER_TYPES: Record<string, RootKind> = { 'bookmarks-bar': 'toolbar', other: 'other', mobile: 'mobile' };
const CHROME_LEGACY_IDS: Record<string, RootKind> = { '1': 'toolbar', '2': 'other', '3': 'mobile' };

/** Kind of a top-level bookmark folder, or null for folders not synced (enterprise-managed). */
export function rootKind(node: RawBookmarkNode): RootKind | null {
  if (node.folderType === 'managed' || node.unmodifiable === 'managed') return null;
  return FIREFOX_ROOTS[node.id] ?? CHROME_FOLDER_TYPES[node.folderType ?? ''] ?? CHROME_LEGACY_IDS[node.id] ?? 'other';
}

export function isFolder(item: BookmarkItem): item is BookmarkFolder {
  return 'children' in item;
}

/**
 * Build the synced copy from `bookmarks.getTree()`. Keeps http(s) links not matched by the
 * exclusion list, drops separators, smart folders (`place:`), bookmarklets and empty folders.
 * Roots of the same kind are merged (Chrome may have both local and account bookmarks bars).
 */
export function buildBookmarks(tree: readonly RawBookmarkNode[], isExcluded: UrlFilter, max = MAX_BOOKMARKS): BookmarksSnap {
  let count = 0;
  let truncated = false;

  const convert = (nodes: readonly RawBookmarkNode[] | undefined): BookmarkItem[] => {
    const items: BookmarkItem[] = [];
    for (const node of nodes ?? []) {
      if (node.type === 'separator') continue;
      if (node.url !== undefined) {
        if (!isOpenableUrl(node.url) || isExcluded(node.url)) continue;
        if (count >= max) {
          truncated = true;
          continue;
        }
        count++;
        items.push({ title: node.title.trim() || node.url, url: node.url });
      } else {
        const children = convert(node.children);
        if (children.length > 0) items.push({ title: node.title.trim(), children });
      }
    }
    return items;
  };

  const byKind = new Map<RootKind, BookmarkItem[]>();
  // getTree() returns [root]; its children are the top-level folders.
  for (const top of tree.flatMap((root) => root.children ?? [])) {
    const kind = rootKind(top);
    if (!kind) continue;
    const children = convert(top.children);
    if (children.length > 0) byKind.set(kind, [...(byKind.get(kind) ?? []), ...children]);
  }

  const roots = ROOT_ORDER.filter((kind) => byKind.has(kind)).map((kind) => ({ kind, children: byKind.get(kind)! }));
  return truncated ? { roots, count, truncated } : { roots, count };
}

export interface BookmarkMatch {
  link: BookmarkLink;
  /** Folder titles from the root kind down to the link's folder. */
  path: string[];
}

/** Links whose title or URL contains `query` (already lower-cased), in tree order, at most `limit`. */
export function searchBookmarks(snap: BookmarksSnap, query: string, limit = 100): BookmarkMatch[] {
  const matches: BookmarkMatch[] = [];
  const walk = (items: readonly BookmarkItem[], path: string[]): void => {
    for (const item of items) {
      if (matches.length >= limit) return;
      if (isFolder(item)) walk(item.children, [...path, item.title]);
      else if (item.title.toLowerCase().includes(query) || item.url.toLowerCase().includes(query)) {
        matches.push({ link: item, path });
      }
    }
  };
  for (const root of snap.roots) walk(root.children, []);
  return matches;
}

/** Number of links in a folder, recursively. */
export function countLinks(items: readonly BookmarkItem[]): number {
  return items.reduce((sum, item) => sum + (isFolder(item) ? countLinks(item.children) : 1), 0);
}

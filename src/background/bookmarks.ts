/**
 * Copy a bookmark or folder from another device into this browser's "Other bookmarks".
 * Only ever creates: existing bookmarks are never moved, renamed or deleted.
 */
import { api } from '../lib/browser';
import { isFolder, rootKind, type BookmarkItem } from '../lib/bookmarks';

/** Id of this browser's "Other bookmarks" folder (Chrome "2", Firefox "unfiled_____"). */
async function otherBookmarksId(): Promise<string> {
  const [root] = await api.bookmarks.getTree();
  const other = root?.children?.find((node) => rootKind(node) === 'other');
  if (!other) throw new Error('No "Other bookmarks" folder found');
  return other.id;
}

export type CopyResult = 'added' | 'exists';

/**
 * A link already bookmarked anywhere here is not duplicated ('exists'). A folder is always
 * created, with its links (duplicates included, so the folder stays complete).
 */
export async function copyBookmark(item: BookmarkItem): Promise<CopyResult> {
  const parentId = await otherBookmarksId();
  if (!isFolder(item)) {
    if ((await api.bookmarks.search({ url: item.url })).length > 0) return 'exists';
    await api.bookmarks.create({ parentId, title: item.title, url: item.url });
    return 'added';
  }
  await createFolder(parentId, item);
  return 'added';
}

async function createFolder(parentId: string, folder: BookmarkItem & { children: BookmarkItem[] }): Promise<void> {
  const created = await api.bookmarks.create({ parentId, title: folder.title });
  // Sequential on purpose: keeps the original order and spares the browser's bookmark sync.
  for (const child of folder.children) {
    if (isFolder(child)) await createFolder(created.id, child);
    else await api.bookmarks.create({ parentId: created.id, title: child.title, url: child.url });
  }
}

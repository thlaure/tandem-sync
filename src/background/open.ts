/** Opening remote tabs/windows. Runs in the background so it survives the popup closing. */
import { api, detectBrowser } from '../lib/browser';
import { isOpenableUrl, planWindow } from '../lib/open';
import type { TabSnap } from '../lib/snapshot';

/** Recreate a remote window: pinned tabs kept, all but the first tab created unloaded. */
export async function openWindow(tabs: readonly TabSnap[]): Promise<void> {
  const plan = planWindow(tabs.filter((t) => isOpenableUrl(t.url)));
  const [first, ...rest] = plan;
  if (!first) return;

  const win = await api.windows.create({ url: first.url, focused: true });
  const windowId = win?.id;
  if (windowId === undefined) return;
  const firstTabId = win.tabs?.[0]?.id;
  if (first.pinned && firstTabId !== undefined) await api.tabs.update(firstTabId, { pinned: true });

  const firefox = detectBrowser() === 'firefox';
  for (const tab of rest) {
    if (firefox && tab.lazy) {
      // Firefox can create a tab directly in the unloaded state.
      await api.tabs.create({ windowId, url: tab.url, active: false, discarded: true } as chrome.tabs.CreateProperties);
      continue;
    }
    const created = await api.tabs.create({ windowId, url: tab.url, active: false, pinned: tab.pinned });
    if (tab.lazy && created.id !== undefined) {
      // Chrome: unload right away; best effort (fails for tabs Chrome refuses to discard).
      await api.tabs.discard(created.id).catch(() => undefined);
    }
  }
}

/** Open one URL in a new tab of the current window. */
export async function openTab(url: string, active: boolean): Promise<void> {
  if (!isOpenableUrl(url)) return;
  await api.tabs.create({ url, active });
}

/** Own device: switch to the already-open tab with this URL (opens it if it was closed meanwhile). */
export async function focusTab(url: string): Promise<void> {
  const [match] = (await api.tabs.query({})).filter((t) => t.url === url);
  if (match?.id === undefined || match.windowId === undefined) return openTab(url, true);
  await api.tabs.update(match.id, { active: true });
  await api.windows.update(match.windowId, { focused: true });
}

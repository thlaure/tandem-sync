import { api, bookmarksPermission, detectBrowser } from '../lib/browser';
import { browserLabel, shortHost, timeAgo } from '../lib/format';
import { isStale } from '../lib/open';
import { countTabs, type Snapshot, type TabSnap } from '../lib/snapshot';
import { getLocal, setLocal, MSG_OPEN_WINDOW, MSG_REMOVE_DEVICE, MSG_SYNC_NOW, type LocalState, type Message } from '../lib/store';
import { focusTab, openTab } from '../background/open';
import { initTheme } from '../lib/theme';
import { localizePage, t, tn } from '../lib/i18n';
import { diffExtensions, EMPTY_PREFS, sourceKey, type ExtensionPrefs, type MissingExtension } from '../lib/extensions';
import type { RemoteDevice } from '../lib/sync';
import { countLinks, isFolder, searchBookmarks, type BookmarkItem, type BookmarkLink, type RootKind } from '../lib/bookmarks';
import { copyBookmark } from '../background/bookmarks';

initTheme();
localizePage();

const content = document.getElementById('content') as HTMLElement;
const filterInput = document.getElementById('filter') as HTMLInputElement;
const refreshButton = document.getElementById('refresh') as HTMLButtonElement;

const STATE_KEYS = ['snapshot', 'remoteDevices', 'sync', 'syncStatus', 'extensionPrefs'] as const;
let state: Partial<Pick<LocalState, (typeof STATE_KEYS)[number]>> = {};
/** Set when the background service worker did not answer a "sync now" request. */
let backgroundError = false;
let busy = false;
/** This browser granted the `bookmarks` permission, so remote bookmarks can be copied here. */
let canCopyBookmarks = false;
/** Open/closed state of <details> sections, kept across re-renders (filter typing, live updates). */
const openState = new Map<string, boolean>();

function send(message: Message): Promise<unknown> {
  return api.runtime.sendMessage(message);
}

function section(key: string, summary: string | Node, defaultOpen: boolean): HTMLDetailsElement {
  const details = el('details', {}, typeof summary === 'string' ? el('summary', { text: summary }) : summary);
  details.open = openState.get(key) ?? defaultOpen;
  details.addEventListener('toggle', () => openState.set(key, details.open));
  return details;
}

/** Tiny DOM helper. Text is always set via textContent (titles/URLs are untrusted). */
function el<K extends keyof HTMLElementTagNameMap>(
  tag: K,
  props: { className?: string; text?: string; title?: string } = {},
  ...children: Node[]
): HTMLElementTagNameMap[K] {
  const node = document.createElement(tag);
  if (props.className) node.className = props.className;
  if (props.text !== undefined) node.textContent = props.text;
  if (props.title) node.title = props.title;
  node.append(...children);
  return node;
}

function matches(tab: TabSnap, query: string): boolean {
  return !query || tab.title.toLowerCase().includes(query) || tab.url.toLowerCase().includes(query);
}

/**
 * Tab row. Remote: click opens it here (Ctrl/Cmd/middle-click: in the background).
 * Own device: click switches to that tab.
 */
function renderTab(tab: TabSnap, own: boolean): HTMLLIElement {
  const li = el('li', { className: 'tab clickable', title: t(own ? 'tabSwitchTo' : 'tabOpen', tab.url) });
  li.tabIndex = 0;
  li.setAttribute('role', 'link');
  if (tab.pinned) li.append(el('span', { className: 'pin', text: '▲', title: t('pinned') }));
  li.append(el('span', { className: 'tab-title', text: tab.title }), el('span', { className: 'host', text: shortHost(tab.url) }));

  const activate = (background: boolean) => {
    const done = own ? focusTab(tab.url) : openTab(tab.url, !background);
    void done.then(() => {
      if (!background) window.close();
    });
  };
  li.addEventListener('click', (event) => activate(event.ctrlKey || event.metaKey));
  li.addEventListener('auxclick', (event) => {
    if (event.button === 1) activate(true);
  });
  li.addEventListener('keydown', (event) => {
    if (event.key === 'Enter') activate(event.ctrlKey || event.metaKey);
  });
  return li;
}

function windowSummary(label: string, tabs: TabSnap[] | null): HTMLElement {
  const summary = el('summary', {}, el('span', { text: label }));
  if (tabs) {
    const button = el('button', { className: 'inline', text: t('openAll'), title: t('openAllTitle') });
    button.type = 'button';
    button.addEventListener('click', (event) => {
      event.preventDefault(); // don't toggle the <details>
      event.stopPropagation();
      void send({ type: MSG_OPEN_WINDOW, tabs }).finally(() => window.close());
    });
    summary.append(button);
  }
  return summary;
}

/** Two-step "remove" button (popups can't reliably show confirm dialogs). */
function removeButton(deviceId: string): HTMLButtonElement {
  const button = el('button', { className: 'inline danger', text: t('remove'), title: t('removeTitle') });
  button.type = 'button';
  let armed = false;
  button.addEventListener('click', () => {
    if (!armed) {
      armed = true;
      button.textContent = t('removeConfirm');
      setTimeout(() => {
        armed = false;
        button.textContent = t('remove');
      }, 3000);
      return;
    }
    button.disabled = true;
    void send({ type: MSG_REMOVE_DEVICE, deviceId });
  });
  return button;
}

function renderSnapshot(snapshot: Snapshot, query: string, own: boolean): Node[] {
  const nodes: Node[] = [];
  const keyPrefix = own ? 'own' : snapshot.deviceId;

  const stale = !own && isStale(snapshot.updatedAt);
  const tabCount = countTabs(snapshot);
  const meta = ` · ${tn('tabCount', tabCount)} · ${t(own ? 'deviceChanged' : 'deviceUpdated', timeAgo(snapshot.updatedAt))}${stale ? ` · ${t('stale')}` : ''}`;
  const title = el('h2', { text: own ? t('thisDeviceName', snapshot.deviceName) : snapshot.deviceName });
  if (stale) title.append(removeButton(snapshot.deviceId));
  nodes.push(
    el(
      'section',
      { className: `device${own ? '' : ' remote'}${stale ? ' stale' : ''}` },
      title,
      el(
        'p',
        { className: 'muted' },
        el('span', { className: `browser-${snapshot.browser}`, text: browserLabel(snapshot.browser) }),
        document.createTextNode(meta),
      ),
    ),
  );

  let shown = 0;
  snapshot.windows.forEach((win, i) => {
    const tabs = win.tabs.filter((t) => matches(t, query));
    if (tabs.length === 0) return;
    shown += tabs.length;
    // Remote windows start collapsed unless a filter is active.
    const label = `${t('windowLabel', i + 1)}${win.focused ? ` · ${t('windowCurrent')}` : ''} (${tabs.length})`;
    const details = section(`${keyPrefix}-window-${i}`, windowSummary(label, own ? null : tabs), own || !!query);
    details.append(el('ul', { className: 'tabs' }, ...tabs.map((t) => renderTab(t, own))));
    nodes.push(details);
  });
  if (shown === 0) nodes.push(el('p', { className: 'muted', text: t(query ? 'noTabMatch' : 'noSyncableTabs') }));

  nodes.push(renderExtensions(snapshot, keyPrefix, own));
  nodes.push(renderBookmarks(snapshot, keyPrefix, own, query));
  return nodes;
}

const ROOT_LABEL: Record<RootKind, () => string> = {
  toolbar: () => t('rootToolbar'),
  menu: () => t('rootMenu'),
  other: () => t('rootOther'),
  mobile: () => t('rootMobile'),
};

/** A <details> whose content is built on first open: a device can share thousands of bookmarks. */
function lazySection(key: string, summary: string | Node, fill: () => Node[], defaultOpen = false): HTMLDetailsElement {
  const details = section(key, summary, defaultOpen);
  let filled = false;
  const ensure = () => {
    if (filled || !details.open) return;
    filled = true;
    details.append(...fill());
  };
  details.addEventListener('toggle', ensure);
  ensure();
  return details;
}

/** "+ add here": copy a remote bookmark or folder into this browser (only creates, never edits). */
function copyButton(item: BookmarkItem): HTMLButtonElement {
  const button = smallButton(
    t('bookmarkCopy'),
    t('bookmarkCopyTitle'),
    () => {
      button.disabled = true;
      copyBookmark(item).then(
        (result) => {
          button.textContent = result === 'exists' ? t('bookmarkExists') : t('bookmarkAdded');
        },
        (err: unknown) => {
          button.disabled = false;
          button.title = t('bookmarkCopyFailed', err instanceof Error ? err.message : String(err));
        },
      );
    },
    'inline bm-copy',
  );
  return button;
}

/** Bookmark row: click opens it here, like a remote tab (Ctrl/Cmd/middle-click: in the background). */
function renderBookmarkLink(link: BookmarkLink, detail: string): HTMLLIElement {
  const li = renderTab({ url: link.url, title: link.title, pinned: false }, false);
  li.classList.add('bookmark');
  li.querySelector('.host')!.textContent = detail;
  if (canCopyBookmarks) {
    const button = copyButton(link);
    // The row opens the link on click: keep the button's own click from reaching it.
    button.addEventListener('click', (event) => event.stopPropagation());
    li.append(button);
  }
  return li;
}

function renderBookmarkItems(items: readonly BookmarkItem[], key: string): HTMLUListElement {
  return el(
    'ul',
    { className: 'tabs' },
    ...items.map((item, i) => {
      if (!isFolder(item)) return renderBookmarkLink(item, shortHost(item.url));
      const summary = el('summary', {}, el('span', { text: `${item.title} (${countLinks(item.children)})` }));
      if (canCopyBookmarks) {
        const button = copyButton(item);
        button.addEventListener('click', (event) => {
          event.preventDefault(); // don't toggle the <details>
          event.stopPropagation();
        });
        summary.append(button);
      }
      const childKey = `${key}-${i}`;
      return el('li', { className: 'folder' }, lazySection(childKey, summary, () => [renderBookmarkItems(item.children, childKey)]));
    }),
  );
}

function renderBookmarks(snapshot: Snapshot, keyPrefix: string, own: boolean, query: string): Node {
  const bookmarks = snapshot.bookmarks;
  if (!bookmarks) {
    if (!own) return document.createDocumentFragment();
    return el('p', { className: 'muted extensions-off' }, document.createTextNode(`${t('bookmarksNotSynced')} `), optionsLink(t('enableInSettings')));
  }
  const truncated = bookmarks.truncated ? el('p', { className: 'muted', text: t('bookmarksTruncated') }) : null;
  if (own) {
    const note = el('p', { className: 'muted extensions-off', text: tn('bookmarksShared', bookmarks.count) });
    return truncated ? el('div', {}, note, truncated) : note;
  }

  if (query) {
    // Filtering: flat list of matches, with their folder path instead of the host.
    const matches = searchBookmarks(bookmarks, query);
    if (matches.length === 0) return document.createDocumentFragment();
    const details = section(`${keyPrefix}-bookmarks-search`, t('bookmarksCount', matches.length), true);
    details.append(el('ul', { className: 'tabs' }, ...matches.map((m) => renderBookmarkLink(m.link, m.path.join(' › ') || shortHost(m.link.url)))));
    return details;
  }

  return lazySection(`${keyPrefix}-bookmarks`, t('bookmarksCount', bookmarks.count), () => {
    const nodes: Node[] = bookmarks.roots.map((root) => {
      const key = `${keyPrefix}-bm-${root.kind}`;
      return lazySection(key, `${ROOT_LABEL[root.kind]()} (${countLinks(root.children)})`, () => [renderBookmarkItems(root.children, key)], bookmarks.roots.length === 1);
    });
    if (truncated) nodes.push(truncated);
    return [el('div', { className: 'bookmark-roots' }, ...nodes)];
  });
}

function renderExtensions(snapshot: Snapshot, keyPrefix: string, own: boolean): Node {
  if (!snapshot.extensions) {
    if (!own) return document.createDocumentFragment();
    return el('p', { className: 'muted extensions-off' }, document.createTextNode(`${t('extensionsNotSynced')} `), optionsLink(t('enableInSettings')));
  }
  const details = section(`${keyPrefix}-extensions`, t('extensionsCount', snapshot.extensions.length), false);
  const items = snapshot.extensions.map((ext) =>
    el(
      'li',
      { className: ext.enabled ? 'ext' : 'ext disabled', title: ext.enabled ? ext.id : t('extensionDisabled', ext.id) },
      el('span', { className: 'tab-title', text: ext.name }),
      el('span', { className: 'host', text: ext.version }),
    ),
  );
  details.append(el('ul', { className: 'tabs' }, ...items));
  return details;
}

function optionsLink(text: string): HTMLAnchorElement {
  const link = el('a', { text });
  link.href = '#';
  link.addEventListener('click', (event) => {
    event.preventDefault();
    void api.runtime.openOptionsPage();
  });
  return link;
}

function smallButton(text: string, title: string, onClick: () => void, className = 'inline'): HTMLButtonElement {
  const button = el('button', { className, text, title });
  button.type = 'button';
  button.addEventListener('click', onClick);
  return button;
}

async function savePrefs(change: (prefs: ExtensionPrefs) => ExtensionPrefs): Promise<void> {
  const { extensionPrefs } = await getLocal('extensionPrefs');
  await setLocal({ extensionPrefs: change({ ...EMPTY_PREFS, ...extensionPrefs }) });
}

/** One "missing here" row: get/search in this browser's store, ignore, or say it's the same as a local one. */
function renderMissing(item: MissingExtension, ignored: boolean): HTMLLIElement {
  const where = [...new Set(item.sources.map((s) => `${s.deviceName} (${browserLabel(s.browser)})`))].join(', ');
  const li = el('li', { className: 'ext-missing', title: `${item.name}\n${t('extOn', where)}` });
  li.append(el('span', { className: 'tab-title', text: item.name }));
  const actions = el('span', { className: 'row-actions' });

  if (ignored) {
    actions.append(
      smallButton(t('extUnignore'), t('extUnignoreTitle'), () =>
        void savePrefs((p) => ({ ...p, ignored: p.ignored.filter((k) => k !== item.key) })),
      ),
    );
  } else {
    actions.append(
      smallButton(t('extIgnore'), t('extIgnoreTitle'), () =>
        void savePrefs((p) => ({ ...p, ignored: [...new Set([...p.ignored, item.key])] })),
      ),
    );
    const mine = state.snapshot?.extensions ?? [];
    if (mine.length > 0) {
      const select = el('select', { className: 'inline', title: t('extSameAsTitle') });
      select.append(el('option', { text: t('extSameAs') }), ...mine.map((e) => Object.assign(el('option', { text: e.name }), { value: e.id })));
      select.options[0]!.value = '';
      select.addEventListener('change', () => {
        const localId = select.value;
        if (!localId) return;
        void savePrefs((p) => {
          const links = { ...p.links };
          for (const s of item.sources) links[sourceKey(s.browser, s.ext.id)] = localId;
          return { ...p, links };
        });
      });
      actions.append(select);
    }
    const get = smallButton(
      item.exact ? t('extGet', browserLabel(detectBrowser())) : t('extSearch'),
      t(item.exact ? 'extGetTitle' : 'extSearchTitle', item.installUrl),
      () => void openTab(item.installUrl, true).then(() => window.close()),
      'inline get',
    );
    actions.append(get);
  }
  li.append(actions);
  return li;
}

/** "Missing here" / "only here" comparison with the other devices' extensions (SPEC §6.3). */
function renderExtensionsDiff(remotes: RemoteDevice[]): Node[] {
  const others = remotes.flatMap((d) => (d.ok && d.snapshot.extensions ? [d.snapshot] : []));
  if (others.length === 0 || !state.snapshot) return [];
  const nodes: Node[] = [el('p', { className: 'section-title', text: t('extensionsTitle') })];
  const mine = state.snapshot.extensions;
  if (!mine) {
    nodes.push(el('p', { className: 'muted extensions-off' }, document.createTextNode(`${t('extCompareHint')} `), optionsLink(t('extEnable'))));
    return nodes;
  }

  const diff = diffExtensions({ browser: state.snapshot.browser, extensions: mine }, others, state.extensionPrefs);
  if (diff.missing.length === 0) {
    nodes.push(el('p', { className: 'muted extensions-ok', text: t('extNothingMissing') }));
  } else {
    const details = section('diff-missing', el('summary', {}, el('span', { className: 'missing-count', text: tn('extMissing', diff.missing.length) })), false);
    details.append(el('ul', { className: 'tabs' }, ...diff.missing.map((m) => renderMissing(m, false))));
    nodes.push(details);
  }
  if (diff.ignored.length > 0) {
    const details = section('diff-ignored', tn('extIgnored', diff.ignored.length), false);
    details.append(el('ul', { className: 'tabs' }, ...diff.ignored.map((m) => renderMissing(m, true))));
    nodes.push(details);
  }
  if (diff.onlyHere.length > 0) {
    const details = section('diff-only-here', tn('extOnlyHere', diff.onlyHere.length), false);
    details.append(el('ul', { className: 'tabs' }, ...diff.onlyHere.map((e) => el('li', { className: 'ext' }, el('span', { className: 'tab-title', text: e.name })))));
    nodes.push(details);
  }
  return nodes;
}

function renderSyncBanner(): Node[] {
  if (!state.sync) {
    return [el('p', { className: 'sync-banner off' }, document.createTextNode(`${t('syncOff')} `), optionsLink(t('setUpSync')), document.createTextNode(` ${t('syncOffEnd')}`))];
  }
  const error = state.syncStatus?.lastError;
  if (error) return [el('p', { className: 'sync-banner err', text: t('syncFailed', error.message) })];
  return [];
}

function renderRemote(device: RemoteDevice, query: string): Node[] {
  if (device.ok) return renderSnapshot(device.snapshot, query, false);
  return [
    el(
      'section',
      { className: 'device remote' },
      el('h2', { text: t('unknownDevice', device.deviceId.slice(0, 8)) }, removeButton(device.deviceId)),
      el('p', { className: 'device-error', text: device.error }),
    ),
  ];
}

function render(): void {
  const query = filterInput.value.trim().toLowerCase();
  const nodes: Node[] = [...renderSyncBanner()];

  const remotes = state.remoteDevices ?? [];
  if (state.sync) {
    nodes.push(...renderExtensionsDiff(remotes));
    nodes.push(el('p', { className: 'section-title', text: t('otherDevices') }));
    if (remotes.length === 0) nodes.push(el('p', { className: 'muted', text: t('noOtherDevice') }));
    for (const device of remotes) nodes.push(...renderRemote(device, query));
    nodes.push(el('p', { className: 'section-title', text: t('thisDevice') }));
  }

  if (backgroundError) nodes.unshift(el('p', { className: 'error-box', text: t('backgroundDown') }));
  if (state.snapshot) nodes.push(...renderSnapshot(state.snapshot, query, true));
  else nodes.push(renderEmpty());
  content.replaceChildren(...nodes);
}

/** No snapshot yet: explain, and offer the action as a real button rather than a hint. */
function renderEmpty(): HTMLElement {
  const button = smallButton(busy ? t('syncing') : t('takeSnapshot'), t('refreshNowHint'), () => void refresh(), 'primary');
  button.disabled = busy;
  return el('div', { className: 'empty' }, el('p', { className: 'muted', text: t('noSnapshot') }), button);
}

/** Bottom status bar: sync state at a glance. */
function renderStatus(): void {
  const target = document.getElementById('sync-state');
  if (!target) return;
  const status = state.syncStatus;
  let text = t('statusOff');
  let cls = 'status-off';
  if (state.sync && status?.lastError) {
    text = t('statusError');
    cls = 'status-err';
  } else if (state.sync) {
    const last = status?.lastPullAt ?? status?.lastPushAt;
    text = last ? t('statusSyncedAgo', timeAgo(last)) : t('statusPending');
    cls = last ? 'status-ok' : 'status-off';
  }
  target.textContent = text;
  target.className = cls;
}

async function load(): Promise<void> {
  [state, canCopyBookmarks] = await Promise.all([getLocal(...STATE_KEYS), api.permissions.contains(bookmarksPermission())]);
  render();
  renderStatus();
}

const refreshLabel = refreshButton.querySelector('span');

function setBusy(value: boolean): void {
  busy = value;
  refreshButton.disabled = value;
  refreshButton.classList.toggle('busy', value);
  if (refreshLabel) refreshLabel.textContent = value ? t('syncing') : t('refreshNow');
  render();
}

/** Ask the background for a snapshot + sync. A missing answer means the service worker is down. */
async function refresh(): Promise<void> {
  if (busy) return;
  setBusy(true);
  try {
    const answer = api.runtime.sendMessage<Message, { ok: boolean; error?: string } | undefined>({ type: MSG_SYNC_NOW });
    const timeout = new Promise<undefined>((resolve) => setTimeout(() => resolve(undefined), 30_000));
    const response = await Promise.race([answer, timeout]).catch(() => undefined);
    backgroundError = response === undefined;
    if (response && !response.ok) console.error('[tandem] refresh failed', response.error);
  } finally {
    setBusy(false);
  }
  await load();
}

filterInput.addEventListener('input', render);
refreshButton.addEventListener('click', () => void refresh());
document.getElementById('open-options')?.addEventListener('click', () => {
  void api.runtime.openOptionsPage();
  window.close();
});
api.storage.onChanged.addListener((changes, area) => {
  // Re-render only. Never trigger a sync from here: a sync writes storage, which would loop.
  if (area === 'local' && STATE_KEYS.some((k) => k in changes)) void load();
});

const version = document.getElementById('version');
if (version) version.textContent = `v${api.runtime.getManifest().version} · ${detectBrowser()}`;

// Show cached data immediately, then refresh in the background (cheap: unchanged remote = HTTP 304).
void load().then(() => {
  if (state.sync) void api.runtime.sendMessage({ type: MSG_SYNC_NOW }).catch(() => undefined);
});

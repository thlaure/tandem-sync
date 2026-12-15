import { api, detectBrowser } from '../lib/browser';
import { browserLabel, shortHost, timeAgo } from '../lib/format';
import { isStale } from '../lib/open';
import { countTabs, type Snapshot, type TabSnap } from '../lib/snapshot';
import { getLocal, setLocal, MSG_OPEN_WINDOW, MSG_REMOVE_DEVICE, MSG_SYNC_NOW, type LocalState, type Message } from '../lib/store';
import { focusTab, openTab } from '../background/open';
import { initTheme } from '../lib/theme';
import { diffExtensions, EMPTY_PREFS, sourceKey, type ExtensionPrefs, type MissingExtension } from '../lib/extensions';
import type { RemoteDevice } from '../lib/sync';

initTheme();

const content = document.getElementById('content') as HTMLElement;
const filterInput = document.getElementById('filter') as HTMLInputElement;
const refreshButton = document.getElementById('refresh') as HTMLButtonElement;

const STATE_KEYS = ['snapshot', 'remoteDevices', 'sync', 'syncStatus', 'extensionPrefs'] as const;
let state: Partial<Pick<LocalState, (typeof STATE_KEYS)[number]>> = {};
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
  const li = el('li', { className: 'tab clickable', title: `${own ? 'Switch to' : 'Open'} ${tab.url}` });
  li.tabIndex = 0;
  li.setAttribute('role', 'link');
  if (tab.pinned) li.append(el('span', { className: 'pin', text: '▲', title: 'Pinned' }));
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
    const button = el('button', { className: 'inline', text: 'open all', title: 'Open these tabs in a new window' });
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
  const button = el('button', { className: 'inline danger', text: 'remove', title: 'Delete this device from the sync gist' });
  button.type = 'button';
  let armed = false;
  button.addEventListener('click', () => {
    if (!armed) {
      armed = true;
      button.textContent = 'sure?';
      setTimeout(() => {
        armed = false;
        button.textContent = 'remove';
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
  const meta = ` · ${tabCount} tab${tabCount === 1 ? '' : 's'} · ${own ? 'changed' : 'updated'} ${timeAgo(snapshot.updatedAt)}${stale ? ' · stale' : ''}`;
  const title = el('h2', { text: own ? `${snapshot.deviceName} (this device)` : snapshot.deviceName });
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
    const label = `Window ${i + 1}${win.focused ? ' · current' : ''} (${tabs.length})`;
    const details = section(`${keyPrefix}-window-${i}`, windowSummary(label, own ? null : tabs), own || !!query);
    details.append(el('ul', { className: 'tabs' }, ...tabs.map((t) => renderTab(t, own))));
    nodes.push(details);
  });
  if (shown === 0) nodes.push(el('p', { className: 'muted', text: query ? 'No tab matches.' : 'No syncable tabs.' }));

  nodes.push(renderExtensions(snapshot, keyPrefix, own));
  return nodes;
}

function renderExtensions(snapshot: Snapshot, keyPrefix: string, own: boolean): Node {
  if (!snapshot.extensions) {
    if (!own) return document.createDocumentFragment();
    return el('p', { className: 'muted extensions-off' }, document.createTextNode('Extensions are not synced. '), optionsLink('Enable in settings'));
  }
  const details = section(`${keyPrefix}-extensions`, `Extensions (${snapshot.extensions.length})`, false);
  const items = snapshot.extensions.map((ext) =>
    el(
      'li',
      { className: ext.enabled ? 'ext' : 'ext disabled', title: ext.enabled ? ext.id : `${ext.id} (disabled)` },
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
  const li = el('li', { className: 'ext-missing', title: `${item.name}\nOn ${where}` });
  li.append(el('span', { className: 'tab-title', text: item.name }));
  const actions = el('span', { className: 'row-actions' });

  if (ignored) {
    actions.append(
      smallButton('unignore', 'Report it as missing again', () =>
        void savePrefs((p) => ({ ...p, ignored: p.ignored.filter((k) => k !== item.key) })),
      ),
    );
  } else {
    actions.append(
      smallButton('ignore', "Don't report it as missing on this device", () =>
        void savePrefs((p) => ({ ...p, ignored: [...new Set([...p.ignored, item.key])] })),
      ),
    );
    const mine = state.snapshot?.extensions ?? [];
    if (mine.length > 0) {
      const select = el('select', { className: 'inline', title: 'Already installed here under another name?' });
      select.append(el('option', { text: 'same as…' }), ...mine.map((e) => Object.assign(el('option', { text: e.name }), { value: e.id })));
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
      item.exact ? 'get' : 'search',
      item.exact ? `Open its store page (${item.installUrl})` : `Not from this browser's store: search for it (${item.installUrl})`,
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
  const nodes: Node[] = [el('p', { className: 'section-title', text: 'Extensions' })];
  const mine = state.snapshot.extensions;
  if (!mine) {
    nodes.push(el('p', { className: 'muted extensions-off' }, document.createTextNode('Compare with your other devices: '), optionsLink('enable extensions')));
    return nodes;
  }

  const diff = diffExtensions({ browser: state.snapshot.browser, extensions: mine }, others, state.extensionPrefs);
  if (diff.missing.length === 0) {
    nodes.push(el('p', { className: 'muted extensions-ok', text: '✓ Nothing missing here.' }));
  } else {
    const details = section('diff-missing', el('summary', {}, el('span', { className: 'missing-count', text: `${diff.missing.length} missing here` })), false);
    details.append(el('ul', { className: 'tabs' }, ...diff.missing.map((m) => renderMissing(m, false))));
    nodes.push(details);
  }
  if (diff.ignored.length > 0) {
    const details = section('diff-ignored', `${diff.ignored.length} ignored`, false);
    details.append(el('ul', { className: 'tabs' }, ...diff.ignored.map((m) => renderMissing(m, true))));
    nodes.push(details);
  }
  if (diff.onlyHere.length > 0) {
    const details = section('diff-only-here', `${diff.onlyHere.length} only on this device`, false);
    details.append(el('ul', { className: 'tabs' }, ...diff.onlyHere.map((e) => el('li', { className: 'ext' }, el('span', { className: 'tab-title', text: e.name })))));
    nodes.push(details);
  }
  return nodes;
}

function renderSyncBanner(): Node[] {
  if (!state.sync) {
    return [el('p', { className: 'sync-banner off' }, document.createTextNode('Sync is off. '), optionsLink('Set up sync'), document.createTextNode(' to see your other devices.'))];
  }
  const error = state.syncStatus?.lastError;
  if (error) return [el('p', { className: 'sync-banner err', text: `Sync failed: ${error.message}` })];
  return [];
}

function renderRemote(device: RemoteDevice, query: string): Node[] {
  if (device.ok) return renderSnapshot(device.snapshot, query, false);
  return [
    el(
      'section',
      { className: 'device remote' },
      el('h2', { text: `Unknown device (${device.deviceId.slice(0, 8)})` }, removeButton(device.deviceId)),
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
    nodes.push(el('p', { className: 'section-title', text: 'Other devices' }));
    if (remotes.length === 0) nodes.push(el('p', { className: 'muted', text: 'No other device yet. Install Tandem Sync on another browser and connect it with the same token and passphrase.' }));
    for (const device of remotes) nodes.push(...renderRemote(device, query));
    nodes.push(el('p', { className: 'section-title', text: 'This device' }));
  }

  if (state.snapshot) nodes.push(...renderSnapshot(state.snapshot, query, true));
  else nodes.push(el('p', { className: 'muted', text: 'No snapshot yet. Click ⟳ to take one.' }));
  content.replaceChildren(...nodes);
}

/** Bottom status bar: sync state at a glance. */
function renderStatus(): void {
  const target = document.getElementById('sync-state');
  if (!target) return;
  const status = state.syncStatus;
  let text = '○ sync off';
  let cls = 'status-off';
  if (state.sync && status?.lastError) {
    text = '● sync error';
    cls = 'status-err';
  } else if (state.sync) {
    const last = status?.lastPullAt ?? status?.lastPushAt;
    text = `● synced${last ? ` ${timeAgo(last)}` : ''}`;
    cls = 'status-ok';
  }
  target.textContent = text;
  target.className = cls;
}

async function load(): Promise<void> {
  state = await getLocal(...STATE_KEYS);
  render();
  renderStatus();
}

async function refresh(): Promise<void> {
  refreshButton.disabled = true;
  try {
    const response = (await api.runtime.sendMessage({ type: MSG_SYNC_NOW })) as { ok: boolean; error?: string } | undefined;
    if (response && !response.ok) console.error('[tandem] refresh failed', response.error);
  } finally {
    refreshButton.disabled = false;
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

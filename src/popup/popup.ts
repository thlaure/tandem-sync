import { api, detectBrowser } from '../lib/browser';
import { browserLabel, shortHost, timeAgo } from '../lib/format';
import { countTabs, type Snapshot, type TabSnap } from '../lib/snapshot';
import { getLocal, MSG_SYNC_NOW, type LocalState } from '../lib/store';
import type { RemoteDevice } from '../lib/sync';

const content = document.getElementById('content') as HTMLElement;
const filterInput = document.getElementById('filter') as HTMLInputElement;
const refreshButton = document.getElementById('refresh') as HTMLButtonElement;

let state: Partial<Pick<LocalState, 'snapshot' | 'remoteDevices' | 'sync' | 'syncStatus'>> = {};
/** Open/closed state of <details> sections, kept across re-renders (filter typing, live updates). */
const openState = new Map<string, boolean>();

function section(key: string, summary: string, defaultOpen: boolean): HTMLDetailsElement {
  const details = el('details', {}, el('summary', { text: summary }));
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

function renderTab(tab: TabSnap): HTMLLIElement {
  const li = el('li', { className: 'tab', title: tab.url });
  if (tab.pinned) li.append(el('span', { className: 'pin', text: '▲', title: 'Pinned' }));
  li.append(el('span', { className: 'tab-title', text: tab.title }), el('span', { className: 'host', text: shortHost(tab.url) }));
  return li;
}

function renderSnapshot(snapshot: Snapshot, query: string, own: boolean): Node[] {
  const nodes: Node[] = [];
  const keyPrefix = own ? 'own' : snapshot.deviceId;

  const meta = ` · ${countTabs(snapshot)} tabs · ${own ? 'changed' : 'updated'} ${timeAgo(snapshot.updatedAt)}`;
  nodes.push(
    el(
      'section',
      { className: own ? 'device' : 'device remote' },
      el('h2', { text: own ? `${snapshot.deviceName} (this device)` : snapshot.deviceName }),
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
    const details = section(`${keyPrefix}-window-${i}`, `Window ${i + 1}${win.focused ? ' · current' : ''} (${tabs.length})`, own || !!query);
    details.append(el('ul', { className: 'tabs' }, ...tabs.map(renderTab)));
    nodes.push(details);
  });
  if (shown === 0) nodes.push(el('p', { className: 'muted', text: query ? 'No tab matches.' : 'No syncable tabs.' }));

  nodes.push(renderExtensions(snapshot, keyPrefix, own));
  return nodes;
}

function renderExtensions(snapshot: Snapshot, keyPrefix: string, own: boolean): Node {
  if (!snapshot.extensions) {
    if (!own) return document.createDocumentFragment();
    const link = el('a', { text: 'Enable in settings' });
    link.href = '#';
    link.addEventListener('click', (event) => {
      event.preventDefault();
      void api.runtime.openOptionsPage();
    });
    return el('p', { className: 'muted extensions-off' }, document.createTextNode('Extensions are not synced. '), link);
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

function renderSyncBanner(): Node[] {
  if (!state.sync) {
    const link = el('a', { text: 'Set up sync' });
    link.href = '#';
    link.addEventListener('click', (event) => {
      event.preventDefault();
      void api.runtime.openOptionsPage();
    });
    return [el('p', { className: 'sync-banner off' }, document.createTextNode('Sync is off. '), link, document.createTextNode(' to see your other devices.'))];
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
      el('h2', { text: `Unknown device (${device.deviceId.slice(0, 8)})` }),
      el('p', { className: 'device-error', text: device.error }),
    ),
  ];
}

function render(): void {
  const query = filterInput.value.trim().toLowerCase();
  const nodes: Node[] = [...renderSyncBanner()];

  const remotes = state.remoteDevices ?? [];
  if (state.sync) {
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
  state = await getLocal('snapshot', 'remoteDevices', 'sync', 'syncStatus');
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
  if (area === 'local' && ['snapshot', 'remoteDevices', 'sync', 'syncStatus'].some((k) => k in changes)) void load();
});

const version = document.getElementById('version');
if (version) version.textContent = `v${api.runtime.getManifest().version} · ${detectBrowser()}`;

// Show cached data immediately, then refresh in the background (cheap: unchanged remote = HTTP 304).
void load().then(() => {
  if (state.sync) void api.runtime.sendMessage({ type: MSG_SYNC_NOW }).catch(() => undefined);
});

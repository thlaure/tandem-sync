import { api, detectBrowser } from '../lib/browser';
import { browserLabel, shortHost, timeAgo } from '../lib/format';
import { countTabs, type Snapshot, type TabSnap } from '../lib/snapshot';
import { getLocal, MSG_SNAPSHOT_NOW } from '../lib/store';

const content = document.getElementById('content') as HTMLElement;
const filterInput = document.getElementById('filter') as HTMLInputElement;
const refreshButton = document.getElementById('refresh') as HTMLButtonElement;

let current: Snapshot | undefined;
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
  if (tab.pinned) li.append(el('span', { className: 'pin', text: '📌', title: 'Pinned' }));
  li.append(el('span', { className: 'tab-title', text: tab.title }), el('span', { className: 'host', text: shortHost(tab.url) }));
  return li;
}

function renderSnapshot(snapshot: Snapshot, query: string): Node[] {
  const nodes: Node[] = [];

  const meta = `${browserLabel(snapshot.browser)} · ${countTabs(snapshot)} tabs · changed ${timeAgo(snapshot.updatedAt)}`;
  nodes.push(
    el('section', { className: 'device' }, el('h2', { text: `${snapshot.deviceName} (this device)` }), el('p', { className: 'muted', text: meta })),
  );

  let shown = 0;
  snapshot.windows.forEach((win, i) => {
    const tabs = win.tabs.filter((t) => matches(t, query));
    if (tabs.length === 0) return;
    shown += tabs.length;
    const details = section(`window-${i}`, `Window ${i + 1}${win.focused ? ' · current' : ''} (${tabs.length})`, true);
    details.append(el('ul', { className: 'tabs' }, ...tabs.map(renderTab)));
    nodes.push(details);
  });
  if (shown === 0) nodes.push(el('p', { className: 'muted', text: query ? 'No tab matches.' : 'No syncable tabs.' }));

  nodes.push(renderExtensions(snapshot));
  return nodes;
}

function renderExtensions(snapshot: Snapshot): Node {
  if (!snapshot.extensions) {
    const link = el('a', { text: 'Enable in settings' });
    link.href = '#';
    link.addEventListener('click', (event) => {
      event.preventDefault();
      void api.runtime.openOptionsPage();
    });
    return el('p', { className: 'muted extensions-off' }, document.createTextNode('Extensions are not synced. '), link);
  }
  const details = section('extensions', `Extensions (${snapshot.extensions.length})`, false);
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

function render(): void {
  if (!current) {
    content.replaceChildren(el('p', { className: 'muted', text: 'No snapshot yet. Click ⟳ to take one.' }));
    return;
  }
  content.replaceChildren(...renderSnapshot(current, filterInput.value.trim().toLowerCase()));
}

async function load(): Promise<void> {
  ({ snapshot: current } = await getLocal('snapshot'));
  render();
}

async function refresh(): Promise<void> {
  refreshButton.disabled = true;
  try {
    const response = (await api.runtime.sendMessage({ type: MSG_SNAPSHOT_NOW })) as { ok: boolean; error?: string } | undefined;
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
  if (area === 'local' && 'snapshot' in changes) void load();
});

const version = document.getElementById('version');
if (version) version.textContent = `v${api.runtime.getManifest().version} · ${detectBrowser()}`;

void load();

/**
 * Background: service worker on Chrome, event page on Firefox.
 *
 * Keeps this device's snapshot in storage.local up to date and, when sync is configured,
 * pushes it to the remote and pulls the other devices (see ./sync.ts):
 * - tab/window/extension/settings events → debounced (10 s) snapshot + sync;
 * - periodic alarm (15 min) as a safety net for missed events and to pull other devices;
 * - "dirty" flag in storage.session so a pending snapshot survives the worker being killed;
 * - retry alarm with exponential backoff after a failed sync.
 * All listeners are registered synchronously at top level so the browser can wake us.
 */
import { api } from '../lib/browser';
import { createDebouncer } from '../lib/debounce';
import { MSG_OPEN_WINDOW, MSG_REMOVE_DEVICE, MSG_SYNC_NOW, type Message } from '../lib/store';
import { collectAndStore, type CollectResult } from './collect';
import { openWindow } from './open';
import { removeDevice, RETRY_ALARM, runSync } from './sync';

const DEBOUNCE_MS = 10_000;
const ALARM = 'tandem/periodic-snapshot';
const ALARM_PERIOD_MIN = 15;

let running: Promise<CollectResult> | undefined;

/** Snapshot + sync; concurrent callers share the in-flight run. */
function snapshotNow(): Promise<CollectResult> {
  running ??= collectAndStore()
    .then(async (result) => {
      await api.storage.session.set({ dirty: false });
      await runSync(result.snapshot, result.hash);
      return result;
    })
    .finally(() => {
      running = undefined;
    });
  return running;
}

const debouncer = createDebouncer(() => {
  snapshotNow().catch((err) => console.error('[tandem] snapshot failed', err));
}, DEBOUNCE_MS);

function markDirty(): void {
  void api.storage.session.set({ dirty: true });
  debouncer.trigger();
}

// --- Tab & window events -----------------------------------------------------------------
api.tabs.onCreated.addListener(markDirty);
api.tabs.onRemoved.addListener(markDirty);
api.tabs.onMoved.addListener(markDirty);
api.tabs.onAttached.addListener(markDirty);
api.tabs.onDetached.addListener(markDirty);
api.tabs.onUpdated.addListener((_tabId, change) => {
  // Ignore loading/status/favicon/audible noise.
  if (change.url !== undefined || change.title !== undefined || change.pinned !== undefined) markDirty();
});
api.windows.onCreated.addListener(markDirty);
api.windows.onRemoved.addListener(markDirty);

// --- Extensions and bookmarks (optional permissions) ------------------------------------
// Their events only exist once the permission is granted. Chrome always exposes
// `chrome.management` (getSelf, uninstallSelf) but without its events, so check the events
// themselves: a throw here would kill the whole service worker.
type ChangeEvent = { addListener(callback: () => void): void } | undefined;
const watched = new Set<string>();

/** Listen to `required` (all must exist) plus `extra` (whichever exist), once per `key`. */
function watchOnce(key: string, required: ChangeEvent[], extra: ChangeEvent[] = []): void {
  if (watched.has(key) || required.some((event) => !event)) return;
  for (const event of [...required, ...extra]) event?.addListener(markDirty);
  watched.add(key);
}

function watchOptionalApis(): void {
  const m = api.management;
  watchOnce('management', [m?.onInstalled, m?.onUninstalled, m?.onEnabled, m?.onDisabled]);
  const b = api.bookmarks;
  // onChildrenReordered is Chrome-only.
  watchOnce('bookmarks', [b?.onCreated, b?.onRemoved, b?.onChanged, b?.onMoved], [b?.onChildrenReordered]);
}
watchOptionalApis();
api.permissions.onAdded.addListener(() => {
  watchOptionalApis();
  markDirty();
});
api.permissions.onRemoved.addListener(markDirty);

// --- Settings changes ------------------------------------------------------------------
api.storage.onChanged.addListener((changes, area) => {
  if (area !== 'local') return;
  if ('settings' in changes) debouncer.trigger();
  // Sync just connected/reconnected → publish and fetch right away.
  if ('sync' in changes && changes.sync?.newValue) void snapshotNow();
});

// --- Lifecycle & periodic safety net -----------------------------------------------------
api.runtime.onInstalled.addListener((details) => {
  void snapshotNow();
  // First install: open the settings page, which shows the welcome steps until sync is set up.
  if ((details.reason as string) === 'install') void api.runtime.openOptionsPage();
});
api.runtime.onStartup.addListener(() => void snapshotNow());
api.alarms.onAlarm.addListener((alarm) => {
  if (alarm.name === ALARM || alarm.name === RETRY_ALARM) void snapshotNow();
});
void api.alarms.get(ALARM).then((existing) => {
  if (!existing) void api.alarms.create(ALARM, { periodInMinutes: ALARM_PERIOD_MIN });
});

// --- Messages from popup / options -----------------------------------------------------
function handle(message: Message): Promise<unknown> | undefined {
  switch (message.type) {
    case MSG_SYNC_NOW:
      return snapshotNow().then((result) => ({ changed: result.changed }));
    case MSG_OPEN_WINDOW:
      return openWindow(message.tabs);
    case MSG_REMOVE_DEVICE:
      return removeDevice(message.deviceId);
    default:
      return undefined;
  }
}

api.runtime.onMessage.addListener((message: unknown, sender, sendResponse) => {
  // Only accept messages from our own pages.
  if (sender.id !== api.runtime.id || typeof (message as Message | null)?.type !== 'string') return undefined;
  const pending = handle(message as Message);
  if (!pending) return undefined;
  pending.then(
    (result) => sendResponse({ ok: true, result }),
    (err: unknown) => sendResponse({ ok: false, error: err instanceof Error ? err.message : String(err) }),
  );
  return true; // keep the channel open for the async response
});

// Worker restarted while a debounced snapshot was pending → resume it.
void api.storage.session.get('dirty').then(({ dirty }) => {
  if (dirty) debouncer.trigger();
});

/** Typed access to `storage.local`. Everything here stays on this device. */
import { api } from './browser';
import type { ExtensionPrefs } from './extensions';
import type { Snapshot } from './snapshot';
import type { RemoteDevice } from './sync';

export type Theme = 'system' | 'dark' | 'light';

export interface Settings {
  /** Empty = use the default name ("Chrome on macOS"). */
  deviceName: string;
  /** Exclusion patterns, see lib/exclusions.ts. */
  exclusions: string[];
  theme: Theme;
}

export const DEFAULT_SETTINGS: Settings = { deviceName: '', exclusions: [], theme: 'system' };

/** Merge a partial change into the stored settings (never drop fields owned by other controls). */
export async function updateSettings(change: Partial<Settings>): Promise<void> {
  await setLocal({ settings: { ...(await getSettings()), ...change } });
}

/** Connection to the remote store. Secrets live only in storage.local, never in storage.sync. */
export interface SyncConfig {
  backend: 'gist';
  token: string;
  gistId: string;
  /** Raw AES key bytes (base64), derived from the passphrase. The passphrase itself is never stored. */
  key: string;
  connectedAt: number;
}

export interface SyncStatus {
  lastPushAt?: number;
  lastPullAt?: number;
  lastError?: { message: string; at: number; retryable: boolean };
  retryAttempt: number;
}

export interface LocalState {
  deviceId: string;
  settings: Settings;
  snapshot: Snapshot;
  snapshotHash: string;
  sync: SyncConfig;
  syncStatus: SyncStatus;
  /** Hash of the last snapshot successfully uploaded (skip identical uploads). */
  lastPushedHash: string;
  /** Remote version (ETag) of the last pull (cheap "unchanged" checks). */
  remoteVersion: string;
  /** Decrypted snapshots of the other devices, cached for the popup. */
  remoteDevices: RemoteDevice[];
  /** Ignored / manually linked extensions for the "missing here" list (this device only). */
  extensionPrefs: ExtensionPrefs;
}

/** Keys to wipe when sync is disconnected. */
export const SYNC_KEYS = ['sync', 'syncStatus', 'lastPushedHash', 'remoteVersion', 'remoteDevices'] as const;

export async function getLocal<K extends keyof LocalState>(...keys: K[]): Promise<Partial<Pick<LocalState, K>>> {
  return (await api.storage.local.get(keys)) as Partial<Pick<LocalState, K>>;
}

export async function setLocal(values: Partial<LocalState>): Promise<void> {
  await api.storage.local.set(values);
}

export async function getSettings(): Promise<Settings> {
  const { settings } = await getLocal('settings');
  return { ...DEFAULT_SETTINGS, ...settings };
}

/** Message sent by UI pages: take a snapshot now, then push/pull if sync is configured. */
export const MSG_SYNC_NOW = 'tandem/sync-now';
/** Recreate a remote window (done in the background: the popup closes when the window opens). */
export const MSG_OPEN_WINDOW = 'tandem/open-window';
/** Remove another device's file from the remote (stale or undecryptable device). */
export const MSG_REMOVE_DEVICE = 'tandem/remove-device';

export type Message =
  | { type: typeof MSG_SYNC_NOW }
  | { type: typeof MSG_OPEN_WINDOW; tabs: import('./snapshot').TabSnap[] }
  | { type: typeof MSG_REMOVE_DEVICE; deviceId: string };

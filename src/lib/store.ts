/** Typed access to `storage.local`. Everything here stays on this device. */
import { api } from './browser';
import type { Snapshot } from './snapshot';

export interface Settings {
  /** Empty = use the default name ("Chrome on macOS"). */
  deviceName: string;
  /** Exclusion patterns, see lib/exclusions.ts. */
  exclusions: string[];
}

export const DEFAULT_SETTINGS: Settings = { deviceName: '', exclusions: [] };

export interface LocalState {
  deviceId: string;
  settings: Settings;
  snapshot: Snapshot;
  snapshotHash: string;
}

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

/** Message sent by UI pages to ask the background for an immediate snapshot. */
export const MSG_SNAPSHOT_NOW = 'tandem/snapshot-now';

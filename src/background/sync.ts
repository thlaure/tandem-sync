/**
 * Background sync runner: push own snapshot, pull others, record status, retry with backoff,
 * and show an error badge on the toolbar icon.
 */
import { api } from '../lib/browser';
import { fromBase64 } from '../lib/encoding';
import { GistRemote } from '../lib/remote/gist';
import { RemoteError, type Remote } from '../lib/remote/types';
import type { Snapshot } from '../lib/snapshot';
import { decodeDevices, deviceFile, encodeSnapshotWithinLimit, META_FILE } from '../lib/sync';
import { getLocal, setLocal, type SyncConfig, type SyncStatus } from '../lib/store';
import { t } from '../lib/i18n';

export const RETRY_ALARM = 'tandem/sync-retry';
const MAX_RETRIES = 6; // 1, 2, 4, 8, 16, 32 min

export function remoteFor(config: SyncConfig): Remote {
  return new GistRemote(config.token, config.gistId);
}

/** Retry delay in minutes for the n-th consecutive failure (0-based), or null to stop retrying. */
export function retryDelayMinutes(attempt: number): number | null {
  return attempt < MAX_RETRIES ? 2 ** attempt : null;
}

async function push(remote: Remote, key: Uint8Array<ArrayBuffer>, snapshot: Snapshot, hash: string): Promise<void> {
  const { lastPushedHash } = await getLocal('lastPushedHash');
  if (hash === lastPushedHash) return;
  await remote.putFile(deviceFile(snapshot.deviceId), await encodeSnapshotWithinLimit(key, snapshot));
  await setLocal({ lastPushedHash: hash });
}

async function pull(remote: Remote, key: Uint8Array<ArrayBuffer>, ownDeviceId: string): Promise<void> {
  const { remoteVersion } = await getLocal('remoteVersion');
  const state = await remote.pull(remoteVersion);
  if (!state) return; // unchanged
  if (!(META_FILE in state.files)) throw new RemoteError('invalid', t('errNoMeta', META_FILE));
  const remoteDevices = await decodeDevices(key, state.files, ownDeviceId);
  await setLocal({ remoteDevices, remoteVersion: state.version });
}

async function setBadge(error: string | undefined): Promise<void> {
  await api.action.setBadgeText({ text: error ? '!' : '' });
  if (error) await api.action.setBadgeBackgroundColor({ color: '#d93025' });
  await api.action.setTitle({ title: error ? `${t('extName')} — ${error}` : t('extName') });
}

/**
 * Push (if `snapshot` given and changed) then pull. Never throws: failures are recorded in
 * `syncStatus`, shown as a badge, and retried with exponential backoff when retryable.
 */
export async function runSync(snapshot: Snapshot, hash: string): Promise<void> {
  const { sync, syncStatus } = await getLocal('sync', 'syncStatus');
  if (!sync) return;
  const status: SyncStatus = { retryAttempt: 0, ...syncStatus };
  const remote = remoteFor(sync);
  const key = fromBase64(sync.key);

  try {
    await push(remote, key, snapshot, hash);
    status.lastPushAt = Date.now();
    await pull(remote, key, snapshot.deviceId);
    status.lastPullAt = Date.now();
    delete status.lastError;
    status.retryAttempt = 0;
    await api.alarms.clear(RETRY_ALARM);
    await setBadge(undefined);
  } catch (err) {
    const retryable = err instanceof RemoteError ? err.retryable : false;
    const message = err instanceof Error ? err.message : String(err);
    status.lastError = { message, at: Date.now(), retryable };
    const delay = retryable ? retryDelayMinutes(status.retryAttempt) : null;
    if (delay !== null) {
      status.retryAttempt += 1;
      await api.alarms.create(RETRY_ALARM, { delayInMinutes: delay });
    }
    await setBadge(message);
    console.warn('[tandem] sync failed', err);
  }
  await setLocal({ syncStatus: status });
}

/** Delete another device's file from the remote and drop it from the local cache. */
export async function removeDevice(deviceId: string): Promise<void> {
  const { sync, remoteDevices, deviceId: ownId } = await getLocal('sync', 'remoteDevices', 'deviceId');
  if (!sync) return;
  if (deviceId === ownId) throw new Error(t('errRemoveSelf'));
  await remoteFor(sync).removeFile(deviceFile(deviceId));
  await setLocal({ remoteDevices: (remoteDevices ?? []).filter((d) => d.deviceId !== deviceId) });
}

export async function clearBadge(): Promise<void> {
  await setBadge(undefined);
}

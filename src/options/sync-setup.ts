/** Sync section of the options page: connect (find or create the gist), status, disconnect. */
import { api } from '../lib/browser';
import { toBase64 } from '../lib/encoding';
import { timeAgo } from '../lib/format';
import { GIST_ORIGIN, GistRemote } from '../lib/remote/gist';
import { RemoteError } from '../lib/remote/types';
import { getLocal, MSG_SYNC_NOW, setLocal, SYNC_KEYS, type SyncConfig } from '../lib/store';
import { createMeta, deviceFile, META_FILE, PassphraseError, unlockMeta } from '../lib/sync';

const $ = <T extends HTMLElement>(id: string) => document.getElementById(id) as T;

const connected = $<HTMLElement>('sync-connected');
const setup = $<HTMLFormElement>('sync-setup');
const token = $<HTMLInputElement>('token');
const passphrase = $<HTMLInputElement>('passphrase');
const passphrase2 = $<HTMLInputElement>('passphrase2');
const connectButton = $<HTMLButtonElement>('connect');
const setupStatus = $<HTMLElement>('setup-status');
const setupError = $<HTMLElement>('setup-error');

const MIN_PASSPHRASE = 10;
const HOST_PERMISSION: chrome.permissions.Permissions = { origins: [GIST_ORIGIN] };

/** Find the existing sync gist (verify passphrase) or create a new one. */
async function connect(tokenValue: string, pass: string): Promise<SyncConfig> {
  setupStatus.textContent = 'Looking for your sync gist…';
  const existing = await GistRemote.find(tokenValue);
  let gistId: string;
  let key: Uint8Array<ArrayBuffer>;

  if (existing) {
    setupStatus.textContent = 'Found it. Checking passphrase…';
    const files = await new GistRemote(tokenValue, existing).pull();
    const meta = files?.files[META_FILE];
    if (!meta) throw new Error(`The sync gist is missing ${META_FILE}. Delete it on GitHub and connect again.`);
    key = await unlockMeta(meta, pass);
    gistId = existing;
  } else {
    setupStatus.textContent = 'Creating your private sync gist…';
    const created = await createMeta(pass);
    key = created.key;
    gistId = await GistRemote.create(tokenValue, { [META_FILE]: JSON.stringify(created.meta, null, 2) });
  }
  return { backend: 'gist', token: tokenValue, gistId, key: toBase64(key), connectedAt: Date.now() };
}

function describeError(err: unknown): string {
  if (err instanceof PassphraseError || err instanceof RemoteError) return err.message;
  return err instanceof Error ? err.message : String(err);
}

setup.addEventListener('submit', (event) => {
  event.preventDefault();
  setupError.textContent = '';
  if (passphrase.value.length < MIN_PASSPHRASE) {
    setupError.textContent = `The passphrase must have at least ${MIN_PASSPHRASE} characters.`;
    return;
  }
  if (passphrase.value !== passphrase2.value) {
    setupError.textContent = "The two passphrases don't match.";
    return;
  }
  // Must be called synchronously inside the user gesture (Firefox).
  const permission = api.permissions.request(HOST_PERMISSION);

  void (async () => {
    connectButton.disabled = true;
    try {
      if (!(await permission)) throw new Error('Tandem Sync needs access to api.github.com to sync.');
      const config = await connect(token.value.trim(), passphrase.value);
      // Fresh state: force a full upload and download.
      await api.storage.local.remove(['lastPushedHash', 'remoteVersion', 'remoteDevices', 'syncStatus']);
      await setLocal({ sync: config });
      token.value = passphrase.value = passphrase2.value = '';
      setupStatus.textContent = '';
    } catch (err) {
      setupStatus.textContent = '';
      setupError.textContent = describeError(err);
    } finally {
      connectButton.disabled = false;
    }
  })();
});

$<HTMLButtonElement>('sync-now').addEventListener('click', () => {
  const status = $<HTMLElement>('sync-status');
  status.textContent = 'Syncing…';
  void api.runtime
    .sendMessage({ type: MSG_SYNC_NOW })
    .catch(() => undefined)
    .finally(() => (status.textContent = ''));
});

$<HTMLButtonElement>('disconnect').addEventListener('click', () => {
  const ok = confirm(
    'Disconnect this device?\n\nIts tabs are removed from the sync gist. Your other devices are not affected.',
  );
  if (!ok) return;
  void (async () => {
    const { sync, deviceId } = await getLocal('sync', 'deviceId');
    if (sync && deviceId) {
      await new GistRemote(sync.token, sync.gistId).removeFile(deviceFile(deviceId)).catch((err) => {
        console.warn('[tandem] could not remove device file', err);
      });
    }
    await api.storage.local.remove([...SYNC_KEYS]);
    await api.action.setBadgeText({ text: '' });
  })();
});

async function render(): Promise<void> {
  const { sync, syncStatus, remoteDevices } = await getLocal('sync', 'syncStatus', 'remoteDevices');
  connected.hidden = !sync;
  setup.hidden = !!sync;
  if (!sync) return;

  $<HTMLAnchorElement>('gist-link').href = `https://gist.github.com/${sync.gistId}`;
  const others = remoteDevices?.length ?? 0;
  const parts = [`${others} other device${others === 1 ? '' : 's'}`];
  if (syncStatus?.lastPushAt) parts.push(`last upload ${timeAgo(syncStatus.lastPushAt)}`);
  if (syncStatus?.lastPullAt) parts.push(`last check ${timeAgo(syncStatus.lastPullAt)}`);
  $<HTMLElement>('sync-info').textContent = parts.join(' · ');
  $<HTMLElement>('sync-error').textContent = syncStatus?.lastError
    ? `Last sync failed ${timeAgo(syncStatus.lastError.at)}: ${syncStatus.lastError.message}` +
      (syncStatus.lastError.retryable ? ' (will retry automatically)' : '')
    : '';
}

api.storage.onChanged.addListener((changes, area) => {
  if (area === 'local' && ('sync' in changes || 'syncStatus' in changes || 'remoteDevices' in changes)) void render();
});

void render();

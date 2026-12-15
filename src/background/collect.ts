/** Glue between browser APIs and the pure snapshot builder. */
import { api, detectBrowser, extensionsPermission, type BrowserFamily } from '../lib/browser';
import { compileExclusions } from '../lib/exclusions';
import { defaultDeviceName } from '../lib/format';
import { buildSnapshot, hashSnapshot, type RawExtension, type Snapshot } from '../lib/snapshot';
import { getLocal, getSettings, setLocal, type Settings } from '../lib/store';

let deviceIdPromise: Promise<string> | undefined;

/** Stable random id for this browser profile, created on first use. */
function getDeviceId(): Promise<string> {
  deviceIdPromise ??= (async () => {
    const { deviceId } = await getLocal('deviceId');
    if (deviceId) return deviceId;
    const id = crypto.randomUUID();
    await setLocal({ deviceId: id });
    return id;
  })();
  return deviceIdPromise;
}

async function resolveDeviceName(settings: Settings, browser: BrowserFamily): Promise<string> {
  if (settings.deviceName.trim()) return settings.deviceName.trim();
  const { os } = await api.runtime.getPlatformInfo();
  return defaultDeviceName(browser, os);
}

/** Installed extensions, or `null` if the optional `management` permission is not granted. */
async function getExtensions(): Promise<RawExtension[] | null> {
  const granted = await api.permissions.contains(extensionsPermission());
  if (!granted || !api.management) return null;
  return api.management.getAll();
}

export interface CollectResult {
  snapshot: Snapshot;
  hash: string;
  changed: boolean;
}

/** Build the current snapshot; persist it only if its content changed. */
export async function collectAndStore(): Promise<CollectResult> {
  const browser = detectBrowser();
  const [settings, deviceId, windows, extensions] = await Promise.all([
    getSettings(),
    getDeviceId(),
    api.windows.getAll({ populate: true, windowTypes: ['normal'] }),
    getExtensions(),
  ]);

  const snapshot = buildSnapshot({
    device: { id: deviceId, name: await resolveDeviceName(settings, browser) },
    browser,
    windows,
    extensions,
    selfId: api.runtime.id,
    isExcluded: compileExclusions(settings.exclusions),
    now: Date.now(),
  });

  const hash = await hashSnapshot(snapshot);
  const { snapshotHash, snapshot: previous } = await getLocal('snapshotHash', 'snapshot');
  if (hash === snapshotHash && previous) return { snapshot: previous, hash, changed: false };

  await setLocal({ snapshot, snapshotHash: hash });
  return { snapshot, hash, changed: true };
}

/**
 * Sync protocol on top of a Remote (pure logic, no browser storage).
 *
 * Files in the remote:
 *   tandem.json          — Meta: KDF parameters + salt + an encrypted check value
 *   device-<uuid>.json   — encrypted Snapshot of one device
 */
import { DecryptError, deriveKeyBytes, newSalt, openJson, PBKDF2_ITERATIONS, sealJson } from './crypto';
import { fromBase64, toBase64 } from './encoding';
import { SNAPSHOT_SCHEMA, type Snapshot } from './snapshot';
import { t } from './i18n';

export const META_FILE = 'tandem.json';
const DEVICE_FILE_RE = /^device-([A-Za-z0-9-]+)\.json$/;
const CHECK_AAD = 'tandem:v1:check';
const CHECK_VALUE = 'tandem-sync';

export interface Meta {
  v: 1;
  kdf: { name: 'PBKDF2'; hash: 'SHA-256'; iterations: number; salt: string };
  /** Encrypted CHECK_VALUE: lets a new device verify the passphrase before writing anything. */
  check: string;
}

export class PassphraseError extends Error {
  override name = 'PassphraseError';
}

export function deviceFile(deviceId: string): string {
  return `device-${deviceId}.json`;
}

function deviceAad(deviceId: string): string {
  return `tandem:v1:device:${deviceId}`;
}

/** First device: new salt, derive key, build meta. */
export async function createMeta(
  passphrase: string,
  iterations: number = PBKDF2_ITERATIONS,
): Promise<{ meta: Meta; key: Uint8Array<ArrayBuffer> }> {
  const salt = newSalt();
  const key = await deriveKeyBytes(passphrase, salt, iterations);
  const meta: Meta = {
    v: 1,
    kdf: { name: 'PBKDF2', hash: 'SHA-256', iterations, salt: toBase64(salt) },
    check: await sealJson(key, CHECK_VALUE, CHECK_AAD),
  };
  return { meta, key };
}

export function parseMeta(content: string): Meta {
  const meta = JSON.parse(content) as Meta;
  if (meta?.v !== 1 || meta.kdf?.name !== 'PBKDF2' || typeof meta.kdf.salt !== 'string' || typeof meta.check !== 'string') {
    throw new Error(t('errUnsupportedMeta'));
  }
  return meta;
}

/** Joining device: derive the key from the stored salt and verify it against the check value. */
export async function unlockMeta(metaContent: string, passphrase: string): Promise<Uint8Array<ArrayBuffer>> {
  const meta = parseMeta(metaContent);
  const key = await deriveKeyBytes(passphrase, fromBase64(meta.kdf.salt), meta.kdf.iterations);
  try {
    if ((await openJson<string>(key, meta.check, CHECK_AAD)) === CHECK_VALUE) return key;
  } catch (err) {
    if (!(err instanceof DecryptError)) throw err;
  }
  throw new PassphraseError(t('errPassphraseWrong'));
}

export function encodeSnapshot(key: Uint8Array<ArrayBuffer>, snapshot: Snapshot): Promise<string> {
  return sealJson(key, snapshot, deviceAad(snapshot.deviceId));
}

/**
 * GitHub returns files over 1 MB truncated, which other devices could not decrypt. Stay well under:
 * if the encrypted snapshot is too big, publish it without the bookmark links (count kept, flagged
 * as truncated) so tabs and extensions still sync.
 */
export const MAX_DEVICE_FILE_BYTES = 900_000;

export async function encodeSnapshotWithinLimit(
  key: Uint8Array<ArrayBuffer>,
  snapshot: Snapshot,
  maxBytes: number = MAX_DEVICE_FILE_BYTES,
): Promise<string> {
  const full = await encodeSnapshot(key, snapshot);
  if (full.length <= maxBytes || !snapshot.bookmarks) return full;
  return encodeSnapshot(key, { ...snapshot, bookmarks: { roots: [], count: snapshot.bookmarks.count, truncated: true } });
}

export type RemoteDevice =
  | { deviceId: string; ok: true; snapshot: Snapshot }
  | { deviceId: string; ok: false; error: string };

/** Decrypt every other device's file. One bad file never hides the others. */
export async function decodeDevices(
  key: Uint8Array<ArrayBuffer>,
  files: Record<string, string>,
  ownDeviceId: string,
): Promise<RemoteDevice[]> {
  const devices: RemoteDevice[] = [];
  for (const [name, content] of Object.entries(files)) {
    const deviceId = DEVICE_FILE_RE.exec(name)?.[1];
    if (!deviceId || deviceId === ownDeviceId) continue;
    try {
      const snapshot = await openJson<Snapshot>(key, content, deviceAad(deviceId));
      if (snapshot.schema !== SNAPSHOT_SCHEMA || snapshot.deviceId !== deviceId) {
        devices.push({ deviceId, ok: false, error: t('errIncompatible') });
      } else {
        devices.push({ deviceId, ok: true, snapshot });
      }
    } catch (err) {
      devices.push({ deviceId, ok: false, error: err instanceof Error ? err.message : String(err) });
    }
  }
  // Most recently updated first; broken entries last.
  return devices.sort((a, b) => (b.ok ? b.snapshot.updatedAt : -1) - (a.ok ? a.snapshot.updatedAt : -1));
}

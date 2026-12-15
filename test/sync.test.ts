import { describe, expect, it } from 'vitest';
import { retryDelayMinutes } from '../src/background/sync';
import { sealJson } from '../src/lib/crypto';
import { SNAPSHOT_SCHEMA, type Snapshot } from '../src/lib/snapshot';
import { createMeta, decodeDevices, deviceFile, encodeSnapshot, META_FILE, PassphraseError, unlockMeta } from '../src/lib/sync';

const FAST = 1_000;

const snap = (deviceId: string, updatedAt: number): Snapshot => ({
  schema: SNAPSHOT_SCHEMA,
  deviceId,
  deviceName: `Device ${deviceId}`,
  browser: 'firefox',
  updatedAt,
  windows: [{ focused: true, tabs: [{ url: 'https://a.com', title: 'A', pinned: false }] }],
});

describe('meta / passphrase', () => {
  it('a second device unlocks with the same passphrase and gets the same key', async () => {
    const { meta, key } = await createMeta('my long passphrase', FAST);
    expect(meta.kdf).toMatchObject({ name: 'PBKDF2', hash: 'SHA-256', iterations: FAST });
    expect(await unlockMeta(JSON.stringify(meta), 'my long passphrase')).toEqual(key);
  });

  it('rejects a wrong passphrase with PassphraseError', async () => {
    const { meta } = await createMeta('my long passphrase', FAST);
    await expect(unlockMeta(JSON.stringify(meta), 'another passphrase')).rejects.toBeInstanceOf(PassphraseError);
  });

  it('rejects an unknown meta format', async () => {
    await expect(unlockMeta('{"v":9}', 'x')).rejects.toThrow('Unsupported');
  });
});

describe('decodeDevices', () => {
  it('decodes other devices, skips own device and non-device files, newest first', async () => {
    const { meta, key } = await createMeta('passphrase-123', FAST);
    const files = {
      [META_FILE]: JSON.stringify(meta),
      [deviceFile('own')]: await encodeSnapshot(key, snap('own', 50)),
      [deviceFile('old')]: await encodeSnapshot(key, snap('old', 10)),
      [deviceFile('new')]: await encodeSnapshot(key, snap('new', 20)),
      'README.md': 'hello',
    };
    const devices = await decodeDevices(key, files, 'own');
    expect(devices.map((d) => d.deviceId)).toEqual(['new', 'old']);
    expect(devices[0]).toMatchObject({ ok: true, snapshot: { deviceName: 'Device new' } });
  });

  it('reports undecryptable devices without hiding the others', async () => {
    const a = await createMeta('passphrase-one', FAST);
    const b = await createMeta('passphrase-two', FAST);
    const files = {
      [deviceFile('good')]: await encodeSnapshot(a.key, snap('good', 1)),
      [deviceFile('foreign')]: await encodeSnapshot(b.key, snap('foreign', 2)),
    };
    const devices = await decodeDevices(a.key, files, 'me');
    expect(devices).toEqual([
      expect.objectContaining({ deviceId: 'good', ok: true }),
      expect.objectContaining({ deviceId: 'foreign', ok: false, error: expect.stringContaining('passphrase') }),
    ]);
  });

  it('rejects a blob copied into another device file (aad binding) and mismatched ids', async () => {
    const { key } = await createMeta('passphrase-123', FAST);
    const blobOfA = await encodeSnapshot(key, snap('a', 1));
    // Same key, but sealed for device "a": cannot be replayed as device "b".
    expect((await decodeDevices(key, { [deviceFile('b')]: blobOfA }, 'me'))[0]).toMatchObject({ ok: false });
    // Correct aad for "c" but content claims to be device "x".
    const lying = await sealJson(key, snap('x', 1), 'tandem:v1:device:c');
    expect((await decodeDevices(key, { [deviceFile('c')]: lying }, 'me'))[0]).toMatchObject({
      ok: false,
      error: expect.stringContaining('incompatible'),
    });
  });
});

describe('retryDelayMinutes', () => {
  it('backs off exponentially then gives up', () => {
    expect([0, 1, 2, 3, 4, 5].map(retryDelayMinutes)).toEqual([1, 2, 4, 8, 16, 32]);
    expect(retryDelayMinutes(6)).toBeNull();
  });
});

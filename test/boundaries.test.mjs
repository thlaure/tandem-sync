import { expect, it } from 'vitest';
import { buildBookmarks } from '../src/lib/bookmarks';
import { parseImport, EXPORT_FORMAT } from '../src/lib/backup';
import { buildSnapshot } from '../src/lib/snapshot';
import { browserLabel } from '../src/lib/format';
import { storePair } from '../src/lib/storePairs';
import { matchKey } from '../src/lib/extensions';
import { GistRemote } from '../src/lib/remote/gist';
import { createMeta, unlockMeta } from '../src/lib/sync';
import { sealJson } from '../src/lib/crypto';

it('handles incomplete trees and ignores managed roots', () => {
  const tree = [{}, { children: [
    { id: 'unknown', children: [{ title: '', url: 'https://ok.test' }] },
    { id: '2' }, { id: '3', unmodifiable: 'managed', children: [{ title: 'Private', url: 'https://private.test' }] },
  ] }];
  const bookmarks = buildBookmarks(tree, () => false);
  expect(bookmarks.count).toBe(1);
  expect(bookmarks.roots[0].children[0].title).toBe('https://ok.test');
});

it('drops malformed backup fields while preserving valid links', () => {
  const parse = (extensionPrefs) => parseImport(JSON.stringify({ v: 1, format: EXPORT_FORMAT, extensionPrefs }));
  expect(parse({}).extensionPrefs).toEqual({ ignored: [], links: {} });
  expect(parse({ links: { a: 12, b: 'ok' } }).extensionPrefs.links).toEqual({ b: 'ok' });
});

it('handles unpopulated windows and extensions with no known store', () => {
  const data = buildSnapshot({
    device: { id: 'a', name: 'Desk' }, browser: 'other', selfId: 'test',
    windows: [{}, { tabs: [{ pinned: false }] }], isExcluded: () => false,
    extensions: [{ type: 'extension', id: 'x', homepageUrl: 'https://example.org' }],
  });
  expect(data.extensions[0].homepageUrl).toBe('https://example.org');
  expect(data.extensions[0].storeUrl).toBeUndefined();
  expect(data.windows[0].tabs[0].title).toBe('');
  expect(browserLabel('other')).toBeTruthy();
  expect(storePair('other', 'x')).toBeUndefined();
  expect(matchKey('Extension')).toBe('extension');
});

it('handles missing Gist files and omitted content', async () => {
  const remote = new GistRemote('test', 'id', async () => Response.json({ files: { deleted: null, empty: {} } }));
  expect(await remote.pull()).toEqual({ version: '', files: { empty: '' } });
});

it('rejects a validly encrypted but incorrect passphrase check value', async () => {
  const { meta, key } = await createMeta('secret', 10);
  meta.check = await sealJson(key, 'unexpected', 'tandem:v1:check');
  await expect(unlockMeta(JSON.stringify(meta), 'secret')).rejects.toThrow();
});

it('distinguishes a decompression failure from a bad password and isolates failed devices', async () => {
  const { vi } = await import('vitest');
  const encoding = await import('../src/lib/encoding');
  const { decodeDevices, encodeSnapshot } = await import('../src/lib/sync');
  const { meta, key } = await createMeta('test', 10);
  const good = await encodeSnapshot(key, { schema: 1, deviceId: 'desk', updatedAt: 1 });
  const broken = await encodeSnapshot(key, { schema: 1, deviceId: 'phone', updatedAt: 2 });
  const gunzip = vi.spyOn(encoding, 'gunzip');
  try {
    gunzip.mockRejectedValueOnce(new Error('corrupt stream'));
    await expect(unlockMeta(JSON.stringify(meta), 'test')).rejects.toThrow('corrupt stream');
    gunzip.mockRejectedValueOnce('bad archive');
    const result = await decodeDevices(key, { 'device-phone.json': broken, 'device-desk.json': good }, 'here');
    expect(result.map((entry) => entry.deviceId)).toEqual(['desk', 'phone']);
    expect(result[1]).toMatchObject({ ok: false, error: 'bad archive' });
  } finally {
    gunzip.mockRestore();
  }
});

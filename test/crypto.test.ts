import { describe, expect, it } from 'vitest';
import { DecryptError, deriveKeyBytes, newSalt, openJson, sealJson } from '../src/lib/crypto';
import { fromBase64, gunzip, gzip, toBase64 } from '../src/lib/encoding';

const FAST = 1_000; // PBKDF2 iterations for tests

describe('encoding', () => {
  it('base64 round-trips arbitrary bytes, including large buffers', () => {
    const bytes = Uint8Array.from({ length: 100_000 }, (_, i) => (i * 7919) % 256);
    expect(fromBase64(toBase64(bytes))).toEqual(bytes);
  });

  it('gzip round-trips and compresses repetitive data', async () => {
    const text = new TextEncoder().encode('https://example.com/'.repeat(500));
    const packed = await gzip(text);
    expect(packed.length).toBeLessThan(text.length / 10);
    expect(await gunzip(packed)).toEqual(text);
  });
});

describe('crypto', () => {
  it('derives the same key from the same passphrase and salt, different otherwise', async () => {
    const salt = newSalt();
    const a = await deriveKeyBytes('correct horse battery', salt, FAST);
    expect(a).toHaveLength(32);
    expect(await deriveKeyBytes('correct horse battery', salt, FAST)).toEqual(a);
    expect(await deriveKeyBytes('correct horse batterY', salt, FAST)).not.toEqual(a);
    expect(await deriveKeyBytes('correct horse battery', newSalt(), FAST)).not.toEqual(a);
  });

  it('seals and opens JSON', async () => {
    const key = await deriveKeyBytes('pw-pw-pw-pw', newSalt(), FAST);
    const value = { tabs: ['https://a.com', 'https://b.com'], n: 3 };
    const sealed = await sealJson(key, value, 'aad-1');
    expect(sealed).not.toContain('a.com'); // ciphertext only
    expect(await openJson(key, sealed, 'aad-1')).toEqual(value);
  });

  it('uses a fresh IV for every seal', async () => {
    const key = await deriveKeyBytes('pw-pw-pw-pw', newSalt(), FAST);
    expect(await sealJson(key, 'x', 'a')).not.toBe(await sealJson(key, 'x', 'a'));
  });

  it('rejects wrong key, wrong aad, tampering and garbage with DecryptError', async () => {
    const salt = newSalt();
    const key = await deriveKeyBytes('right passphrase', salt, FAST);
    const wrong = await deriveKeyBytes('wrong passphrase', salt, FAST);
    const sealed = await sealJson(key, { a: 1 }, 'file-a');

    await expect(openJson(wrong, sealed, 'file-a')).rejects.toBeInstanceOf(DecryptError);
    await expect(openJson(key, sealed, 'file-b')).rejects.toBeInstanceOf(DecryptError);

    const env = JSON.parse(sealed) as { ct: string };
    const ct = fromBase64(env.ct);
    ct[0] = (ct[0] ?? 0) ^ 1;
    const tampered = JSON.stringify({ ...env, ct: toBase64(ct) });
    await expect(openJson(key, tampered, 'file-a')).rejects.toBeInstanceOf(DecryptError);

    await expect(openJson(key, 'not json', 'file-a')).rejects.toBeInstanceOf(DecryptError);
    await expect(openJson(key, '{"v":2}', 'file-a')).rejects.toBeInstanceOf(DecryptError);
  });
});

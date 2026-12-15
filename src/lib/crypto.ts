/**
 * End-to-end encryption (SPEC §7). WebCrypto only.
 *
 * key      = PBKDF2-SHA256(passphrase, salt, 600 000 iterations) → 256-bit AES-GCM key
 * envelope = { v: 1, iv, ct } with ct = AES-GCM(gzip(JSON(value)), aad)
 *
 * `aad` (additional authenticated data) binds a ciphertext to its role/file name, so a blob
 * copied into another device's file fails to decrypt instead of being silently accepted.
 */
import { fromBase64, gunzip, gzip, toBase64 } from './encoding';

export const PBKDF2_ITERATIONS = 600_000;
const IV_BYTES = 12;

export class DecryptError extends Error {
  override name = 'DecryptError';
}

export interface Envelope {
  v: 1;
  iv: string;
  ct: string;
}

export function newSalt(): Uint8Array<ArrayBuffer> {
  return crypto.getRandomValues(new Uint8Array(16));
}

/** Derive raw key bytes from a passphrase. Slow on purpose (~0.5 s). */
export async function deriveKeyBytes(
  passphrase: string,
  salt: Uint8Array<ArrayBuffer>,
  iterations: number = PBKDF2_ITERATIONS,
): Promise<Uint8Array<ArrayBuffer>> {
  const material = await crypto.subtle.importKey(
    'raw',
    new TextEncoder().encode(passphrase.normalize('NFC')),
    'PBKDF2',
    false,
    ['deriveBits'],
  );
  const bits = await crypto.subtle.deriveBits({ name: 'PBKDF2', hash: 'SHA-256', salt, iterations }, material, 256);
  return new Uint8Array(bits);
}

function importAesKey(keyBytes: Uint8Array<ArrayBuffer>): Promise<CryptoKey> {
  return crypto.subtle.importKey('raw', keyBytes, 'AES-GCM', false, ['encrypt', 'decrypt']);
}

/** JSON value → gzip → AES-GCM → envelope JSON string. */
export async function sealJson(keyBytes: Uint8Array<ArrayBuffer>, value: unknown, aad: string): Promise<string> {
  const key = await importAesKey(keyBytes);
  const iv = crypto.getRandomValues(new Uint8Array(IV_BYTES));
  const plain = await gzip(new TextEncoder().encode(JSON.stringify(value)));
  const ct = await crypto.subtle.encrypt({ name: 'AES-GCM', iv, additionalData: new TextEncoder().encode(aad) }, key, plain);
  const envelope: Envelope = { v: 1, iv: toBase64(iv), ct: toBase64(new Uint8Array(ct)) };
  return JSON.stringify(envelope);
}

/** Inverse of sealJson. Throws DecryptError on wrong key, tampering, wrong aad or bad format. */
export async function openJson<T>(keyBytes: Uint8Array<ArrayBuffer>, content: string, aad: string): Promise<T> {
  let envelope: Envelope;
  try {
    envelope = JSON.parse(content) as Envelope;
    if (envelope.v !== 1 || typeof envelope.iv !== 'string' || typeof envelope.ct !== 'string') throw new Error();
  } catch {
    throw new DecryptError('Not a Tandem Sync envelope');
  }
  const key = await importAesKey(keyBytes);
  let plain: ArrayBuffer;
  try {
    plain = await crypto.subtle.decrypt(
      { name: 'AES-GCM', iv: fromBase64(envelope.iv), additionalData: new TextEncoder().encode(aad) },
      key,
      fromBase64(envelope.ct),
    );
  } catch {
    throw new DecryptError('Cannot decrypt (different passphrase?)');
  }
  return JSON.parse(new TextDecoder().decode(await gunzip(new Uint8Array(plain)))) as T;
}

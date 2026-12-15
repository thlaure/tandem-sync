/// <reference types="node" />
// Node types only here: this test scans the source tree; the extension code itself must not see them.
import { readdirSync, readFileSync, statSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import en from '../src/_locales/en/messages.json';
import fr from '../src/_locales/fr/messages.json';
import { t, tn } from '../src/lib/i18n';

function files(dir: string): string[] {
  return readdirSync(dir).flatMap((name) => {
    const path = join(dir, name);
    if (statSync(path).isDirectory()) return name === '_locales' ? [] : files(path);
    return /\.(ts|html|json)$/.test(name) ? [path] : [];
  });
}
const sources = files('src').map((f) => readFileSync(f, 'utf8'));

/** Message keys referenced by code: t('k'), tn('k', n) (→ k_one, k_other), data-i18n*="k", __MSG_k__. */
function usedKeys(): Set<string> {
  const keys = new Set<string>();
  for (const src of sources) {
    for (const m of src.matchAll(/\b(tn?)\(([^,\n]*)/g)) {
      for (const [, key] of m[2]!.matchAll(/'([A-Za-z0-9_]+)'/g)) {
        if (m[1] === 'tn') keys.add(`${key}_one`).add(`${key}_other`);
        else keys.add(key!);
      }
    }
    for (const m of src.matchAll(/data-i18n(?:-[a-z-]+)?="([^"]+)"/g)) keys.add(m[1]!);
    for (const m of src.matchAll(/__MSG_([A-Za-z0-9_]+)__/g)) keys.add(m[1]!);
  }
  return keys;
}

describe('i18n catalogs', () => {
  it('have the same keys in English and French, none empty', () => {
    expect(Object.keys(fr).sort()).toEqual(Object.keys(en).sort());
    for (const catalog of [en, fr]) {
      for (const entry of Object.values(catalog)) expect(entry.message.trim()).not.toBe('');
    }
  });

  it('define every key the code uses, and nothing unused', () => {
    const used = usedKeys();
    const defined = new Set(Object.keys(en));
    expect([...used].filter((k) => !defined.has(k))).toEqual([]);
    expect([...defined].filter((k) => !used.has(k))).toEqual([]);
  });

  it('keep the same {n} markers in both languages', () => {
    const markers = (s: string) => [...s.matchAll(/\{\d\}/g)].map((m) => m[0]).sort();
    for (const [key, entry] of Object.entries(en)) {
      expect(markers((fr as Record<string, { message: string }>)[key]!.message), key).toEqual(markers(entry.message));
    }
  });

  it('keeps the store name within 45 characters', () => {
    expect(en.extName.message.length).toBeLessThanOrEqual(45);
    expect(fr.extDescription.message.length).toBeLessThanOrEqual(132); // Chrome Web Store limit
    expect(en.extDescription.message.length).toBeLessThanOrEqual(132);
  });
});

describe('t / tn', () => {
  it('substitutes {n} markers and picks plural forms', () => {
    expect(t('windowLabel', 2)).toBe('Window 2');
    expect(tn('tabCount', 1)).toBe('1 tab');
    expect(tn('tabCount', 0)).toBe('0 tabs');
    expect(t('noSuchKey')).toBe('noSuchKey');
  });
});

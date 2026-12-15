import { describe, expect, it } from 'vitest';
import { makeExport, parseImport } from '../src/lib/backup';
import { DEFAULT_SETTINGS } from '../src/lib/store';

describe('backup', () => {
  const file = makeExport({
    settings: { deviceName: 'Laptop', exclusions: ['*.bank.com'], theme: 'light' },
    extensionPrefs: { ignored: ['adblock'], links: { 'firefox:a@b': 'xyz' } },
    appVersion: '1.0.0',
    now: Date.UTC(2026, 11, 15),
  });

  it('exports settings and choices, never secrets', () => {
    expect(file).toMatchObject({ format: 'tandem-sync-export', v: 1, exportedAt: '2026-12-15T00:00:00.000Z', windows: [] });
    expect(JSON.stringify(file)).not.toMatch(/token|key"|passphrase/i);
  });

  it('round-trips settings and extension choices', () => {
    expect(parseImport(JSON.stringify(file))).toEqual({
      settings: { deviceName: 'Laptop', exclusions: ['*.bank.com'], theme: 'light' },
      extensionPrefs: { ignored: ['adblock'], links: { 'firefox:a@b': 'xyz' } },
    });
  });

  it('drops malformed fields', () => {
    const bad = { ...file, settings: { deviceName: 42, exclusions: ['ok', 3], theme: 'neon' }, extensionPrefs: 'x' };
    expect(parseImport(JSON.stringify(bad))).toEqual({ settings: {} });
  });

  it('rejects files that are not exports', () => {
    expect(() => parseImport('not json')).toThrow('not a Tandem Sync export');
    expect(() => parseImport(JSON.stringify({ settings: DEFAULT_SETTINGS }))).toThrow('not a Tandem Sync export');
  });
});

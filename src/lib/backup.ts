/**
 * JSON export / import (SPEC §8). The export holds settings, extension choices and this
 * device's open tabs (for reference); never the token, the key or the passphrase.
 * Import restores settings and extension choices only, after strict validation.
 */
import type { ExtensionPrefs } from './extensions';
import { t } from './i18n';
import type { Snapshot } from './snapshot';
import type { Settings, Theme } from './store';

export const EXPORT_FORMAT = 'tandem-sync-export';

export interface ExportFile {
  format: typeof EXPORT_FORMAT;
  v: 1;
  exportedAt: string;
  appVersion: string;
  settings: Settings;
  extensionPrefs: ExtensionPrefs;
  /** This device's windows at export time. Informational: not restored on import. */
  windows: Snapshot['windows'];
}

export function makeExport(input: {
  settings: Settings;
  extensionPrefs?: ExtensionPrefs;
  snapshot?: Snapshot;
  appVersion: string;
  now: number;
}): ExportFile {
  return {
    format: EXPORT_FORMAT,
    v: 1,
    exportedAt: new Date(input.now).toISOString(),
    appVersion: input.appVersion,
    settings: input.settings,
    extensionPrefs: input.extensionPrefs ?? { ignored: [], links: {} },
    windows: input.snapshot?.windows ?? [],
  };
}

export interface ImportResult {
  settings: Partial<Settings>;
  extensionPrefs?: ExtensionPrefs;
}

const THEMES: readonly Theme[] = ['system', 'dark', 'light'];
const isRecord = (v: unknown): v is Record<string, unknown> => typeof v === 'object' && v !== null && !Array.isArray(v);
const strings = (v: unknown, max: number): string[] | undefined =>
  Array.isArray(v) && v.every((s) => typeof s === 'string') ? (v as string[]).slice(0, max).map((s) => s.slice(0, 500)) : undefined;

/** Parse an export file. Unknown or malformed fields are dropped; a wrong file throws. */
export function parseImport(text: string): ImportResult {
  let data: unknown;
  try {
    data = JSON.parse(text);
  } catch {
    throw new Error(t('importNotExport'));
  }
  if (!isRecord(data) || data.format !== EXPORT_FORMAT || data.v !== 1) throw new Error(t('importNotExport'));

  const result: ImportResult = { settings: {} };
  const s = isRecord(data.settings) ? data.settings : {};
  if (typeof s.deviceName === 'string') result.settings.deviceName = s.deviceName.slice(0, 60);
  const exclusions = strings(s.exclusions, 1000);
  if (exclusions) result.settings.exclusions = exclusions;
  if (THEMES.includes(s.theme as Theme)) result.settings.theme = s.theme as Theme;

  const p = data.extensionPrefs;
  if (isRecord(p)) {
    const ignored = strings(p.ignored, 1000) ?? [];
    const links: Record<string, string> = {};
    if (isRecord(p.links)) {
      for (const [k, v] of Object.entries(p.links)) if (typeof v === 'string') links[k] = v;
    }
    result.extensionPrefs = { ignored, links };
  }
  return result;
}

import { describe, expect, it } from 'vitest';
import manifest from '../src/manifest.json';
import pkg from '../package.json';

describe('manifest', () => {
  it('is MV3 with a background that works in both Chrome (service_worker) and Firefox (scripts)', () => {
    expect(manifest.manifest_version).toBe(3);
    expect(manifest.background.service_worker).toBe('background/background.js');
    expect(manifest.background.scripts).toEqual(['background/background.js']);
  });

  it('keeps required permissions minimal; sensitive ones stay optional', () => {
    expect([...manifest.permissions].sort()).toEqual(['alarms', 'storage', 'tabs']);
    expect(manifest.optional_permissions).toContain('management');
    expect(manifest).not.toHaveProperty('host_permissions');
  });

  it('declares a Firefox id and its data collection (built-in consent, Firefox 140+)', () => {
    const gecko = manifest.browser_specific_settings.gecko;
    expect(gecko.id).toMatch(/@/);
    expect(parseFloat(gecko.strict_min_version)).toBeGreaterThanOrEqual(140);
    // Tab URLs leave the browser (encrypted) for the user's gist: core feature, so required.
    expect(gecko.data_collection_permissions.required).toEqual(['browsingActivity']);
    // The extensions list is opt-in, requested together with `management`.
    expect(gecko.data_collection_permissions.optional).toEqual(['technicalAndInteraction']);
  });

  it('has a package version in semver form (copied into the built manifest)', () => {
    expect(pkg.version).toMatch(/^\d+\.\d+\.\d+$/);
  });
});

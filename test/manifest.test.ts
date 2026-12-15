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

  it('declares a Firefox id and no data collection', () => {
    expect(manifest.browser_specific_settings.gecko.id).toMatch(/@/);
    expect(manifest.browser_specific_settings.gecko.data_collection_permissions.required).toEqual(['none']);
  });

  it('has a package version in semver form (copied into the built manifest)', () => {
    expect(pkg.version).toMatch(/^\d+\.\d+\.\d+$/);
  });
});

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
    expect(manifest.optional_permissions).toEqual(['management', 'bookmarks']);
    expect(manifest).not.toHaveProperty('host_permissions');
  });

  it('declares a Firefox id and its data collection (built-in consent, Firefox 142+ incl. Android)', () => {
    const gecko = manifest.browser_specific_settings.gecko;
    expect(gecko.id).toMatch(/@/);
    expect(parseFloat(gecko.strict_min_version)).toBeGreaterThanOrEqual(142);
    // Tab URLs leave the browser (encrypted) for the user's gist: core feature, so required.
    expect(gecko.data_collection_permissions.required).toEqual(['browsingActivity']);
    // The extensions list and the bookmarks are opt-in, requested with `management` / `bookmarks`.
    expect(gecko.data_collection_permissions.optional).toEqual(['technicalAndInteraction', 'bookmarksInfo']);
  });

  it('has a package version in semver form (copied into the built manifest)', () => {
    expect(pkg.version).toMatch(/^\d+\.\d+\.\d+$/);
  });
});

describe('per-browser manifests (scripts/manifest.mjs)', () => {
  it('Chrome: service worker only, no Firefox settings', async () => {
    const { manifestFor } = await import('../scripts/manifest.mjs');
    const chromeManifest = manifestFor(manifest, 'chrome', '1.2.3');
    expect(chromeManifest.version).toBe('1.2.3');
    expect(chromeManifest.background).toEqual({ service_worker: 'background/background.js', type: 'module' });
    expect(chromeManifest).not.toHaveProperty('browser_specific_settings');
    expect(chromeManifest.minimum_chrome_version).toBe(manifest.minimum_chrome_version);
  });

  it('Firefox: background scripts only, keeps gecko settings, no Chrome-only keys', async () => {
    const { manifestFor } = await import('../scripts/manifest.mjs');
    const firefoxManifest = manifestFor(manifest, 'firefox', '1.2.3');
    expect(firefoxManifest.background).toEqual({ scripts: ['background/background.js'], type: 'module' });
    expect(firefoxManifest.browser_specific_settings).toEqual(manifest.browser_specific_settings);
    expect(firefoxManifest).not.toHaveProperty('minimum_chrome_version');
  });

  it('does not modify the source manifest', async () => {
    const { manifestFor } = await import('../scripts/manifest.mjs');
    const before = JSON.stringify(manifest);
    manifestFor(manifest, 'chrome', '9.9.9');
    expect(JSON.stringify(manifest)).toBe(before);
  });
});

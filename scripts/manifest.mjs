// Per-browser manifest from the shared src/manifest.json.
// The source lists both background flavours and both browsers' settings; each build keeps only
// what its browser understands, so neither store linter nor browser reports ignored keys.

/**
 * @param {Record<string, any>} source  parsed src/manifest.json
 * @param {'chrome' | 'firefox'} browser
 * @param {string} version  package.json version (single source of truth)
 */
export function manifestFor(source, browser, version) {
  const manifest = structuredClone(source);
  manifest.version = version;
  const { service_worker, scripts, ...background } = manifest.background;
  if (browser === 'chrome') {
    manifest.background = { ...background, service_worker };
    delete manifest.browser_specific_settings;
  } else {
    manifest.background = { ...background, scripts };
    delete manifest.minimum_chrome_version;
  }
  return manifest;
}

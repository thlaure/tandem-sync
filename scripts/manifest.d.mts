// Types for ./manifest.mjs (plain JS so the build runs without a TS step).
export type Manifest = Record<string, unknown> & {
  version?: string;
  background: { service_worker?: string; scripts?: string[]; type?: string };
  browser_specific_settings?: unknown;
  minimum_chrome_version?: string;
};

export function manifestFor(source: Manifest, browser: 'chrome' | 'firefox', version: string): Manifest;

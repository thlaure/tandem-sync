import { storePairs } from '../src/lib/storePairs';
import { describe, expect, it } from 'vitest';
import type { BrowserFamily } from '../src/lib/browser';
import { diffExtensions, matchKey, sourceKey, storeSearch } from '../src/lib/extensions';
import type { ExtensionSnap, Snapshot } from '../src/lib/snapshot';

const ext = (id: string, name: string): ExtensionSnap => ({ id, name, version: '1', enabled: true });
const device = (deviceId: string, browser: BrowserFamily, extensions?: ExtensionSnap[]): Snapshot => ({
  schema: 1,
  deviceId,
  deviceName: `Device ${deviceId}`,
  browser,
  updatedAt: 0,
  windows: [],
  ...(extensions ? { extensions } : {}),
});

describe('matchKey', () => {
  it('ignores case, accents, symbols and browser suffixes', () => {
    expect(matchKey('uBlock Origin')).toBe('ublock origin');
    expect(matchKey('uBlock Origin for Firefox')).toBe('ublock origin');
    expect(matchKey('Dark Reader — Chrome extension')).toBe('dark reader');
    expect(matchKey('Bitwarden®  Password   Manager')).toBe('bitwarden password manager');
    expect(matchKey('Traducteur Été pour Google Chrome')).toBe('traducteur ete');
  });

  it('uses the product name before a separator when it is meaningful', () => {
    expect(matchKey('Grammarly: AI Writing and Grammar Checker App')).toBe('grammarly');
    expect(matchKey('Grammarly: Grammar Checker and AI Writing App')).toBe('grammarly');
    expect(matchKey('1Password – Password Manager')).toBe('1password');
    // Too short to be a product name on its own: keep the whole name.
    expect(matchKey('Go: Shortcuts')).toBe('go shortcuts');
  });

  it('keeps different products apart', () => {
    expect(matchKey('uBlock Origin Lite')).not.toBe(matchKey('uBlock Origin'));
    expect(matchKey('Vimium C - All by Keyboard')).not.toBe(matchKey('Vimium'));
  });
});

describe('diffExtensions', () => {
  const here = { browser: 'chrome' as const, extensions: [ext('bw', 'Bitwarden'), ext('rdt', 'React Developer Tools'), ext('solo', 'Only Mine')] };

  it('matches same-browser copies by id, even when the name changed', () => {
    const diff = diffExtensions(here, [device('a', 'chrome', [ext('bw', 'Bitwarden Password Manager')])]);
    expect(diff.missing).toEqual([]);
  });

  it('matches cross-browser copies by name and reports the rest as missing', () => {
    const diff = diffExtensions(here, [
      device('ff', 'firefox', [ext('{446900e4}', 'Bitwarden for Firefox'), ext('uBlock0@raymondhill.net', 'uBlock Origin')]),
    ]);
    expect(diff.missing.map((m) => m.name)).toEqual(['uBlock Origin']);
    expect(diff.missing[0]).toMatchObject({ exact: false, installUrl: storeSearch('uBlock Origin', 'chrome') });
  });

  it('lists an extension once across devices and prefers an exact store page', () => {
    const diff = diffExtensions(here, [
      device('ff', 'firefox', [ext('uBlock0@raymondhill.net', 'uBlock Origin')]),
      device('work', 'chrome', [ext('cjpalhdlnbpafiamejdnhcphjbkeiagm', 'uBlock Origin')]),
    ]);
    expect(diff.missing).toHaveLength(1);
    expect(diff.missing[0]).toMatchObject({
      name: 'uBlock Origin',
      exact: true,
      installUrl: 'https://chromewebstore.google.com/detail/cjpalhdlnbpafiamejdnhcphjbkeiagm',
    });
    expect(diff.missing[0]!.sources.map((s) => s.deviceId)).toEqual(['ff', 'work']);
  });

  it('links a remote extension to a local one, and ignores by match key', () => {
    const remotes = [device('ff', 'firefox', [ext('rdt@mozilla', 'React DevTools'), ext('x@y', 'Some Tool')])];
    const diff = diffExtensions(here, remotes, {
      links: { [sourceKey('firefox', 'rdt@mozilla')]: 'rdt' },
      ignored: [matchKey('Some Tool')],
    });
    expect(diff.missing).toEqual([]);
    expect(diff.ignored.map((m) => m.name)).toEqual(['Some Tool']);
    expect(diff.onlyHere.map((e) => e.id)).toEqual(['bw', 'solo']);
  });

  it('ignores links to extensions no longer installed here', () => {
    const diff = diffExtensions(here, [device('ff', 'firefox', [ext('x@y', 'Some Tool')])], {
      links: { [sourceKey('firefox', 'x@y')]: 'uninstalled' },
      ignored: [],
    });
    expect(diff.missing.map((m) => m.name)).toEqual(['Some Tool']);
  });

  it('reports local extensions found on no other device', () => {
    const diff = diffExtensions(here, [
      device('ff', 'firefox', [ext('a@b', 'Bitwarden')]),
      device('nopermission', 'chrome'),
    ]);
    expect(diff.onlyHere.map((e) => e.name)).toEqual(['Only Mine', 'React Developer Tools']);
  });
});

describe('store links', () => {
  it('searches the store of this browser', () => {
    expect(storeSearch('Dark Reader', 'firefox')).toBe('https://addons.mozilla.org/firefox/search/?q=Dark%20Reader');
    expect(storeSearch('Dark Reader', 'chrome')).toBe('https://chromewebstore.google.com/search/Dark%20Reader');
  });
});

describe('cross-store installation', () => {
  it.each(storePairs)('opens both listings and detects installation for $slug', ({ chrome, firefox, slug }) => {
    const fromChrome = device('c', 'chrome', [ext(chrome, 'Original')]);
    const fromFirefox = device('f', 'firefox', [ext(firefox, 'Translated')]);
    const ff = diffExtensions({ browser: 'firefox', extensions: [] }, [fromChrome]);
    expect(ff.missing[0]).toMatchObject({ exact: true, installUrl: `https://addons.mozilla.org/firefox/addon/${slug}/` });
    const cr = diffExtensions({ browser: 'chrome', extensions: [] }, [fromFirefox]);
    expect(cr.missing[0]).toMatchObject({ exact: true, installUrl: `https://chromewebstore.google.com/detail/${chrome}` });
    const installed = diffExtensions({ browser: 'firefox', extensions: [ext(firefox, 'Translated')] }, [fromChrome]);
    expect(installed).toEqual({ missing: [], ignored: [], onlyHere: [] });
    expect(diffExtensions({ browser: 'chrome', extensions: [ext(chrome, 'Original')] }, [fromFirefox])).toEqual(installed);
  });

  it('keeps lookalikes separate and honors older ignores', () => {
    const here = { browser: 'chrome' as const, extensions: [ext('fake', 'Dark Reader')] };
    const remote = device('f', 'firefox', [ext('addon@darkreader.org', 'Dark Reader')]);
    expect(diffExtensions(here, [remote]).missing).toHaveLength(1);
    expect(diffExtensions(here, [remote], { ignored: ['dark reader'], links: {} }).ignored[0]?.key).toBe('dark reader');
    const unknown = device('f', 'firefox', [ext('fake', 'Dark Reader')]);
    expect(diffExtensions({ browser: 'chrome', extensions: [] }, [unknown]).missing[0]?.exact).toBe(false);
  });
});

import { beforeAll, describe, expect, it, vi } from 'vitest';

describe('detectBrowser', () => {
  let detectBrowser: typeof import('../src/lib/browser').detectBrowser;

  beforeAll(async () => {
    // Minimal fake WebExtension global so the module can load outside a browser.
    vi.stubGlobal('chrome', { runtime: { getURL: () => 'chrome-extension://abc/' } });
    ({ detectBrowser } = await import('../src/lib/browser'));
  });

  it('recognises Firefox and Chrome extension origins', () => {
    expect(detectBrowser('moz-extension://uuid/')).toBe('firefox');
    expect(detectBrowser('chrome-extension://abc/')).toBe('chrome');
    expect(detectBrowser('safari-web-extension://x/')).toBe('other');
  });

  it('defaults to the current runtime URL', () => {
    expect(detectBrowser()).toBe('chrome');
  });
});

describe('extensionsPermission', () => {
  it('adds the Firefox data-collection consent only on Firefox', async () => {
    const { extensionsPermission } = await import('../src/lib/browser');
    expect(extensionsPermission('chrome')).toEqual({ permissions: ['management'] });
    expect(extensionsPermission('firefox')).toEqual({ permissions: ['management'], data_collection: ['technicalAndInteraction'] });
  });
});

describe('bookmarksPermission', () => {
  it('adds the Firefox bookmarks data-collection consent only on Firefox', async () => {
    const { bookmarksPermission } = await import('../src/lib/browser');
    expect(bookmarksPermission('chrome')).toEqual({ permissions: ['bookmarks'] });
    expect(bookmarksPermission('firefox')).toEqual({ permissions: ['bookmarks'], data_collection: ['bookmarksInfo'] });
  });
});

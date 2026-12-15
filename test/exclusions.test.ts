import { describe, expect, it } from 'vitest';
import { compileExclusions, parsePatterns } from '../src/lib/exclusions';

describe('compileExclusions', () => {
  const none = compileExclusions([]);

  it('only lets http(s) URLs through', () => {
    expect(none('https://example.com/a')).toBe(false);
    expect(none('http://example.com')).toBe(false);
    for (const url of [
      'chrome://settings',
      'about:newtab',
      'about:blank',
      'moz-extension://uuid/page.html',
      'chrome-extension://abc/popup.html',
      'file:///Users/me/doc.pdf',
      'data:text/html,hi',
      'view-source:https://example.com',
    ]) {
      expect(none(url), url).toBe(true);
    }
  });

  it('excludes missing or invalid URLs', () => {
    expect(none(undefined)).toBe(true);
    expect(none('')).toBe(true);
    expect(none('not a url')).toBe(true);
  });

  it('matches host patterns, including the apex for *.domain', () => {
    const isExcluded = compileExclusions(['*.bank.com']);
    expect(isExcluded('https://online.bank.com/login')).toBe(true);
    expect(isExcluded('https://bank.com/')).toBe(true);
    expect(isExcluded('https://notbank.com/')).toBe(false);
    expect(isExcluded('https://bank.com.evil.io/')).toBe(false);
  });

  it('matches full-URL patterns when they contain ://', () => {
    const isExcluded = compileExclusions(['https://mail.google.com/*']);
    expect(isExcluded('https://mail.google.com/mail/u/0/#inbox')).toBe(true);
    expect(isExcluded('https://docs.google.com/')).toBe(false);
    expect(isExcluded('http://mail.google.com/')).toBe(false);
  });

  it('is case-insensitive and treats regex characters literally', () => {
    const isExcluded = compileExclusions(['Example.COM', 'https://a.com/path?x=(1)*']);
    expect(isExcluded('https://example.com/')).toBe(true);
    expect(isExcluded('https://exampleXcom/')).toBe(false);
    expect(isExcluded('https://a.com/path?x=(1)&y=2')).toBe(true);
  });

  it('ignores blank lines and # comments', () => {
    const isExcluded = compileExclusions(['', '   ', '# example.com']);
    expect(isExcluded('https://example.com/')).toBe(false);
  });
});

describe('parsePatterns', () => {
  it('splits lines, trims and drops empties', () => {
    expect(parsePatterns(' a.com \n\n*.b.com\n  ')).toEqual(['a.com', '*.b.com']);
  });
});

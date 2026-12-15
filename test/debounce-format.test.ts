import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { createDebouncer } from '../src/lib/debounce';
import { defaultDeviceName, shortHost, timeAgo } from '../src/lib/format';

describe('createDebouncer', () => {
  beforeEach(() => vi.useFakeTimers());
  afterEach(() => vi.useRealTimers());

  it('runs once, after the quiet period following the last trigger', () => {
    const fn = vi.fn();
    const d = createDebouncer(fn, 10_000);
    d.trigger();
    vi.advanceTimersByTime(9_000);
    d.trigger(); // resets the timer
    vi.advanceTimersByTime(9_000);
    expect(fn).not.toHaveBeenCalled();
    expect(d.pending).toBe(true);
    vi.advanceTimersByTime(1_000);
    expect(fn).toHaveBeenCalledTimes(1);
    expect(d.pending).toBe(false);
  });

  it('flush runs a pending call immediately and is a no-op otherwise', () => {
    const fn = vi.fn();
    const d = createDebouncer(fn, 10_000);
    d.flush();
    expect(fn).not.toHaveBeenCalled();
    d.trigger();
    d.flush();
    expect(fn).toHaveBeenCalledTimes(1);
    vi.advanceTimersByTime(20_000);
    expect(fn).toHaveBeenCalledTimes(1);
  });
});

describe('format', () => {
  it('timeAgo', () => {
    const now = 10_000_000;
    expect(timeAgo(now - 5_000, now)).toBe('just now');
    expect(timeAgo(now - 5 * 60_000, now)).toBe('5 min ago');
    expect(timeAgo(now - 3 * 3_600_000, now)).toBe('3 h ago');
    expect(timeAgo(now - 2 * 86_400_000, now)).toBe('2 d ago');
    expect(timeAgo(now + 5_000, now)).toBe('just now');
  });

  it('shortHost', () => {
    expect(shortHost('https://www.github.com/x')).toBe('github.com');
    expect(shortHost('nope')).toBe('nope');
  });

  it('defaultDeviceName', () => {
    expect(defaultDeviceName('chrome', 'mac')).toBe('Chrome on macOS');
    expect(defaultDeviceName('firefox', 'win')).toBe('Firefox on Windows');
    expect(defaultDeviceName('firefox', 'haiku')).toBe('Firefox on haiku');
  });
});

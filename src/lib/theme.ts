/**
 * Theme selection: "system" follows the OS (CSS media query), "dark"/"light" force a palette
 * through `data-theme` on <html>. The choice is cached in localStorage (synchronous, shared by
 * all extension pages) so pages paint with the right colors before storage.local answers.
 */
import { api } from './browser';
import { getSettings, type Theme } from './store';

const CACHE_KEY = 'tandem-theme';

export function applyTheme(theme: Theme): void {
  const root = document.documentElement;
  if (theme === 'system') delete root.dataset.theme;
  else root.dataset.theme = theme;
  try {
    localStorage.setItem(CACHE_KEY, theme);
  } catch {
    // storage disabled: the async path below still applies the theme
  }
}

/** Apply the cached theme immediately, then the stored one, and follow later changes. */
export function initTheme(): void {
  try {
    const cached = localStorage.getItem(CACHE_KEY);
    if (cached === 'dark' || cached === 'light' || cached === 'system') applyTheme(cached);
  } catch {
    // ignore
  }
  void getSettings().then((s) => applyTheme(s.theme));
  api.storage.onChanged.addListener((changes, area) => {
    if (area === 'local' && 'settings' in changes) void getSettings().then((s) => applyTheme(s.theme));
  });
}

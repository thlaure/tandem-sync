/**
 * UI strings, from `_locales/<lang>/messages.json` via the WebExtension i18n API (en, fr).
 *
 * Substitutions use our own `{0}`, `{1}` markers, replaced here, rather than the i18n API's
 * `$1` placeholders: that needs no `placeholders` block per message and behaves the same in
 * Chrome and Firefox. Plurals use `<key>_one` / `<key>_other` messages chosen with Intl.PluralRules
 * (French "1 onglet", "0 onglet"; English "1 tab", "0 tabs").
 */
type I18n = Pick<typeof chrome.i18n, 'getMessage' | 'getUILanguage'>;

function i18n(): I18n | undefined {
  const g = globalThis as unknown as { browser?: { i18n?: I18n }; chrome?: { i18n?: I18n } };
  return (g.browser ?? g.chrome)?.i18n;
}

export function uiLanguage(): string {
  return i18n()?.getUILanguage() ?? 'en';
}

/** Translated message; the key itself if missing (makes gaps visible instead of blank). */
export function t(key: string, ...subs: (string | number)[]): string {
  const message = i18n()?.getMessage(key) || key;
  return subs.length === 0 ? message : message.replace(/\{(\d)\}/g, (m, i: string) => String(subs[Number(i)] ?? m));
}

let rules: Intl.PluralRules | undefined;

/** Plural-aware message: `tn('tabCount', 3)` → "3 tabs". `{0}` is the count. */
export function tn(key: string, count: number, ...subs: (string | number)[]): string {
  rules ??= new Intl.PluralRules(uiLanguage());
  const form = rules.select(count) === 'one' ? 'one' : 'other';
  return t(`${key}_${form}`, count, ...subs);
}

/**
 * Translate static HTML: `data-i18n` sets textContent, `data-i18n-<attr>` sets that attribute
 * (placeholder, title, aria-label). Text only, never HTML.
 */
export function localizePage(root: ParentNode = document): void {
  document.documentElement.lang = uiLanguage();
  for (const node of root.querySelectorAll<HTMLElement>('[data-i18n]')) node.textContent = t(node.dataset.i18n!);
  for (const attr of ['placeholder', 'title', 'aria-label'] as const) {
    const data = `i18n${attr === 'aria-label' ? 'AriaLabel' : attr[0]!.toUpperCase() + attr.slice(1)}`;
    for (const node of root.querySelectorAll<HTMLElement>(`[data-i18n-${attr}]`)) {
      node.setAttribute(attr, t(node.dataset[data]!));
    }
  }
}

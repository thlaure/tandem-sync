// Unit tests run outside a browser: provide the i18n API with the English catalog.
import messages from '../src/_locales/en/messages.json';

const catalog = messages as Record<string, { message: string }>;
(globalThis as unknown as { chrome: unknown }).chrome = {
  i18n: { getMessage: (key: string) => catalog[key]?.message ?? '', getUILanguage: () => 'en' },
};

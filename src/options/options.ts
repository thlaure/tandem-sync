import { api, detectBrowser } from '../lib/browser';
import { parsePatterns } from '../lib/exclusions';
import { defaultDeviceName } from '../lib/format';
import { getLocal, getSettings, MSG_SYNC_NOW, setLocal, updateSettings, type Theme } from '../lib/store';
import { EMPTY_PREFS } from '../lib/extensions';
import { applyTheme, initTheme } from '../lib/theme';
import './sync-setup';

const MANAGEMENT: chrome.permissions.Permissions = { permissions: ['management'] };

const form = document.getElementById('settings') as HTMLFormElement;
const deviceName = document.getElementById('device-name') as HTMLInputElement;
const exclusions = document.getElementById('exclusions') as HTMLTextAreaElement;
const includeExtensions = document.getElementById('include-extensions') as HTMLInputElement;
const theme = document.getElementById('theme') as HTMLSelectElement;

initTheme();
const status = document.getElementById('status') as HTMLElement;

function showStatus(text: string): void {
  status.textContent = text;
  setTimeout(() => {
    if (status.textContent === text) status.textContent = '';
  }, 3000);
}

const extPrefs = document.getElementById('ext-prefs') as HTMLElement;
const extPrefsCount = document.getElementById('ext-prefs-count') as HTMLElement;

/** "2 ignored, 1 linked extension · reset": undo choices made in the popup's "missing here" list. */
async function renderExtPrefs(): Promise<void> {
  const { extensionPrefs: prefs } = await getLocal('extensionPrefs');
  const ignored = prefs?.ignored.length ?? 0;
  const linked = Object.keys(prefs?.links ?? {}).length;
  extPrefs.hidden = ignored + linked === 0;
  extPrefsCount.textContent = `${ignored} ignored, ${linked} linked extension${ignored + linked === 1 ? '' : 's'} ·`;
}

document.getElementById('reset-ext-prefs')?.addEventListener('click', () => {
  void setLocal({ extensionPrefs: EMPTY_PREFS }).then(renderExtPrefs);
});

async function load(): Promise<void> {
  void renderExtPrefs();
  const [settings, granted, platform] = await Promise.all([
    getSettings(),
    api.permissions.contains(MANAGEMENT),
    api.runtime.getPlatformInfo(),
  ]);
  deviceName.value = settings.deviceName;
  deviceName.placeholder = defaultDeviceName(detectBrowser(), platform.os);
  exclusions.value = settings.exclusions.join('\n');
  theme.value = settings.theme;
  includeExtensions.checked = granted;
}

// Permission requests must happen synchronously inside the user gesture (Firefox is strict),
// so this handler calls request/remove before any other await.
includeExtensions.addEventListener('change', () => {
  const wanted = includeExtensions.checked;
  const op = wanted ? api.permissions.request(MANAGEMENT) : api.permissions.remove(MANAGEMENT);
  void op.then((ok) => {
    if (!ok) includeExtensions.checked = !wanted;
    showStatus(ok ? (wanted ? 'Extensions will be synced.' : 'Extensions will no longer be synced.') : 'Permission not changed.');
  });
});

// Theme applies instantly, no Save needed.
theme.addEventListener('change', () => {
  const value = theme.value as Theme;
  applyTheme(value);
  void updateSettings({ theme: value });
});

form.addEventListener('submit', (event) => {
  event.preventDefault();
  void (async () => {
    await updateSettings({ deviceName: deviceName.value.trim(), exclusions: parsePatterns(exclusions.value) });
    await api.runtime.sendMessage({ type: MSG_SYNC_NOW }).catch(() => undefined);
    showStatus('Saved.');
  })();
});

void load();

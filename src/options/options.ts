import { api, detectBrowser, extensionsPermission } from '../lib/browser';
import { parsePatterns } from '../lib/exclusions';
import { defaultDeviceName } from '../lib/format';
import { getLocal, getSettings, MSG_SYNC_NOW, setLocal, updateSettings, type Theme } from '../lib/store';
import { EMPTY_PREFS } from '../lib/extensions';
import { applyTheme, initTheme } from '../lib/theme';
import { localizePage, t } from '../lib/i18n';
import { makeExport, parseImport } from '../lib/backup';
import './sync-setup';

const MANAGEMENT = extensionsPermission();

const form = document.getElementById('settings') as HTMLFormElement;
const deviceName = document.getElementById('device-name') as HTMLInputElement;
const exclusions = document.getElementById('exclusions') as HTMLTextAreaElement;
const includeExtensions = document.getElementById('include-extensions') as HTMLInputElement;
const theme = document.getElementById('theme') as HTMLSelectElement;

initTheme();
localizePage();
const status = document.getElementById('status') as HTMLElement;

function showStatus(text: string, target: HTMLElement = status): void {
  target.textContent = text;
  setTimeout(() => {
    if (target.textContent === text) target.textContent = '';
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
  extPrefsCount.textContent = t('extPrefsCount', ignored, linked);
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
    showStatus(t(ok ? (wanted ? 'extensionsOn' : 'extensionsOffDone') : 'permissionUnchanged'));
  });
});

// Theme applies instantly, no Save needed.
theme.addEventListener('change', () => {
  const value = theme.value as Theme;
  applyTheme(value);
  void updateSettings({ theme: value });
});

const saveButton = form.querySelector<HTMLButtonElement>('button[type="submit"]')!;

form.addEventListener('submit', (event) => {
  event.preventDefault();
  void (async () => {
    saveButton.disabled = true;
    try {
      await updateSettings({ deviceName: deviceName.value.trim(), exclusions: parsePatterns(exclusions.value) });
    } catch (err) {
      saveButton.disabled = false;
      showStatus(t('saveFailed', err instanceof Error ? err.message : String(err)));
      return;
    }
    // Confirm as soon as the settings are stored; the sync that follows can take seconds.
    saveButton.textContent = t('savedButton');
    saveButton.classList.add('done');
    showStatus(t('saved'));
    setTimeout(() => {
      saveButton.textContent = t('save');
      saveButton.classList.remove('done');
      saveButton.disabled = false;
    }, 2000);
    void api.runtime.sendMessage({ type: MSG_SYNC_NOW }).catch(() => undefined);
  })();
});

// --- Backup -------------------------------------------------------------------------------
const backupStatus = document.getElementById('backup-status') as HTMLElement;
const importFile = document.getElementById('import-file') as HTMLInputElement;

document.getElementById('export')?.addEventListener('click', () => {
  void (async () => {
    const [settings, { extensionPrefs, snapshot }] = await Promise.all([getSettings(), getLocal('extensionPrefs', 'snapshot')]);
    const data = makeExport({ settings, extensionPrefs, snapshot, appVersion: api.runtime.getManifest().version, now: Date.now() });
    const url = URL.createObjectURL(new Blob([JSON.stringify(data, null, 2)], { type: 'application/json' }));
    const link = Object.assign(document.createElement('a'), { href: url, download: `tandem-sync-${data.exportedAt.slice(0, 10)}.json` });
    link.click();
    setTimeout(() => URL.revokeObjectURL(url), 10_000);
  })();
});

document.getElementById('import')?.addEventListener('click', () => importFile.click());
importFile.addEventListener('change', () => {
  const file = importFile.files?.[0];
  importFile.value = '';
  if (!file) return;
  void (async () => {
    try {
      const result = parseImport(await file.text());
      await updateSettings(result.settings);
      if (result.extensionPrefs) await setLocal({ extensionPrefs: result.extensionPrefs });
      if (result.settings.theme) applyTheme(result.settings.theme);
      await load();
      await api.runtime.sendMessage({ type: MSG_SYNC_NOW }).catch(() => undefined);
      showStatus(t('imported'), backupStatus);
    } catch (err) {
      showStatus(t('importError', err instanceof Error ? err.message : String(err)), backupStatus);
    }
  })();
});

void load();

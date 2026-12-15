import { api, detectBrowser } from '../lib/browser';

const version = document.getElementById('version');
if (version) {
  version.textContent = `v${api.runtime.getManifest().version} · ${detectBrowser()}`;
}

document.getElementById('open-options')?.addEventListener('click', () => {
  void api.runtime.openOptionsPage();
  window.close();
});

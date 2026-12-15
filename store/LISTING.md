# Store listings & submission

Everything needed to submit v1.0.0 to the Chrome Web Store (CWS) and addons.mozilla.org (AMO).
Assets: `store/screenshots/*.png` (1280×800), `store/promo-tile-440x280.png`, `src/icons/icon-128.png`.
Screenshots are regenerated from the demo with `store/shot.html` (see the comment at its top).

## Build the packages

```sh
npm ci
npm run check          # typecheck, tests, build, web-ext lint
npm run package        # artifacts/tandem_sync-1.0.0.zip  → upload to CWS and AMO
npm run package:source # artifacts/tandem-sync-source-1.0.0.zip → AMO "source code" upload
```

The same zip goes to both stores (one MV3 manifest with `background.service_worker` for Chrome and `background.scripts` for Firefox).

---

## Shared texts

**Name:** Tandem Sync
**Category:** CWS *Productivity → Tools* · AMO *Tabs*
**Homepage / support:** the GitHub repository (must be public, see checklist)
**Privacy policy URL:** public URL of `PRIVACY.md` (see checklist)

### Summary (≤ 132 characters, from `_locales/*/messages.json` → `extDescription`)

- EN: Sync open tabs and installed extensions between Chrome and Firefox. End-to-end encrypted, no server.
- FR: Synchronise les onglets ouverts et les extensions entre Chrome et Firefox. Chiffré de bout en bout, sans serveur.

### Description — English

Tandem Sync shows the tabs open on your other browsers, and the extensions you are missing, across Chrome and Firefox.

Your data never touches our servers, because there are none. Each browser writes an encrypted snapshot to a private GitHub Gist in your own account, and reads the snapshots of your other devices from there.

• See the open tabs of every device: Chrome on your work laptop, Firefox at home…
• Open one tab, or a whole window at once (pinned tabs kept, other tabs loaded lazily)
• Filter tabs across all devices
• Extensions: see what is installed elsewhere but missing here, with a link to the right store page. Chrome and Firefox versions of the same extension are matched by name; ignore or link the ones that don't match.
• End-to-end encrypted: AES-256-GCM with a key derived from your passphrase. GitHub only stores encrypted data.
• Private windows, browser pages and sites you exclude are never synced
• Dark and light themes inspired by Tokyo Night, English and French
• Tiny and dependency-free: no analytics, no tracking, no remote code

Setup takes a minute: create a GitHub token with only the "gist" scope, choose a passphrase, and use the same two on each browser.

Tandem Sync shows other devices' tabs; it does not mirror or close tabs, and never installs extensions by itself.

### Description — Français

Tandem Sync affiche les onglets ouverts sur vos autres navigateurs, et les extensions qui vous manquent, entre Chrome et Firefox.

Vos données ne passent jamais par nos serveurs : il n'y en a pas. Chaque navigateur écrit un instantané chiffré dans un GitHub Gist privé de votre propre compte, et y lit ceux de vos autres appareils.

• Voyez les onglets ouverts de chaque appareil : Chrome sur le portable du bureau, Firefox à la maison…
• Ouvrez un onglet, ou toute une fenêtre d'un coup (onglets épinglés conservés, les autres chargés à la demande)
• Filtrez les onglets de tous vos appareils
• Extensions : voyez celles installées ailleurs mais absentes ici, avec un lien vers la bonne boutique. Les versions Chrome et Firefox d'une même extension sont reconnues par leur nom ; ignorez ou associez celles qui ne correspondent pas.
• Chiffré de bout en bout : AES-256-GCM avec une clé dérivée de votre phrase secrète. GitHub ne stocke que des données chiffrées.
• Les fenêtres privées, les pages du navigateur et les sites exclus ne sont jamais synchronisés
• Thèmes sombre et clair inspirés de Tokyo Night, en français et en anglais
• Léger et sans dépendance : ni statistiques, ni pistage, ni code distant

Configuration en une minute : créez un jeton GitHub avec la seule portée « gist », choisissez une phrase secrète, et utilisez les deux sur chaque navigateur.

Tandem Sync affiche les onglets des autres appareils ; il ne les recopie ni ne les ferme, et n'installe jamais d'extension tout seul.

---

## Chrome Web Store — Privacy practices tab

**Single purpose:**
Show the user the open tabs and installed extensions of their other browsers (Chrome and Firefox), synced through an end-to-end encrypted private GitHub Gist in the user's own account.

**Permission justifications:**

| Permission | Justification |
|------------|---------------|
| `tabs` | Read the URL, title and pinned state of open tabs to build this device's snapshot, and open or switch to a tab when the user clicks one in the popup. |
| `storage` | Store settings, the user's GitHub token, the encryption key derived from the passphrase, and cached snapshots locally. |
| `alarms` | Periodic background sync every 15 minutes and retries with backoff after a network error. |
| `management` (optional) | Only when the user enables "Include my installed extensions": read the names, versions and ids of installed extensions to show which ones are missing on another device. Never used to install, remove or change extensions. |
| Host `https://api.github.com/*` (optional) | Requested when the user connects sync: read and write the user's own private sync gist. |

**Remote code:** No, I am not using remote code. All code is bundled in the package.

**Data usage** — declare (conservative: the data is end-to-end encrypted and only goes to the user's own GitHub account, the developer never receives it):
- ☑ **Web history** — URLs and titles of open tabs.
- ☑ **Authentication information** — the user's GitHub token, stored locally and sent only to api.github.com.
- Certify all three: not sold to third parties; not used or transferred for purposes unrelated to the single purpose; not used to determine creditworthiness or for lending.

## AMO — submission form

- **Firefox data consent** (manifest, Firefox 140+): `required: ["browsingActivity"]` (tab URLs leave the browser, encrypted, for the user's gist), `optional: ["technicalAndInteraction"]` (extension list, requested together with the `management` permission when the user enables it).
- **Source code:** required, because the package is bundled and minified with esbuild. Upload `artifacts/tandem-sync-source-1.0.0.zip`.
- **Notes to reviewer:**

  > Build: Node 22+, then `npm ci && npm run build`. Output in `dist/` is identical to the submitted package (esbuild, bundle + minify, see `scripts/build.mjs`). No remote code, no analytics. The only network requests go to api.github.com with the user's own token, to a private gist in the user's account; content is AES-256-GCM encrypted client-side (`src/lib/crypto.ts`). To test: create a GitHub token with the `gist` scope at https://github.com/settings/tokens/new?scopes=gist, open the extension settings, paste it with any passphrase (10+ chars), then click the toolbar icon. A second Firefox profile connected with the same token and passphrase shows up as another device.

- **License:** MIT (or your choice; add a `LICENSE` file first).

---

## Checklist before submitting

- [ ] **Public privacy policy URL.** The repository is private. Either make it public (then use `https://github.com/<user>/tandem-sync/blob/main/PRIVACY.md`), or publish `PRIVACY.md` elsewhere (public gist, GitHub Pages).
- [ ] Add a `LICENSE` file.
- [ ] Test the built zip by hand in real Chrome (*Load unpacked*) and Firefox 140+ (*Load Temporary Add-on*): connect two browsers, open a remote tab and window, enable extensions (Firefox shows the data-collection consent), export/import.
- [ ] Merge `dev` into `main`, tag `v1.0.0`, then `npm run package` and `npm run package:source` from the tag.
- [ ] CWS: one-time developer registration fee (US$5), upload zip, fill listing (EN + FR), privacy tab, screenshots, promo tile. Review usually takes a few days.
- [ ] AMO: upload zip, choose "On this site", upload source zip, reviewer notes, listing (EN + FR), screenshots.
- [ ] After approval: put the store links in README.

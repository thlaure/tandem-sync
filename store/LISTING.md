# Store listings & submission

Everything needed to submit v1.0.0 to the Chrome Web Store (CWS) and addons.mozilla.org (AMO).
Assets: `store/screenshots/*.png` (1280×800), `store/promo-tile-440x280.png`, `src/icons/icon-128.png`.
Re-render them with `npm run assets` (see `scripts/render-assets.mjs`).

## Build the packages

From the `v1.0.0` tag, with Node 26 (`.nvmrc`):

```sh
npm ci
npm run check          # typecheck, ESLint, tests, build, web-ext lint: no error, no warning
npm run package        # artifacts/tandem-sync-chrome-1.0.0.zip  → Chrome Web Store
                       # artifacts/tandem-sync-firefox-1.0.0.zip → addons.mozilla.org
npm run package:source # artifacts/tandem-sync-source-1.0.0.zip  → AMO "source code" upload
```

Each store gets its own zip: same code, one manifest per browser (`scripts/manifest.mjs`). Chrome's has the service worker and no Firefox keys; Firefox's has background scripts and the `gecko` settings. Rebuilding from the source zip gives byte-identical files (checked for 1.0.0).

---

## Shared texts

**Name:** Tandem Sync
**Category:** CWS *Productivity → Tools* · AMO *Tabs*
**Homepage / support:** the GitHub repository (must be public, see checklist)
**Privacy policy URL:** public URL of `PRIVACY.md` (see checklist)

### Summary (≤ 132 characters, from `_locales/*/messages.json` → `extDescription`)

- EN: Sync open tabs, bookmarks and extensions between Chrome and Firefox. End-to-end encrypted, no server.
- FR: Synchronise onglets, favoris et extensions entre Chrome et Firefox. Chiffré de bout en bout, sans serveur.

### Description — English

Tandem Sync shows the tabs open on your other browsers, their bookmarks, and the extensions you are missing, across Chrome and Firefox.

Your data never touches our servers, because there are none. Each browser writes an encrypted snapshot to a private GitHub Gist in your own account, and reads the snapshots of your other devices from there.

• See the open tabs of every device: Chrome on your work laptop, Firefox at home…
• Open one tab, or a whole window at once (pinned tabs kept, other tabs loaded lazily)
• Filter tabs and bookmarks across all devices
• Bookmarks (optional): browse the bookmarks of your other browsers, open them, or copy a link or a whole folder into this browser
• Extensions: see what is installed elsewhere but missing here, with a link to the right store page. Chrome and Firefox versions of the same extension are matched by name; ignore or link the ones that don't match.
• End-to-end encrypted: AES-256-GCM with a key derived from your passphrase. GitHub only stores encrypted data.
• Private windows, browser pages and sites you exclude are never synced
• Dark and light themes inspired by Tokyo Night, English and French
• Tiny and dependency-free: no analytics, no tracking, no remote code

Setup takes a minute: create a GitHub token with only the "gist" scope, choose a passphrase, and use the same two on each browser.

Tandem Sync shows other devices' tabs; it does not mirror or close tabs, never edits your bookmarks, and never installs extensions by itself.

### Description — Français

Tandem Sync affiche les onglets ouverts sur vos autres navigateurs, leurs favoris, et les extensions qui vous manquent, entre Chrome et Firefox.

Vos données ne passent jamais par nos serveurs : il n'y en a pas. Chaque navigateur écrit un instantané chiffré dans un GitHub Gist privé de votre propre compte, et y lit ceux de vos autres appareils.

• Voyez les onglets ouverts de chaque appareil : Chrome sur le portable du bureau, Firefox à la maison…
• Ouvrez un onglet, ou toute une fenêtre d'un coup (onglets épinglés conservés, les autres chargés à la demande)
• Filtrez les onglets et favoris de tous vos appareils
• Favoris (facultatif) : parcourez les favoris de vos autres navigateurs, ouvrez-les, ou copiez un lien ou tout un dossier dans ce navigateur
• Extensions : voyez celles installées ailleurs mais absentes ici, avec un lien vers la bonne boutique. Les versions Chrome et Firefox d'une même extension sont reconnues par leur nom ; ignorez ou associez celles qui ne correspondent pas.
• Chiffré de bout en bout : AES-256-GCM avec une clé dérivée de votre phrase secrète. GitHub ne stocke que des données chiffrées.
• Les fenêtres privées, les pages du navigateur et les sites exclus ne sont jamais synchronisés
• Thèmes sombre et clair inspirés de Tokyo Night, en français et en anglais
• Léger et sans dépendance : ni statistiques, ni pistage, ni code distant

Configuration en une minute : créez un jeton GitHub avec la seule portée « gist », choisissez une phrase secrète, et utilisez les deux sur chaque navigateur.

Tandem Sync affiche les onglets des autres appareils ; il ne les recopie ni ne les ferme, ne modifie jamais vos favoris, et n'installe jamais d'extension tout seul.

---

## Chrome Web Store — Privacy practices tab

**Single purpose:**
Show the user the open tabs, bookmarks and installed extensions of their other browsers (Chrome and Firefox), synced through an end-to-end encrypted private GitHub Gist in the user's own account.

**Permission justifications:**

| Permission | Justification |
|------------|---------------|
| `tabs` | Read the URL, title and pinned state of open tabs to build this device's snapshot, and open or switch to a tab when the user clicks one in the popup. |
| `storage` | Store settings, the user's GitHub token, the encryption key derived from the passphrase, and cached snapshots locally. |
| `alarms` | Periodic background sync every 15 minutes and retries with backoff after a network error. |
| `management` (optional) | Only when the user enables "Include my installed extensions": read the names, versions and ids of installed extensions to show which ones are missing on another device. Never used to install, remove or change extensions. |
| `bookmarks` (optional, 1.1.0) | Only when the user enables "Include my bookmarks": read the titles, URLs and folders of the user's bookmarks to show them on the user's other devices. Writes only when the user clicks "+ add here" on a bookmark from another device, which creates that bookmark (or folder) under "Other bookmarks". Never edits or deletes existing bookmarks. |
| Host `https://api.github.com/*` (optional) | Requested when the user connects sync: read and write the user's own private sync gist. |

**Remote code:** No, I am not using remote code. All code is bundled in the package.

**Data usage** — declare (conservative: the data is end-to-end encrypted and only goes to the user's own GitHub account, the developer never receives it):
- ☑ **Web history** — URLs and titles of open tabs, and of bookmarks when the user enables them (1.1.0).
- ☑ **Authentication information** — the user's GitHub token, stored locally and sent only to api.github.com.
- Certify all three: not sold to third parties; not used or transferred for purposes unrelated to the single purpose; not used to determine creditworthiness or for lending.

## AMO — submission form

- **Package:** `artifacts/tandem-sync-firefox-1.0.0.zip`.
- **Compatibility:** Firefox for desktop only. Untick *Firefox for Android*: the extension relies on the `windows` API, which Android does not have.
- **Firefox data consent** (manifest, Firefox 142+): `required: ["browsingActivity"]` (tab URLs leave the browser, encrypted, for the user's gist), `optional: ["technicalAndInteraction", "bookmarksInfo"]` (extension list and bookmarks, each requested together with its permission, `management` or `bookmarks`, when the user enables it; `bookmarksInfo` since 1.1.0).
- **Source code:** required, because the package is bundled and minified with esbuild. Upload `artifacts/tandem-sync-source-1.0.0.zip`.
- **Notes to reviewer:**

  > Build: Node 26, then `npm ci && npm run build`. Output in `dist/firefox/` is identical to the submitted package (esbuild, bundle + minify, see `scripts/build.mjs`). No remote code, no analytics. The only network requests go to api.github.com with the user's own token, to a private gist in the user's account; content is AES-256-GCM encrypted client-side (`src/lib/crypto.ts`). To test: create a GitHub token with the `gist` scope at https://github.com/settings/tokens/new?scopes=gist, open the extension settings, paste it with any passphrase (10+ chars), then click the toolbar icon. A second Firefox profile connected with the same token and passphrase shows up as another device.

- **License:** MIT (`LICENSE`).

---

## Automated releases (CI)

After both first versions are live, tag 1.2.0 manually. For later versions, merging the Release Please PR triggers publication (see [Releasing](../CONTRIBUTING.md#releasing-maintainers)). The Release workflow reads its credentials from the GitHub environment `stores` (Settings → Environments), limited to `v*` tags:

| Name | Kind | Where it comes from |
|------|------|---------------------|
| `AMO_JWT_ISSUER`, `AMO_JWT_SECRET` | secret | https://addons.mozilla.org/en-US/developers/addon/api/key/ (set) |
| `CWS_SERVICE_ACCOUNT_JSON` | secret | Google Cloud: create a project, enable the *Chrome Web Store API*, create a service account and a JSON key. Add the service account's email in the Chrome Web Store dashboard → *Account* → *Service account*. |
| `CWS_PUBLISHER_ID` | variable | Chrome Web Store dashboard → *Publisher* → *Settings* |
| `CWS_EXTENSION_ID` | variable | the item id, shown in the dashboard once the first version is uploaded |

The Chrome Web Store API cannot create an item: the first Chrome version is uploaded by hand in the dashboard. AMO accepts new versions of the existing add-on; the listing (texts, screenshots, privacy policy) is kept and edited on AMO.

## Checklist before submitting

- [x] Public privacy policy URL: https://github.com/thlaure/tandem-sync/blob/main/PRIVACY.md
- [x] `LICENSE` (MIT).
- [x] Automated checks on the built packages: Chrome for Testing and Firefox (`npm run smoke`, run by CI on every push), 0 lint warnings, reproducible source build.
- [ ] Test by hand with two real browsers: connect both with the same token and passphrase, open a remote tab and a whole window, enable extensions (Firefox shows the data-collection consent), export/import.
- [x] Tag `v1.0.0` on `main`, then `npm run package` and `npm run package:source` from the tag.
- [x] CWS: uploaded `tandem-sync-chrome-1.0.0.zip` and published [Tandem Sync 1.0.0](https://chromewebstore.google.com/detail/tandem-sync/pdbijomjbbiaikbhhgnppicopfmpgejj) on the Chrome Web Store.
- [x] AMO: submitted 2026-12-15 with `web-ext sign --channel listed` (package, source zip, listing EN + FR, desktop only, reviewer notes), then privacy policy, icon and screenshots through the AMO API. Waiting for review: https://addons.mozilla.org/en-US/developers/addon/tandem-sync/versions
- [ ] After approval: put the store links in README.
- [ ] Chrome Web Store automation: add `CWS_SERVICE_ACCOUNT_JSON`, `CWS_PUBLISHER_ID`, `CWS_EXTENSION_ID` to the `stores` environment (see *Automated releases*).

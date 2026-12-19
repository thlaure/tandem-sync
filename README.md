<p align="center">
  <img src="docs/banner.png" alt="Tandem Sync — your tabs and extensions, on every browser" width="100%" />
</p>

<p align="center">
  <a href="https://github.com/thlaure/tandem-sync/actions/workflows/ci.yml"><img alt="CI" src="https://img.shields.io/github/actions/workflow/status/thlaure/tandem-sync/ci.yml?branch=main&style=flat-square&label=ci&labelColor=1a1b26&color=9ece6a" /></a>
  <img alt="version" src="https://img.shields.io/github/package-json/v/thlaure/tandem-sync?style=flat-square&label=version&labelColor=1a1b26&color=7aa2f7" />
  <img alt="Chrome 121+" src="https://img.shields.io/badge/chrome-121%2B-7aa2f7?style=flat-square&labelColor=1a1b26" />
  <img alt="Firefox 142+" src="https://img.shields.io/badge/firefox-142%2B-ff9e64?style=flat-square&labelColor=1a1b26" />
  <img alt="Manifest V3" src="https://img.shields.io/badge/manifest-v3-bb9af7?style=flat-square&labelColor=1a1b26" />
  <a href="LICENSE"><img alt="MIT license" src="https://img.shields.io/github/license/thlaure/tandem-sync?style=flat-square&labelColor=1a1b26&color=7dcfff" /></a>
  <a href="https://ko-fi.com/thomaslaure"><img alt="Support Thomas Laure on Ko-fi" src="https://img.shields.io/badge/Ko--fi-%40thomaslaure-7dcfff?style=flat-square&logo=kofi&labelColor=1a1b26" /></a>
  <a href="https://github.com/sponsors/thlaure"><img alt="Sponsor Thomas Laure on GitHub" src="https://img.shields.io/badge/Sponsor-%40thlaure-f7768e?style=flat-square&logo=githubsponsors&labelColor=1a1b26" /></a>
</p>

<p align="center">
  <b>Your open tabs, bookmarks and installed extensions, across Chrome and Firefox.</b><br />
  End-to-end encrypted · stored in your own GitHub Gist · no server, no account, no tracking.
</p>

<p align="center">
  <a href="#-install">Install</a> ·
  <a href="#-set-up-sync">Set up sync</a> ·
  <a href="#-how-it-works">How it works</a> ·
  <a href="#-privacy--security">Privacy</a> ·
  <a href="#-develop">Develop</a> ·
  <a href="docs/TROUBLESHOOTING.md">Troubleshooting</a> ·
  <a href="CHANGELOG.md">Changelog</a> ·
  <a href="ROADMAP.md">Roadmap</a>
</p>

---

## ❯ What it does

|  |  |
|---|---|
| <img src="store/screenshots/1-tabs.png" alt="Tabs of other devices in the popup" /> | <img src="store/screenshots/2-extensions.png" alt="Extensions missing on this device" /> |

- **See every device's tabs** in one popup: Chrome on the work laptop, Firefox at home. Filter them, open one, or reopen a whole window (pinned tabs kept, the rest loaded lazily).
- **Browse every device's bookmarks** (opt-in): search them, open one, or copy a link or a whole folder into this browser's *Other bookmarks*. Your own bookmarks are never changed or deleted.
- **Find missing extensions**: what is installed on your other browsers but not here, with a link to the right store page. Known Chrome and Firefox IDs open the matching store listing. Confirm installation there. Other cross-browser matches use names and store search. You can also ignore or link entries manually.
- **Private by design**: AES-256-GCM, key derived from your passphrase on your device. GitHub only ever stores ciphertext.
- **Terminal-flavoured UI**: [Tokyo Night](https://github.com/folke/tokyonight.nvim) dark and light themes, monospace, keyboard friendly. Feels at home on an [Omarchy](https://omarchy.org) desktop, works everywhere.
- **Small**: ~32 KB packed, zero runtime dependencies, no remote code. English and French.

> Tandem Sync is a *read-only view* of your other devices. It never closes or mirrors tabs, never edits your bookmarks, and never installs extensions on its own.

## ❯ Install

Install Tandem Sync from the store for your browser:

- **Chrome:** [Chrome Web Store](https://chromewebstore.google.com/detail/tandem-sync/pdbijomjbbiaikbhhgnppicopfmpgejj)
- **Firefox:** [Firefox Add-ons](https://addons.mozilla.org/en-US/firefox/addon/tandem-sync/)

To test a local build instead, build from source:

```sh
git clone https://github.com/thlaure/tandem-sync && cd tandem-sync
npm ci && npm run build        # → dist/chrome/ and dist/firefox/
```

| Browser | Steps |
|---------|-------|
| **Chrome** / Edge / Brave | `chrome://extensions` → enable *Developer mode* → *Load unpacked* → select `dist/chrome/` |
| **Firefox** 142+ / Zen | `about:debugging#/runtime/this-firefox` → *Load Temporary Add-on* → `dist/firefox/manifest.json` (removed on restart) |

On first install the settings page opens with a short welcome guide.

## ❯ Set up sync

Tandem Sync stores its data in a private GitHub Gist on your own account. It needs a GitHub token that can only access gists.

### 1. Create the token

1. Sign in to GitHub and open **[New personal access token (classic)](https://github.com/settings/tokens/new?scopes=gist&description=Tandem%20Sync)**. The link pre-fills the note and the scope. Without it: avatar → *Settings* → *Developer settings* → *Personal access tokens* → *Tokens (classic)* → *Generate new token* → *Generate new token (classic)*.
2. **Note**: `Tandem Sync` (any name, it is only a label).
3. **Expiration**: your choice. When the token expires, sync stops with "GitHub rejected the token": create a new one and connect again (see below).
4. **Scopes**: tick **only `gist`**. Leave everything else unticked: the extension needs nothing else, and a token with fewer rights is safer if it ever leaks.
5. Click **Generate token** and copy it (`ghp_…`). GitHub shows it only once.

Use the same GitHub account (one token, or one token per device) on all your browsers: they find each other through the gist in that account. The same steps are available in the extension, under *How do I create the token?*

### 2. Connect each browser

1. Open the extension settings (⚙ in the popup, or the page that opens on first install).
2. Paste the token, choose a passphrase (10+ characters), type it again, click **Connect**.
   - First browser: the extension creates a private gist named `tandem:v1`.
   - Next browsers: it finds that gist; use the **same passphrase**, otherwise it refuses to connect.
3. Click the toolbar icon: your other devices appear once they have synced (within a few seconds, or click **Sync now**).

The token and the key derived from the passphrase stay in the browser's local storage; the passphrase itself is never stored and cannot be recovered. If you lose it, read the [recovery precautions](docs/TROUBLESHOOTING.md#the-passphrase-fails) before resetting sync.

**Replacing an expired or revoked token:** settings → **Disconnect this device**, then connect again with the new token and the same passphrase. You can revoke a token at any time in GitHub → *Settings* → *Developer settings* → *Personal access tokens*.

## ❯ How it works

```mermaid
flowchart TB
  subgraph Local["Each Chrome or Firefox profile"]
    tabs["Regular web tabs"] --> filter["Apply site exclusions"]
    bookmarks["Optional bookmarks"] --> filter
    filter --> snapshot["Local snapshot"]
    inventory["Optional extension inventory"] --> snapshot
    snapshot --> seal["Compress and encrypt with AES-256-GCM"]
    pass["Passphrase at setup"] --> derive["PBKDF2 with shared salt"]
    derive --> key["Derived key in local storage"]
    key --> seal
    key --> open["Decrypt and decompress locally"]
    open --> cache["Cached remote snapshots"]
    cache --> popup["Popup"]
  end
  subgraph Remote["Private GitHub Gist"]
    meta["tandem.json · salt and encrypted key check"]
    files["One encrypted file per profile"]
  end
  meta --> derive
  seal -->|Write own file| files
  files -->|Read other profiles| open
```

Each profile runs the same flow. The token authenticates GitHub requests.
The passphrase and derived key stay on the device.

- A snapshot is taken 10 s after tab changes, and every 15 min. It is uploaded only if its content changed (SHA-256), so idle browsers make no writes.
- Each device writes **only its own file**: no merge, no conflicts. Others are pulled when you open the popup (cheap `304 Not Modified` when nothing changed).
- Key: PBKDF2-SHA256 (600,000 iterations, per-gist salt) → AES-256-GCM. Each file is bound to its name (AAD), so files cannot be swapped.
- Details: [SPEC.md](SPEC.md).

## ❯ Privacy & security

- Sync data goes only to **your own Gist**, through `api.github.com`, with **your token**. There is no Tandem Sync server.
- Private windows, browser pages and sites you exclude (`*.bank.com`) are never part of a snapshot.
- Optional permissions are requested only when needed: `management` (extension list), `bookmarks` (bookmarks) and `api.github.com` (sync).
- Full policy: [PRIVACY.md](PRIVACY.md). Found a vulnerability? See [SECURITY.md](SECURITY.md).

## ❯ Develop

Requires Node 26 (current LTS, see `.nvmrc`).

```sh
npm ci
npm run dev             # esbuild watch → dist/chrome/ and dist/firefox/
npm run start:chrome    # Chromium with dist/chrome/ loaded (web-ext; branded Chrome 137+ ignores it, use Load unpacked)
npm run start:firefox   # Firefox with dist/firefox/ loaded (web-ext)
npm run check           # typecheck + ESLint + tests + build + web-ext lint
npm run smoke           # load dist/chrome/ in Chrome for Testing, check the background really runs
npm run coverage        # Vitest and DOM tests with coverage gates
npm run behavior        # Cucumber scenarios, requires CHROME_PATH
npm run e2e             # encrypted round trip, requires CHROME_PATH and FIREFOX_PATH
npm run smoke -- --firefox  # same in Firefox (or Zen) from dist/firefox/
npm run package         # store zips in artifacts/ (one per browser)
npm run package:source  # source zip of HEAD for the AMO review
npm run assets          # re-render the banner, social preview, promo tile and store screenshots
```

`src/manifest.json` holds both browsers' settings; the build writes one manifest per browser (`scripts/manifest.mjs`): Chrome gets the service worker, Firefox gets background scripts and its `gecko` settings.

**Demo without installing.** `demo/` runs the built pages in a normal web page with a fake `chrome.*` API and sample data:

```sh
npm run build && python3 scripts/make-demo.py
python3 -m http.server 5179 --bind 127.0.0.1
# http://127.0.0.1:5179/demo/popup.html   (?sync=off|error, ?theme=light|dark, ?lang=fr)
```

<details>
<summary><b>Project layout</b></summary>

```
src/
  manifest.json        MV3, single manifest for Chrome + Firefox
  lib/                 pure logic: snapshot, crypto, sync, gist remote, extensions diff, i18n
  background/          service worker (Chrome) / event page (Firefox)
  popup/  options/     UI pages (plain HTML + TS, no framework)
  _locales/{en,fr}/    UI strings (test/i18n.test.ts keeps both catalogs in sync)
  icons/               generated by scripts/make-icons.py
scripts/build.mjs      esbuild bundle + static copy; version from package.json
test/                  Vitest unit tests
store/                 store listing texts, screenshots, promo tile
docs/                  README banner and social preview (docs/banner.html)
```

</details>

See the [contribution guide](CONTRIBUTING.md) and [code of conduct](CODE_OF_CONDUCT.md).

## ❯ Support development

If Tandem Sync helps you pick up where you left off across browsers, you can
[sponsor Thomas Laure on GitHub](https://github.com/sponsors/thlaure) or
[buy him a coffee on Ko-fi](https://ko-fi.com/thomaslaure).
Your support helps cover maintenance and testing across Chrome and Firefox.

## ❯ License

[MIT](LICENSE) © Thomas Laure

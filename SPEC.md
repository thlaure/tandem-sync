# Tandem Sync — Specification (v0.1 draft)

A minimal, lightweight WebExtension for Chrome and Firefox that syncs **open tabs** and the **installed extensions list** across devices and browsers.

---

## 1. Goals

| # | Goal |
|---|------|
| G1 | See and open the tabs of your other devices/browsers from one popup. |
| G2 | Keep an inventory of installed extensions per device, see the differences, and install missing ones in one click. |
| G3 | Work **cross-browser** (Chrome ↔ Firefox), not only within one vendor's sync. |
| G4 | Stay lightweight: zero runtime dependencies, < 50 KB packed, no always-on background work. |
| G5 | Privacy first: data end-to-end encrypted, no telemetry, no server of our own. |

## 2. Non-goals (v1)

- Live **mirroring** of tabs (closing a tab on A closes it on B). v1 is a "tabs from other devices" view, like Firefox Sync.
- Syncing history, passwords, cookies, or extension **settings/data** (browsers don't expose other extensions' storage).
- Installing extensions silently. Browsers forbid it; we open the store page instead.
- Safari, mobile browsers (Firefox Android maybe later).
- Hosting a backend service.

## 3. Users and use cases

- **Multi-browser dev**: Chrome at work, Firefox at home. Wants to pick up the tabs left open at work.
- **New machine setup**: fresh browser profile, wants to see "extensions I have elsewhere but not here" and install them quickly.
- **Tab hoarder**: wants a periodic snapshot of open windows as a safety net (restore after crash/profile loss).

### User stories

1. As a user, I open the popup and see a list of my devices, each with its windows and tabs; clicking a tab opens it here.
2. As a user, I can open all tabs of a remote window at once (in a new window).
3. As a user, I see "Extensions missing on this device" with a link to the right store (Chrome Web Store / AMO).
4. As a user, I set up sync once with a passphrase + a remote backend token, then forget about it.
5. As a user, I can exclude URLs/domains (regex or glob) and private/incognito windows are never synced.

## 4. Architecture

```
┌──────────────── Browser (Chrome / Firefox) ────────────────┐
│                                                             │
│  popup.html/ts ──┐            options.html/ts               │
│   (UI, read)     │              (setup, exclusions)         │
│                  ▼                                          │
│        background.ts (SW on Chrome / event page on FF)      │
│         ├─ collectors: tabs.ts, extensions.ts               │
│         ├─ snapshot.ts  (build + diff + hash)               │
│         ├─ crypto.ts    (WebCrypto AES-GCM, PBKDF2)         │
│         └─ remote/      (adapter interface)                 │
│              ├─ gist.ts     (v1 default)                    │
│              ├─ webdav.ts   (v1.x)                          │
│              └─ storageSync.ts (same-vendor fallback)       │
└───────────────────────────────┬─────────────────────────────┘
                                │ HTTPS, encrypted blobs only
                                ▼
                 Remote store (user-owned: private Gist / WebDAV)
```

### 4.1 Tech choices

| Topic | Choice | Why |
|-------|--------|-----|
| Language | TypeScript, no framework | Small bundle, popup is a simple list. |
| Build | esbuild (single script) | Fast, no config sprawl. |
| Runtime deps | **None** | Use `chrome.*`/`browser.*` promise APIs directly (`globalThis.browser ?? globalThis.chrome`); no polyfill. |
| Manifest | MV3, single `manifest.json` with both `background.service_worker` (Chrome) and `background.scripts` (Firefox) | Chrome ≥121 and Firefox ≥121 accept this; fallback = two manifests generated at build. |
| UI | Plain HTML + CSS, `prefers-color-scheme` | Lightweight. |
| Tests | Vitest for pure logic (snapshot, diff, crypto, adapters with fetch mocked) | Browser APIs isolated behind thin modules. |

### 4.2 Why not just `storage.sync`?

- Chrome's and Firefox's `storage.sync` are separate backends → **no cross-browser** sync (breaks G3).
- Quota ~100 KB total, 8 KB per item, write rate limits (Chrome: 120/min, 1800/h). Hundreds of tabs don't fit without chunking.

→ Kept only as an optional adapter for users who use one browser vendor.

### 4.3 Remote backend: adapter interface

```ts
interface Remote {
  id: 'gist' | 'webdav' | 'storageSync';
  /** List device blobs with their version (etag/updated_at). */
  list(): Promise<Array<{ deviceId: string; version: string }>>;
  get(deviceId: string): Promise<Uint8Array | null>;
  /** Write only our own device's blob; ifMatch for optimistic concurrency. */
  put(deviceId: string, blob: Uint8Array, ifMatch?: string): Promise<string>;
  remove(deviceId: string): Promise<void>;
}
```

**v1 default: GitHub private Gist** — free, user-owned, versioned (history = free backups), simple REST API. One gist, one file per device: `device-<uuid>.json.enc` (base64). Token: fine-grained PAT with `gist` scope, stored in `storage.local`.

**Each device writes only its own file → no write conflicts.** This is the key simplification of the design.

## 5. Data model

```ts
type Snapshot = {
  schema: 1;
  deviceId: string;          // uuid, generated at install
  deviceName: string;        // user-editable, default "Chrome on macOS"
  browser: 'chrome' | 'firefox' | 'edge' | 'other';
  updatedAt: number;         // epoch ms
  windows: Array<{
    focused: boolean;
    tabs: Array<{
      url: string;
      title: string;
      pinned: boolean;
      groupTitle?: string;   // tab groups when API available
      groupColor?: string;
      lastAccessed?: number;
    }>;
  }>;
  extensions: Array<{
    id: string;              // browser-specific id
    name: string;
    version: string;
    enabled: boolean;
    homepageUrl?: string;
    storeUrl?: string;       // computed: CWS or AMO
  }>;
};
```

Not synced: favicons (fetched locally via `chrome://favicon`/`_favicon` API or Google s2 fallback — configurable, off by default for privacy), tab content, incognito windows, URLs matching exclusions, internal schemes (`chrome://`, `about:`, `moz-extension://`, `chrome-extension://`, `file://` by default).

### 5.1 Wire format

`gzip(JSON)` → AES-GCM encrypt → `{ v:1, salt, iv, ct }` (base64).
Typical size: 200 tabs + 40 extensions ≈ 40 KB raw → ~8 KB compressed.
Compression via native `CompressionStream('gzip')` (no deps).

## 6. Behaviour

### 6.1 Push (publish own snapshot)

- Triggers: `tabs.onCreated/onRemoved/onUpdated(url|title|pinned)`, `windows.onRemoved`, `management.onInstalled/onUninstalled/onEnabled/onDisabled`, browser startup.
- **Debounce 10 s**, then build snapshot; compute SHA-256 of plaintext; skip upload if hash unchanged.
- Fallback periodic push via `alarms` every 15 min (in case events were missed while the SW was asleep).
- Retry with exponential backoff (max 5 attempts); surface error badge on the toolbar icon.

### 6.2 Pull (read other devices)

- On popup open (lazy, the main path) + `alarms` every 15 min to keep a local cache fresh.
- `list()` → fetch only blobs whose version changed → decrypt → cache in `storage.local`.
- Devices not updated for > 30 days shown greyed out with "Remove" action.

### 6.3 Extensions

- Read via `management.getAll()` (filter: `type === 'extension'`, exclude self, exclude `installType === 'development'` optionally).
- `management` is an **optional permission**, requested from the options page when the user enables extension sync.
- "Missing here" = present on another device and not here, matched by:
  1. same browser family → exact `id`;
  2. known store pairs → compare installed IDs across browsers, even for different names. Otherwise use normalised `name` (lowercase, accents/symbols stripped, "for Chrome/Firefox" removed, product name before a `:` / ` - ` separator when ≥ 4 chars). `homepageUrl` domain was dropped as a signal: too often a generic host (github.com). The user can **manually link** a remote extension to a local one or **ignore** it; the mapping is per device (`storage.local`), since it answers "what do I want on *this* device", and can be reset from the options page.
  3. "Only on this device" = local extensions matched on no other device.
- Action: open store URL (`https://chromewebstore.google.com/detail/<id>` or `https://addons.mozilla.org/firefox/addon/<slug-or-id>/`; known pairs use the destination ID or AMO slug, unknown cross-browser entries use store search by name. Installation requires browser confirmation).
- Enable/disable remote-state replication: **not in v1** (Firefox `management.setEnabled` only works on themes; asymmetry not worth it).

### 6.4 Opening remote tabs

- Click tab → `tabs.create({ url })` in current window.
- "Open window" → `windows.create({ url: [...] })`, re-pin pinned tabs; recreate tab groups if `tabGroups` API available (feature-detected).
- Optional "discarded/lazy" open to avoid loading 50 tabs at once (`discarded: true` on Firefox; Chrome: open then `tabs.discard`).

## 7. Security & privacy

- **E2E encryption mandatory**: key = PBKDF2-SHA256(passphrase, per-gist salt, 600 000 iterations) → AES-GCM 256. Passphrase never leaves the device; derived key stored in `storage.local` (non-extractable `CryptoKey` cannot be persisted, so store raw key bytes — documented trade-off; option to re-enter passphrase per session).
- Remote only sees opaque blobs + device UUIDs.
- Token stored in `storage.local` (never in `storage.sync`).
- Minimal permissions: `tabs`, `storage`, `alarms`; `management` optional; host permission only for the chosen backend (`https://api.github.com/*`), requested at setup via `optional_host_permissions`.
- No remote code, no analytics, strict CSP (default MV3).
- Wrong passphrase → decryption fails cleanly with a "passphrase mismatch" device warning, never overwrites others' data.

## 8. UX

**Popup (≈ 360×500)**
```
┌ Tandem ─────────────── ⟳  ⚙ ┐
│ 🔍 filter tabs…               │
│ ▾ Work laptop · Chrome · 2m   │
│    ▸ Window 1 (12)  [open all]│
│    ▸ Window 2 (4)   [open all]│
│ ▸ Home · Firefox · 3h         │
│ ─────────────────────────────  │
│ Extensions: 3 missing here ›  │
└───────────────────────────────┘
```

**Options page**: device name · backend + token · passphrase · exclusions list · toggle extension sync (requests `management`) · sync interval · "Remove this device" · export/import JSON.

**Onboarding**: first device creates gist + salt; other devices paste the gist ID (or auto-discover by description `tandem:v1` in the user's gists) + same passphrase.

## 9. Non-functional requirements

| NFR | Target |
|-----|--------|
| Packed size | < 50 KB |
| Popup first paint | < 100 ms from cache |
| Background CPU | Idle except on debounced events/alarms |
| Network | ≤ 1 upload per change burst; no upload if unchanged |
| Tabs supported | 1 000 tabs / device without UI jank (virtualised list not needed below that; simple filter) |
| Browsers | Chrome ≥ 121 (and Chromium: Edge, Brave), Firefox ≥ 140 ESR (needed for Firefox's built-in data-collection consent, mandatory for new AMO extensions) |

## 10. Risks / open points

| Risk | Mitigation |
|------|-----------|
| MV3 SW killed mid-debounce on Chrome | Persist "dirty" flag in `storage.session`; alarm-based push catches up. |
| GitHub API rate limit (5 000 req/h authenticated) | Far above need; conditional requests with ETag. |
| Cross-browser extension matching is fuzzy | Manual link/ignore table; never auto-act. |
| Store review (`management` + `tabs` look sensitive) | Optional permissions, clear privacy policy, no remote code. |
| Users losing passphrase | Data unrecoverable by design; it's only a sync cache — re-setup from scratch. |

## 11. Decisions (2026-12-15)

1. **Cross-browser Chrome ↔ Firefox: required.** → `storage.sync` cannot be the main backend.
2. **Backend: private GitHub Gist** (free, user-owned). WebDAV stays post-v1.
3. **Sync model: devices view** (read-only "tabs from other devices"), the simplest option. Two-way mirroring is out of scope.
4. **Distribution: public on Chrome Web Store + addons.mozilla.org.** → Needs a privacy policy, a store listing, and permissions kept minimal. Chrome Web Store charges a one-time $5 developer fee; AMO is free.
5. **Synced tabs are shown in the extension popup only for v1.** The native bookmarks mirror is a future feature (§12).

## 11b. Bookmarks devices view (v1.1, opt-in)

Each device can add its bookmarks to its snapshot, so other devices can browse them in the popup, like tabs.

- **Opt-in**: optional `bookmarks` permission (Firefox: optional data consent `bookmarksInfo`), toggled with "Include my bookmarks" in the settings. Off by default.
- **Read-only, one-way**: no merge, no conflict handling. The only write is the user clicking "+ add here" on a remote bookmark or folder, which copies it under *Other bookmarks* (skipped if the URL is already bookmarked anywhere).
- **Model**: roots mapped to `toolbar` / `menu` / `other` / `mobile` (Chrome `folderType`, Firefox root ids), same-kind roots merged, managed bookmarks skipped, only `http(s)` links, exclusions applied, at most 5,000 links (`truncated` flag).
- **Size guard**: if the encrypted device file would exceed ~900 KB (GitHub truncates gist files over 1 MB), the bookmark tree is dropped and only the count is kept.
- **Popup**: lazy-rendered folder tree per device; the filter box also searches bookmarks (title or URL) and shows the folder path.

## 12. Future feature: bookmarks folder mirror (post-v1, opt-in)

Show other devices' tabs in the browser's native bookmarks, so they are reachable from the bookmarks bar/menu and address-bar search without opening the popup.

```
📁 Tandem
  📁 Work laptop · Chrome
    📁 Window 1
      🔗 tab…
  📁 Home · Firefox
```

- **One-way, read-only**: built from pulled snapshots; edits the user makes inside the folder are overwritten. Never touches bookmarks outside `Tandem/`.
- **API**: `bookmarks` (Chrome + Firefox), requested as an optional permission when the feature is enabled. Off by default.
- **Update**: after each pull, diff the wanted tree against the current folder and apply minimal create/update/remove ops (no full rebuild, to avoid flicker and churn in native sync).
- **Risk: native browser sync** (Chrome Sync / Firefox Sync) copies the folder to other devices of the same browser family, which also write it → duplicates or edit races. Mitigations: elect one writer per browser family (setting "This device manages the bookmarks folder"), and/or find nodes by title+url instead of stored ids and dedupe.
- **Out of scope**: two-way bookmark sync between browsers (merging, conflicts, tombstones). Point users to existing tools (e.g. Floccus).

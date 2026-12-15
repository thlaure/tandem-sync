# Tandem Sync — Roadmap

Estimates assume one developer, part-time (~10 h/week). Each milestone ends with something usable.

| Milestone | Scope | Est. | Exit criteria |
|-----------|-------|------|---------------|
| **M0 — Scaffold** | Repo, TS + esbuild, single MV3 manifest (Chrome SW + Firefox scripts), `browser ?? chrome` shim, Vitest, lint, `web-ext run` / Chrome "load unpacked" scripts, CI (build + test + `web-ext lint`). | 0.5 wk | Empty popup loads in both browsers; CI green. |
| **M1 — Local snapshot** | `tabs.ts` + `extensions.ts` collectors, `Snapshot` model, exclusions, debounce + hash, store in `storage.local`. Popup shows **own** snapshot. | 1 wk | Snapshot updates within 10 s of tab changes; unit tests for builder/exclusions. |
| **M2 — Crypto + Gist remote** | `crypto.ts` (PBKDF2, AES-GCM, gzip), `Remote` interface, Gist adapter (create/discover gist, ETag), options page (token, passphrase, device name), error badge + backoff. | 1.5 wk | Two Chrome profiles see each other's encrypted blobs in the gist; wrong passphrase handled. |
| **M3 — Devices view (MVP)** | Pull on popup open + alarm, cache, device list with windows/tabs, filter box, open tab / open window (pinned, lazy), stale device removal. | 1 wk | **MVP release**: Chrome ↔ Firefox tab sync works end-to-end. |
| **M4 — Extensions diff** | Optional `management` permission flow, missing/extra diff, store links (CWS / AMO / cross-store search), manual link/ignore mapping. | 1 wk | "3 missing here" list with working store links on both browsers. |
| **M5 — Polish & publish** | Onboarding flow, dark mode, i18n (en/fr), export/import JSON, privacy policy, icons, store listings, submit to CWS + AMO. | 1 wk | v1.0 listed on both stores. *Done up to submission: see `store/LISTING.md` checklist.* |

**v1.0 total ≈ 6 weeks part-time.**

## Post-v1 (prioritise by feedback)

| Version | Feature |
|---------|---------|
| v1.1 | **Bookmarks devices view** (opt-in, done): browse/search/open other devices' bookmarks, copy a link or folder here. See SPEC §11b. |
| v1.2 | Cross-browser install links for known extension pairs, with store search fallback. |
| Later | WebDAV adapter (Nextcloud, etc.); `storage.sync` adapter for single-vendor zero-setup mode. |
| v1.3 | Tab groups round-trip (Chrome + Firefox `tabGroups` where available); "send tab to device" (push a URL into another device's inbox file). |
| v1.4 | **Bookmarks folder mirror** (opt-in): write remote devices' tabs into a native `Tandem/<device>/<window>` bookmark folder via `bookmarks` API (optional permission). Handle duplicate writes caused by native browser sync (single writer per browser family or dedupe by title/url). See SPEC §12. |
| v1.5 | Snapshot history browser (uses gist revisions) → restore a past session. |
| v2.0 | Named shared sessions with two-way mirroring (LWW per tab, tombstones) — only if real demand. |
| later | Firefox Android support; Edge/Brave store listings. |

## Critical path & first steps

1. M0 scaffold — validate the dual-background manifest on both browsers **first** (biggest compat risk).
2. Spike: Gist API + WebCrypto round-trip in a throwaway script (1 h) before building M2.
3. Then M1 → M2 → M3 in order; M4 can run in parallel with M3 (independent module).

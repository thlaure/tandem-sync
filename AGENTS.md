# Working on Tandem Sync

- Read [CONTRIBUTING.md](CONTRIBUTING.md) and the relevant section of [SPEC.md](SPEC.md).
  Base feature work on `dev`. Keep release tags and store submissions separate from routine changes.
- Use Node 26 from `.nvmrc` and `npm ci`. Keep dependencies development-only.
- Keep pure transformations in `src/lib/`. Guard optional browser APIs and their events
  before registering listeners. Change manifests via `src/manifest.json` and
  `scripts/manifest.mjs`. Generated files in `dist/` and `artifacts/` are disposable.
- Maintain both English and French catalogs. Document user-visible changes under
  Unreleased in [CHANGELOG.md](CHANGELOG.md). Review privacy and store disclosures
  whenever data collection or permissions change.
- Use synthetic profiles and fixtures. Keep real tokens, derived keys, passphrases,
  Gist contents and browsing data out of tests, output and commits.
- Run `npm run check` after code changes. Use `npm run coverage` to inspect gaps.
  After building, run the browser checks in CONTRIBUTING for changes to startup,
  permissions or sync. Run `npm run behavior` and `npm run e2e` with the local Gist fixture. Use functional scenario tags.

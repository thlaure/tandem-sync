# Contributing

Thanks for helping. Tandem Sync aims to stay **small, dependency-free and private**: please keep that in mind before proposing a feature.

Please follow the [code of conduct](CODE_OF_CONDUCT.md). For setup problems, see [Troubleshooting](docs/TROUBLESHOOTING.md).

## Before you start

- Bugs: open an issue with the browser + version and steps to reproduce.
- Features: open an issue first to discuss it. Check [ROADMAP.md](ROADMAP.md) and the non-goals in [SPEC.md](SPEC.md) §2.

## Workflow

```sh
nvm use          # Node 26 LTS (.nvmrc)
npm ci
npm run dev      # rebuilds dist/chrome/ and dist/firefox/ on change; reload the extension in the browser
npm run check    # must pass with no warning: typecheck, ESLint, tests, build, web-ext lint
npm run smoke    # real-browser check of the built extension (CI runs it in Chrome and Firefox)
```

`npm run smoke` needs a Chrome for Testing binary, because branded Chrome refuses to load unpacked extensions from automation. For Firefox, any Firefox-based browser works (Firefox, Zen):

```sh
npx @puppeteer/browsers install chrome@stable   # prints the binary path
CHROME_PATH="<that path>" npm run smoke
FIREFOX_PATH="/Applications/Firefox.app/Contents/MacOS/firefox" npm run smoke -- --firefox
```

- Branch from `dev`, open the pull request against `dev`.
- Keep pure logic in `src/lib/` with unit tests in `test/`; keep browser API calls in `src/background/` and the pages.
- Every UI string goes in **both** `src/_locales/en/messages.json` and `src/_locales/fr/messages.json` (`test/i18n.test.ts` enforces it).
- No new runtime dependencies, no remote code, no analytics.
- Commit messages follow [Conventional Commits](https://www.conventionalcommits.org) (`feat:`, `fix:`, `docs:`…).

## Testing sync and coverage

Run `npm run coverage` to test the TypeScript in `src/`, including files no test imports.
The unit and DOM tests use Vitest, jsdom and simulated WebExtension APIs. Browser results
are reported separately. Open `coverage/index.html` to inspect uncovered decisions.

| Coverage gate | Lines | Branches | Functions | Statements |
| --- | ---: | ---: | ---: | ---: |
| All source | 100% | 95% | 95% | 95% |
| Shared library including remote adapters | 100% | 95% | 100% | 100% |
| Background | 100% | 95% | 95% | 95% |
| Popup and options combined | 100% | 90% | 90% | 90% |

Use Node 26 and set `CHROME_PATH` to Chrome for Testing and `FIREFOX_PATH` to Firefox
as shown above. Build once after changing source files.

```sh
npm run build
npm run behavior                  # Cucumber scenarios in isolated Chrome profiles
npm run behavior -- --tags @tabs  # one functional area
npm run e2e                       # Chrome and Firefox, both directions
```

Add user workflows in [features/sync.feature](features/sync.feature) using functional
tags. Step definitions live in [features/steps.mjs](features/steps.mjs). Cucumber produces
`reports/behavior.html` and `reports/behavior.xml` (JUnit). CI runs the full suites on
pull requests and uploads coverage and behavior reports for seven days, including on failure.

The test harness uses disposable builds, synthetic credentials and a loopback Gist API.
It pre-grants bookmarks and local host access. Firefox automation checks the granted
host instead of opening a permission prompt. The extension comparison scenario supplies
a cached inventory. Live GitHub, native permission dialogs and third-party store installs
remain manual checks. Never supply real tokens or use your personal browser profile.

Dependabot targets `dev` weekly for npm and GitHub Actions. Review major upgrades
individually and keep the lockfile in sync.

## Changelog

For user-visible changes, add a short entry under **Unreleased** in [CHANGELOG.md](CHANGELOG.md)
in the same pull request. Describe what users can do, any new permissions, and any action
needed after upgrading. Group entries under Added, Changed, Deprecated, Removed, Fixed, or
Security. Omit empty groups and internal-only changes.

## Style

TypeScript strict, small functions, comments explaining *why*. UI follows the Tokyo Night palette defined at the top of `src/styles.css`.

## Releasing (maintainers)

1. Bump `version` in `package.json` on `dev` (the build copies it into both manifests).
2. Move the entries shipping in this release under `## [X.Y.Z] - YYYY-MM-DD` below **Unreleased**.
   Keep pending changes under **Unreleased**. Add a link to `compare/vPREVIOUS...vX.Y.Z`
   and update the **Unreleased** link to `compare/vX.Y.Z...dev`. Check the date before tagging.
   Preview the notes with `node scripts/release-notes.mjs X.Y.Z`. A missing, duplicate,
   undated or empty section stops the release. New GitHub releases use this section as
   their body. Rebuilding an existing release preserves its edited notes.
3. Merge `dev` into `main` through a pull request.
4. Tag `main` with that version and push the tag:

   ```sh
   git tag -a v1.2.3 -m "Tandem Sync 1.2.3" origin/main && git push origin v1.2.3
   ```

The **Release** workflow (`.github/workflows/release.yml`) runs the same CI gates on the tag, checks the version against `package.json`, extracts the release notes, builds the Chrome, Firefox and source zips, attaches them to a GitHub Release, and submits them to addons.mozilla.org and the Chrome Web Store. Store credentials live in the `stores` environment, usable only by `v*` tags (see `store/LISTING.md`). A store whose credentials are missing is skipped and named in the run summary.

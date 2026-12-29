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

## Dependency maintenance

Dependabot groups minor and patch updates monthly on `dev`, with a seven-day cooldown.
Security fixes target `main` independently. After merging one, bring it back into `dev`.
In January, April, July and October, read the **Quarterly dependency review** run summary
in GitHub Actions. Check upstream migration notes and peer dependencies before opening
a dedicated PR for each useful major upgrade. Revisit the temporary Cheerio overrides
and `tools/domutils-compat` when upgrading web-ext.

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

### One-time transition to 1.2.0

Wait for the first Chrome and Firefox store approvals. The package and Release Please
manifest already say 1.2.0. On `dev`, run `node scripts/prepare-changelog.mjs 1.2.0`
and review `node scripts/release-notes.mjs 1.2.0`. Merge that change into `main`
through a PR. On the reviewed commit, create and push the annotated `v1.2.0` tag.
This starts publication. Release Please waits until the GitHub release is public.

### Subsequent releases

1. Merge changes from `dev` into `main`. Keep Conventional Commit subjects and
   user-facing notes under **Unreleased**. Use `fix:` or `perf:` for patches, `feat:`
   for minor releases and `feat!:` or a `BREAKING CHANGE:` footer for major releases.
   Documentation, CI and test commits alone do not request a release.
2. Release Please opens or updates a separate release PR against `main`. It updates
   the package, lockfile and release manifest. The workflow moves the reviewed
   Unreleased entries into a dated section and updates the comparison links.
   If release notes are missing, add them via `dev` and merge again.
3. Review the proposed version, date, changelog, permissions and store disclosures.
   If GitHub asks for approval to run automation-created PR checks, approve the runs.
   The workflow also dispatches CI on the release branch. Merge the release PR
   only when ready to publish. The bot never approves or merges PRs.
4. Release Please creates the tag and GitHub release. The workflow explicitly
   dispatches Release on the tag because GitHub suppresses push triggers for
   tags created with its workflow token. The tag reruns CI before uploading
   Chrome, Firefox and source archives, applying the reviewed notes and submitting
   to configured stores. Check the summary for skipped stores.
5. Bring `main` back into `dev` before the next change so the release metadata and
   empty Unreleased section carry forward. Use a fast-forward when possible.

The repository needs GitHub Actions permission to create pull requests. The release
workflow uses the tag-only `stores` environment described in [the store guide](store/LISTING.md).
For a failed dispatch, select **Actions → Release → Run workflow** on the exact tag.
Keep publication off for archive-only retries. Enable generated notes only to replace
the existing release body with the changelog. Check each store before resubmitting.

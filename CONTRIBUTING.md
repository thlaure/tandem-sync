# Contributing

Thanks for helping. Tandem Sync aims to stay **small, dependency-free and private**: please keep that in mind before proposing a feature.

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

## Style

TypeScript strict, small functions, comments explaining *why*. UI follows the Tokyo Night palette defined at the top of `src/styles.css`.

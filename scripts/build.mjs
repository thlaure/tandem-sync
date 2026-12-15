// Build script: bundles the TS entry points with esbuild and copies static assets, once per
// browser: dist/chrome/ and dist/firefox/ differ only by their manifest (see ./manifest.mjs).
// Usage: node scripts/build.mjs [--watch]
import { build, context } from 'esbuild';
import { cp, mkdir, readFile, rm, writeFile } from 'node:fs/promises';
import { manifestFor } from './manifest.mjs';

const watch = process.argv.includes('--watch');
const BROWSERS = /** @type {const} */ ({ chrome: 'chrome121', firefox: 'firefox142' });

const STATIC = [
  ['src/popup/popup.html', 'popup/popup.html'],
  ['src/options/options.html', 'options/options.html'],
  ['src/styles.css', 'styles.css'],
  ['src/icons', 'icons'],
  ['src/_locales', '_locales'],
];

const pkg = JSON.parse(await readFile('package.json', 'utf8'));
const source = JSON.parse(await readFile('src/manifest.json', 'utf8'));

await rm('dist', { recursive: true, force: true });

for (const [browser, target] of Object.entries(BROWSERS)) {
  const outdir = `dist/${browser}`;
  await mkdir(outdir, { recursive: true });
  for (const [from, to] of STATIC) await cp(from, `${outdir}/${to}`, { recursive: true });
  const manifest = manifestFor(source, /** @type {'chrome' | 'firefox'} */ (browser), pkg.version);
  await writeFile(`${outdir}/manifest.json`, `${JSON.stringify(manifest, null, 2)}\n`);

  const options = {
    entryPoints: {
      'background/background': 'src/background/background.ts',
      'popup/popup': 'src/popup/popup.ts',
      'options/options': 'src/options/options.ts',
    },
    outdir,
    bundle: true,
    format: /** @type {const} */ ('esm'),
    target: [target],
    minify: !watch,
    sourcemap: watch ? /** @type {const} */ ('inline') : false,
    legalComments: /** @type {const} */ ('none'),
    logLevel: /** @type {const} */ ('info'),
  };
  if (watch) await (await context(options)).watch();
  else await build(options);
}

if (watch) console.info('[build] watching… (static files copied once; restart after editing HTML/CSS/manifest)');

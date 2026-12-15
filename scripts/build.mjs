// Build script: bundles TS entry points with esbuild and copies static assets to dist/.
// Usage: node scripts/build.mjs [--watch]
import { build, context } from 'esbuild';
import { cp, mkdir, readFile, rm, writeFile } from 'node:fs/promises';

const watch = process.argv.includes('--watch');
const outdir = 'dist';

const options = {
  entryPoints: {
    'background/background': 'src/background/background.ts',
    'popup/popup': 'src/popup/popup.ts',
    'options/options': 'src/options/options.ts',
  },
  outdir,
  bundle: true,
  format: 'esm',
  target: ['chrome121', 'firefox140'],
  minify: !watch,
  sourcemap: watch ? 'inline' : false,
  legalComments: 'none',
  logLevel: 'info',
};

const STATIC = [
  ['src/popup/popup.html', 'popup/popup.html'],
  ['src/options/options.html', 'options/options.html'],
  ['src/styles.css', 'styles.css'],
  ['src/icons', 'icons'],
  ['src/_locales', '_locales'],
];

async function copyStatic() {
  for (const [from, to] of STATIC) {
    await cp(from, `${outdir}/${to}`, { recursive: true });
  }
  // Keep manifest version in sync with package.json (single source of truth).
  const pkg = JSON.parse(await readFile('package.json', 'utf8'));
  const manifest = JSON.parse(await readFile('src/manifest.json', 'utf8'));
  manifest.version = pkg.version;
  await writeFile(`${outdir}/manifest.json`, `${JSON.stringify(manifest, null, 2)}\n`);
}

await rm(outdir, { recursive: true, force: true });
await mkdir(outdir, { recursive: true });
await copyStatic();

if (watch) {
  const ctx = await context(options);
  await ctx.watch();
  console.info('[build] watching… (static files copied once; restart after editing HTML/CSS/manifest)');
} else {
  await build(options);
}

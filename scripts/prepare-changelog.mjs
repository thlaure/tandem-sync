import { readFileSync, writeFileSync } from 'node:fs';
import { releaseNotes } from './release-notes.mjs';

// Preserve contributor-written entries and the comparison links used by Keep a Changelog.
export function promote(markdown, version, date) {
  if (!/^\d+\.\d+\.\d+$/.test(version)) throw new Error('Expected X.Y.Z');
  if (!/^\d{4}-\d{2}-\d{2}$/.test(date) || new Date(date).toISOString().slice(0, 10) !== date) {
    throw new Error('Expected a valid ISO release date');
  }
  const log = markdown.replace(/\r\n/g, '\n');
  const previous = log.match(/^## \[(\d+\.\d+\.\d+)\] - /m)?.[1];
  if (!previous || !log.includes('## [Unreleased]\n')) throw new Error('Missing changelog headings');
  const parts = version.split('.').map(Number);
  const old = previous.split('.').map(Number);
  const changed = parts.findIndex((part, i) => part !== old[i]);
  if (changed < 0 || parts[changed] < old[changed]) throw new Error('Version must increase');
  const compare = 'https://github.com/thlaure/tandem-sync/compare/';
  const link = `[Unreleased]: ${compare}v${previous}...dev`;
  if (!log.includes(link)) throw new Error('Unexpected Unreleased comparison link');
  const updated = log
    .replace('## [Unreleased]\n', `## [Unreleased]\n\n## [${version}] - ${date}\n`)
    .replace(link, `[Unreleased]: ${compare}v${version}...dev\n[${version}]: ${compare}v${previous}...v${version}`);
  releaseNotes(updated, version);
  return updated;
}

if (import.meta.main) {
  const [, , version, date = new Date().toISOString().slice(0, 10)] = process.argv;
  const file = 'CHANGELOG.md';
  writeFileSync(file, promote(readFileSync(file, 'utf8'), version, date));
}

import { readFileSync } from 'node:fs';

export function releaseNotes(markdown, version) {
  const sections = markdown.replace(/\r\n/g, '\n').split(/^## /m).slice(1);
  const matches = sections.filter((section) => section.startsWith(`[${version}] `));
  if (matches.length !== 1 || !/^\[[^\]]+\] - \d{4}-\d{2}-\d{2}\n/.test(matches[0])) {
    throw new Error(`Expected one dated CHANGELOG.md section for ${version}`);
  }
  const body = matches[0].split('\n').slice(1).join('\n').split(/^\[[^\]]+\]: /m)[0].trim();
  if (!/^- \S/m.test(body)) throw new Error(`No release entries for ${version}`);
  return body;
}

if (import.meta.main) {
  console.log(releaseNotes(readFileSync('CHANGELOG.md', 'utf8'), process.argv[2]));
}

import { expect, it } from 'vitest';
import { releaseNotes } from '../scripts/release-notes.mjs';

const log = `# Changelog
## [Unreleased]
- Pending
## [1.2.0] - 2026-12-15
### Added
- New
  detail
## [1.0.0] - 2026-12-01
- First
[Unreleased]: https://example.org
`;

it('isolates a dated release and omits the comparison footer', () => {
  expect(releaseNotes(log, '1.2.0')).toBe('### Added\n- New\n  detail');
  expect(releaseNotes(log.replaceAll('\n', '\r\n'), '1.0.0')).toBe('- First');
});

it('rejects missing, duplicate, undated and empty releases', () => {
  for (const input of ['', log + log, log.replace('2026-12-15', 'pending'), log.replace('- New', '')]) {
    expect(() => releaseNotes(input, '1.2.0')).toThrow();
  }
});

import { promote } from '../scripts/prepare-changelog.mjs';

const pending = log.replace('https://example.org', 'https://github.com/thlaure/tandem-sync/compare/v1.2.0...dev');

it('promotes only pending entries and maintains both compare links', () => {
  const result = promote(pending, '1.3.0', '2027-01-03');
  expect(result).toContain('## [Unreleased]\n\n## [1.3.0] - 2027-01-03');
  expect(releaseNotes(result, '1.3.0')).toBe('- Pending');
  expect(releaseNotes(result, '1.2.0')).toBe(releaseNotes(pending, '1.2.0'));
  expect(result).toContain('compare/v1.3.0...dev');
  expect(result).toContain('[1.3.0]: https://github.com/thlaure/tandem-sync/compare/v1.2.0...v1.3.0');
});

it('rejects empty entries, stale links, invalid dates and duplicate or regressing versions', () => {
  const date = '2027-01-03';
  for (const version of ['v1.3.0', '1.2.0', '1.1.9']) expect(() => promote(pending, version, date)).toThrow();
  expect(() => promote(pending, '1.3.0', '2027-02-29')).toThrow();
  expect(() => promote(log, '1.3.0', date)).toThrow();
  expect(() => promote(pending.replace('- Pending', ''), '1.3.0', date)).toThrow();
});

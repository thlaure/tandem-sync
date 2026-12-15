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

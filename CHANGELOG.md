# Changelog

Notable changes to Tandem Sync follow [Keep a Changelog](https://keepachangelog.com/en/1.1.0/)
and [Semantic Versioning](https://semver.org/). Dates refer to GitHub releases.
Browser stores may publish updates later.

## [Unreleased]

## [1.2.0] - 2026-12-18

### Added

- Settings now includes optional links to support development through GitHub Sponsors and Ko-fi.
- Turn on **Include my bookmarks** to share bookmarks from this browser through encrypted sync.
  Browse and search folders by device, open links, or copy a bookmark or folder into **Other bookmarks**.
  Copying skips existing URLs and leaves existing bookmarks untouched.
  The bookmark view includes up to 5,000 HTTP and HTTPS links per device and respects site exclusions.
  If the encrypted snapshot exceeds 900,000 bytes, only the bookmark count is shared so tabs and extensions can still sync.

### Changed

- **Missing here** now opens the matching Chrome or Firefox listing for 14 known extension pairs.
  Tandem recognizes installed pairs by ID even when their names differ. Other cross-browser entries
  still offer store search. You confirm each installation in the destination browser.

## [1.0.0] - 2026-12-15

### Added

- Sync open tabs between Chrome and Firefox through a private GitHub Gist with end-to-end encryption.
- Search tabs by device, open individual tabs, or reopen a window with its pinned tabs.
- Optionally compare installed extensions, find missing ones in the browser store, and link or ignore matches.
- Use Tandem in English or French with a light, dark, or system theme.

[Unreleased]: https://github.com/thlaure/tandem-sync/compare/v1.2.0...dev
[1.2.0]: https://github.com/thlaure/tandem-sync/compare/v1.0.0...v1.2.0
[1.0.0]: https://github.com/thlaure/tandem-sync/releases/tag/v1.0.0

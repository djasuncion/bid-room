# Changelog

Format: [Keep a Changelog](https://keepachangelog.com/en/1.1.0/).

## [Unreleased]

### Added
- Project folders, rules and brief.
- V1 spec in `docs/SPEC.md`, approved.
- Core rules for quotes, dates, money and status, with plain code deciding every status.
- Scorer with the spec's pass marks, structure checks, and a hidden test set the builder does not read.
- Claude pipeline run locally through Claude Code, with call limits and a cache.
- Invented dev tender of 48 pages with company files and an answer key.
- App that replays a saved run: requirements on the highlighted tender page, sourced draft, buyer review, approval and an about page.
- Saved runs of two hidden tests and report. Not released: they caught 10 of 14 and 9 of 11 planted gaps against a mark of 100%.

### Changed
- Euro and pound signs read as their currency codes. Counts can carry a "since" date, and a stated quantity has its own check.

### Known issues
- Projects given as a date range, counts with words between the thing and the number, and "valid until at least" go to a person.

# Tasks

Each task: tests pass, `npm run verify` passes, then commit. Details in [plan.md](plan.md).

## Phase 1: Foundation

- [x] 1. Scaffold. Accept: Next.js static export builds, `verify` and `score` exist, search ignores the holdout. Verify: `npm run verify && npm run score`
- [x] 2. Core schemas and quote rule. Accept: NFKC, whitespace, hyphenation, 600 limit, wrong page rejected. Verify: unit tests
- [x] 3. Dates, money and status checks. Accept: every check type, time zones, ambiguity goes to `ask`. Verify: unit tests. After 2
- [x] 4. Scorer. Accept: every mark, matching, hash and exit rule covered by hand-made runs. Verify: unit tests, `npm run score`. After 2, 3
- [ ] 5. Holdout checked by a second fresh subagent and merged into the first branch. Accept: counts reported, no content seen. Verify: structure check. After 4

### Checkpoint: first pull request, fresh review, merged

## Phase 2: Data and pipeline

- [x] 6. Ingest PDF and Word. Accept: page text with positions, paragraph numbers. Verify: unit tests on real files. After 2
- [x] 7. Dev documents, key and judge cases. Accept: 48 pages, counts, gaps and near misses meet the spec, page 47 fails as intended. Verify: data tests, look at rendered pages. After 6
- [x] 8. Claude adapter. Accept: flags, limits, cache and failures work with a fake. Verify: unit tests. After 2
- [x] 9. Extract, confirm and match stages. Accept: produces statuses for dev. Verify: unit tests, `npm run pipeline -- --set dev`. After 3, 6, 7, 8
- [x] 10. Draft, check, review, total and judge stages. Accept: complete saved run. Verify: unit tests, dev run. After 9
- [ ] 11. Tune on dev only. Accept: every mark met on dev. Verify: `npm run score`. After 4, 10

### Checkpoint: pipeline reviewed by a fresh subagent

## Phase 3: App

- [ ] 12. Theme, shell and replay. Accept: document desk style, labels always visible, skippable. Verify: browser. After 10
- [ ] 13. Requirements and document view. Accept: page 47 within two clicks, highlight, calculation. Verify: Playwright. After 12
- [ ] 14. Draft and review views. Accept: every sentence links to its source. Verify: Playwright. After 13
- [ ] 15. Approval. Accept: stale, reset, blocked storage. Verify: unit tests, Playwright. After 14
- [ ] 16. About page, accessibility and phone layout. Accept: axe clean, 375px and 1440px, no outside requests. Verify: `npm run e2e`. After 15

### Checkpoint: whole app reviewed by fresh subagents, fixes merged

## Phase 4: Final

- [ ] 17. Frozen dev run and the single holdout run. Accept: committed together. Verify: `npm run score -- --final`. After 16
- [ ] 18. Report, README, changelog, release 0.1.0. Accept: spec success criteria 9 to 11. Verify: read against the score output. After 17
- [ ] 19. Handoff and report to the coordinator. After 18

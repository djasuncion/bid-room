# Implementation Plan: Bid Room V1

Source spec: [docs/SPEC.md](../docs/SPEC.md)

## Overview

Core logic and scorer come first, because they define what correct means. Then the dev documents, the Claude pipeline, the app, and one frozen final run.

## Dependency order

```
core schemas, quotes, dates, money
  ├── scorer (fixtures)
  ├── ingest ── dev documents and key
  │     └── Claude stages ── dev tuning
  │                └── app on a saved dev run
  └── final dev + holdout run ── report ── release
```

## Architecture decisions

- `src/core/` holds schemas and rules shared by pipeline, scorer and app. The saved run is the only contract between pipeline and app.
- Pipeline and scorer are TypeScript run directly by Node 24 and 26 type stripping, so no extra runner is needed. Imports use `.ts` extensions and no syntax that needs transformation.
- Claude is called through one adapter, replaced by a fake in tests.
- Dev documents are built from scripts and committed as files.
- The app shows a run from a Git-ignored copy until the final run is committed, since no run is committed while the pipeline changes.

## Risks

| Risk | Impact | Mitigation |
|---|---|---|
| Line breaks and columns break quotes in PDF text | High | Ingest is built early and tested on real PDFs |
| Holdout layout breaks ingest, which cannot be tuned on it | High | Dev documents vary tables, footnotes, lists and fonts. The holdout structure check prints counts only |
| Strict marks missed in the only final run | High | Tune on dev, report any failure as is |
| Shared usage limit | Medium | Cached calls, batches, at most 2 calls at once |
| Holdout content leaks into this session | High | Excluded from searches, diffs and reviews, including `.claude/worktrees/` |
| Pipeline bug found after the freeze | Medium | Full review and browser test before the final run |

## Open questions

None. Choices during the build go to `docs/DECISIONS.md`.

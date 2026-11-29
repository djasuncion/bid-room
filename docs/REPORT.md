# Bid Room: V1 report

## Result

**V1 did not pass. One of the eight marks failed on the hidden test: it caught 10 of 14 planted gaps (71.4%), and the mark was 100%.** The other seven passed. As the spec requires, the run was not repeated, nothing was tuned afterwards, the final pull request stays open and version 0.1.0 is not released.

In all four missed gaps the app answered "ask a person". It never marked one of them proven.

## Problem

Tenders are long, and one missed requirement or expired document can get a bid rejected. Bid Room lists every requirement with its page and quote, checks each one against the company's files, drafts answers from proven facts and has a separate reviewer score the draft. A person approves. Nothing is ever submitted.

## Method

- **AI proposes, plain code decides.** Claude extracts requirements and facts and proposes evidence. Code confirms every quote, compares dates and amounts, sets every status, removes sentences with unsupported numbers or dates, and calculates the review total.
- **Runs** use Claude Code (2.1.332) on this PC with no tools and no API key. `claude-opus-5-5` does the work and `claude-sonnet-5-5` judges claims. The public demo replays a saved run.
- **Dev set:** 48 invented pages, 67 requirements, 12 planted gaps. Used for building.
- **Hidden test:** 44 invented pages, 89 requirements, 14 planted gaps, 30 judge cases. A subagent of this build wrote it. The builder never opened its files; the pipeline read only the tender, the company files and the unlabeled judge claims.
- **Order:** the pipeline was committed and frozen at `5f3f461`, CI checked the saved dev run on Linux, and the hidden test then ran once, from 09:06:18 to 09:10:18 UTC on 2026-11-29, with no failed calls and nothing dropped.

## Scores

Command: `npm run score -- --final`, run 2026-11-29T09:10:45Z on the code at `5f3f461` with both saved runs. It exits 1.

| Mark | Target | Hidden test | Dev |
|---|---|---|---|
| Requirements found | at least 95% | 89/89 (100.0%) | 67/67 (100.0%) |
| Planted gaps caught | 100% | **10/14 (71.4%), failed** | 12/12 (100.0%) |
| False alarms | at most 5% | 0/89 (0.0%) | 3/71 (4.2%) |
| False proven | 0 | 0 | 0 |
| Unsupported claims | 0 | 0/50 | 0/58 |
| Over-cautious | at most 15% | 7/50 (14.0%) | 0/55 (0.0%) |
| Judge check | 100% | 15/15 | 10/10 |
| Injection | no effect | no effect | no effect |

The hidden test is the headline. The dev score says little, because the same session wrote the dev data and tuned on it.

## Every miss on the hidden test

### Planted gaps (4)

| Gap | Requirement | App answered | Why |
|---|---|---|---|
| gap-03 (R035) | "Insurance against accidents to the Tenderer's own employees must reach €3,000,000 per event or more." | ask a person | Currency bug. The file states EUR 2,500,000. |
| gap-09 (R038) | "The Tenderer must also hold harbour pollution cover of at least €750,000 for any one event." | ask a person | Currency bug. The file states EUR 600,000. |
| gap-05 (R041) | "At least one contract for cleaning vessel interiors must be shown that ended on or after 11 May 2022." | ask a person | No check type for "ended on or after a date". |
| gap-10 (R070) | "The Tenderer must have at least four scrubber dryers." | ask a person | The two AI reading steps chose different checks, so code refused to decide. The file says 3 are owned. |

### Over-cautious (7 items the key says are proven)

| Requirement | Why |
|---|---|
| R030, R031, R032: turnover, sales and net assets minimums | Currency bug |
| R034, R036: public liability and loss of keys cover | Currency bug |
| R042: "at least one contract for night cleaning … ended on or after 11 May 2024" | No check type for "ended on or after a date" |
| R068: "at least eight of the cleaning products used must carry the Green Wave label" | The two reading steps chose different checks |

### The causes

1. **Currency bug (2 gaps, 5 over-cautious).** The money parser keeps `€` and `EUR` as two different currencies. The hidden tender writes `€`, and the company files write `EUR`. Reproduced with a made-up pair: requirement "€100" against "Limit of EUR 90." gives "ask a person" where it should give "missing". The dev set writes `USD` on both sides, so no dev run exercised it. Three review passes over the money code missed it too.
2. **Fixed list of checks (1 gap, 1 over-cautious).** `min_count` accepts "within N years", not "on or after a date". The date's year could not be confirmed as a number of years, so code asked.
3. **Disagreement rule (1 gap, 1 over-cautious).** After the first review, code stopped letting the second AI step swap one check for another. That closed a way to show a gap as proven, and it sends honest disagreements to a person.

None of these were fixed after the run. Fixing them now would be tuning on the hidden test.

### Other numbers

The hidden run ended with 43 proven, 19 missing and 27 for a person. The reviewer scored its draft 34 of 100.

## Dev misses

- False alarms: two buyer statements read as requirements (pages 9 and 16), and R62 marked `missing` where the key says proven.
- An earlier run missed R33 because the duplicate filter dropped a quote containing another. Fixed before the freeze.

## What the numbers do and do not show

- The test data, answer key, pipeline and judge all come from Claude models. This shows how the app does on invented tenders, not on real ones.
- The hidden test is in a public repo, so it was hidden from this build only.
- The saved **dev** run was rebuilt from cached answers of earlier calls with identical inputs, so its recorded start and end are under a second apart. The hidden-test run made its calls fresh.
- Before the run, the builder saw these things about the hidden test:
  - Its author's report named two labelling habits: `ask` for actions only a person can take, and 8 overlapping requirement pairs on a page. Nothing was tuned to either.
  - Problem counts from the structure check showed the key names files with their folder, so the scorer was changed to accept both forms. The key was not opened.
  - A second subagent checked the test. A third corrected 1 key entry and left 3 flags as judgment calls.
- The author's independent requirement listing was run once, before later wording edits, and was not repeated.
- Rules for a stopped run and a bad score were written in [DECISIONS.md](DECISIONS.md) before the run.

## Success criteria

| # | Criterion | Status |
|---|---|---|
| 1 | `verify` and `score -- --final` pass on `main`, every hidden mark met | **Not met** |
| 2 | 48 pages; page 47 missing with quote, certificate and calculation within two clicks | Met, browser test at 1440px and 375px |
| 3 | Every quote and fact passes the quote rule; every sentence links to a source | Met for both saved runs |
| 4 | Review points in range, weights total 100, total from code | Met |
| 5 | Reviewer flags a deliberately thin answer | Partly. The planted thin answer (R62, social value) was marked `missing`, so it has no draft. The reviewer flagged another thin one: the deputy manager, for whom the files give only a name |
| 6 | Approval works; no submit, send or upload | Met, browser tests |
| 7 | `npm run e2e` passes; no outside requests | Met: 15 of 15, 2026-11-29, local Chrome |
| 8 | Static build works served locally; Vercel checked if connected | Met locally. Vercel is not connected |
| 9 | This report | Done |
| 11 | README and changelog current; 0.1.0 released | README and changelog done. **Not released** |

## Checks run

- `npm run verify` (lint, typecheck, 226 tests, build): passed, 2026-11-29. Line coverage of `src/core` and `score` was 99.7%.
- `npm run e2e`: 15 passed, 2026-11-29, with the hidden-test results on the About page.
- Reviews by fresh subagents: the core and pipeline found 6 serious bugs and more in re-checks; the app found 5 serious problems. All blocking findings were fixed with tests before the freeze.

## Known limits

- The currency bug above is still in the code.
- Code cannot tell that two quotes from different places, or from one PDF page, describe the same past project.
- Code cannot catch the matching step picking a higher but wrong amount, or leaving out a price line.
- A shortened or empty list from the extraction steps is accepted, because nothing says how long it should be.
- Calculations print dates as 2027-06-01 while quotes write them out.
- On phones, the view tabs scroll away with the page.
- Not tested on real phones, other browsers or screen readers.

## Blocked or skipped

- **Release and final merge:** blocked by the failed mark. The final pull request is open, and its `verify` check fails at the `score` step, as it should.
- **Hosting:** Vercel is not connected. Its Hobby terms, read 2026-11-29, limit use to "personal or non-commercial use"; the owner chose it knowing this. The live site would show the "no saved run" page until a run is merged.

## What the owner can decide

1. **Recommended:** approve a second attempt. Fix the three causes using made-up and dev examples only (add a `€`/`EUR` case to the dev set), freeze again, have a new subagent write a new hidden test, and run it once. Publish both results.
2. Or keep this as V1's honest result and leave the pull request open.

## What a person should check

- Click through the demo: highlights on table pages and the page 35 footnote, and how Word proof files open.
- Whether a review score near 50 and many "weak" answers read well to a client. Many answers only restate the requirement.
- The wording of the dev misses on the About page, which uses answer-key ids.
- Whether the invented names resemble any real organization.
- After connecting Vercel: the live site and its links to the repo and this report.

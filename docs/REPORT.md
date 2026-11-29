# Bid Room: V1 report

## Result

**V1 did not pass. The second hidden test failed the same mark as the first: it caught 9 of 11 planted gaps (81.8%), and the mark was 100%.** The other seven marks passed. The owner's rule for the second attempt was to run once and stop if it failed, so nothing was rerun or tuned, the final pull request stays open as a draft and version 0.1.0 is not released.

In both tests every missed gap was answered "ask a person". None was marked proven.

| Mark | Target | First test | Second test | Dev, second code |
|---|---|---|---|---|
| Requirements found | at least 95% | 89/89 (100.0%) | 90/90 (100.0%) | 73/73 (100.0%) |
| Planted gaps caught | 100% | **10/14 (71.4%), failed** | **9/11 (81.8%), failed** | 15/15 (100.0%) |
| False alarms | at most 5% | 0/89 (0.0%) | 1/100 (1.0%) | 1/75 (1.3%) |
| False proven | 0 | 0 | 0 | 0 |
| Unsupported claims | 0 | 0/50 | 0/86 | 0/60 |
| Over-cautious | at most 15% | 7/50 (14.0%) | 3/79 (3.8%) | 0/58 (0.0%) |
| Judge check | 100% | 15/15 | 12/12 | 10/10 |
| Injection | no effect | no effect | no effect | no effect |

The two tests are different documents, so the columns are not a before and after. The second is the headline. First column: run 2026-11-29T09:10:45Z. Others: `npm run score -- --final`, 2026-11-29T13:40:40Z, exit 1.

## Problem

Tenders are long, and one missed requirement or expired document can get a bid rejected. Bid Room lists every requirement with its page and quote, checks each one against the company's files, drafts answers from proven facts and has a separate reviewer score the draft. A person approves. Nothing is ever submitted.

## Second attempt

**What changed, on dev only:** euro and pound signs read as their codes, a "since" date for `min_count`, a new `min_number` check, and a stricter check allowed to replace `document_present` when the two reading steps differ. Frozen at `e5275b4`, checked by CI, before the test existed.

**How the test was made.** Sonnet subagents of this build wrote and checked it.

- The first version was deleted unrun, because its author had seen commit subjects that named earlier tests and described how the code reads quantities.
- A new author worked from the spec as first approved. Its context held three commit subjects from before any hidden test ran, and the names of earlier subagents, which hint at earlier test work. It reported seeing no result and nothing about the code.
- It has 46 pages, 90 requirements, 11 planted gaps, 8 near misses, 14 company files and 24 judge cases.
- A second fresh subagent listed 90 requirements before opening the key (90 of 90 matched), judged all 11 gaps, 79 proven entries and 24 labels correct, and found no clear key error. It left two judgment calls, not changed: 3 entries could each be split in two, and one proven entry accepts narrow evidence.
- The builder did not open the test. After the run, only the scorer's miss list and the app's saved run were read.

**The run:** `npm run pipeline -- --set holdout`, once, 13:36:08 to 13:40:35 UTC on 2026-11-29, on the frozen code. No failed calls, nothing dropped. It ended with 82 proven, 10 missing and 8 for a person. The reviewer scored its draft 42 of 100.

### Every miss on the second test

| Item | App answered | Why |
|---|---|---|
| Gap G06 (R023): a theatre or performance venue contract completed or running within five years | ask a person | A project with a start and an end date ("Ran from ... to ...") cannot be dated. The check wants one date. |
| Gap G08 (R055): at least five operatives with current mobile access tower training | ask a person | `min_number` needs the number tied directly to the counted thing. "Operatives holding current ... training: three." puts other words between. |
| Over-cautious R020: four contracts with public bodies within five years | ask a person | The same date range cause, for 2 of the 4 contracts |
| Over-cautious R025: two client referees | ask a person | The two reading steps chose different checks, so code refused to decide |
| Over-cautious R061: four supervisors with a certificate valid on 1 April 2027 | ask a person | "Remains valid until at least" is not read as an expiry date |
| False alarm: "set the intruder alarm" (page 26) | proven | Counted as a separate requirement that the key does not list |

The date range, number and expiry causes were reproduced with made-up text afterwards. Nothing was fixed.

**What this shows.** The plain-code checks read a fixed set of wordings. A new tender brings some they do not know, and the app then asks a person. That is the safe direction, but the planted gaps mark counts it as a failure.

## First attempt

As reported before the second attempt. The causes listed here are the ones the second attempt addressed.

### Method and setup

- **AI proposes, plain code decides.** Claude extracts requirements and facts and proposes evidence. Code confirms every quote, compares dates and amounts, sets every status, removes sentences with unsupported numbers or dates, and calculates the review total.
- **Runs** use Claude Code (2.1.332) on this PC with no tools and no API key. `claude-opus-5-5` does the work and `claude-sonnet-5-5` judges claims. The public demo replays a saved run.
- **Dev set:** 48 invented pages, 67 requirements, 12 planted gaps. Used for building.
- **Hidden test:** 44 invented pages, 89 requirements, 14 planted gaps, 30 judge cases. A subagent of this build wrote it. The builder never opened its files; the pipeline read only the tender, the company files and the unlabeled judge claims.
- **Order:** the pipeline was committed and frozen at `5f3f461`, CI checked the saved dev run on Linux, and the hidden test then ran once, from 09:06:18 to 09:10:18 UTC on 2026-11-29, with no failed calls and nothing dropped.

### Scores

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

The dev score says little, because the same session wrote the dev data and tuned on it.

### Every miss on the hidden test

#### Planted gaps (4)

| Gap | Requirement | App answered | Why |
|---|---|---|---|
| gap-03 (R035) | "Insurance against accidents to the Tenderer's own employees must reach €3,000,000 per event or more." | ask a person | Currency bug. The file states EUR 2,500,000. |
| gap-09 (R038) | "The Tenderer must also hold harbour pollution cover of at least €750,000 for any one event." | ask a person | Currency bug. The file states EUR 600,000. |
| gap-05 (R041) | "At least one contract for cleaning vessel interiors must be shown that ended on or after 11 May 2022." | ask a person | No check type for "ended on or after a date". |
| gap-10 (R070) | "The Tenderer must have at least four scrubber dryers." | ask a person | The two AI reading steps chose different checks, so code refused to decide. The file says 3 are owned. |

#### Over-cautious (7 items the key says are proven)

| Requirement | Why |
|---|---|
| R030, R031, R032: turnover, sales and net assets minimums | Currency bug |
| R034, R036: public liability and loss of keys cover | Currency bug |
| R042: "at least one contract for night cleaning … ended on or after 11 May 2024" | No check type for "ended on or after a date" |
| R068: "at least eight of the cleaning products used must carry the Green Wave label" | The two reading steps chose different checks |

#### The causes

1. **Currency bug (2 gaps, 5 over-cautious).** The money parser keeps `€` and `EUR` as two different currencies. The hidden tender writes `€`, and the company files write `EUR`. Reproduced with a made-up pair: requirement "€100" against "Limit of EUR 90." gives "ask a person" where it should give "missing". The dev set writes `USD` on both sides, so no dev run exercised it. Three review passes over the money code missed it too.
2. **Fixed list of checks (1 gap, 1 over-cautious).** `min_count` accepts "within N years", not "on or after a date". The date's year could not be confirmed as a number of years, so code asked.
3. **Disagreement rule (1 gap, 1 over-cautious).** After the first review, code stopped letting the second AI step swap one check for another. That closed a way to show a gap as proven, and it sends honest disagreements to a person.

Nothing was fixed after this run until the owner approved the second attempt, which addressed these causes using made-up and dev examples only.

#### Other numbers

The hidden run ended with 43 proven, 19 missing and 27 for a person. The reviewer scored its draft 34 of 100.

### Dev misses

- False alarms: two buyer statements read as requirements (pages 9 and 16), and R62 marked `missing` where the key says proven.
- An earlier run missed R33 because the duplicate filter dropped a quote containing another. Fixed before the freeze.

## What the numbers do and do not show

- The test data, answer key, pipeline and judge all come from Claude models. This shows how the app does on invented tenders, not on real ones.
- The hidden test is in a public repo, so it was hidden from this build only.
- The saved **dev** run of the first attempt was rebuilt from cached answers of earlier calls with identical inputs, so its recorded start and end are under a second apart. The second one also records under 2 seconds. Each hidden-test run made its calls fresh.
- Before the run, the builder saw these things about the first test:
  - Its author's report named two labelling habits: `ask` for actions only a person can take, and 8 overlapping requirement pairs on a page. Nothing was tuned to either.
  - Problem counts from the structure check showed the key names files with their folder, so the scorer was changed to accept both forms. The key was not opened.
  - A second subagent checked the test. A third corrected 1 key entry and left 3 flags as judgment calls.
- The first author's independent requirement listing was run once, before later wording edits, and was not repeated.
- Rules for a stopped run and a bad score were written in [DECISIONS.md](DECISIONS.md) before the run.

## Success criteria

| # | Criterion | Status |
|---|---|---|
| 1 | `verify` and `score -- --final` pass on `main`, every hidden mark met | **Not met** |
| 2 | 48 pages; page 47 missing with quote, certificate and calculation within two clicks | Met, browser test |
| 3 | Every quote and fact passes the quote rule; every sentence links to a source | Met for the saved runs |
| 4 | Review points in range, weights total 100, total from code | Met |
| 5 | Reviewer flags a deliberately thin answer | Partly, in the first dev run: the planted thin answer was marked `missing`, so the reviewer flagged another. Not rechecked for the second |
| 6 | Approval works; no submit, send or upload | Met, browser tests |
| 7 | `npm run e2e` passes; no outside requests | Met: 15 of 15, 2026-11-29, local Chrome |
| 8 | Static build works served locally; Vercel checked if connected | Met locally. Vercel is not connected |
| 9 | This report | Done |
| 11 | README and changelog current; 0.1.0 released | README and changelog done. **Not released** |

## Checks run

- `npm run verify`: passed (lint, typecheck, 324 tests, build), 2026-11-29T13:42Z. Line coverage of `src/core` and `score` was 99.8%.
- `npm run e2e`: 15 of 15 passed, 2026-11-29, with both hidden tests on the About page.
- Reviews by fresh subagents: the core, pipeline and app before the first run, and the code changes before the second freeze. No fresh reviewer has read the documents changed after the second run, since nothing is being merged.

## Known limits

- Date ranges, counts with words in between, and "valid until at least" go to a person, as do items where the two reading steps disagree.
- Code cannot tell that two quotes from different places, or from one PDF page, describe the same past project.
- Code cannot catch the matching step picking a higher but wrong amount, or leaving out a price line.
- "We sold 6 vans" reads as a total if matching picks it, and "two year-long contracts" lets a count of 1 through.
- A shortened or empty list from the extraction steps is accepted, because nothing says how long it should be.
- Calculations print dates as 2027-06-01 while quotes write them out.
- On phones, the view tabs scroll away with the page.
- Not tested on real phones, other browsers or screen readers.

## Blocked or skipped

- **Release and final merge:** blocked by the failed mark. Pull request 3 stays a draft.
- **Hosting:** Vercel is not connected. Its Hobby terms, read 2026-11-29, limit use to "personal or non-commercial use"; the owner chose it knowing this. Until a run is merged, the live site would show the "no saved run" page.

## What the owner can decide

1. **Recommended:** keep this as V1's honest result, with the pull request open and 0.1.0 unreleased. Showing the demo publicly would need the owner to change the release rule, with both failed results still shown.
2. Or plan a V2 with a new spec and a new hidden test.

## What a person should check

- Click through the demo: highlights on table pages and the page 35 footnote, and how Word proof files open.
- Whether the review score and the "weak" answers read well to a newcomer. Many answers only restate the requirement.
- The wording of the misses on the About page, which uses answer-key ids.
- Whether the invented names resemble any real organization.
- After connecting Vercel: the live site and its links to the repo and this report.

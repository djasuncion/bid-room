# Decisions

One line each, newest last: `YYYY-MM-DD: decision. Why.`
2026-11-29: Next.js static export on Vercel Hobby. Owner choice, after being told the terms limit Hobby to personal or non-commercial use.
2026-11-29: A separate fresh session writes `eval/holdout/`. Keeps the builder from tuning on it.
2026-11-29: Strict pass marks: 95% found, all gaps, 5% false alarms, 0 unsupported claims, 0 false proven. Owner choice.
2026-11-29: "Document desk" visual style. Owner choice.
2026-11-29: Proposed in the spec: PDF tender only, 48 pages. Word has no fixed pages, and page 47 does not fit in 40.
2026-11-29: Owner approved the V1 spec, including the 48-page PDF tender, the models and the three added marks.
2026-11-29: Build runs in this session, started through the coordinator as the shared rules allow. The spec said a fresh session.
2026-11-29: Claude flags smoke-tested together on Claude Code 2.1.332: structured output returned, only the requested model used.
2026-11-29: A fresh subagent wrote the holdout instead of a separate terminal session, on the owner's instruction. The builder still does not see it.
2026-11-29: Holdout independent check: 114 entries listed, 89 of 89 key requirements and 15 of 15 restatements matched, 10 other entries resolved by rewording the tender or by the definition. Wording changed after the check was not listed again.
2026-11-29: The holdout author's report named two labelling details: it uses `ask` for actions only a person can take, and 8 requirement pairs on a page overlap. The builder saw this and does not tune to it, so the score stays a fair test.
2026-11-29: Background text and distractors will be added to the dev tender before tuning, because its pages were too empty and too easy.
2026-11-29: The scorer accepts key file names with or without the `company/` folder. The spec does not say which, and the holdout uses the folder. Found from problem counts only, the key was not opened.
2026-11-29: First dev run, on the easy dev set, met every mark (67 of 67 found, 12 of 12 gaps). The dev set was then made harder before any tuning.
2026-11-29: A fresh Sonnet subagent checked the holdout key: 1 key entry corrected, 3 flags left as judgment calls.
2026-11-29: The first dev run missed R33 because the duplicate filter dropped a quote that contains another. Each page now belongs to one extraction batch with its neighbors as context, and only identical repeats are removed. Two tests that asserted the old overlap were updated to the new rule.
2026-11-29: First review (fresh Sonnet) found 6 serious bugs, several able to show a gap as proven. Fixed with tests. Stricter than the spec: the scorer also holds repeats of an entry to the False proven, Injection and gap rules; a check's numbers must appear in the requirement itself; the match step may only change a check to manual.
2026-11-29: Known limit: code cannot tell when two quotes from different places describe the same past project, or when matching picks a higher but wrong amount or leaves out a price line.
2026-11-29: Re-review of the fixes found more false proven paths (split or unusual money scales, cut-off figures, negated or later-starting validity) and two over-cautious regressions. Fixed with tests. The one-source-per-item rule now applies to Word paragraphs only, since a PDF page can list several items.
2026-11-29: Third review pass: policies that start later were proven, and a figure followed by its words in brackets was refused. Fixed. Known limit now also covers two quotes about one project on the same PDF page.
2026-11-29: Before the holdout run: a run with any failed call now saves nothing, as the spec requires, and match and judge answers that skip an item are retried.
2026-11-29: Rules for the holdout run, written before it: a stop or crash resumes from the cache with no code change. A crash that resuming cannot get past is reported as a holdout failure. A bad score is never rerun. If misses cluster where the holdout key says `ask` for things only a person can do and the app says `missing`, they are reported as a labelling difference and nothing is relabelled.
2026-11-29: Hidden test run once at 5f3f461. Failed: planted gaps 10 of 14. Other marks met. Not rerun, not tuned. The final pull request stays open and 0.1.0 is not released.
2026-11-29: Owner approved one second attempt. Fix on dev only, freeze, then a new subagent writes a new hidden test from the spec without seeing the first test, its results or the code. Run once, publish both scores, stop if it fails. The first result stays in the report.
2026-11-29: The three fixes are tested only with made-up wording and new dev cases. No text from the first hidden test is used in code, prompts, tests or dev data.
2026-11-29: Second attempt fixes: euro and pound signs read as their codes (a bare dollar sign is left alone); min_count takes a since date; new min_number check; a stricter confirmed check may replace document_present when the steps differ. The last one relaxes an earlier rule, and cannot prove anything that document_present would not.
2026-11-29: Dev gained six cases for these causes (now 73 requirements, 15 gaps). Three prompts were tuned on dev over three runs: two runs missed a mark (1 unsupported claim, then false alarms 5.1%), the third met all eight.
2026-11-29: The scorer now prints the first hidden result as history and scores the second. The first cannot be rescored because the code changed.
2026-11-29: Review of the second-attempt changes found false proven paths in min_number, the "a/an" shortcut and a date floor with a period. Fixed in three passes. Known limits: a past action such as "We sold 6 vans" reads as a total if matching picks it, and "two year-long contracts" lets a count of 1 through.
2026-11-29: Code, prompts and scorer are frozen before the second hidden test exists. Rules for its run, written now: it runs once; a stop or crash resumes from the cache with no code change; a crash that resuming cannot get past is a failure; a bad score is never rerun. If the structure check rejects the new test for its format, only the test is corrected, by its author, before any run.

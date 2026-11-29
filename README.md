# Bid Room

Helps a company answer a tender without missing a requirement.

**Status:** working demo, V1 **not released**. Two hidden tests each ran once and both failed the same mark, planted gaps caught (target 100%): 10 of 14, then 9 of 11 on a different test after fixes. The other seven marks passed both times, and nothing was wrongly marked proven. See [the report](docs/REPORT.md). All data is invented. Not legal or procurement advice.

## Problem
Tenders are long, and one missed requirement or expired document can get a bid rejected.

## Solution
List every requirement with its page and quote, check it against the company files, draft from proven facts, and review the draft as the buyer would. AI proposes. Plain code confirms quotes, compares dates and amounts, and sets each status: proven, missing, or ask a person. A person approves, and nothing is ever submitted.

## Tech stack

| Part | Choice |
|---|---|
| App | Next.js static export, React, TypeScript |
| UI | Tailwind CSS, shadcn/ui |
| Documents | pdfjs-dist, mammoth |
| Checks | Plain TypeScript, zod |
| AI | Claude Code run locally; the demo replays a saved run |
| Tests | Vitest, Playwright with axe |
| Host | Vercel, static files (not yet connected) |

## Commands

```
npm run dev                # http://localhost:4110
npm run verify             # lint, typecheck, tests, build
npm run score              # scores the committed runs
npm run score -- --final   # also requires the dev and hidden runs
npm run e2e                # browser tests against the static build, needs installed Chrome
```

## Versioning policy
[Semantic Versioning](https://semver.org/), with changes in [CHANGELOG.md](CHANGELOG.md).

## Project Guidelines for AI Contributors
Follow [AGENTS.md](AGENTS.md) and [docs/SPEC.md](docs/SPEC.md). Primary goal: it catches that page 47 asks for a certificate that expires before the deadline. AI never sets a status or calculates a total. `src/core/` stays free of React, file access and pipeline code. Never open `eval/holdout/` or `eval/holdout-2/` or tune on them; their saved runs are final.

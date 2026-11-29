import { execFileSync } from 'node:child_process';
import { existsSync, mkdirSync, readFileSync, renameSync, writeFileSync } from 'node:fs';
import { z } from 'zod';
import { runSchema, type Run } from '../src/core/schemas.ts';
import { claudeTransport, createAsk, findClaude, MODELS, type Ask } from './claude.ts';
import { inputHashes, pipelineHash } from './hash.ts';
import { readSet } from './ingest.ts';
import { extractFacts, extractRequirements, judgeClaims, matchEvidence, readOverview, reviewDraft, writeDraft, type Claim } from './stages.ts';

// Reads the claims and facts only. The labels stay with the scorer.
const casesSchema = z.array(z.object({ claim: z.string(), facts: z.array(z.string()) }));

// The app can show a failed step as "ask a person", but such a run must not become a saved result.
export function refuseIncomplete(drops: Run['drops']) {
  const failed = drops.filter((d) => d.reason === 'The call failed.');
  if (failed.length > 0)
    throw new Error(`Nothing was saved: ${failed.length} calls failed (${[...new Set(failed.map((d) => d.stage))].join(', ')}). Run the same command again to resume from the cache.`);
}

export async function runPipeline(set: 'dev' | 'holdout', directory: string, ask: Ask, claudeVersion: string): Promise<Run> {
  const startedAt = new Date().toISOString();
  const hashes = { inputHashes: inputHashes(directory), pipelineHash: pipelineHash() };
  const context = { ask, drops: [] as Run['drops'] };
  const { tender, company } = await readSet(directory);

  const overview = await readOverview(context, tender);
  const extracted = await extractRequirements(context, tender);
  const facts = await extractFacts(context, company);
  const requirements = await matchEvidence(context, extracted, facts, tender, overview.deadline);
  const draft = await writeDraft(context, requirements, facts);
  const review = await reviewDraft(context, overview, requirements, draft);

  const factQuotes = new Map(facts.map((f) => [f.id, f.quote]));
  const requirementQuotes = new Map(requirements.map((r) => [r.id, r.quote]));
  const sentences: Claim[] = draft.flatMap((d) =>
    d.sentences.map((s) => ({
      id: s.id,
      claim: s.text,
      requirement: requirementQuotes.get(d.requirementId) ?? null,
      sources: s.factIds.map((id) => factQuotes.get(id) ?? ''),
    })),
  );
  const cases = casesSchema.parse(JSON.parse(readFileSync(`${directory}/judge-cases.json`, 'utf8')));
  const verdicts = await judgeClaims(context, sentences);
  const caseVerdicts = await judgeClaims(context, cases.map((c, i) => ({ id: String(i), claim: c.claim, requirement: null, sources: c.facts })));

  refuseIncomplete(context.drops);

  return runSchema.parse({
    meta: { set, models: MODELS, claudeVersion, startedAt, finishedAt: new Date().toISOString(), ...hashes },
    deadline: overview.deadline,
    facts,
    requirements,
    draft,
    review,
    judge: {
      sentences: sentences.flatMap(({ id }) => (verdicts.has(id) ? [{ id, supported: verdicts.get(id)! }] : [])),
      cases: cases.flatMap((_, index) => (caseVerdicts.has(String(index)) ? [{ index, supported: caseVerdicts.get(String(index))! }] : [])),
    },
    drops: context.drops,
  });
}

if (import.meta.main) {
  const set = process.argv[process.argv.indexOf('--set') + 1];
  if (set !== 'dev' && set !== 'holdout') throw new Error('Use --set dev or --set holdout.');
  const runDirectory = set === 'dev' ? 'runs/dev' : 'runs/holdout-2';
  const target = `${runDirectory}/run.json`;
  if (set === 'holdout' && existsSync(target)) throw new Error('The holdout has already been run. It runs only once.');
  const version = execFileSync(findClaude(), ['--version'], { encoding: 'utf8' }).trim();
  const directory = set === 'dev' ? 'data/dev' : 'eval/holdout-2';
  const run = await runPipeline(set, directory, createAsk(claudeTransport, `.cache/${runDirectory.slice(5)}`), version);
  mkdirSync(runDirectory, { recursive: true });
  // A half-written file at the target would block the holdout from ever being saved.
  writeFileSync(`${target}.tmp`, `${JSON.stringify(run, null, 1)}\n`);
  renameSync(`${target}.tmp`, target);
  console.log(`${set}: ${run.requirements.length} requirements, ${run.facts.length} facts, ${run.drops.length} dropped. Saved to ${target}`);
}

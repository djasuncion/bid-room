import { existsSync, readFileSync, writeFileSync } from 'node:fs';
import { inputHashes, pipelineHash } from '../pipeline/hash.ts';
import { readSet } from '../pipeline/ingest.ts';
import { runSchema } from '../src/core/schemas.ts';
import { scoreRun } from './metrics.ts';
import { checkRun, checkStructure, type Problem } from './structure.ts';

const SETS = [
  { name: 'dev', directory: 'data/dev', runDirectory: 'runs/dev' },
  { name: 'holdout', directory: 'eval/holdout-2', runDirectory: 'runs/holdout-2' },
];
const FIRST_ATTEMPT = 'runs/holdout/scores.json';
const final = process.argv.includes('--final');
// Saves the marks beside each run, for the About page.
const write = process.argv.includes('--write');
let failed = false;

function fail(message: string) {
  failed = true;
  console.log(message);
}

function report(problems: Problem[], hideDetails: boolean) {
  const kinds = Map.groupBy(problems, (p) => p.kind);
  for (const [kind, list] of kinds) fail(`  FAIL ${kind}: ${list.length}${hideDetails ? '' : ` (${list.map((p) => p.detail).join('; ')})`}`);
}

const readJson = (path: string): unknown => JSON.parse(readFileSync(path, 'utf8'));

async function scoreSet(name: string, directory: string, runDirectory: string) {
  const label = name.toUpperCase();
  const runPath = `${runDirectory}/run.json`;
  const hasRun = existsSync(runPath);
  if (!existsSync(`${directory}/key.json`)) {
    const message = `${label} NOT SCORED: no data yet`;
    if (final || hasRun) fail(message);
    else console.log(message);
    return;
  }

  const set = await readSet(directory);
  const { key, cases, problems } = checkStructure(readJson(`${directory}/key.json`), readJson(`${directory}/judge-cases.json`), set);
  const hideDetails = name === 'holdout' && !hasRun;
  report(problems, hideDetails);
  console.log(`${label} structure: ${key?.requirements.length ?? 0} requirements, ${set.tender.sections.length} pages, ${set.company.length} company files, ${cases?.length ?? 0} judge cases, ${problems.length} problems`);

  if (!hasRun) {
    if (final) fail(`${label} NOT SCORED: no run yet`);
    else console.log(`${label} NOT SCORED: no run yet`);
    return;
  }
  const run = runSchema.safeParse(readJson(runPath));
  if (!run.success) return fail(`${label} run is invalid: ${run.error.message}`);
  if (!key || !cases) return fail(`${label} cannot be scored without a valid key`);

  report(checkRun(run.data, set, key, { name, inputHashes: inputHashes(directory), pipelineHash: pipelineHash() }), false);
  const marks = scoreRun(key, cases, run.data);
  const scoresPath = `${runDirectory}/scores.json`;
  const scores = JSON.stringify(marks, null, 1);
  if (write) writeFileSync(scoresPath, scores);
  else if (existsSync(scoresPath) && JSON.stringify(readJson(scoresPath), null, 1) !== scores)
    fail(`  FAIL ${scoresPath} does not match this run. Rerun with --write.`);
  for (const mark of marks) {
    const line = `  ${mark.pass ? 'pass' : 'FAIL'} ${mark.name}: ${mark.value}, target ${mark.target}`;
    if (mark.pass) console.log(line);
    else fail(line);
    for (const miss of mark.misses) console.log(`       - ${miss}`);
  }
}

if (existsSync(FIRST_ATTEMPT)) {
  console.log('FIRST HIDDEN TEST, recorded when it ran at 5f3f461. Not rescored: the code has changed since.');
  for (const mark of readJson(FIRST_ATTEMPT) as { name: string; value: string; target: string; pass: boolean }[])
    console.log(`  ${mark.pass ? 'passed' : 'failed'} then, ${mark.name}: ${mark.value}, target ${mark.target}`);
}

for (const { name, directory, runDirectory } of SETS) {
  try {
    await scoreSet(name, directory, runDirectory);
  } catch (error) {
    const detail = name === 'holdout' && !existsSync(`${runDirectory}/run.json`) ? '' : `: ${String(error)}`;
    fail(`${name.toUpperCase()} could not be read${detail}`);
  }
}
process.exit(failed ? 1 : 0);

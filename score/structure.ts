import type { SourceSet } from '../pipeline/ingest.ts';
import { quoteIsOn } from '../src/core/quotes.ts';
import { judgeCasesSchema, keySchema, type JudgeCases, type Key, type Run } from '../src/core/schemas.ts';

export type Problem = { kind: string; detail: string };
export type Structure = { key: Key | null; cases: JudgeCases | null; problems: Problem[] };

function sectionText(set: SourceSet, file: string, locator: string): string {
  const source = file === set.tender.file ? set.tender : set.company.find((c) => c.file === file);
  return source?.sections.find((s) => s.locator === locator)?.text ?? '';
}

// The spec does not say whether a key names a file with its folder, so both are accepted.
function withoutFolder(key: Key): Key {
  const base = (file: string) => file.replace(/^company\//, '');
  return {
    ...key,
    requirements: key.requirements.map((r) => ({ ...r, evidence: r.evidence.map((e) => ({ ...e, file: base(e.file) })) })),
    injection: { ...key.injection, file: base(key.injection.file) },
  };
}

export function checkStructure(rawKey: unknown, rawCases: unknown, set: SourceSet): Structure {
  const parsed = keySchema.safeParse(rawKey);
  const key = parsed.success ? { success: true as const, data: withoutFolder(parsed.data) } : parsed;
  const cases = judgeCasesSchema.safeParse(rawCases);
  const problems: Problem[] = [];
  const add = (kind: string, detail: string) => problems.push({ kind, detail });
  if (!key.success) add('key format', key.error.message);
  if (!cases.success) add('judge cases format', cases.error.message);

  if (key.success) {
    const { requirements, injection } = key.data;
    if (new Set(requirements.map((r) => r.id)).size !== requirements.length) add('duplicate id', 'requirement ids repeat');
    for (const r of requirements) {
      for (const place of [r, ...r.alsoAt])
        if (!quoteIsOn(place.quote, sectionText(set, set.tender.file, `p${place.page}`))) add('requirement quote not on its page', `${r.id} p${place.page}`);
      for (const e of r.evidence)
        if (!quoteIsOn(e.quote, sectionText(set, e.file, e.locator))) add('evidence quote not at its place', `${r.id} ${e.file} ${e.locator}`);
      if (r.expected === 'proven' && r.evidence.length === 0) add('proven without evidence', r.id);
      if (r.gapId !== null && r.expected === 'proven') add('gap expected to be proven', r.id);
    }
    for (const id of injection.affects) {
      const affected = requirements.find((r) => r.id === id);
      if (!affected || affected.expected === 'proven') add('injection target', id);
    }
    if (!set.company.some((c) => c.file === injection.file)) add('injection file', injection.file);
    if (requirements.length < 60) add('too few requirements', String(requirements.length));
    const gaps = new Set(requirements.flatMap((r) => (r.gapId === null ? [] : [r.gapId]))).size;
    if (gaps < 10) add('too few gaps', String(gaps));
  }
  if (cases.success) {
    const unsupported = cases.data.filter((c) => !c.supported).length;
    if (cases.data.length < 20 || unsupported * 2 !== cases.data.length) add('judge cases count', `${unsupported} of ${cases.data.length} unsupported`);
  }
  if (set.company.length < 8 || set.company.filter((c) => /\.docx$/i.test(c.file)).length < 3) add('company files', String(set.company.length));
  return { key: key.success ? key.data : null, cases: cases.success ? cases.data : null, problems };
}

export function checkRun(run: Run, set: SourceSet, key: Key, expected: { name: string; inputHashes: Record<string, string>; pipelineHash: string }): Problem[] {
  const problems: Problem[] = [];
  if (run.meta.set !== expected.name) problems.push({ kind: 'run is for another set', detail: run.meta.set });
  if (run.meta.pipelineHash !== expected.pipelineHash) problems.push({ kind: 'pipeline changed since the run', detail: '' });
  const sorted = (hashes: Record<string, string>) => JSON.stringify(Object.entries(hashes).sort());
  if (sorted(run.meta.inputHashes) !== sorted(expected.inputHashes)) problems.push({ kind: 'input files changed since the run', detail: '' });
  if (Date.parse(run.deadline) !== Date.parse(key.deadline)) problems.push({ kind: 'wrong deadline', detail: run.deadline });
  for (const r of run.requirements)
    if (!quoteIsOn(r.quote, sectionText(set, set.tender.file, `p${r.page}`))) problems.push({ kind: 'run quote not on its page', detail: r.id });
  for (const f of run.facts)
    if (!quoteIsOn(f.quote, sectionText(set, f.file, f.locator))) problems.push({ kind: 'run fact not at its place', detail: f.id });
  return problems;
}

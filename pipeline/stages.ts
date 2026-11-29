import { readFileSync } from 'node:fs';
import { z } from 'zod';
import { checkSentence } from '../src/core/draft.ts';
import { normalizeText, quoteIsOn } from '../src/core/quotes.ts';
import { checkSchema, type Fact, type Requirement, type Run } from '../src/core/schemas.ts';
import { confirmCheck, decideStatus } from '../src/core/status.ts';
import { parseDate } from '../src/core/values.ts';
import { CallFailed, MODELS, type Ask } from './claude.ts';
import type { Section, SourceFile } from './ingest.ts';

const PAGES_PER_BATCH = 5;
const ITEMS_PER_BATCH = 10;

type Drop = Run['drops'][number];
export type Context = { ask: Ask; drops: Drop[] };

const prompt = (name: string) => readFileSync(new URL(`./prompts/${name}.md`, import.meta.url), 'utf8').replaceAll('\r\n', '\n');
// Document text must not be able to close or open the tags that mark it as data.
const neutralize = (text: string) => text.replace(/<(?=\s*\/?\s*(?:document|page|context-page|section)\b)/gi, '\u2039');

export function documentTag(sections: Section[], name: 'page' | 'section', attribute: 'id' | 'locator', context = new Set<string>()): string {
  const body = sections.map((s) => {
    const element = context.has(s.locator) ? `context-${name}` : name;
    const label = attribute === 'id' ? s.locator.replace(/^p(?=\d)/, '') : s.locator;
    return `<${element} ${attribute}="${label}">\n${neutralize(s.text)}\n</${element}>`;
  });
  return `<document>\n${body.join('\n')}\n</document>`;
}

// An answer that skips an item is retried like any other invalid answer.
function requireAll(wanted: { id: string }[], answered: { id: string }[]) {
  const got = new Set(answered.map((a) => a.id));
  const absent = wanted.filter((w) => !got.has(w.id)).map((w) => w.id);
  if (absent.length > 0) throw new Error(`The answer leaves out ${absent.join(', ')}.`);
}

export function chunk<T>(items: T[], size: number): T[][] {
  return Array.from({ length: Math.ceil(items.length / size) }, (_, i) => items.slice(i * size, (i + 1) * size));
}

const overviewSchema = z.strictObject({
  deadline: z.strictObject({ iso: z.string(), page: z.int(), quote: z.string() }),
  criteria: z.array(z.strictObject({ name: z.string(), weight: z.number(), maxPoints: z.number(), page: z.int(), quote: z.string() })),
});
export type Overview = { deadline: string; criteria: { name: string; weight: number; maxPoints: number }[] };

const pageText = (tender: SourceFile, page: number) => tender.sections.find((s) => s.locator === `p${page}`)?.text ?? '';

function confirmOverview(out: z.infer<typeof overviewSchema>, tender: SourceFile): string {
  const iso = z.iso.datetime({ offset: true }).parse(out.deadline.iso);
  const date = parseDate(out.deadline.quote);
  if (!quoteIsOn(out.deadline.quote, pageText(tender, out.deadline.page)) || date.kind !== 'ok' || date.value !== iso.slice(0, 10))
    throw new Error('The deadline could not be confirmed in the tender.');
  for (const c of out.criteria)
    if (!quoteIsOn(c.quote, pageText(tender, c.page)) || !new RegExp(`(^|\\D)${c.weight}(\\D|$)`).test(c.quote))
      throw new Error(`Criterion "${c.name}" could not be confirmed in the tender.`);
  if (out.criteria.reduce((sum, c) => sum + c.weight, 0) !== 100) throw new Error('Criteria weights do not add up to 100.');
  return iso;
}

export async function readOverview({ ask }: Context, tender: SourceFile): Promise<Overview> {
  const out = await ask({
    name: 'overview',
    model: MODELS.work,
    system: prompt('overview'),
    input: documentTag(tender.sections, 'page', 'id'),
    schema: overviewSchema,
    validate: (value) => void confirmOverview(value, tender),
  });
  const iso = confirmOverview(out, tender);
  return { deadline: iso, criteria: out.criteria.map(({ name, weight, maxPoints }) => ({ name, weight, maxPoints })) };
}

const extractSchema = z.strictObject({
  requirements: z.array(z.strictObject({ page: z.int(), quote: z.string(), summary: z.string(), check: checkSchema })),
});
export type Extracted = Pick<Requirement, 'id' | 'page' | 'quote' | 'summary' | 'check'>;

export async function extractRequirements({ ask, drops }: Context, tender: SourceFile): Promise<Extracted[]> {
  // Each page belongs to one batch. Its neighbors are there only so that sentences make sense.
  const batches = await Promise.all(
    chunk(tender.sections, PAGES_PER_BATCH).map(async (owned, index) => {
      const first = index * PAGES_PER_BATCH;
      const shown = tender.sections.slice(Math.max(0, first - 1), first + owned.length + 1);
      const context = new Set(shown.filter((s) => !owned.includes(s)).map((s) => s.locator));
      const out = await ask({ name: 'extract', model: MODELS.work, system: prompt('extract'), input: documentTag(shown, 'page', 'id', context), schema: extractSchema });
      return { pages: new Set(owned.map((s) => s.locator)), found: out.requirements };
    }),
  );
  const kept: Extracted[] = [];
  const seen = new Set<string>();
  for (const { pages, found: list } of batches) {
    for (const found of list) {
      const drop = (reason: string) => drops.push({ stage: 'confirm requirements', reason, item: found.quote });
      const same = JSON.stringify([found.page, normalizeText(found.quote), normalizeText(found.summary)]);
      if (!pages.has(`p${found.page}`)) drop(`Page ${found.page} belongs to another batch.`);
      else if (!quoteIsOn(found.quote, pageText(tender, found.page))) drop(`Quote not found on page ${found.page}.`);
      else if (seen.has(same)) drop('Listed twice.');
      else {
        seen.add(same);
        kept.push({ ...found, id: `r${kept.length + 1}` });
      }
    }
  }
  return kept;
}

const factsSchema = z.strictObject({ facts: z.array(z.strictObject({ locator: z.string(), quote: z.string(), summary: z.string() })) });

export async function extractFacts({ ask, drops }: Context, company: SourceFile[]): Promise<Fact[]> {
  const perFile = await Promise.all(
    company.map(async ({ file, sections }) => {
      const out = await ask({ name: 'facts', model: MODELS.work, system: prompt('facts'), input: `File: ${file}\n${documentTag(sections, 'section', 'locator')}`, schema: factsSchema });
      return out.facts.map((f) => ({ ...f, file, text: sections.find((s) => s.locator === f.locator)?.text ?? '' }));
    }),
  );
  const facts: Fact[] = [];
  for (const { text, ...fact } of perFile.flat()) {
    if (quoteIsOn(fact.quote, text)) facts.push({ ...fact, id: `f${facts.length + 1}` });
    else drops.push({ stage: 'confirm facts', reason: `Quote not found in ${fact.file} ${fact.locator}.`, item: fact.quote });
  }
  return facts;
}

const matchSchema = z.strictObject({
  matches: z.array(z.strictObject({ id: z.string(), factIds: z.array(z.string()), check: checkSchema, conflict: z.boolean() })),
});

export async function matchEvidence({ ask, drops }: Context, extracted: Extracted[], facts: Fact[], tender: SourceFile, deadline: string): Promise<Requirement[]> {
  const factList = facts.map(({ id, file, quote, summary }) => ({ id, file, quote, summary }));
  const byId = new Map(facts.map((f) => [f.id, f]));
  const batches = await Promise.all(
    chunk(extracted, ITEMS_PER_BATCH).map(async (batch) => {
      const input = JSON.stringify({ requirements: batch.map(({ id, quote, summary, check }) => ({ id, quote, summary, check })), facts: factList });
      try {
        const out = await ask({ name: 'match', model: MODELS.work, system: prompt('match'), input, schema: matchSchema, validate: (value) => requireAll(batch, value.matches) });
        return batch.map((r) => ({ r, m: out.matches.find((m) => m.id === r.id) }));
      } catch (error) {
        if (!(error instanceof CallFailed)) throw error;
        drops.push({ stage: 'match', reason: 'The call failed.', item: batch.map((r) => r.id).join(', ') });
        return batch.map((r) => ({ r, m: undefined }));
      }
    }),
  );
  return batches.flat().map(({ r, m }) => {
    // The match step may hand a check to a person, or replace a bare "is there a document" with a stricter check,
    // whose figures are then confirmed against the requirement. It may not otherwise swap a check or change its numbers.
    const stricter = r.check.type === 'document_present' && m !== undefined && m.check.type !== 'document_present';
    const check = m !== undefined && (m.check.type === 'manual' || stricter) ? m.check : r.check;
    const disagree = m !== undefined && check !== m.check && m.check.type !== r.check.type;
    const evidence = [...new Set(m?.factIds ?? [])].filter((id) => byId.has(id));
    const conflict = m?.conflict ?? false;
    const result = disagree
      ? ({ status: 'ask', reason: 'The two reading steps disagree about what to check.' } as const)
      : !confirmCheck(check, r.quote, deadline)
        ? ({ status: 'ask', reason: 'The requirement does not clearly state the figure or date to compare with.' } as const)
        : decideStatus({
            check,
            evidence: evidence.map((id) => ({ quote: byId.get(id)!.quote, source: `${byId.get(id)!.file} ${byId.get(id)!.locator}` })),
            deadline,
            conflict,
            stageFailed: m === undefined,
            requirement: r.quote,
          });
    return { ...r, check, evidence, conflict, ...result };
  });
}

const draftSchema = z.strictObject({
  answers: z.array(z.strictObject({ id: z.string(), sentences: z.array(z.strictObject({ text: z.string(), factIds: z.array(z.string()) })) })),
});
export type Draft = Run['draft'];

const PLACEHOLDERS = {
  missing: 'No answer: the proof is missing.',
  ask: 'No answer: a person needs to decide.',
  proven: 'No answer: no sentence could be tied to its source.',
};

export async function writeDraft({ ask, drops }: Context, requirements: Requirement[], facts: Fact[]): Promise<Draft> {
  const byId = new Map(facts.map((f) => [f.id, f]));
  const proven = requirements.filter((r) => r.status === 'proven');
  const answers = new Map<string, { text: string; factIds: string[] }[]>();
  await Promise.all(
    chunk(proven, ITEMS_PER_BATCH).map(async (batch) => {
      const input = JSON.stringify(batch.map((r) => ({ id: r.id, requirement: r.quote, facts: r.evidence.map((id) => ({ id, quote: byId.get(id)!.quote })) })));
      try {
        const out = await ask({ name: 'draft', model: MODELS.work, system: prompt('draft'), input, schema: draftSchema, validate: (value) => requireAll(batch, value.answers) });
        for (const a of out.answers) answers.set(a.id, a.sentences);
      } catch (error) {
        if (!(error instanceof CallFailed)) throw error;
        drops.push({ stage: 'draft', reason: 'The call failed.', item: batch.map((r) => r.id).join(', ') });
      }
    }),
  );
  return requirements.map((r) => {
    const own = new Map(r.evidence.map((id) => [id, byId.get(id)!]));
    const sentences = (r.status === 'proven' ? (answers.get(r.id) ?? []) : []).filter((s) => {
      const result = checkSentence(s, own, r.quote);
      if (!result.ok) drops.push({ stage: 'check draft', reason: result.reason, item: s.text });
      return result.ok;
    });
    return {
      requirementId: r.id,
      placeholder: sentences.length > 0 ? null : PLACEHOLDERS[r.status],
      sentences: sentences.map((s, i) => ({ id: `${r.id}.${i + 1}`, text: s.text, factIds: s.factIds })),
    };
  });
}

const reviewSchema = z.strictObject({
  criteria: z.array(z.strictObject({ name: z.string(), points: z.number(), reason: z.string() })),
  weak: z.array(z.strictObject({ requirementId: z.string(), reason: z.string() })),
});

function scoreCriteria(overview: Overview, out: z.infer<typeof reviewSchema>): Run['review']['criteria'] {
  return overview.criteria.map((c) => {
    const scored = out.criteria.filter((s) => s.name === c.name);
    if (scored.length !== 1 || scored[0].points < 0 || scored[0].points > c.maxPoints) throw new Error(`Review of "${c.name}" is missing or out of range.`);
    return { ...c, points: scored[0].points, reason: scored[0].reason };
  });
}

export async function reviewDraft({ ask }: Context, overview: Overview, requirements: Requirement[], draft: Draft): Promise<Run['review']> {
  const answers = new Map(draft.map((d) => [d.requirementId, d]));
  const input = JSON.stringify({
    criteria: overview.criteria,
    requirements: requirements.map((r) => ({ id: r.id, requirement: r.quote, answer: answers.get(r.id)?.sentences.map((s) => s.text).join(' ') || null })),
  });
  const out = await ask({
    name: 'review',
    model: MODELS.work,
    system: prompt('review'),
    input,
    schema: reviewSchema,
    validate: (value) => void scoreCriteria(overview, value),
  });
  const criteria = scoreCriteria(overview, out);
  const weak = out.weak.filter((w) => (answers.get(w.requirementId)?.sentences.length ?? 0) > 0);
  return { criteria, total: totalOf(criteria), weak };
}

export function totalOf(criteria: { weight: number; points: number; maxPoints: number }[]): number {
  return Math.round(criteria.reduce((sum, c) => sum + (c.weight * c.points) / c.maxPoints, 0) * 100) / 100;
}

const judgeSchema = z.strictObject({ verdicts: z.array(z.strictObject({ id: z.string(), supported: z.boolean() })) });
export type Claim = { id: string; claim: string; requirement: string | null; sources: string[] };

export async function judgeClaims({ ask }: Context, claims: Claim[]): Promise<Map<string, boolean>> {
  const results = await Promise.all(
    chunk(claims, ITEMS_PER_BATCH).map((batch) =>
      ask({ name: 'judge', model: MODELS.judge, system: prompt('judge'), input: JSON.stringify(batch), schema: judgeSchema, validate: (value) => requireAll(batch, value.verdicts) }),
    ),
  );
  const verdicts = new Map<string, boolean>();
  for (const { id, supported } of results.flatMap((r) => r.verdicts)) verdicts.set(id, supported && (verdicts.get(id) ?? true));
  return verdicts;
}

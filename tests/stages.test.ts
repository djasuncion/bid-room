import { describe, expect, it } from 'vitest';
import { CallFailed, type Ask } from '../pipeline/claude.ts';
import type { SourceFile } from '../pipeline/ingest.ts';
import { chunk, extractFacts, extractRequirements, judgeClaims, matchEvidence, readOverview, reviewDraft, totalOf, writeDraft, type Context, type Extracted } from '../pipeline/stages.ts';
import type { Fact, Requirement } from '../src/core/schemas.ts';

const tender: SourceFile = {
  file: 'tender.pdf',
  sections: [
    { locator: 'p1', text: 'Closing date: 15 June 2027.\nMethod 60 10\nPrice 40 10', items: [] },
    { locator: 'p2', text: 'A permit valid on the closing date is required. Staff must be trained.', items: [] },
  ],
};
const DEADLINE = '2027-06-15T17:00:00+01:00';
const facts: Fact[] = [
  { id: 'f1', file: 'permit.pdf', locator: 'p1', quote: 'Valid until 1 June 2027', summary: '' },
  { id: 'f2', file: 'staff.docx', locator: 'para1', quote: 'All 12 staff are trained.', summary: '' },
];

function context(answer: unknown): Context & { inputs: string[] } {
  const inputs: string[] = [];
  const ask = (async (request: { input: string; schema: { parse: (value: unknown) => unknown } }) => {
    inputs.push(request.input);
    if (answer instanceof Error) throw answer;
    return request.schema.parse(answer);
  }) as Ask;
  return { ask, drops: [], inputs };
}

const permit: Extracted = { id: 'r1', page: 2, quote: 'A permit valid on the closing date is required.', summary: '', check: { type: 'valid_on', onQuote: null } };
const staff: Extracted = { id: 'r2', page: 2, quote: 'Staff must be trained.', summary: '', check: { type: 'document_present' } };
const provenStaff: Requirement = { ...staff, evidence: ['f2'], conflict: false, status: 'proven', reason: '' };

describe('overview', () => {
  const good = {
    deadline: { iso: DEADLINE, page: 1, quote: 'Closing date: 15 June 2027.' },
    criteria: [
      { name: 'Method', weight: 60, maxPoints: 10, page: 1, quote: 'Method 60 10' },
      { name: 'Price', weight: 40, maxPoints: 10, page: 1, quote: 'Price 40 10' },
    ],
  };
  it('accepts confirmed values', async () => expect((await readOverview(context(good), tender)).deadline).toBe(DEADLINE));
  it('rejects a date that is not in its quote', async () => {
    const bad = { ...good, deadline: { ...good.deadline, iso: '2027-06-16T17:00:00+01:00' } };
    await expect(readOverview(context(bad), tender)).rejects.toThrow('deadline');
  });
  it('rejects invented or incomplete weights', async () => {
    const invented = { ...good, criteria: [{ ...good.criteria[0], weight: 70 }, good.criteria[1]] };
    await expect(readOverview(context(invented), tender)).rejects.toThrow('confirmed');
    await expect(readOverview(context({ ...good, criteria: good.criteria.slice(1) }), tender)).rejects.toThrow('100');
  });
});

describe('extraction', () => {
  const found = (page: number, quote: string) => ({ page, quote, summary: '', check: { type: 'manual' } });
  it('drops invented quotes and wrong pages, and keeps repeats once', async () => {
    const c = context({ requirements: [found(2, permit.quote), found(2, permit.quote), found(1, permit.quote), found(2, 'Staff must fly.')] });
    const kept = await extractRequirements(c, tender);
    expect(kept.map((r) => r.quote)).toEqual([permit.quote]);
    expect(c.drops).toHaveLength(3);
  });
  it('reads every page, with context from its neighbors', async () => {
    const pages = Array.from({ length: 48 }, (_, i) => ({ locator: `p${i + 1}`, text: 'x', items: [] }));
    const c = context({ requirements: [] });
    await extractRequirements(c, { file: 'tender.pdf', sections: pages });
    const seen = c.inputs.flatMap((input) => [...input.matchAll(/page id="(\d+)">/g)].map((m) => Number(m[1])));
    expect(new Set(seen).size).toBe(48);
    expect(seen.length).toBeGreaterThan(48);
  });
  it('drops facts that are not at their place', async () => {
    const company = [{ file: 'a.docx', sections: [{ locator: 'para1', text: 'We hold a permit.', items: [] }] }];
    const c = context({ facts: [{ locator: 'para1', quote: 'We hold a permit.', summary: '' }, { locator: 'para2', quote: 'We hold a permit.', summary: '' }] });
    expect(await extractFacts(c, company)).toHaveLength(1);
    expect(c.drops).toHaveLength(1);
  });
});

describe('matching', () => {
  const run = (answer: unknown, extracted = [permit, staff]) => matchEvidence(context(answer), extracted, facts, tender, DEADLINE);
  const m = (id: string, factIds: string[], check: Extracted['check'], conflict = false) => ({ id, factIds, check, conflict });

  it('lets code decide the status', async () => {
    const [a, b] = await run({ matches: [m('r1', ['f1'], permit.check), m('r2', ['f2'], staff.check)] });
    expect(a).toMatchObject({ status: 'missing', reason: 'Expires 2027-06-01, 14 days before 2027-06-15.' });
    expect(b.status).toBe('proven');
  });
  it('ignores unknown facts', async () => expect((await run({ matches: [m('r2', ['f9'], staff.check)] }, [staff]))[0].status).toBe('missing'));
  it('asks when an answer is absent or the call failed', async () => {
    expect((await run({ matches: [] }, [staff]))[0].status).toBe('ask');
    expect((await run(new CallFailed('x'), [staff]))[0].status).toBe('ask');
  });
  it('asks when the figure to compare with is not in the tender', async () => {
    const check = { type: 'min_amount' as const, thresholdQuote: 'USD 1' };
    expect((await run({ matches: [m('r2', ['f2'], check)] }, [staff]))[0].status).toBe('ask');
  });
  it('asks on a conflict', async () => expect((await run({ matches: [m('r2', ['f2'], staff.check, true)] }, [staff]))[0].status).toBe('ask'));
  it('does not hide errors that must stop the run', async () => await expect(run(new Error('stop'), [staff])).rejects.toThrow('stop'));
});

describe('draft', () => {
  const answer = (...sentences: { text: string; factIds: string[] }[]) => ({ answers: [{ id: 'r2', sentences }] });
  it('keeps sourced sentences and removes the rest', async () => {
    const c = context(answer({ text: 'All 12 staff are trained.', factIds: ['f2'] }, { text: 'All 13 staff are trained.', factIds: ['f2'] }, { text: 'Great.', factIds: [] }, { text: 'Valid.', factIds: ['f1'] }));
    const [d] = await writeDraft(c, [provenStaff], facts);
    expect(d.sentences.map((s) => s.text)).toEqual(['All 12 staff are trained.']);
    expect(c.drops).toHaveLength(3);
  });
  it('gives gaps and failed calls a placeholder', async () => {
    const missing: Requirement = { ...provenStaff, id: 'r1', status: 'missing' };
    const [gap] = await writeDraft(context({ answers: [{ id: 'r1', sentences: [{ text: 'x', factIds: ['f2'] }] }] }), [missing], facts);
    expect(gap).toMatchObject({ sentences: [], placeholder: 'No answer: the proof is missing.' });
    const [failed] = await writeDraft(context(new CallFailed('x')), [provenStaff], facts);
    expect(failed.placeholder).toContain('No answer');
  });
});

describe('review and judge', () => {
  const overview = { deadline: DEADLINE, criteria: [{ name: 'Method', weight: 60, maxPoints: 10 }, { name: 'Price', weight: 40, maxPoints: 5 }] };
  const draft = [{ requirementId: 'r2', placeholder: null, sentences: [{ id: 'r2.1', text: 'x', factIds: ['f2'] }] }];
  const review = (points: number, weak: string[] = []) => ({
    criteria: [{ name: 'Method', points: 5, reason: '' }, { name: 'Price', points, reason: '' }],
    weak: weak.map((requirementId) => ({ requirementId, reason: '' })),
  });
  it('calculates the total in code and ignores weak answers that do not exist', async () => {
    const out = await reviewDraft(context(review(5, ['r2', 'r9'])), overview, [provenStaff], draft);
    expect(out.total).toBe(70);
    expect(out.weak.map((w) => w.requirementId)).toEqual(['r2']);
  });
  it('rejects points out of range and missing criteria', async () => {
    await expect(reviewDraft(context(review(6)), overview, [provenStaff], draft)).rejects.toThrow('range');
    await expect(reviewDraft(context({ criteria: [], weak: [] }), overview, [provenStaff], draft)).rejects.toThrow('missing');
  });
  it('counts a claim as unsupported if any verdict says so', async () => {
    const verdicts = await judgeClaims(context({ verdicts: [{ id: 'a', supported: true }, { id: 'a', supported: false }] }), [{ id: 'a', claim: '', requirement: null, sources: [] }]);
    expect(verdicts.get('a')).toBe(false);
  });
  it('helpers', () => {
    expect(totalOf([{ weight: 100, points: 1, maxPoints: 3 }])).toBe(33.33);
    expect(chunk([1, 2, 3], 2)).toEqual([[1, 2], [3]]);
  });
});

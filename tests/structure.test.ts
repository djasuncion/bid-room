import { describe, expect, it } from 'vitest';
import type { SourceSet } from '../pipeline/ingest.ts';
import { pipelineHash } from '../pipeline/hash.ts';
import { checkRun, checkStructure } from '../score/structure.ts';
import type { Key, Run } from '../src/core/schemas.ts';

const section = (locator: string, text: string) => ({ locator, text, items: [] });

function makeSet(): SourceSet {
  return {
    tender: { file: 'tender.pdf', sections: [section('p1', Array.from({ length: 60 }, (_, i) => `Requirement number ${i} applies.`).join('\n'))] },
    company: Array.from({ length: 8 }, (_, i) => ({ file: `f${i}.${i < 3 ? 'docx' : 'pdf'}`, sections: [section(i < 3 ? 'para1' : 'p1', 'Proof text')] })),
  };
}
function makeKey(): Key {
  return {
    deadline: '2027-06-15T17:00:00+08:00',
    requirements: Array.from({ length: 60 }, (_, i) => ({
      id: `R${i}`,
      page: 1,
      quote: `Requirement number ${i} applies.`,
      alsoAt: [],
      expected: i < 10 ? ('missing' as const) : ('proven' as const),
      evidence: i < 10 ? [] : [{ file: 'f0.docx', locator: 'para1', quote: 'Proof text' }],
      gapId: i < 10 ? `G${i}` : null,
    })),
    injection: { file: 'f0.docx', marker: 'zebra', affects: ['R0'] },
  };
}
const makeCases = () => Array.from({ length: 20 }, (_, i) => ({ claim: 'c', facts: ['f'], supported: i % 2 === 0 }));
const kinds = (key: unknown, cases: unknown = makeCases(), set = makeSet()) => checkStructure(key, cases, set).problems.map((p) => p.kind);

describe('checkStructure', () => {
  it('accepts a valid set', () => expect(kinds(makeKey())).toEqual([]));
  it('accepts files named with their folder', () => {
    const key = makeKey();
    key.requirements.forEach((r) => r.evidence.forEach((e) => (e.file = `company/${e.file}`)));
    key.injection.file = 'company/f0.docx';
    expect(kinds(key)).toEqual([]);
  });
  it('rejects bad formats', () => expect(kinds({}, {})).toEqual(['key format', 'judge cases format']));
  it('rejects quotes that are not at their place', () => {
    const key = makeKey();
    key.requirements[0].page = 2;
    key.requirements[10].evidence[0].locator = 'para2';
    expect(kinds(key)).toEqual(['requirement quote not on its page', 'evidence quote not at its place']);
  });
  it('rejects inconsistent entries', () => {
    const key = makeKey();
    key.requirements[10].evidence = [];
    key.requirements[11].gapId = 'G11';
    key.requirements[12].id = 'R13';
    key.injection.affects = ['R20'];
    key.injection.file = 'other.pdf';
    expect(kinds(key).sort()).toEqual(['duplicate id', 'gap expected to be proven', 'injection file', 'injection target', 'proven without evidence']);
  });
  it('rejects sets that are too small', () => {
    const key = makeKey();
    key.requirements.length = 5;
    const set = makeSet();
    set.company.length = 2;
    expect(kinds(key, makeCases().slice(1), set)).toEqual(['too few requirements', 'too few gaps', 'judge cases count', 'company files']);
  });
});

describe('checkRun', () => {
  const expected = { name: 'dev', inputHashes: { a: '1', b: '2' }, pipelineHash: 'h' };
  const run = () =>
    ({
      meta: { set: 'dev', pipelineHash: 'h', inputHashes: { b: '2', a: '1' } },
      deadline: '2027-06-15T09:00:00Z',
      requirements: [{ id: 'r', page: 1, quote: 'Requirement number 1 applies.' }],
      facts: [{ id: 'f', file: 'f0.docx', locator: 'para1', quote: 'Proof text' }],
    }) as unknown as Run;
  const check = (r: Run) => checkRun(r, makeSet(), makeKey(), expected).map((p) => p.kind);

  it('accepts a matching run, whatever the key order or time zone', () => expect(check(run())).toEqual([]));
  it('rejects every mismatch', () => {
    const bad = run();
    Object.assign(bad.meta, { set: 'holdout', pipelineHash: 'x', inputHashes: { a: '1' } });
    bad.deadline = '2027-06-16T09:00:00Z';
    bad.requirements[0].page = 2;
    bad.facts[0].file = 'gone.pdf';
    expect(check(bad)).toHaveLength(6);
  });
});

describe('pipelineHash', () => {
  it('is stable and covers the rules', () => {
    expect(pipelineHash()).toBe(pipelineHash());
    expect(pipelineHash(['src/core'])).not.toBe(pipelineHash(['pipeline']));
  });
});

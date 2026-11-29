import { readFileSync } from 'node:fs';
import { beforeAll, describe, expect, it } from 'vitest';
import { readSet, type SourceSet } from '../pipeline/ingest.ts';
import { checkStructure } from '../score/structure.ts';
import { decideStatus } from '../src/core/status.ts';
import type { Key } from '../src/core/schemas.ts';

const readJson = (name: string): unknown => JSON.parse(readFileSync(`data/dev/${name}`, 'utf8'));
let set: SourceSet;
let key: Key;

beforeAll(async () => {
  set = await readSet('data/dev');
  const structure = checkStructure(readJson('key.json'), readJson('judge-cases.json'), set);
  expect(structure.problems).toEqual([]);
  key = structure.key!;
}, 30_000);

const entry = (id: string) => key.requirements.find((r) => r.id === id)!;
const status = (id: string, check: Parameters<typeof decideStatus>[0]['check']) =>
  decideStatus({ check, evidence: entry(id).evidence, deadline: key.deadline, conflict: false, stageFailed: false }).status;

describe('dev set', () => {
  it('has 48 pages with text and demo footers', () => {
    expect(set.tender.sections).toHaveLength(48);
    for (const page of set.tender.sections) expect(page.text).toContain('Demo data');
  });
  it('reads Word paragraphs in order and PDF positions', () => {
    const profile = set.company.find((c) => c.file === '06-company-profile.docx')!;
    expect(profile.sections[0]).toMatchObject({ locator: 'para1', text: 'Company profile' });
    expect(set.tender.sections[46].items.some((item) => item.text.includes('chemical handling') && item.width > 0)).toBe(true);
  });
  it('page 47 asks for a certificate that expires before the deadline', () => {
    expect(entry('R67')).toMatchObject({ page: 47, expected: 'missing' });
    const result = decideStatus({ check: { type: 'valid_on', onQuote: null }, evidence: entry('R67').evidence, deadline: key.deadline, conflict: false, stageFailed: false });
    expect(result).toEqual({ status: 'missing', reason: 'Expires 2027-06-01, 14 days before 2027-06-15.' });
  });
  it('near misses pass and gaps fail by calculation', () => {
    expect(status('R15', { type: 'valid_on', onQuote: null })).toBe('proven');
    expect(status('R16', { type: 'min_amount', thresholdQuote: entry('R16').quote })).toBe('proven');
    expect(status('R21', { type: 'min_amount', thresholdQuote: entry('R21').quote })).toBe('proven');
    expect(status('R23', { type: 'not_older_than', years: 3 })).toBe('proven');
    expect(status('R64', { type: 'price_total_max', thresholdQuote: entry('R64').quote })).toBe('proven');
    expect(status('R20', { type: 'min_amount', thresholdQuote: entry('R20').quote })).toBe('missing');
    expect(status('R24', { type: 'not_older_than', years: 3 })).toBe('missing');
    expect(status('R25', { type: 'min_count', count: 3, years: 3 })).toBe('missing');
    expect(status('R37', { type: 'valid_on', onQuote: 'valid on 1 September 2027' })).toBe('missing');
  });
  it('covers a euro sign against a currency code, a "dated on or after" rule and a stated quantity', () => {
    const decide = (id: string, check: Parameters<typeof decideStatus>[0]['check']) =>
      decideStatus({ check, evidence: entry(id).evidence, deadline: key.deadline, conflict: false, stageFailed: false, requirement: entry(id).quote }).status;
    expect(decide('R68', { type: 'min_amount', thresholdQuote: '€500,000' })).toBe('proven');
    expect(decide('R69', { type: 'min_amount', thresholdQuote: '€1,000,000' })).toBe('missing');
    expect(decide('R70', { type: 'min_count', count: 1, years: null, since: '1 March 2023' })).toBe('proven');
    expect(decide('R71', { type: 'min_count', count: 1, years: null, since: '1 January 2024' })).toBe('missing');
    expect(decide('R72', { type: 'min_number', count: 6 })).toBe('proven');
    expect(decide('R73', { type: 'min_number', count: 5 })).toBe('missing');
  });
  it('weights in the tender add up to 100', () => {
    const rows = set.tender.sections[42].text.match(/^.+ (\d+) 10$/gm) ?? [];
    expect(rows.map((row) => Number(/(\d+) 10$/.exec(row)![1])).reduce((a, b) => a + b, 0)).toBe(100);
  });
});

import { describe, expect, it } from 'vitest';
import { decideStatus, type Check } from '../src/core/status.ts';

const D = '2027-06-15T17:00:00+08:00';
const run = (check: Check, quotes: string[], failed = false) =>
  decideStatus({ check, evidence: quotes.map((quote) => ({ quote })), deadline: D, conflict: false, stageFailed: failed });

describe('decideStatus', () => {
  it('asks when a stage failed, evidence conflicts or the check is manual', () => {
    expect(run({ type: 'document_present' }, ['x'], true).status).toBe('ask');
    expect(run({ type: 'manual' }, ['x']).status).toBe('ask');
    expect(decideStatus({ check: { type: 'document_present' }, evidence: [{ quote: 'x' }], deadline: D, conflict: true, stageFailed: false }).status).toBe('ask');
  });
  it('is missing without evidence', () => expect(run({ type: 'document_present' }, []).status).toBe('missing'));
  it('proves a present document', () => expect(run({ type: 'document_present' }, ['x']).status).toBe('proven'));

  it('valid_on uses the deadline, not today', () => {
    expect(run({ type: 'valid_on', onQuote: null }, ['Expires 14 June 2027']).status).toBe('missing');
    expect(run({ type: 'valid_on', onQuote: null }, ['Expires 15 June 2027']).status).toBe('proven');
    expect(run({ type: 'valid_on', onQuote: null }, ['Expires 03/04/2027']).status).toBe('ask');
  });
  it('valid_on shows the calculation', () =>
    expect(run({ type: 'valid_on', onQuote: null }, ['Expires 1 June 2027']).reason).toMatch(/2027-06-01.*14 days.*2027-06-15/));
  it('valid_on can use a date the requirement names', () => {
    expect(run({ type: 'valid_on', onQuote: 'on 1 December 2027' }, ['Expires 30 November 2027']).status).toBe('missing');
    expect(run({ type: 'valid_on', onQuote: 'an unclear day' }, ['Expires 30 November 2027']).status).toBe('ask');
  });

  it('min_amount', () => {
    const c: Check = { type: 'min_amount', thresholdQuote: 'at least USD 1,000,000' };
    expect(run(c, ['USD 999,999.99']).status).toBe('missing');
    expect(run(c, ['USD 1,000,000']).status).toBe('proven');
    expect(run(c, ['EUR 2,000,000']).status).toBe('ask');
    expect(run(c, ['no amount']).status).toBe('ask');
  });
  it('price_total_max adds the lines', () => {
    const c: Check = { type: 'price_total_max', thresholdQuote: 'not exceed USD 300' };
    expect(run(c, ['Offices USD 100', 'Windows USD 200']).status).toBe('proven');
    expect(run(c, ['Offices USD 100', 'Windows USD 200.01']).status).toBe('missing');
    expect(run(c, ['Offices USD 100', 'Windows EUR 1']).status).toBe('ask');
  });
  it('not_older_than', () => {
    const c: Check = { type: 'not_older_than', years: 3 };
    expect(run(c, ['Completed 14 June 2024']).status).toBe('missing');
    expect(run(c, ['Completed 15 June 2024']).status).toBe('proven');
    expect(run(c, ['Completed recently']).status).toBe('ask');
  });
  it('min_count counts distinct quotes', () => {
    const c: Check = { type: 'min_count', count: 2, years: null };
    expect(run(c, ['Project A', 'Project A']).status).toBe('missing');
    expect(run(c, ['Project A', 'Project B']).status).toBe('proven');
  });
  it('min_count can ignore old items', () => {
    const c: Check = { type: 'min_count', count: 2, years: 3 };
    expect(run(c, ['A, completed 1 May 2026', 'B, completed 1 May 2020']).status).toBe('missing');
    expect(run(c, ['A, completed 1 May 2026', 'B, completed soon']).status).toBe('ask');
    expect(run(c, ['A, completed 1 May 2026', 'B, completed 1 May 2025']).status).toBe('proven');
  });
});

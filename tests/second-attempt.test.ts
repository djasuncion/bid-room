// Made-up wording only. Nothing here comes from a hidden test.
import { describe, expect, it } from 'vitest';
import type { Ask } from '../pipeline/claude.ts';
import { matchEvidence, type Extracted } from '../pipeline/stages.ts';
import type { Fact } from '../src/core/schemas.ts';
import { confirmCheck, decideStatus, type Check } from '../src/core/status.ts';
import { parseMoney } from '../src/core/values.ts';

const D = '2027-06-15T17:00:00+01:00';
const decide = (check: Check, ...quotes: string[]) =>
  decideStatus({ check, evidence: quotes.map((quote) => ({ quote })), deadline: D, conflict: false, stageFailed: false });

describe('a currency written two ways is one currency', () => {
  it.each([
    ['€1,500', 'EUR'], ['EUR 1,500', 'EUR'], ['1,500 EUR', 'EUR'], ['1,500 €', 'EUR'], ['1,500 euros', 'EUR'], ['£1,500', 'GBP'], ['GBP 1,500', 'GBP'],
    ['€2 million', 'EUR'],
  ])('reads %s', (text, currency) => expect(parseMoney(text)).toMatchObject({ kind: 'ok', value: { currency } }));
  const atLeast = (thresholdQuote: string): Check => ({ type: 'min_amount', thresholdQuote });
  it('compares a symbol with a code', () => {
    expect(decide(atLeast('€900,000'), 'Boat damage limit: EUR 750,000.').status).toBe('missing');
    expect(decide(atLeast('EUR 700,000'), 'Boat damage limit: €750,000.').status).toBe('proven');
    expect(decide({ type: 'price_total_max', thresholdQuote: '£300' }, 'Item one GBP 100', 'Item two £200').status).toBe('proven');
  });
  it('still asks about different currencies, and about a bare dollar sign against a code', () => {
    expect(decide(atLeast('€900'), 'Limit GBP 1,000.').status).toBe('ask');
    expect(decide(atLeast('USD 900'), 'Limit $1,000.').status).toBe('ask');
  });
});

describe('items dated on or after a stated day', () => {
  const requirement = 'Show at least one roof survey that ended on or after 3 March 2023.';
  const since = (phrase: string, count = 1): Check => ({ type: 'min_count', count, years: null, since: phrase });
  it('is accepted when the requirement states the date', () => expect(confirmCheck(since('3 March 2023'), requirement, D)).toBe(true));
  it('compares each item with that day', () => {
    expect(decide(since('on or after 3 March 2023'), 'Survey ended on 3 March 2023.').status).toBe('proven');
    expect(decide(since('on or after 3 March 2023'), 'Survey ended on 2 March 2023.').status).toBe('missing');
  });
  it('treats "after" alone as strictly later', () => {
    expect(decide(since('after 3 March 2023'), 'Survey ended on 3 March 2023.').status).toBe('ask');
    expect(decide(since('after 3 March 2023'), 'Survey ended on 4 March 2023.').status).toBe('proven');
  });
  it('asks about undated items and items dated after the deadline', () => {
    expect(decide(since('on or after 3 March 2023'), 'Survey finished recently.').status).toBe('ask');
    expect(decide(since('on or after 3 March 2023'), 'Survey ends on 1 May 2029.').status).toBe('ask');
  });
  it('accepts "a" for one item', () =>
    expect(confirmCheck(since('3 March 2023'), 'A roof survey ended on or after 3 March 2023 must be shown.', D)).toBe(true));
  it.each<[string, Check]>([
    // The date is not in the requirement.
    [requirement, since('3 March 2020')],
    // The date is an upper limit, not a lower one.
    ['Show one survey that ended before 3 March 2023.', since('3 March 2023')],
    // The date was dropped, which would let any item count.
    [requirement, { type: 'min_count', count: 1, years: null, since: null }],
    // The period was dropped.
    ['Show two surveys from the last four years.', { type: 'min_count', count: 2, years: null }],
  ])('rejects %s %o', (quote, check) => expect(confirmCheck(check, quote, D)).toBe(false));
});

describe('a quantity that a file states as a number', () => {
  const check: Check = { type: 'min_number', count: 6 };
  const requirement = 'The bidder must own at least six ladder harnesses.';
  it('is accepted when the requirement states the number as a minimum', () => {
    expect(confirmCheck(check, requirement, D)).toBe(true);
    expect(confirmCheck(check, 'A minimum of 6 ladder harnesses is required.', D)).toBe(true);
  });
  it.each([
    ['No more than six ladder harnesses may be stored.', 6],
    ['The bidder must own at least six ladder harnesses.', 4],
    ['The bidder must own ladder harnesses.', 6],
  ])('rejects %s', (quote, count) => expect(confirmCheck({ type: 'min_number', count }, quote, D)).toBe(false));
  const of = (quote: string) => decideStatus({ check, evidence: [{ quote }], deadline: D, conflict: false, stageFailed: false, requirement }).status;
  it('compares the one number in the fact', () => {
    expect(of('Ladder harnesses owned: 9')).toBe('proven');
    expect(of('Ladder harnesses owned: 4')).toBe('missing');
    expect(of('We own eight ladder harnesses.')).toBe('proven');
    expect(of('At the audit on 3 May 2027 we held 7 harnesses.')).toBe('proven');
  });
  it.each([
    'Ladder harnesses are inspected by two people on 5 sites.',
    'Harness model HX-900 is in use.',
    'Harnesses meet class 7.',
    'Harnesses are checked every 12 months.',
    'Mobile towers owned: 9',
    'We own ladder harnesses.',
    'Harness spending was EUR 900.',
    'Of our harnesses, 90% are new.',
  ])('does not guess from %s', (quote) => expect(of(quote)).toBe('ask'));
  it('asks when two facts are offered', () => expect(decide(check, 'Harnesses: 4', 'Harnesses: 9').status).toBe('ask'));
});

describe('when the two reading steps differ', () => {
  const tender = { file: 'tender.pdf', sections: [{ locator: 'p1', text: 'The bidder must own at least six ladder harnesses. A lift licence must be valid on the closing date.', items: [] }] };
  const facts: Fact[] = [{ id: 'f1', file: 'kit.docx', locator: 'para1', quote: 'Ladder harnesses owned: 4', summary: '' }];
  const base = { id: 'r1', page: 1, quote: 'The bidder must own at least six ladder harnesses.', summary: '' };
  const run = async (first: Check, second: Check) => {
    const extracted: Extracted[] = [{ ...base, check: first }];
    const answer = { matches: [{ id: 'r1', factIds: ['f1'], check: second, conflict: false }] };
    const ask = (async (request: { schema: { parse: (v: unknown) => unknown } }) => request.schema.parse(answer)) as unknown as Ask;
    return (await matchEvidence({ ask, drops: [] }, extracted, facts, tender, D))[0];
  };

  it('uses a stricter confirmed check over a bare "is there a document"', async () => {
    expect(await run({ type: 'document_present' }, { type: 'min_number', count: 6 })).toMatchObject({ status: 'missing', check: { type: 'min_number' } });
  });
  it('asks when the stricter check is not stated by the requirement', async () => {
    expect((await run({ type: 'document_present' }, { type: 'min_number', count: 2 })).status).toBe('ask');
  });
  it('never weakens a check to "is there a document"', async () => {
    expect((await run({ type: 'min_number', count: 6 }, { type: 'document_present' })).status).toBe('ask');
  });
  it('asks when two different strict checks are proposed', async () => {
    expect((await run({ type: 'min_number', count: 6 }, { type: 'min_count', count: 6, years: null })).status).toBe('ask');
  });
});

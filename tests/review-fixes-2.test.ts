import { describe, expect, it } from 'vitest';
import { checkSentence } from '../src/core/draft.ts';
import { confirmCheck, decideStatus, type Check } from '../src/core/status.ts';
import { parseMoney } from '../src/core/values.ts';

const D = '2027-06-15T17:00:00+08:00';
const validOn: Check = { type: 'valid_on', onQuote: null };
const decide = (check: Check, evidence: { quote: string; source?: string }[]) =>
  decideStatus({ check, evidence, deadline: D, conflict: false, stageFailed: false }).status;

describe('money scales that are split or unusual', () => {
  it.each(['USD 5  million', 'USD 5 \nmillion', 'USD 5\n million', 'USD 5-million', 'USD 5 - million'])('reads %j', (text) =>
    expect(parseMoney(text)).toMatchObject({ kind: 'ok', value: { minor: 500_000_000 } }));
  it.each(['USD 5 mil', 'USD 5 mill', 'USD 5 B', 'USD 5 hundred thousand', 'USD 5 (five) million'])('does not guess at %s', (text) =>
    expect(parseMoney(text).kind).toBe('ambiguous'));
  it.each(['USD 5\u2014million', 'USD 5 (five million)', 'USD 5 mio'])('does not read %j as five', (text) =>
    expect(parseMoney(text)).not.toMatchObject({ kind: 'ok', value: { minor: 500 } }));
  it('still sees both amounts in a range', () => expect(parseMoney('USD 100 - USD 200').kind).toBe('ambiguous'));
});

describe('a check number must be the whole number in the requirement', () => {
  it.each<[string, Check]>([
    ['Cover of at least USD 5,000,000 is needed.', { type: 'min_amount', thresholdQuote: 'USD 5' }],
    ['Cover of at least USD 5 million is needed.', { type: 'min_amount', thresholdQuote: 'USD 5' }],
    ['Show three contracts worth over USD 1,000,000.', { type: 'min_count', count: 1, years: null }],
    ['The licence must be valid for 12 months after the closing date.', validOn],
    ['Cover of at least USD 5 (five) million is needed.', { type: 'min_amount', thresholdQuote: 'USD 5' }],
    ['Cover of at least USD 5 mio is needed.', { type: 'min_amount', thresholdQuote: 'USD 5' }],
  ])('rejects %s', (quote, check) => expect(confirmCheck(check, quote, D)).toBe(false));
  it.each<[string, Check]>([
    ['Cover of at least USD 5,000,000 is needed.', { type: 'min_amount', thresholdQuote: 'USD 5,000,000' }],
    ['Cover of at least USD 5,000,000 (five million US dollars) is needed.', { type: 'min_amount', thresholdQuote: 'USD 5,000,000' }],
    ['Provide at least one reference.', { type: 'min_count', count: 1, years: null }],
    ['An audit report dated within the last year is needed.', { type: 'not_older_than', years: 1 }],
    ['Show three contracts from the last twelve months.', { type: 'min_count', count: 3, years: 1 }],
    ['Work from the last 36 months counts.', { type: 'not_older_than', years: 3 }],
  ])('accepts %s', (quote, check) => expect(confirmCheck(check, quote, D)).toBe(true));
});

describe('expiry wording', () => {
  it.each([
    'This certificate is not valid until 1 July 2027.',
    'Commencement date: 1 July 2027. Expiry date: 30 June 2028.',
    'Date of commencement: 1 July 2027. Expiry date: 30 June 2028.',
    'This policy takes effect on 1 July 2027 and expires on 30 June 2028.',
    'Cover is not in force until 1 July 2027.',
    'Registration suspended until 1 September 2027.',
    'Cover incepts 1 July 2027. Expiry date: 30 June 2028.',
    'Valid as of 1 July 2027, expires 30 June 2028.',
  ])('does not prove %s', (quote) => expect(decide(validOn, [{ quote }])).toBe('ask'));
  it.each([
    'Expiry: Friday 30 June 2028',
    'Expiry date | 30 June 2028',
    'Valid until midnight on 30 June 2028',
    'Valid through to 30 June 2028',
    'Valid until 30 June 2028. Class 2 may apply.',
    'Period of insurance: 1 July 2026 to 30 June 2028',
    'Valid: 1 July 2026 - 30 June 2028',
  ])('reads %s', (quote) => expect(decide(validOn, [{ quote }])).toBe('proven'));
});

describe('draft months', () => {
  const facts = new Map([['f', { quote: 'Valid until 1 March 2027.' }]]);
  it.each(['Valid until May 2027.', 'Valid until Sept 2027.'])('rejects %s', (text) =>
    expect(checkSentence({ text, factIds: ['f'] }, facts, '').ok).toBe(false));
  it.each(['We may be asked. Valid until Mar 2027.', 'Valid until March 2027.'])('accepts %s', (text) =>
    expect(checkSentence({ text, factIds: ['f'] }, facts, '').ok).toBe(true));
});

describe('several items listed on one PDF page', () => {
  const count: Check = { type: 'min_count', count: 3, years: 3 };
  const items = ['A ended 1 May 2026', 'B ended 2 May 2026', 'C ended 3 May 2026'];
  it('count separately', () => expect(decide(count, items.map((quote) => ({ quote, source: 'list.pdf p1' })))).toBe('proven'));
  it('do not count separately within one Word paragraph', () =>
    expect(decide(count, items.map((quote) => ({ quote, source: 'list.docx para4' })))).toBe('ask'));
});

import { describe, expect, it } from 'vitest';
import { checkSentence } from '../src/core/draft.ts';
import { confirmCheck, decideStatus, type Check } from '../src/core/status.ts';
import { parseMoney } from '../src/core/values.ts';

const D = '2027-06-15T17:00:00+08:00';
const status = (check: Check, ...quotes: string[]) =>
  decideStatus({ check, evidence: quotes.map((quote) => ({ quote })), deadline: D, conflict: false, stageFailed: false }).status;
const validOn: Check = { type: 'valid_on', onQuote: null };

describe('money scales', () => {
  it.each([
    ['USD 5M', 500_000_000], ['USD 5 Million', 500_000_000], ['AED 2 MILLION', 200_000_000], ['USD 2 billion', 200_000_000_000],
    ['USD 2bn', 200_000_000_000], ['USD 5 mn', 500_000_000], ['USD 10K', 1_000_000], ['5 Million USD', 500_000_000],
  ])('reads %s', (text, minor) => expect(parseMoney(text)).toMatchObject({ kind: 'ok', value: { minor } }));
  it.each([['USD 5MM'], ['INR 2 crore'], ['INR 3 lakh'], ['USD 4 trillion'], ['USD 5x']])('does not guess at %s', (text) =>
    expect(parseMoney(text).kind).toBe('ambiguous'));
  it('ignores ordinary words after an amount', () => expect(parseMoney('USD 100 for any event')).toMatchObject({ kind: 'ok', value: { minor: 10_000 } }));
});

describe('expiry dates', () => {
  it.each([
    ['Cover starts 1 July 2027.'],
    ['Valid from 1 July 2027 to 30/06/28.'],
    ['Issued 20 June 2027. Valid for 12 months.'],
    ['Signed 20 June 2027.'],
    ['Valid from 1 July 2027 to 30 June 2028.'],
    ['Valid until 30 June 2028, review due June 2027.'],
    ['Issued 20 June 2027, expires 31 Dec.'],
  ])('asks about %s', (quote) => expect(status(validOn, quote)).toBe('ask'));
  it.each([
    ['Expiry date: 1 August 2027'],
    ['Valid from 1 July 2026 to 30 June 2028.'],
    ['This cover ends on 1 August 2027.'],
    ['Valid through 1 August 2027.'],
    ['Issued 3 May 2026 and valid until 1 August 2027.'],
  ])('accepts %s', (quote) => expect(status(validOn, quote)).toBe('proven'));
});

describe('dates after the deadline', () => {
  it('are not recent work', () => expect(status({ type: 'not_older_than', years: 3 }, 'Contract due to start 1 September 2028')).toBe('ask'));
  it('do not count as projects', () =>
    expect(status({ type: 'min_count', count: 2, years: 3 }, 'A, ended 1 May 2026', 'B, starts 1 May 2029')).toBe('ask'));
  it('do not count two quotes from one place as two items', () => {
    const evidence = [
      { quote: 'Job A started 2 May 2025', source: 'x.docx para3' },
      { quote: 'Job A completed 1 May 2026', source: 'x.docx para3' },
    ];
    const result = decideStatus({ check: { type: 'min_count', count: 2, years: 3 }, evidence, deadline: D, conflict: false, stageFailed: false });
    expect(result.status).toBe('ask');
  });
});

describe('check parameters must come from the requirement', () => {
  it.each<[string, Check, boolean]>([
    ['Show at least three contracts.', { type: 'min_count', count: 3, years: null }, true],
    ['Show at least three contracts.', { type: 'min_count', count: 1, years: null }, false],
    ['Show 4 sites from the last 5 years.', { type: 'min_count', count: 4, years: 5 }, true],
    ['Show 4 sites from the last 5 years.', { type: 'min_count', count: 4, years: 9 }, false],
    ['Work from the last five years counts.', { type: 'not_older_than', years: 5 }, true],
    ['Work from the last five years counts.', { type: 'not_older_than', years: 10 }, false],
    ['Cover of at least USD 700,000 is needed.', { type: 'min_amount', thresholdQuote: 'at least USD 700,000' }, true],
    ['Cover of at least USD 700,000 is needed.', { type: 'min_amount', thresholdQuote: 'USD 90,000' }, false],
    ['The total must stay under USD 50.', { type: 'price_total_max', thresholdQuote: 'under USD 50' }, true],
    ['It must be valid on 3 March 2028.', { type: 'valid_on', onQuote: '3 March 2028' }, true],
    ['It must be valid on 3 March 2028.', { type: 'valid_on', onQuote: '1 May 2027' }, false],
    ['It must be valid on 3 March 2028.', { type: 'valid_on', onQuote: null }, false],
    ['It must be valid on 15 June 2027.', { type: 'valid_on', onQuote: null }, true],
    ['A plan is needed.', { type: 'document_present' }, true],
  ])('%s %o', (quote, check, expected) => expect(confirmCheck(check, quote, D)).toBe(expected));
});

describe('draft values', () => {
  const facts = new Map([['f', { quote: 'The licence is valid until 1 March 2027. We employ 40 painters and nine drivers.' }]]);
  const ok = (text: string) => checkSentence({ text, factIds: ['f'] }, facts, '').ok;
  it.each([
    'It is valid until 1 September 2027.', 'It is valid until March 2027 and September.', 'We employ forty-five painters.',
    'We employ five hundred painters.', 'It is valid until 3 January 2027.',
  ])('rejects %s', (text) => expect(ok(text)).toBe(false));
  it.each(['It is valid until 1 March 2027.', 'It is valid until March 1, 2027.', 'We employ forty painters and 9 drivers.', 'One licence may cover us.'])(
    'accepts %s',
    (text) => expect(ok(text)).toBe(true),
  );
});

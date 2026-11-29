import { describe, expect, it } from 'vitest';
import { parseDate, instantOf, parseMoney } from '../src/core/values.ts';

describe('dates', () => {
  it.each([
    ['12 May 2027', '2027-05-12'], ['May 12, 2027', '2027-05-12'], ['12th May 2027', '2027-05-12'],
    ['2027-05-12', '2027-05-12'], ['Valid until 1 Jan 2028.', '2028-01-01'], ['25/04/2027', '2027-04-25'],
    ['04/25/2027', '2027-04-25'],
  ])('reads %s', (text, iso) => expect(parseDate(text)).toEqual({ kind: 'ok', value: iso }));
  it.each([['03/04/2027'], ['valid 1 May 2026 to 30 April 2027'], ['03/04/2027 and 5 May 2027']])('calls %s ambiguous', (t) =>
    expect(parseDate(t).kind).toBe('ambiguous'));
  it.each([['31 February 2027'], ['no date'], ['2027-13-01']])('rejects %s', (t) => expect(parseDate(t).kind).toBe('none'));
  it('does not treat the same date twice as ambiguous', () =>
    expect(parseDate('12 May 2027 (2027-05-12)')).toEqual({ kind: 'ok', value: '2027-05-12' }));
  it('ends a date at the end of the day in the tender time zone', () => {
    expect(instantOf('2027-05-12', '+08:00')).toBe(Date.parse('2027-05-12T23:59:59.999+08:00'));
  });
});

describe('money', () => {
  it.each([
    ['USD 1,250,000.50', 125000050], ['$1,250', 125000], ['1 250 000 EUR', 125000000], ['USD 2 million', 200000000],
    ['$1.5m', 150000000], ['PHP 10,000', 1000000],
  ])('reads %s', (t, minor) => expect(parseMoney(t)).toMatchObject({ kind: 'ok', value: { minor } }));
  it('keeps the currency', () => expect(parseMoney('EUR 500')).toEqual({ kind: 'ok', value: { minor: 50000, currency: 'EUR' } }));
  it('is ambiguous with two amounts', () => expect(parseMoney('USD 100 to USD 200').kind).toBe('ambiguous'));
  it('needs a currency', () => expect(parseMoney('12 staff').kind).toBe('none'));
  it('does not guess at 1.250,00', () => expect(parseMoney('EUR 1.250,00').kind).toBe('ambiguous'));
});

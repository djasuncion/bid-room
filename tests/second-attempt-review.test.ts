// Made-up wording only, mostly from the review of the second-attempt changes.
import { describe, expect, it } from 'vitest';
import { confirmCheck, decideStatus, type Check } from '../src/core/status.ts';
import { parseMoney } from '../src/core/values.ts';

const D = '2027-06-15T17:00:00+01:00';
const status = (check: Check, quote: string, requirement: string) =>
  decideStatus({ check, evidence: [{ quote }], deadline: D, conflict: false, stageFailed: false, requirement }).status;

describe('a stated quantity must be tied to the thing counted', () => {
  it.each([
    [4, 'The bidder must run at least four vans.', 'Fleet register 2026: our vans are listed below.'],
    [12, 'The bidder must employ at least 12 cleaners.', 'We have employed our own cleaners since 2019.'],
    [12, 'The bidder must employ at least 12 cleaners.', 'In 2026 our cleaners moved depot.'],
    [4, 'The bidder must run at least four vans.', 'We have one van serving 8 sites.'],
    [4, 'The bidder must run at least four vans.', 'We paid 12 suppliers in advance.'],
    [10, 'The bidder must employ at least ten cleaners.', 'We can supply up to 15 cleaners.'],
    [10, 'The bidder must employ at least ten cleaners.', 'We plan to recruit 15 cleaners.'],
    [10, 'The bidder must employ at least ten cleaners.', 'We employ half a dozen cleaners.'],
    [10, 'The bidder must employ at least ten cleaners.', 'We employ about 15 cleaners.'],
    [10, 'The bidder must employ at least ten cleaners.', 'We hold 40 cleaner uniforms.'],
    [4, 'The bidder must own at least four vacuum cleaners fitted with HEPA filters.', 'We have 9 backpack units fitted with new batteries.'],
    [5, 'The bidder must have at least five staff trained in first aid.', 'We have trained 40 client representatives.'],
    [5, 'The bidder must have a minimum of five years of experience.', 'Our company was founded twelve years ago.'],
    [4, 'The bidder must run at least four vans.', 'Vans serving our sites in town: 8'],
  ])('does not prove %i from: %s / %s', (count, requirement, quote) =>
    expect(status({ type: 'min_number', count }, quote, requirement)).toBe('ask'));
  it.each([
    'Fleet schedule: Vans - 2026', 'Vans: 2025', 'Our 2026 vans.', '2026 Vans',
    'We fitted 6 van-mounted pressure washers.', 'We hold 40 van cleaning kits.', 'We completed 12 van servicing visits.', "We replaced 9 vans' tyres.",
    'We have 8 sites needing vans.', 'We have 15 drivers who share vans.',
    'Vans required: 6', 'Vans needed: 6', 'Vans ordered: 6', 'Vans retired: 5', 'We do not run 15 vans.', 'We are looking for 15 vans.',
  ])('does not prove four vans from: %s', (quote) =>
    expect(status({ type: 'min_number', count: 4 }, quote, 'The bidder must run at least four vans.')).toBe('ask'));
  it.each([
    'We issued 40 cleaner training records.', "We bought 30 cleaners' uniforms.", 'We have 30 cleaner-hours spare.',
    'We have 15 managers who supervise cleaners.', 'We serve 14 schools needing cleaners.', 'We are seeking 15 cleaners.', 'We need 15 cleaners.',
  ])('does not prove twelve cleaners from: %s', (quote) =>
    expect(status({ type: 'min_number', count: 12 }, quote, 'The bidder must employ at least 12 cleaners.')).toBe('ask'));
  it.each([
    'We own 6 vans.', 'We run a fleet of 6 liveried vans.', 'Number of vans: 6', 'We have 6 vans, all insured.', 'We own 6 small panel vans.', 'Total vans: 6',
  ])('still reads: %s', (quote) => expect(status({ type: 'min_number', count: 4 }, quote, 'The bidder must run at least four vans.')).toBe('proven'));
  it.each([
    [4, 'The bidder must run at least four vans.', 'Vans in use: 6', 'ask'],
    [4, 'The bidder must run at least four vans.', 'We run 6 electric vans.', 'proven'],
    [4, 'The bidder must run at least four vans.', 'Vans owned: 6', 'proven'],
    [4, 'The bidder must run at least four vans.', 'Vans | 3', 'missing'],
    [4, 'The bidder must own at least four vacuum cleaners fitted with HEPA filters.', 'Vacuum cleaners owned: 6', 'proven'],
    [5, 'The bidder must have at least five staff trained in first aid.', 'We have 7 staff trained in first aid.', 'proven'],
  ])('reads %i: %s / %s as %s', (count, requirement, quote, expected) =>
    expect(status({ type: 'min_number', count }, quote, requirement)).toBe(expected));
});

describe('"a" or "an" cannot hide a larger number', () => {
  const one: Check = { type: 'min_count', count: 1, years: null, since: null };
  it.each([
    'Provide at least two references from a public body.',
    'Provide references from three clients in a similar sector.',
    'Provide a list of at least five reference sites.',
  ])('rejects one item for: %s', (requirement) => expect(confirmCheck(one, requirement, D)).toBe(false));
  it.each([
    'Show a clinic contract completed no more than three years before the closing date.',
    'Show a clinic contract completed within the last 3 calendar years.',
    'A clinic contract no older than 36 months must be shown.',
  ])('does not read a period as a count: %s', (requirement) => {
    const years = 3;
    expect(confirmCheck({ type: 'min_count', count: 1, years }, requirement, D)).toBe(true);
  });
  it('still sees a count beside a period', () =>
    expect(confirmCheck({ type: 'min_count', count: 1, years: 3 }, 'Show a list of at least two contracts from the last 3 years.', D)).toBe(false));
  it('still accepts a single item', () =>
    expect(confirmCheck({ type: 'min_count', count: 1, years: 3 }, 'Show a contract completed within the last 3 years.', D)).toBe(true));
});

describe('a date floor and a period both apply', () => {
  it('keeps the period when there is a single item', () => {
    const requirement = 'Show one survey that ended on or after 1 January 2018 and within the last 3 years.';
    const check: Check = { type: 'min_count', count: 1, years: 3, since: '1 January 2018' };
    expect(status(check, 'Completed 1 March 2019.', requirement)).toBe('missing');
  });
});

describe('good wording that must not be sent to a person', () => {
  it('reads "or later" and "onwards" after the date', () => {
    for (const requirement of ['Show one survey dated 1 January 2025 or later.', 'Show one survey dated 1 January 2025 onwards.'])
      expect(confirmCheck({ type: 'min_count', count: 1, years: null, since: '1 January 2025' }, requirement, D)).toBe(true);
  });
  it('reads a scale before the word euros', () =>
    expect(parseMoney('2 million euros')).toEqual({ kind: 'ok', value: { minor: 200_000_000, currency: 'EUR' } }));
});

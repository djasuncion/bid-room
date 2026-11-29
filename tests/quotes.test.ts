import { describe, expect, it } from 'vitest';
import { normalizeText, quoteIsOn } from '../src/core/quotes.ts';

describe('quote rule', () => {
  it('collapses whitespace and line breaks', () => {
    expect(quoteIsOn('must hold a permit', 'The bidder must\n  hold a   permit.')).toBe(true);
  });
  it('joins words hyphenated across a line break', () => {
    expect(quoteIsOn('valid insurance', 'a valid insur-\nance policy')).toBe(true);
  });
  it('keeps hyphens inside a line', () => {
    expect(normalizeText('third-party cover')).toBe('third-party cover');
  });
  it('applies NFKC', () => {
    expect(quoteIsOn('certificate', 'a certi\uFB01cate')).toBe(true);
  });
  it('rejects text that is not there, with no fuzzy matching', () => {
    expect(quoteIsOn('must hold a licence', 'must hold a license')).toBe(false);
  });
  it('rejects empty and over-long quotes', () => {
    expect(quoteIsOn('  ', 'anything')).toBe(false);
    expect(quoteIsOn('a'.repeat(601), 'a'.repeat(700))).toBe(false);
    expect(quoteIsOn('a'.repeat(600), 'a'.repeat(700))).toBe(true);
  });
});

import { normalizeText } from './quotes.ts';
import { findDates } from './values.ts';
import { monthWords, numberWords } from './words.ts';

export type DraftSentence = { text: string; factIds: string[] };
export type DraftProblem = { ok: true } | { ok: false; reason: string };

function valueTokens(text: string): string[] {
  return (normalizeText(text).toLowerCase().match(/[\p{L}\d][\p{L}\d.,/:-]*/gu) ?? [])
    .filter((token) => /\d/.test(token))
    .map((token) => token.replace(/[.,:/-]+$/, ''));
}

export function checkSentence(
  sentence: DraftSentence,
  facts: Map<string, { quote: string }>,
  requirementQuote: string,
): DraftProblem {
  if (sentence.factIds.length === 0) return { ok: false, reason: 'No source.' };
  const quotes: string[] = [];
  for (const id of sentence.factIds) {
    const fact = facts.get(id);
    if (!fact) return { ok: false, reason: `Unknown source ${id}.` };
    quotes.push(fact.quote);
  }
  const sources = [...quotes, requirementQuote];
  const sourceDates = new Set(sources.flatMap((s) => findDates(s).dates.map((d) => d.iso)));
  const badDate = findDates(sentence.text).dates.find((d) => !sourceDates.has(d.iso));
  if (badDate) return { ok: false, reason: `The date ${badDate.iso} is not in the sources.` };
  const all = sources.join('\n\n');
  const checks: [string[], Set<string>][] = [
    [valueTokens(sentence.text), new Set([...valueTokens(all), ...numberWords(all)])],
    [numberWords(sentence.text), new Set([...numberWords(all), ...valueTokens(all)])],
    [monthWords(sentence.text), new Set(monthWords(all))],
  ];
  for (const [used, allowed] of checks) {
    const unknown = used.find((token) => !allowed.has(token));
    if (unknown) return { ok: false, reason: `"${unknown}" is not in the sources.` };
  }
  return { ok: true };
}

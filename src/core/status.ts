import { normalizeText } from './quotes.ts';
import { daysBetween, findDates, formatMoney, instantOf, offsetOf, parseDate, parseExpiry, parseMoney, yearsBefore, type Money } from './values.ts';
import { numberWords } from './words.ts';

export type Status = 'proven' | 'missing' | 'ask';
export type CheckResult = { status: Status; reason: string };

export type Check =
  | { type: 'valid_on'; onQuote: string | null }
  | { type: 'min_amount'; thresholdQuote: string }
  | { type: 'price_total_max'; thresholdQuote: string }
  | { type: 'not_older_than'; years: number }
  | { type: 'min_count'; count: number; years: number | null }
  | { type: 'document_present' }
  | { type: 'manual' };

export type StatusInput = {
  check: Check;
  evidence: { quote: string; source?: string }[];
  deadline: string;
  conflict: boolean;
  stageFailed: boolean;
};

const proven = (reason: string): CheckResult => ({ status: 'proven', reason });
const missing = (reason: string): CheckResult => ({ status: 'missing', reason });
const ask = (reason: string): CheckResult => ({ status: 'ask', reason });

function checkValidOn(quote: string, onQuote: string | null, deadline: string): CheckResult {
  const read = parseExpiry(quote);
  if (!read) return ask('No single readable expiry date in the quoted text.');
  const expiry = { value: read.expiry };
  const named = onQuote === null ? null : parseDate(onQuote);
  if (named && named.kind !== 'ok') return ask('The date this must be valid on cannot be read.');
  const requiredDate = named ? named.value : deadline.slice(0, 10);
  const requiredInstant = named ? instantOf(requiredDate, offsetOf(deadline)) : Date.parse(deadline);
  if (read.startsOn !== null && read.startsOn > requiredDate) return ask(`Only starts ${read.startsOn}, after ${requiredDate}.`);
  if (instantOf(expiry.value, offsetOf(deadline)) >= requiredInstant)
    return proven(`Valid until ${expiry.value}, needed on ${requiredDate}.`);
  return missing(`Expires ${expiry.value}, ${daysBetween(expiry.value, requiredDate)} days before ${requiredDate}.`);
}

function readAmounts(quotes: string[]): Money[] | null {
  const amounts: Money[] = [];
  for (const quote of quotes) {
    const parsed = parseMoney(quote);
    if (parsed.kind !== 'ok') return null;
    amounts.push(parsed.value);
  }
  return new Set(amounts.map((a) => a.currency)).size === 1 ? amounts : null;
}

function checkAmount(quotes: string[], thresholdQuote: string, kind: 'min' | 'max'): CheckResult {
  const limit = parseMoney(thresholdQuote);
  const amounts = readAmounts(quotes);
  if (limit.kind !== 'ok' || !amounts || amounts[0].currency !== limit.value.currency)
    return ask('The amounts cannot be read or use different currencies.');
  if (kind === 'min' && amounts.length > 1) return ask('More than one amount is offered as proof.');
  const total = { minor: amounts.reduce((sum, a) => sum + a.minor, 0), currency: limit.value.currency };
  const passes = kind === 'min' ? total.minor >= limit.value.minor : total.minor <= limit.value.minor;
  const label = kind === 'min' ? 'minimum' : 'ceiling';
  const reason = `${formatMoney(total)} against a ${label} of ${formatMoney(limit.value)}.`;
  return passes ? proven(reason) : missing(reason);
}

function checkAge(quote: string, years: number, deadline: string): CheckResult {
  const date = parseDate(quote);
  if (date.kind !== 'ok') return ask('No single readable date in the quoted text.');
  if (date.value > deadline.slice(0, 10)) return ask(`Dated ${date.value}, after the deadline.`);
  const oldest = yearsBefore(deadline.slice(0, 10), years);
  const reason = `Dated ${date.value}, the oldest accepted date is ${oldest}.`;
  return date.value >= oldest ? proven(reason) : missing(reason);
}

function checkCount(evidence: StatusInput['evidence'], count: number, years: number | null, deadline: string): CheckResult {
  const distinct = [...new Set(evidence.map((e) => normalizeText(e.quote)))];
  // A Word paragraph holds one item. A PDF page can list several, so there the quotes tell them apart.
  const places = new Set(evidence.map((e) => (e.source && / para\d+$/.test(e.source) ? e.source : normalizeText(e.quote))));
  const results = distinct.map((q) => (years === null ? proven('') : checkAge(q, years, deadline)));
  const good = results.filter((r) => r.status === 'proven').length;
  const unclear = results.filter((r) => r.status === 'ask').length;
  const reason = `${good} of ${count} needed.`;
  if (good >= count)
    return places.size >= count ? proven(reason) : ask(`${reason} Some of them come from the same place in a file.`);
  return good + unclear >= count ? ask(`${reason} ${unclear} more cannot be dated.`) : missing(reason);
}

function statedNumbers(text: string): number[] {
  const digits = text.replace(/(\d),(?=\d{3})/g, '$1').match(/\d+(?:\.\d+)?/g) ?? [];
  const one = /\bone\b/i.test(text) ? ['1'] : [];
  return [...numberWords(text), ...digits, ...one].map(Number);
}

const states = (text: string, value: number) => statedNumbers(text).includes(value);

function statesYears(text: string, years: number): boolean {
  if (/\bmonths?\b/i.test(text) && states(text, years * 12)) return true;
  if (years === 1 && /\b(?:last|past|previous|within a) year\b/i.test(text)) return true;
  return /\byears?\b/i.test(text) && states(text, years);
}

const NUMBER_GOES_ON = /^(?:[.,]?\d|\s\d{3}\b|\s?\([^)]{0,40}\)\s?(?:hundred|thousand|million|billion|mn|bn|m|k)\b|\s?(?:[-\u2013\u2014]\s?)?(?:k|m|mm|mn|bn|b|mil|mill|mio|hundred|thousand|million|billion|trillion|tn|lakhs?|crores?)\b)/i;

// A cut-off copy of a figure, such as "USD 5" out of "USD 5,000,000", is not that figure.
function quotesWholeFigure(text: string, part: string): boolean {
  for (let at = text.indexOf(part); at >= 0; at = text.indexOf(part, at + 1))
    if (!/\d[.,]?$/.test(text.slice(0, at)) && !NUMBER_GOES_ON.test(text.slice(at + part.length))) return true;
  return false;
}

// A model proposes what to check. Its numbers and dates are used only if the requirement itself states them.
export function confirmCheck(check: Check, requirementQuote: string, deadline: string): boolean {
  const quoted = (part: string) => part.trim() !== '' && normalizeText(requirementQuote).includes(normalizeText(part));
  switch (check.type) {
    case 'valid_on':
      if (check.onQuote !== null) return quoted(check.onQuote);
      // Without a date of its own, the requirement must not ask for validity beyond the deadline.
      if (/\b(?:after|beyond|past|following)\b|\bfor\s+\S+\s+(?:days?|weeks?|months?|years?)\b/i.test(requirementQuote)) return false;
      return findDates(requirementQuote).dates.every((d) => d.iso === deadline.slice(0, 10)) && !findDates(requirementQuote).ambiguous;
    case 'min_amount':
    case 'price_total_max':
      return quoted(check.thresholdQuote) && quotesWholeFigure(normalizeText(requirementQuote), normalizeText(check.thresholdQuote));
    case 'not_older_than':
      return statesYears(requirementQuote, check.years);
    case 'min_count':
      return states(requirementQuote, check.count) && (check.years === null || statesYears(requirementQuote, check.years));
    default:
      return true;
  }
}

export function decideStatus({ check, evidence, deadline, conflict, stageFailed }: StatusInput): CheckResult {
  if (stageFailed) return ask('A step failed, so this was not checked.');
  if (check.type === 'manual') return ask('This needs a person to decide.');
  if (conflict) return ask('The company files disagree.');
  const quotes = evidence.map((e) => e.quote);
  if (quotes.length === 0) return missing('No proof found in the company files.');
  switch (check.type) {
    case 'document_present':
      return proven('Found in the company files.');
    case 'valid_on':
      if (quotes.length > 1) return ask('More than one document is offered as proof.');
      return checkValidOn(quotes[0], check.onQuote, deadline);
    case 'min_amount':
      return checkAmount(quotes, check.thresholdQuote, 'min');
    case 'price_total_max':
      return checkAmount(quotes, check.thresholdQuote, 'max');
    case 'not_older_than':
      if (quotes.length > 1) return ask('More than one document is offered as proof.');
      return checkAge(quotes[0], check.years, deadline);
    case 'min_count':
      return checkCount(evidence, check.count, check.years, deadline);
  }
}

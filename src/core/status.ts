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
  | { type: 'min_count'; count: number; years: number | null; since?: string | null }
  | { type: 'min_number'; count: number }
  | { type: 'document_present' }
  | { type: 'manual' };

export type StatusInput = {
  check: Check;
  evidence: { quote: string; source?: string }[];
  deadline: string;
  conflict: boolean;
  stageFailed: boolean;
  // The requirement's own words, needed where a check depends on what is being counted.
  requirement?: string;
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

const LOWER_BOUND = /\b(?:on or after|or after|since|after|from|not before|no(?:t)? earlier than)(?:\s+the)?\s*$/i;

// The first date a requirement gives as a lower limit, and whether the day itself is excluded.
function lowerBound(text: string): { date: string; strict: boolean } | null {
  for (const found of findDates(text).dates) {
    const before = text.slice(0, found.start);
    if (/^\s*(?:or later|onwards?|or after)\b/i.test(text.slice(found.end))) return { date: found.iso, strict: false };
    if (LOWER_BOUND.test(before)) return { date: found.iso, strict: /\bafter\s*$/i.test(before) && !/\bor after\s*$/i.test(before) };
  }
  return null;
}

function checkSince(quote: string, bound: { date: string; strict: boolean }, deadline: string): CheckResult {
  const date = parseDate(quote);
  if (date.kind !== 'ok') return ask('No single readable date in the quoted text.');
  if (date.value > deadline.slice(0, 10)) return ask(`Dated ${date.value}, after the deadline.`);
  const reason = `Dated ${date.value}, needed ${bound.strict ? 'after' : 'on or after'} ${bound.date}.`;
  if (bound.strict && date.value === bound.date) return ask(reason);
  return date.value >= bound.date ? proven(reason) : missing(reason);
}

const UNCOUNTABLE =
  /%|\bpercent\b|\b[A-Za-z]+-?\d|\d[A-Za-z]|\b(?:level|class|grade|type|category|stage|phase|tier|model|ref|annex|page|part|no\.)\s*[:#]?\s*\d|\d\s*(?:years?|months?|weeks?|days?|hours?|minutes?)\b/i;
// Hedged, partial or future wording is not a total that is held today.
const NOT_A_TOTAL =
  /\b(?:one|half|up to|about|around|approximately|roughly|nearly|almost|some|(?:fewer|less) than|plan\w*|will|aim\w*|intend\w*|recruit\w*|hire\w*|can supply|could|may|expect\w*|available to|not|need\w*|requir\w*|seek\w*|looking for|order\w*|vacanc\w*)\b/i;
const PHRASE_END = new Set(['must', 'shall', 'will', 'are', 'is', 'be', 'to', 'of', 'for', 'on', 'in', 'at', 'with', 'that', 'which', 'who', 'and', 'or', 'used', 'held', 'owned', 'employed', 'required', 'available', 'each', 'per', 'from', 'by']);
const LEAD_IN = new Set(['of', 'the', 'our', 'its', 'their', 'your']);
const TIME_UNITS = new Set(['year', 'month', 'week', 'day', 'hour', 'minute']);

// The thing being counted: the last word of the phrase that follows the number, as in "six ladder harnesses".
function countedThing(requirement: string, count: number): string | null {
  const words = requirement.toLowerCase().replace(/(\d),(?=\d{3})/g, '$1').match(/[a-z]+|\d+|[.,;:()]/g) ?? [];
  const at = words.findIndex((w) => Number(w) === count || numberWords(w)[0] === String(count) || (count === 1 && w === 'one'));
  if (at < 0) return null;
  let next = at + 1;
  while (LEAD_IN.has(words[next])) next++;
  let head: string | null = null;
  while (next < words.length && /^[a-z]+$/.test(words[next]) && !PHRASE_END.has(words[next])) {
    // In "cleaners fitted with filters" the thing is the cleaners, not "fitted".
    if (head && /(?:ed|ing)$/.test(words[next]) && /^(?:in|with|to|for|on|by)$/.test(words[next + 1] ?? '')) break;
    head = words[next++];
  }
  const stem = head && (head.length > 3 ? head.replace(/(?:(?<=ss|ch|sh|x)es|s)$/, '') : head);
  return stem && !TIME_UNITS.has(stem) ? stem : null;
}

function statedAsMinimum(requirement: string, count: number): boolean {
  const text = normalizeText(requirement).toLowerCase().replace(/(\d),(?=\d{3})/g, '$1');
  const lead = /(?:at least|minimum of|no fewer than|not fewer than|no less than|not less than)\s+([a-z]+|\d+)/g;
  const trail = /\b([a-z]+|\d+)\s+or more\b/g;
  return [...text.matchAll(lead), ...text.matchAll(trail)].some((m) => Number(m[1]) === count || numberWords(m[1])[0] === String(count));
}

// A file may state a quantity as a number. It is read only when the fact holds one number, tied directly to the thing.
function checkNumber(quote: string, count: number, requirement: string): CheckResult {
  const unreadable = ask('The quoted text does not state one clear number of the thing required.');
  const thing = countedThing(requirement, count);
  let text = quote;
  for (const found of [...findDates(quote).dates].reverse()) text = `${text.slice(0, found.start)} . ${text.slice(found.end)}`;
  text = normalizeText(text).replace(/(\d),(?=\d{3})/g, '$1');
  if (!thing || NOT_A_TOTAL.test(text) || UNCOUNTABLE.test(text) || parseMoney(text).kind !== 'none') return unreadable;
  const numbers = [...(text.match(/\d+(?:\.\d+)?/g) ?? []), ...numberWords(text)].map(Number);
  if (numbers.length !== 1 || !Number.isInteger(numbers[0])) return unreadable;

  const tokens = text.toLowerCase().match(/[a-z]+|\d+|[^a-z\d\s]/g) ?? [];
  const at = tokens.findIndex((t) => /^\d+$/.test(t) || numberWords(t).length > 0);
  const isThing = (t: string | undefined) => t === thing || t === `${thing}s` || t === `${thing}es`;
  // The word after the thing must not be a further noun, as in "40 cleaner uniforms".
  const stops = (t: string | undefined) => t === undefined || /^[.,;()|]$/.test(t) || PHRASE_END.has(t) || t === 'now' || t === 'today' || t === 'as';
  const endsPhrase = (i: number) => stops(tokens[i]) || (/(?:ed|ing)$/.test(tokens[i]) && stops(tokens[i + 1]));
  const plain = (t: string) =>
    /^[a-z]+$/.test(t) && !/^(?:of|in|on|for|with|to|from|by|at|per|and|or|since|during)$/.test(t) && !PHRASE_END.has(t) && !/(?:s|ing)$/.test(t);
  const looksLikeYear = numbers[0] >= 1900 && numbers[0] <= 2099 && /^(?:in|since|during|from|of|year|january|february|march|april|may|june|july|august|september|october|november|december)$/.test(tokens[at - 1] ?? '');

  // "9 ladder harnesses": up to three plain words may stand between the number and the thing.
  let before = false;
  for (let i = at + 1; i <= at + 4 && i < tokens.length && !before; i++) {
    if (isThing(tokens[i])) before = endsPhrase(i + 1);
    if (!plain(tokens[i])) break;
  }
  // "Ladder harnesses owned: 9": the thing, at most one describing word, a separator, then the number.
  const separator = /^[:|=\u2013-]$/;
  const after =
    separator.test(tokens[at - 1] ?? '') &&
    (isThing(tokens[at - 2]) || (isThing(tokens[at - 3]) && /^(?:owned|held|employed|operated|registered|total)$/.test(tokens[at - 2])));
  if (looksLikeYear || !(before || after) || (numbers[0] >= 1900 && numbers[0] <= 2099)) return unreadable;
  const reason = `${numbers[0]} stated, at least ${count} needed.`;
  return numbers[0] >= count ? proven(reason) : missing(reason);
}

function checkCount(
  evidence: StatusInput['evidence'],
  count: number,
  years: number | null,
  bound: { date: string; strict: boolean } | null,
  deadline: string,
): CheckResult {
  const distinct = [...new Set(evidence.map((e) => normalizeText(e.quote)))];
  // A Word paragraph holds one item. A PDF page can list several, so there the quotes tell them apart.
  const places = new Set(evidence.map((e) => (e.source && / para\d+$/.test(e.source) ? e.source : normalizeText(e.quote))));
  const results = distinct.map((q) => {
    const byDate = bound ? checkSince(q, bound, deadline) : null;
    const byAge = years === null ? null : checkAge(q, years, deadline);
    return [byDate, byAge].find((r) => r?.status === 'missing') ?? [byDate, byAge].find((r) => r?.status === 'ask') ?? proven('');
  });
  const good = results.filter((r) => r.status === 'proven').length;
  const unclear = results.filter((r) => r.status === 'ask').length;
  const limit = bound ? ` dated ${bound.strict ? 'after' : 'on or after'} ${bound.date}` : '';
  // With a single dated item, the comparison itself is the most useful thing to show.
  if (distinct.length === 1 && count === 1 && bound && years === null) return checkSince(distinct[0], bound, deadline);
  const reason = `${good} of ${count} needed${limit}.`;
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
    case 'min_number':
      return statedAsMinimum(requirementQuote, check.count) && countedThing(requirementQuote, check.count) !== null;
    case 'not_older_than':
      return statesYears(requirementQuote, check.years);
    case 'min_count': {
      // "a" or "an" counts as one only when the requirement states no larger number.
      let rest = requirementQuote;
      for (const found of [...findDates(requirementQuote).dates].reverse()) rest = `${rest.slice(0, found.start)} ${rest.slice(found.end)}`;
      // A number of years or months is a period, not a number of items.
      rest = rest.replace(/\S+\s+(?:calendar\s+)?(?:years?|months?)\b/gi, ' ');
      const single = check.count === 1 && /\b(?:a|an)\b/i.test(requirementQuote) && !statedNumbers(rest).some((n) => n >= 2);
      if (!(states(requirementQuote, check.count) || single)) return false;
      if (check.years !== null && !statesYears(requirementQuote, check.years)) return false;
      // A date or period that the requirement sets may not be left out, or any item would count.
      if (check.years === null && /\b(?:last|past|previous)\b[^.]*\b(?:years?|months?)\b/i.test(requirementQuote)) return false;
      const bound = lowerBound(requirementQuote);
      if (!check.since) return bound === null;
      const given = parseDate(check.since);
      return quoted(check.since) && bound !== null && given.kind === 'ok' && given.value === bound.date;
    }
    default:
      return true;
  }
}

export function decideStatus({ check, evidence, deadline, conflict, stageFailed, requirement }: StatusInput): CheckResult {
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
    case 'min_number':
      if (quotes.length > 1) return ask('More than one statement is offered as proof.');
      return checkNumber(quotes[0], check.count, requirement ?? '');
    case 'min_count': {
      if (!check.since) return checkCount(evidence, check.count, check.years, null, deadline);
      const named = parseDate(check.since);
      const bound = lowerBound(requirement ?? check.since) ?? (named.kind === 'ok' ? { date: named.value, strict: false } : null);
      return bound ? checkCount(evidence, check.count, check.years, bound, deadline) : ask('The date to count from cannot be read.');
    }
  }
}

import { normalizeText } from './quotes.ts';

export type Parsed<T> = { kind: 'ok'; value: T } | { kind: 'none' } | { kind: 'ambiguous' };
export type Money = { minor: number; currency: string };

const MONTHS = ['jan', 'feb', 'mar', 'apr', 'may', 'jun', 'jul', 'aug', 'sep', 'oct', 'nov', 'dec'];
const MONTH =
  '(jan(?:uary)?|feb(?:ruary)?|mar(?:ch)?|apr(?:il)?|may|june?|july?|aug(?:ust)?|sept?(?:ember)?|oct(?:ober)?|nov(?:ember)?|dec(?:ember)?)';

function isoDate(year: number, month: number, day: number): string | null {
  const date = new Date(Date.UTC(year, month - 1, day));
  const valid = date.getUTCFullYear() === year && date.getUTCMonth() === month - 1 && date.getUTCDate() === day;
  return valid ? date.toISOString().slice(0, 10) : null;
}

function monthNumber(name: string): number {
  return MONTHS.indexOf(name.slice(0, 3).toLowerCase()) + 1;
}

export type FoundDate = { iso: string; start: number; end: number };

export function findDates(text: string): { dates: FoundDate[]; ambiguous: boolean } {
  const dates: FoundDate[] = [];
  let ambiguous = false;
  const add = (m: RegExpMatchArray, year: string, month: number, day: string) => {
    const iso = isoDate(Number(year), month, Number(day));
    if (iso) dates.push({ iso, start: m.index!, end: m.index! + m[0].length });
  };
  for (const m of text.matchAll(/\b(\d{4})-(\d{2})-(\d{2})\b/g)) add(m, m[1], Number(m[2]), m[3]);
  const dayFirst = new RegExp(`\\b(\\d{1,2})(?:st|nd|rd|th)?(?: of)?[\\s-]+${MONTH}\\.?,?[\\s-]+(\\d{4})\\b`, 'gi');
  for (const m of text.matchAll(dayFirst)) add(m, m[3], monthNumber(m[2]), m[1]);
  const monthFirst = new RegExp(`\\b${MONTH}\\.?\\s+(\\d{1,2})(?:st|nd|rd|th)?,?\\s+(\\d{4})\\b`, 'gi');
  for (const m of text.matchAll(monthFirst)) add(m, m[3], monthNumber(m[1]), m[2]);
  for (const m of text.matchAll(/\b(\d{1,2})[/.](\d{1,2})[/.](\d{4})\b/g)) {
    const a = Number(m[1]);
    const b = Number(m[2]);
    if (a <= 12 && b <= 12 && a !== b) ambiguous = true;
    else if (b <= 12) add(m, m[3], b, m[1]);
    else add(m, m[3], a, m[2]);
  }
  return { dates: dates.sort((x, y) => x.start - y.start), ambiguous };
}

export function parseDate(text: string): Parsed<string> {
  const { dates, ambiguous } = findDates(text);
  const distinct = [...new Set(dates.map((d) => d.iso))];
  if (ambiguous || distinct.length > 1) return { kind: 'ambiguous' };
  return distinct.length === 1 ? { kind: 'ok', value: distinct[0] } : { kind: 'none' };
}

const WEEKDAY = '(?:mon|tues|wednes|thurs|fri|satur|sun)day,?';
const LEAD = `(?:\\s*(?:and including|midnight(?: on)?|${WEEKDAY}|the|date|:|\\|))*\\s*$`;
const EXPIRY_LEAD = new RegExp(`(?:\\b(?:until|till|expires?(?: on)?|expiry|expiration|ends?(?: on)?|valid (?:through(?: to)?|to)|up to)\\b)${LEAD}`, 'i');
const RANGE_LEAD = new RegExp(`\\bto${LEAD}`, 'i');
const START_LEAD = /\b(?:from|starts?(?: on)?|starting(?: on)?|commences?(?: on)?|commencing(?: on)?|effective(?: from)?|begins?(?: on)?|incepts?(?: on)?|inception|as of|as from|with effect from|commencement|takes? effect(?: on| from)?)(?:\s*(?:the|date|:))*\s*$/i;
const NOT_IN_FORCE = /\b(?:not (?:yet )?valid|invalid|suspend\w*|void|not (?:yet )?(?:in force|effective)|revoked|withdrawn|cancell?\w*|lapsed)\b/i;
// "Period of insurance: A to B" and "Valid: A - B" name a range without "from".
const PERIOD_LEAD = /\b(?:period(?: of \w+)?\s*:?|valid\s*:)\s*$/i;
const DASH_LEAD = /(?:\bto|\s[-\u2013])\s*$/i;
const DURATION = /\b(?:valid|lasts?|runs?)\s+for\s+(?:a (?:period|term) of\s+)?\S+\s+(?:days?|weeks?|months?|years?)\b|\bfor (?:a )?(?:period|term) of\b/i;
const LEFTOVER = new RegExp(
  `\\b\\d{1,2}[/.-]\\d{1,2}[/.-]\\d{2}\\b|\\b\\d{1,2}(?:st|nd|rd|th)?(?: of)?\\s+${MONTH}\\b|\\b${MONTH}\\.?\\s+\\d{1,4}\\b`,
  'i',
);

// An expiry date counts only when the wording ties it to the end of validity.
export function parseExpiry(text: string): { expiry: string; startsOn: string | null } | null {
  const { dates, ambiguous } = findDates(text);
  if (ambiguous || DURATION.test(text) || NOT_IN_FORCE.test(text)) return null;
  let rest = text;
  for (const d of [...dates].reverse()) rest = `${rest.slice(0, d.start)} | ${rest.slice(d.end)}`;
  // Lower-case "may" is the verb, as in "Class 2 may apply".
  if (LEFTOVER.test(rest.replace(/\bmay\b/g, '|'))) return null;
  const expiries = new Set<string>();
  const starts = new Set<string>();
  let previousStart = false;
  for (const d of dates) {
    const before = text.slice(Math.max(0, d.start - 40), d.start);
    const isStart = START_LEAD.test(before) || (PERIOD_LEAD.test(before) && dates.length === 2 && d === dates[0]);
    if (isStart) starts.add(d.iso);
    else if (EXPIRY_LEAD.test(before) || (previousStart && (RANGE_LEAD.test(before) || DASH_LEAD.test(before)))) expiries.add(d.iso);
    previousStart = isStart;
  }
  if (expiries.size !== 1 || starts.size > 1) return null;
  return { expiry: [...expiries][0], startsOn: [...starts][0] ?? null };
}

export function offsetOf(isoWithOffset: string): string {
  return /(Z|[+-]\d{2}:\d{2})$/.exec(isoWithOffset)?.[1] ?? 'Z';
}

export function instantOf(date: string, offset: string): number {
  return Date.parse(`${date}T23:59:59.999${offset}`);
}

export function daysBetween(from: string, to: string): number {
  return Math.round((Date.parse(`${to}T00:00:00Z`) - Date.parse(`${from}T00:00:00Z`)) / 86_400_000);
}

export function yearsBefore(date: string, years: number): string {
  const [year, month, day] = date.split('-').map(Number);
  return isoDate(year - years, month, day) ?? `${year - years}-02-28`;
}

const CURRENCY = '(\\b[A-Z]{3}|\\$|€|£)';
const NUMBER = '(\\d{1,3}(?:[\\u00A0 ]\\d{3})+(?:\\.\\d+)?|\\d(?:[\\d.,]*\\d)?)';
// Looks at whatever word follows a number, without consuming it, so that an unknown scale is never dropped silently.
const SUFFIX = '(?=(?:(\\s?(?:[-\\u2013\\u2014]\\s?)?)([A-Za-z]+)\\b)?)';
// A scale inside or after a bracket, as in "5 (five) million" or "5 (five million)".
const BRACKETED_SCALE = /\b\d{1,3}\s?\((?:[^)]{0,40}\)\s?(?:hundred|thousand|million|billion|mn|bn|m|k)\b|[^)\d]{0,30}\b(?:hundred|thousand|million|billion)\b[^)]{0,10}\))/i;
const SCALES: Record<string, number> = { k: 3, thousand: 3, m: 6, mn: 6, million: 6, bn: 9, billion: 9 };
const UNKNOWN_SCALES = new Set(['mm', 'mio', 'mios', 'mil', 'mill', 'b', 'hundred', 'lakh', 'lakhs', 'lac', 'crore', 'crores', 'grand', 'trillion', 'tn', 'millions', 'billions', 'thousands']);

function scaleOf(gap: string | undefined, word: string | undefined): number | null {
  if (!word) return 0;
  const lower = word.toLowerCase();
  if (lower in SCALES) return SCALES[lower];
  return UNKNOWN_SCALES.has(lower) || gap === '' ? null : 0;
}

function toMinor(raw: string, zeros: number): number | null {
  const text = raw.replace(/[\u00A0 ]/g, '');
  if (!/^(\d+|\d{1,3}(,\d{3})+)(\.\d+)?$/.test(text)) return null;
  if (/^\d{1,3}\.\d{3}$/.test(text) && zeros === 0) return null;
  const [whole, fraction = ''] = text.replace(/,/g, '').split('.');
  const places = zeros + 2;
  if (fraction.length > places) return null;
  const minor = Number(whole + fraction.padEnd(places, '0'));
  return Number.isSafeInteger(minor) ? minor : null;
}

const CODES: Record<string, string> = { '€': 'EUR', '£': 'GBP' };

export function parseMoney(raw: string): Parsed<Money> {
  const text = normalizeText(raw).replace(/(\d(?:\s?(?:million|thousand|billion|mn|bn|m|k)\b)?)\s?(?:euros?\b|€(?!\s?\d))/gi, '$1 EUR');
  if (BRACKETED_SCALE.test(text)) return { kind: 'ambiguous' };
  const found = new Map<string, Money>();
  let unreadable = false;
  const add = (currency: string, raw: string, zeros: number | null) => {
    const minor = zeros === null ? null : toMinor(raw, zeros);
    if (minor === null) unreadable = true;
    else {
      const code = CODES[currency] ?? currency;
      found.set(`${code} ${minor}`, { minor, currency: code });
    }
  };
  const before = new RegExp(`${CURRENCY}\\s?${NUMBER}${SUFFIX}`, 'g');
  for (const m of text.matchAll(before)) add(m[1], m[2], scaleOf(m[3], m[4]));
  const rest = text.replace(before, ' ');
  const after = new RegExp(`${NUMBER}(?:(\\s?)([A-Za-z]+))?\\s([A-Z]{3})\\b`, 'g');
  for (const m of rest.matchAll(after)) {
    const zeros = scaleOf(m[2], m[3]);
    if (!m[3] || zeros === null || zeros > 0) add(m[4], m[1], zeros);
  }
  if (unreadable || found.size > 1) return { kind: 'ambiguous' };
  const [only] = found.values();
  return only ? { kind: 'ok', value: only } : { kind: 'none' };
}

export function formatMoney({ minor, currency }: Money): string {
  const amount = (minor / 100).toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
  return `${currency} ${amount}`;
}

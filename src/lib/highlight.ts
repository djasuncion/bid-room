import { normalizeText } from '../core/quotes.ts';

export type LineItem = { text: string; endsLine: boolean };
export type Span = { item: number; from: number; to: number };

type Char = { value: string; item: number; offset: number };

// Normalizes like the quote rule, remembering which text item and position every character came from.
function mapped(items: LineItem[]): Char[] {
  const raw: Char[] = items.flatMap(({ text, endsLine }, item) => [
    ...Array.from({ length: text.length }, (_, offset) => [...text[offset].normalize('NFKC')].map((value) => ({ value, item, offset }))).flat(),
    ...(endsLine ? [{ value: '\n', item: -1, offset: 0 }] : []),
  ]);
  const joined = raw.map((c) => c.value).join('');
  const removed = new Set<number>();
  for (const m of joined.matchAll(/(?<=\p{L})[-‐­]\s*\n\s*(?=\p{L})/gu))
    for (let i = m.index; i < m.index + m[0].length; i++) removed.add(i);
  const out: Char[] = [];
  raw.forEach((c, i) => {
    if (removed.has(i)) return;
    if (!/\s/u.test(c.value)) out.push(c);
    else if (out.length > 0 && out[out.length - 1].value !== ' ') out.push({ ...c, value: ' ' });
  });
  return out;
}

export function highlightSpans(items: LineItem[], quote: string): Span[] {
  const chars = mapped(items);
  const wanted = normalizeText(quote);
  const start = chars.map((c) => c.value).join('').indexOf(wanted);
  if (start < 0 || wanted === '') return [];
  const spans = new Map<number, Span>();
  for (const c of chars.slice(start, start + wanted.length)) {
    if (c.item < 0 || c.value === ' ') continue;
    const span = spans.get(c.item);
    if (!span) spans.set(c.item, { item: c.item, from: c.offset, to: c.offset + 1 });
    else span.to = Math.max(span.to, c.offset + 1);
  }
  return [...spans.values()];
}

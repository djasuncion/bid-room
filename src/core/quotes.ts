export const MAX_QUOTE_LENGTH = 600;

export function normalizeText(text: string): string {
  return text
    .normalize('NFKC')
    .replace(/(\p{L})[-\u2010\u00AD]\s*\n\s*(\p{L})/gu, '$1$2')
    .replace(/\s+/gu, ' ')
    .trim();
}

export function quoteIsOn(quote: string, sourceText: string): boolean {
  const wanted = normalizeText(quote);
  if (wanted.length === 0 || wanted.length > MAX_QUOTE_LENGTH) return false;
  return normalizeText(sourceText).includes(wanted);
}

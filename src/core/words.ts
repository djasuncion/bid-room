const ONES = ['two', 'three', 'four', 'five', 'six', 'seven', 'eight', 'nine', 'ten', 'eleven', 'twelve', 'thirteen', 'fourteen', 'fifteen', 'sixteen', 'seventeen', 'eighteen', 'nineteen'];
const TENS = ['twenty', 'thirty', 'forty', 'fifty', 'sixty', 'seventy', 'eighty', 'ninety'];
// "one" is left out because it is usually not a count, as in "any one event".
const NUMBERS = new Map<string, string>([
  ...ONES.map((word, i): [string, string] => [word, String(i + 2)]),
  ...TENS.map((word, i): [string, string] => [word, String((i + 2) * 10)]),
  ['hundred', '100'],
  ['thousand', '1000'],
  ['million', '1000000'],
  ['dozen', '12'],
]);
const MONTHS = /\b(january|february|march|april|june|july|august|september|october|november|december|jan|feb|mar|apr|jun|jul|aug|sept|sep|oct|nov|dec)\b/gi;
// "may" is also a verb, so it counts only with a capital next to a number, or after a word that introduces a date.
const MAY = /\bMay(?=\s+\d)|(?<=\d\s|\b(?:until|till|in|from|of|to|by)\s)May\b/g;

export function numberWords(text: string): string[] {
  return (text.toLowerCase().match(/[a-z]+/g) ?? []).flatMap((word) => NUMBERS.get(word) ?? []);
}

export function monthWords(text: string): string[] {
  return [...(text.match(MONTHS) ?? []), ...(text.match(MAY) ?? [])].map((month) => month.slice(0, 3).toLowerCase());
}

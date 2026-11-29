import type { Fact } from '@/core/schemas';

export const placeName = (locator: string) => (locator.startsWith('para') ? `paragraph ${locator.slice(4)}` : `page ${locator.slice(1)}`);

export function SourceNote({ fact }: { fact: Fact }) {
  const page = fact.locator.startsWith('p') && !fact.locator.startsWith('para') ? `#page=${fact.locator.slice(1)}` : '';
  return (
    <blockquote className="border-l-2 border-primary pl-3">
      <p className="font-serif">“{fact.quote}”</p>
      <footer className="figures mt-1 text-sm text-muted-foreground">
        <a className="underline" href={`/demo/company/${fact.file}${page}`} target="_blank" rel="noreferrer">
          {fact.file}
        </a>
        , {placeName(fact.locator)}
      </footer>
    </blockquote>
  );
}

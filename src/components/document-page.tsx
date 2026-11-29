'use client';

import { useEffect, useRef, useState } from 'react';
import type { PDFDocumentProxy } from 'pdfjs-dist';
import { highlightSpans } from '@/lib/highlight';

let tender: Promise<PDFDocumentProxy> | null = null;

function loadTender(): Promise<PDFDocumentProxy> {
  tender ??= import('pdfjs-dist').then((pdfjs) => {
    pdfjs.GlobalWorkerOptions.workerSrc = '/demo/pdf.worker.min.mjs';
    return pdfjs.getDocument({ url: '/demo/tender.pdf' }).promise;
  });
  tender.catch(() => (tender = null));
  return tender;
}

type Box = { left: number; top: number; width: number; height: number; text: string };

// How far along a line of text a position is. Letters differ in width, so characters are measured, not counted.
function alongText(text: string, position: number, fontFamily: string): number {
  const context = document.createElement('canvas').getContext('2d');
  if (!context) return position / text.length;
  context.font = `100px ${fontFamily}`;
  return context.measureText(text.slice(0, position)).width / context.measureText(text).width;
}

export function DocumentPage({ page, quote }: { page: number; quote: string }) {
  const canvas = useRef<HTMLCanvasElement>(null);
  const [view, setView] = useState<{ page: number; quote: string; boxes: Box[] } | null>(null);
  const [failedPage, setFailedPage] = useState<number | null>(null);

  useEffect(() => {
    let cancelled = false;
    let cancelRender = () => {};
    void (async () => {
      const pdfPage = await (await loadTender()).getPage(page);
      const content = await pdfPage.getTextContent();
      if (cancelled || !canvas.current) return;
      const viewport = pdfPage.getViewport({ scale: 2 });
      canvas.current.width = viewport.width;
      canvas.current.height = viewport.height;
      const task = pdfPage.render({ canvas: canvas.current, viewport });
      cancelRender = () => task.cancel();
      await task.promise;
      const items = content.items.flatMap((item) => ('str' in item ? [item] : []));
      const spans = highlightSpans(items.map((i) => ({ text: i.str, endsLine: i.hasEOL })), quote);
      const boxes = spans.map(({ item, from, to }) => {
        const { str, transform, width, height, fontName } = items[item];
        const family = content.styles[fontName]?.fontFamily ?? 'serif';
        const start = alongText(str, from, family);
        const end = alongText(str, to, family);
        const [x, y] = viewport.convertToViewportPoint(transform[4] + width * start, transform[5]);
        const share = (value: number, whole: number) => (100 * value) / whole;
        return {
          left: share(x, viewport.width),
          top: share(y - height * viewport.scale, viewport.height),
          width: share(width * (end - start) * viewport.scale, viewport.width),
          height: share(height * viewport.scale * 1.3, viewport.height),
          text: str.slice(from, to),
        };
      });
      if (!cancelled) setView({ page, quote, boxes });
    })().catch((error: unknown) => {
      if (!cancelled && !(error instanceof Error && error.name === 'RenderingCancelledException')) setFailedPage(page);
    });
    return () => {
      cancelled = true;
      cancelRender();
    };
  }, [page, quote]);

  const current = view?.page === page && view.quote === quote ? view : null;

  useEffect(() => {
    // Only where the page has its own column. On a phone the calculation comes first and must stay in view.
    if (!window.matchMedia('(min-width: 1024px)').matches) return;
    canvas.current?.parentElement?.querySelector('[data-highlight]')?.scrollIntoView({ block: 'center', inline: 'nearest' });
  }, [current]);

  if (failedPage === page) return <p className="p-4">The tender page could not be shown. The tender quote is listed with the checks.</p>;
  return (
    <figure className="mx-auto w-full max-w-3xl">
      <figcaption className="figures mb-2 flex justify-between text-sm text-muted-foreground">
        <span>Tender, page {page}</span>
        <a className="underline" href={`/demo/tender.pdf#page=${page}`} target="_blank" rel="noreferrer">
          Open the PDF
        </a>
      </figcaption>
      <div className="relative bg-card shadow-md" data-ready={current ? 'true' : 'false'}>
        <canvas ref={canvas} className="block h-auto w-full" role="img" aria-label={`Tender page ${page}. Highlighted: ${quote}`} />
        {current?.boxes.map((box, i) => (
          <span
            key={i}
            data-highlight
            data-text={box.text}
            aria-hidden
            className="pointer-events-none absolute bg-highlight mix-blend-multiply"
            style={{ left: `${box.left}%`, top: `${box.top}%`, width: `${box.width}%`, height: `${box.height}%` }}
          />
        ))}
      </div>
    </figure>
  );
}

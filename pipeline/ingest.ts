import { readdir, readFile } from 'node:fs/promises';
import { join } from 'node:path';
import mammoth from 'mammoth';
import { getDocument, VerbosityLevel } from 'pdfjs-dist/legacy/build/pdf.mjs';

export type TextItem = { text: string; x: number; y: number; width: number; height: number; endsLine: boolean };
export type Section = { locator: string; text: string; items: TextItem[] };
export type SourceFile = { file: string; sections: Section[] };
export type SourceSet = { tender: SourceFile; company: SourceFile[] };

export async function readPdf(path: string): Promise<Section[]> {
  const data = new Uint8Array(await readFile(path));
  const task = getDocument({ data, useSystemFonts: true, verbosity: VerbosityLevel.ERRORS });
  const pdf = await task.promise;
  const sections: Section[] = [];
  for (let number = 1; number <= pdf.numPages; number++) {
    const page = await pdf.getPage(number);
    const content = await page.getTextContent();
    const items = content.items.flatMap((item) =>
      'str' in item
        ? [{ text: item.str, x: item.transform[4], y: item.transform[5], width: item.width, height: item.height, endsLine: item.hasEOL }]
        : [],
    );
    const text = items.map((item) => item.text + (item.endsLine ? '\n' : '')).join('');
    sections.push({ locator: `p${number}`, text, items });
  }
  await task.destroy();
  return sections;
}

export async function readWord(path: string): Promise<Section[]> {
  const { value } = await mammoth.extractRawText({ path });
  return value
    .split('\n')
    .filter((paragraph) => paragraph.trim() !== '')
    .map((text, index) => ({ locator: `para${index + 1}`, text, items: [] }));
}

export async function readSet(directory: string): Promise<SourceSet> {
  const names = (await readdir(join(directory, 'company'))).filter((name) => /\.(pdf|docx)$/i.test(name)).sort();
  const company: SourceFile[] = [];
  for (const file of names) {
    const path = join(directory, 'company', file);
    company.push({ file, sections: /\.pdf$/i.test(file) ? await readPdf(path) : await readWord(path) });
  }
  return { tender: { file: 'tender.pdf', sections: await readPdf(join(directory, 'tender.pdf')) }, company };
}

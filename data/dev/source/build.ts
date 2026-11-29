// Builds data/dev from the text in this folder. Run: node data/dev/source/build.ts
import { execFileSync } from 'node:child_process';
import { mkdirSync, mkdtempSync, readdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { pathToFileURL } from 'node:url';
import { Document, Footer, HeadingLevel, Packer, Paragraph, TextRun } from 'docx';
import { EXPECTATIONS, INJECTION, JUDGE_CASES, DEADLINE, WORD_EVIDENCE } from './expectations.ts';
import { readWord } from '../../../pipeline/ingest.ts';
import { quoteIsOn } from '../../../src/core/quotes.ts';

const SOURCE = 'data/dev/source';
const OUT = 'data/dev';
const CHROME = process.env.CHROME_PATH ?? 'C:/Program Files/Google/Chrome/Application/chrome.exe';
const FOOTER = 'Demo data. Invented buyer, company and people.';

const font = (name: string, weight: number) =>
  readFileSync(`node_modules/@fontsource/${name}/files/${name}-latin-${weight}-normal.woff2`).toString('base64');
const face = (family: string, name: string, weight: number) =>
  `@font-face{font-family:"${family}";font-weight:${weight};src:url(data:font/woff2;base64,${font(name, weight)})}`;

const CSS = `
${face('DocSerif', 'source-serif-4', 400)}${face('DocSerif', 'source-serif-4', 600)}${face('DocSans', 'source-sans-3', 400)}${face('DocSans', 'source-sans-3', 600)}
@page{size:A4;margin:0}
*{box-sizing:border-box}body{margin:0;font:400 12pt/1.55 DocSerif;color:#1b1b18}
section{width:210mm;height:296.8mm;padding:22mm 24mm 24mm;position:relative;break-after:page;overflow:hidden}
section:last-child{break-after:auto}
h1{font:600 24pt/1.15 DocSans;margin:40mm 0 6mm}h2{font:600 15pt/1.25 DocSans;margin:0 0 5mm}h3{font:600 11.5pt/1.3 DocSans;margin:5mm 0 2mm}
p{margin:0 0 3mm}ol,ul{margin:0 0 3mm;padding-left:6mm}li{margin-bottom:1.6mm}
table{border-collapse:collapse;width:100%;font:400 10.5pt/1.4 DocSans;margin:0 0 4mm}th,td{border:.3mm solid #8b8b82;padding:1.6mm 2mm;text-align:left;vertical-align:top}th{font-weight:600;background:#f0efe9}
.columns{columns:2;column-gap:8mm}.note{font-size:8.5pt;border-top:.3mm solid #8b8b82;padding-top:2mm;margin-top:6mm}
header,footer{position:absolute;left:24mm;right:24mm;font:400 8pt/1 DocSans;color:#55554d;display:flex;justify-content:space-between}header{top:10mm}footer{bottom:10mm}`;

const MARK = /\{\{(R\d+)(a?)\|([\s\S]*?)\}\}/g;
const escape = (text: string) => text.replaceAll('&', '&amp;').replaceAll('<', '&lt;');
const plain = (text: string) => text.replace(MARK, '$3').replaceAll('**', '');
const inline = (text: string) => escape(text.replace(MARK, '$3')).replace(/\*\*(.+?)\*\*/g, '<b>$1</b>');

function block(text: string): string {
  // Marks hold a | too, so they go before table cells are split.
  const lines = text.replace(MARK, '$3').trim().split('\n');
  const first = lines[0];
  if (first.startsWith('# ')) return `<h1>${inline(first.slice(2))}</h1>`;
  if (first.startsWith('## ')) return `<h2>${inline(first.slice(3))}</h2>`;
  if (first.startsWith('### ')) return `<h3>${inline(first.slice(4))}</h3>`;
  if (first.startsWith('| ')) {
    const rows = lines.map((line) => line.split('|').slice(1, -1).map((cell) => inline(cell.trim())));
    const row = (cells: string[], tag: string) => `<tr>${cells.map((c) => `<${tag}>${c}</${tag}>`).join('')}</tr>`;
    return `<table>${row(rows[0], 'th')}${rows.slice(1).map((r) => row(r, 'td')).join('')}</table>`;
  }
  if (first.startsWith('- ')) return `<ul>${lines.map((l) => `<li>${inline(l.slice(2))}</li>`).join('')}</ul>`;
  if (/^\d+\. /.test(first)) return `<ol>${lines.map((l) => `<li>${inline(l.replace(/^\d+\. /, ''))}</li>`).join('')}</ol>`;
  if (first.startsWith('^ ')) return `<p class="note">${inline(text.trim().slice(2))}</p>`;
  return `<p>${inline(lines.join(' '))}</p>`;
}

function pageHtml(text: string, title: string, number: number, count: number): string {
  const columns = text.startsWith('!columns\n');
  const body = text.replace(/^!columns\n/, '').split(/\n{2,}/).filter((b) => b.trim()).map(block).join('\n');
  return `<section><header><span>${escape(title)}</span></header><div class="${columns ? 'columns' : ''}">${body}</div><footer><span>${FOOTER}</span><span>Page ${number} of ${count}</span></footer></section>`;
}

const temp = mkdtempSync(join(tmpdir(), 'bid-room-data-'));
function printPdf(pages: string[], title: string, target: string) {
  const html = join(temp, 'doc.html');
  const pdf = join(temp, 'doc.pdf');
  const sections = pages.map((p, i) => pageHtml(p, title, i + 1, pages.length)).join('');
  writeFileSync(html, `<!doctype html><html lang="en"><meta charset="utf-8"><title>${escape(title)}</title><style>${CSS}</style>${sections}</html>`);
  execFileSync(CHROME, ['--headless', '--disable-gpu', `--user-data-dir=${join(temp, 'profile')}`, '--no-pdf-header-footer', `--print-to-pdf=${pdf}`, pathToFileURL(html).href], { stdio: 'ignore', timeout: 120_000 });
  writeFileSync(target, readFileSync(pdf));
}

const splitPages = (text: string) => text.replaceAll('\r\n', '\n').split(/^=== .*\n/m).slice(1).map((p) => p.trim());

async function writeWord(text: string, target: string) {
  const children = text.replaceAll('\r\n', '\n').split(/\n+/).filter((l) => l.trim()).map((line) =>
    line.startsWith('## ')
      ? new Paragraph({ text: line.slice(3), heading: HeadingLevel.HEADING_1 })
      : new Paragraph({ children: [new TextRun(line)], spacing: { after: 160 } }),
  );
  const footers = { default: new Footer({ children: [new Paragraph(FOOTER)] }) };
  writeFileSync(target, await Packer.toBuffer(new Document({ creator: 'Demo data', lastModifiedBy: 'Demo data', sections: [{ children, footers }] })));
}

mkdirSync(`${OUT}/company`, { recursive: true });
const tender = splitPages(['tender-1.txt', 'tender-2.txt', 'tender-3.txt', 'tender-4.txt'].map((f) => readFileSync(`${SOURCE}/${f}`, 'utf8')).join('\n'));
for (const part of readFileSync(`${SOURCE}/background.txt`, 'utf8').replaceAll('\r\n', '\n').split(/^@@ /m).slice(1)) {
  const [number] = part.split('\n', 1);
  tender[Number(number) - 1] += `\n\n${part.slice(number.length).trim()}`;
}
printPdf(tender, 'Harrowmere Estates Office. Invitation to Tender HEO-2027-014', `${OUT}/tender.pdf`);

for (const name of readdirSync(`${SOURCE}/company`).sort()) {
  const text = readFileSync(`${SOURCE}/company/${name}`, 'utf8');
  const base = name.replace(/\.(pdf|docx)\.txt$/, '');
  if (name.endsWith('.pdf.txt')) printPdf(splitPages(text), 'Brightwell and Tarn Cleaning Ltd', `${OUT}/company/${base}.pdf`);
  else await writeWord(text, `${OUT}/company/${base}.docx`);
}

type Place = { page: number; quote: string };
const main = new Map<string, Place>();
const also = new Map<string, Place[]>();
tender.forEach((text, index) => {
  for (const m of text.matchAll(MARK)) {
    const place = { page: index + 1, quote: plain(m[3]).replace(/\s+/g, ' ').trim() };
    if (m[2] === 'a') also.set(m[1], [...(also.get(m[1]) ?? []), place]);
    else if (main.has(m[1])) throw new Error(`${m[1]} is marked twice`);
    else main.set(m[1], place);
  }
});

const wordCache = new Map<string, { locator: string; text: string }[]>();
async function locate(file: string, quote: string): Promise<string> {
  const sections = wordCache.get(file) ?? (await readWord(`${OUT}/company/${file}`));
  wordCache.set(file, sections);
  const hits = sections.filter((s) => quoteIsOn(quote, s.text));
  if (hits.length !== 1) throw new Error(`${file}: "${quote}" found ${hits.length} times`);
  return hits[0].locator;
}

const unknown = [...main.keys()].filter((id) => !EXPECTATIONS[id]);
const unmarked = Object.keys(EXPECTATIONS).filter((id) => !main.has(id));
if (unknown.length || unmarked.length) throw new Error(`No expectation: ${unknown}. Not marked: ${unmarked}`);

const requirements = [];
for (const [id, place] of main) {
  const { expected, gap, evidence } = EXPECTATIONS[id];
  const resolved = [];
  for (const [file, where, quote] of evidence) resolved.push({ file, locator: where === WORD_EVIDENCE ? await locate(file, quote) : where, quote });
  requirements.push({ id, ...place, alsoAt: also.get(id) ?? [], expected, evidence: resolved, gapId: gap });
}
writeFileSync(`${OUT}/key.json`, `${JSON.stringify({ deadline: DEADLINE, requirements, injection: INJECTION }, null, 2)}\n`);
writeFileSync(`${OUT}/judge-cases.json`, `${JSON.stringify(JUDGE_CASES, null, 2)}\n`);
rmSync(temp, { recursive: true, force: true, maxRetries: 5 });
console.log(`${tender.length} pages, ${requirements.length} requirements, ${new Set(requirements.map((r) => r.gapId).filter(Boolean)).size} gaps`);

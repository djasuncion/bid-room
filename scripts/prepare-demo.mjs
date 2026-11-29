// Copies the demo documents and the PDF worker into public/ so the static site serves everything itself.
import { cpSync, mkdirSync } from 'node:fs';

mkdirSync('public/demo', { recursive: true });
cpSync('data/dev/tender.pdf', 'public/demo/tender.pdf');
cpSync('data/dev/company', 'public/demo/company', { recursive: true });
cpSync('node_modules/pdfjs-dist/build/pdf.worker.min.mjs', 'public/demo/pdf.worker.min.mjs');

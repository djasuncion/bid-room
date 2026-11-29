// Serves the static build in out/ on port 4110, for browser tests and local checks.
import { createReadStream, statSync } from 'node:fs';
import { createServer } from 'node:http';
import { extname, join, resolve, sep } from 'node:path';

const root = resolve('out');
const TYPES = {
  '.html': 'text/html; charset=utf-8', '.js': 'text/javascript', '.mjs': 'text/javascript', '.css': 'text/css', '.json': 'application/json',
  '.pdf': 'application/pdf', '.docx': 'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
  '.woff2': 'font/woff2', '.woff': 'font/woff', '.ico': 'image/x-icon', '.txt': 'text/plain; charset=utf-8',
};

const isFile = (path) => {
  try {
    return statSync(path).isFile();
  } catch {
    return false;
  }
};

createServer((request, response) => {
  const path = join(root, decodeURIComponent(new URL(request.url, 'http://localhost').pathname));
  const file = [path, join(path, 'index.html'), `${path}.html`].find((p) => p.startsWith(root + sep) && isFile(p));
  if (!file) return response.writeHead(404).end('Not found');
  response.writeHead(200, { 'content-type': TYPES[extname(file)] ?? 'application/octet-stream' });
  createReadStream(file).pipe(response);
}).listen(4110, '127.0.0.1', () => console.log('Serving out/ on http://localhost:4110'));

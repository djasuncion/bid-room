import { createHash } from 'node:crypto';
import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';

const sha256 = (data: string | Buffer) => createHash('sha256').update(data).digest('hex');

function filesIn(directory: string): string[] {
  return readdirSync(directory, { recursive: true, withFileTypes: true })
    .filter((entry) => entry.isFile())
    .map((entry) => join(entry.parentPath, entry.name).replaceAll('\\', '/'))
    .sort();
}

export function pipelineHash(directories = ['pipeline', 'src/core']): string {
  const lines = directories.flatMap(filesIn).map((path) => `${path} ${sha256(readFileSync(path, 'utf8').replaceAll('\r\n', '\n'))}`);
  return sha256(lines.join('\n'));
}

export function inputHashes(directory: string): Record<string, string> {
  const paths = [join(directory, 'tender.pdf'), ...filesIn(join(directory, 'company'))];
  const name = (path: string) => path.replaceAll('\\', '/').slice(directory.length + 1);
  return Object.fromEntries(paths.map((path) => [name(path), sha256(readFileSync(path))]));
}

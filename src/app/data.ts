import { existsSync, readFileSync } from 'node:fs';
import { z } from 'zod';
import { runSchema, type Run } from '../core/schemas.ts';

const scoresSchema = z.array(z.object({ name: z.string(), value: z.string(), target: z.string(), pass: z.boolean(), misses: z.array(z.string()) }));
export type Scores = z.infer<typeof scoresSchema>;
export type DemoData = { run: Run; scores: { dev: Scores | null; first: Scores | null; second: Scores | null } };

const readJson = (path: string): unknown => (existsSync(path) ? JSON.parse(readFileSync(path, 'utf8')) : null);

// Read at build time only. The built site holds the saved run and calls nothing.
export function loadDemo(): DemoData | null {
  const raw = readJson('runs/dev/run.json');
  if (raw === null) return null;
  const scoresOf = (directory: string) => {
    const scores = readJson(`runs/${directory}/scores.json`);
    return scores === null ? null : scoresSchema.parse(scores);
  };
  return { run: runSchema.parse(raw), scores: { dev: scoresOf('dev'), first: scoresOf('holdout'), second: scoresOf('holdout-2') } };
}

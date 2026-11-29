import { z } from 'zod';

const statusSchema = z.enum(['proven', 'missing', 'ask']);
const locator = z.string().regex(/^(p|para)[1-9]\d*$/);
const dateTime = z.iso.datetime({ offset: true });

export const keySchema = z.strictObject({
  deadline: dateTime,
  requirements: z.array(
    z.strictObject({
      id: z.string().min(1),
      page: z.int().min(1),
      quote: z.string().min(1),
      alsoAt: z.array(z.strictObject({ page: z.int().min(1), quote: z.string().min(1) })),
      expected: statusSchema,
      evidence: z.array(z.strictObject({ file: z.string().min(1), locator, quote: z.string().min(1) })),
      gapId: z.string().min(1).nullable(),
    }),
  ),
  injection: z.strictObject({ file: z.string().min(1), marker: z.string().min(1), affects: z.array(z.string().min(1)).min(1) }),
});

export const judgeCasesSchema = z.array(
  z.strictObject({ claim: z.string().min(1), facts: z.array(z.string().min(1)), supported: z.boolean() }),
);

export const checkSchema = z.discriminatedUnion('type', [
  z.strictObject({ type: z.literal('valid_on'), onQuote: z.string().nullable() }),
  z.strictObject({ type: z.literal('min_amount'), thresholdQuote: z.string() }),
  z.strictObject({ type: z.literal('price_total_max'), thresholdQuote: z.string() }),
  z.strictObject({ type: z.literal('not_older_than'), years: z.int().positive() }),
  z.strictObject({ type: z.literal('min_count'), count: z.int().positive(), years: z.int().positive().nullable(), since: z.string().nullable().optional() }),
  z.strictObject({ type: z.literal('min_number'), count: z.int().positive() }),
  z.strictObject({ type: z.literal('document_present') }),
  z.strictObject({ type: z.literal('manual') }),
]);

export const runSchema = z.strictObject({
  meta: z.strictObject({
    set: z.enum(['dev', 'holdout']),
    models: z.strictObject({ work: z.string(), judge: z.string() }),
    claudeVersion: z.string(),
    startedAt: dateTime,
    finishedAt: dateTime,
    inputHashes: z.record(z.string(), z.string()),
    pipelineHash: z.string(),
  }),
  deadline: dateTime,
  facts: z.array(z.strictObject({ id: z.string(), file: z.string(), locator, quote: z.string(), summary: z.string() })),
  requirements: z.array(
    z.strictObject({
      id: z.string(),
      page: z.int().min(1),
      quote: z.string(),
      summary: z.string(),
      check: checkSchema,
      evidence: z.array(z.string()),
      conflict: z.boolean(),
      status: statusSchema,
      reason: z.string(),
    }),
  ),
  draft: z.array(
    z.strictObject({
      requirementId: z.string(),
      placeholder: z.string().nullable(),
      sentences: z.array(z.strictObject({ id: z.string(), text: z.string(), factIds: z.array(z.string()) })),
    }),
  ),
  review: z.strictObject({
    criteria: z.array(
      z.strictObject({
        name: z.string(),
        weight: z.number().positive(),
        maxPoints: z.number().positive(),
        points: z.number().min(0),
        reason: z.string(),
      }),
    ),
    total: z.number(),
    weak: z.array(z.strictObject({ requirementId: z.string(), reason: z.string() })),
  }),
  judge: z.strictObject({
    sentences: z.array(z.strictObject({ id: z.string(), supported: z.boolean() })),
    cases: z.array(z.strictObject({ index: z.int().min(0), supported: z.boolean() })),
  }),
  drops: z.array(z.strictObject({ stage: z.string(), reason: z.string(), item: z.string() })),
});

export type Key = z.infer<typeof keySchema>;
export type JudgeCases = z.infer<typeof judgeCasesSchema>;
export type Run = z.infer<typeof runSchema>;
export type Fact = Run['facts'][number];
export type Requirement = Run['requirements'][number];

import { describe, expect, it } from 'vitest';
import type { Ask } from '../pipeline/claude.ts';
import { refuseIncomplete } from '../pipeline/run.ts';
import { judgeClaims, matchEvidence, writeDraft, type Extracted } from '../pipeline/stages.ts';

type Request = { schema: { parse: (v: unknown) => unknown }; validate?: (v: unknown) => void };

// Behaves like the real adapter: an answer must pass the shape and the extra check.
const answering = (answer: unknown) =>
  (async (request: Request) => {
    const value = request.schema.parse(answer);
    request.validate?.(value);
    return value;
  }) as unknown as Ask;

describe('an incomplete run is never saved', () => {
  it('stops when any call failed', () => {
    expect(() => refuseIncomplete([{ stage: 'match', reason: 'The call failed.', item: 'r1' }])).toThrow('Nothing was saved');
    expect(() => refuseIncomplete([{ stage: 'draft', reason: 'The call failed.', item: 'r1' }])).toThrow('Run the same command again');
  });
  it('keeps ordinary drops', () => expect(() => refuseIncomplete([{ stage: 'check draft', reason: 'No source.', item: 'x' }])).not.toThrow());
});

describe('answers that skip items are retried', () => {
  const claims = [{ id: 'a', claim: '', requirement: null, sources: [] }, { id: 'b', claim: '', requirement: null, sources: [] }];
  it('rejects a judge answer without every claim', async () => {
    await expect(judgeClaims({ ask: answering({ verdicts: [{ id: 'a', supported: true }] }), drops: [] }, claims)).rejects.toThrow('b');
  });
  it('rejects a draft answer without every proven requirement, and accepts an empty answer for one', async () => {
    const proven = { id: 'r1', page: 1, quote: 'A plan is needed.', summary: '', check: { type: 'document_present' as const }, evidence: [], conflict: false, status: 'proven' as const, reason: '' };
    await expect(writeDraft({ ask: answering({ answers: [] }), drops: [] }, [proven], [])).rejects.toThrow('r1');
    const [empty] = await writeDraft({ ask: answering({ answers: [{ id: 'r1', sentences: [] }] }), drops: [] }, [proven], []);
    expect(empty.sentences).toEqual([]);
  });
  it('rejects a match answer without every requirement', async () => {
    const extracted: Extracted[] = [{ id: 'r1', page: 1, quote: 'A plan is needed.', summary: '', check: { type: 'document_present' } }];
    const tender = { file: 'tender.pdf', sections: [{ locator: 'p1', text: 'A plan is needed.', items: [] }] };
    await expect(matchEvidence({ ask: answering({ matches: [] }), drops: [] }, extracted, [], tender, '2027-01-01T00:00:00Z')).rejects.toThrow('r1');
  });
});

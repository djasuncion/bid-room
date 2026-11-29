import { describe, expect, it } from 'vitest';
import { answerHash, approvalOf, readApprovals, writeApprovals, type Approvals } from '../src/lib/approval.ts';
import { highlightSpans } from '../src/lib/highlight.ts';

const item = (text: string, endsLine = false) => ({ text, endsLine });

describe('highlightSpans', () => {
  const items = [item('The tenderer must hold a chemical'), item(' '), item('handling certificate.', true), item('It is valid insur-', true), item('ance.')];
  it('covers only the quoted part of each text item', () => {
    expect(highlightSpans(items, 'hold a chemical handling')).toEqual([
      { item: 0, from: 18, to: 33 },
      { item: 2, from: 0, to: 8 },
    ]);
  });
  it('follows line breaks and hyphenation, as the quote rule does', () => {
    expect(highlightSpans(items, 'certificate. It is valid insurance.').map((s) => s.item)).toEqual([2, 3, 4]);
  });
  it('returns nothing for text that is not there', () => expect(highlightSpans(items, 'no such words')).toEqual([]));
});

describe('approval', () => {
  const sentences = [{ id: 'r1.1', text: 'We hold a permit.', factIds: ['f1'] }];
  const hash = answerHash(sentences);
  const approvals: Approvals = { r1: { decision: 'approved', note: '', hash } };

  it('keeps a decision while the answer is unchanged', () => expect(approvalOf(approvals, 'r1', hash)).toMatchObject({ decision: 'approved', stale: false }));
  it('goes stale when the text or its sources change', () => {
    expect(approvalOf(approvals, 'r1', answerHash([{ ...sentences[0], text: 'We hold two permits.' }]))).toMatchObject({ stale: true });
    expect(approvalOf(approvals, 'r1', answerHash([{ ...sentences[0], factIds: ['f2'] }]))).toMatchObject({ stale: true });
  });
  it('has nothing for an answer nobody decided', () => expect(approvalOf(approvals, 'r2', hash)).toBeNull());
  it('works when storage is blocked or holds rubbish', () => {
    const blocked = () => {
      throw new Error('blocked');
    };
    expect(readApprovals(blocked)).toEqual({});
    expect(writeApprovals(blocked, approvals)).toBe(false);
    expect(readApprovals(() => ({ getItem: () => '{not json', setItem: () => undefined }))).toEqual({});
    expect(readApprovals(() => ({ getItem: () => '{"r1":{"decision":"submitted"}}', setItem: () => undefined }))).toEqual({});
  });
  it('round-trips', () => {
    let saved = '';
    const storage = () => ({ getItem: () => saved, setItem: (_: string, value: string) => void (saved = value) });
    expect(writeApprovals(storage, approvals)).toBe(true);
    expect(readApprovals(storage)).toEqual(approvals);
  });
});

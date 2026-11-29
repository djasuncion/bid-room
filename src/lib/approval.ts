export type Decision = 'approved' | 'sent_back';
export type Approval = { decision: Decision; note: string; hash: string };
export type Approvals = Record<string, Approval>;

type Store = Pick<Storage, 'getItem' | 'setItem'>;

const KEY = 'bid-room.approvals.v1';

// A short fingerprint of an answer. It only has to notice that the answer changed.
export function answerHash(sentences: { text: string; factIds: string[] }[]): string {
  let hash = 0x811c9dc5;
  for (const char of JSON.stringify(sentences.map((s) => [s.text, s.factIds]))) {
    hash = Math.imul(hash ^ char.codePointAt(0)!, 0x01000193) >>> 0;
  }
  return hash.toString(16);
}

export function approvalOf(approvals: Approvals, requirementId: string, hash: string): (Approval & { stale: boolean }) | null {
  const approval = approvals[requirementId];
  return approval ? { ...approval, stale: approval.hash !== hash } : null;
}

const isApproval = (value: unknown): value is Approval => {
  const a = value as Partial<Approval> | null;
  return (a?.decision === 'approved' || a?.decision === 'sent_back') && typeof a.note === 'string' && typeof a.hash === 'string';
};

// The store is passed as a function because merely reading window.localStorage can throw.
export function readApprovals(store: () => Store): Approvals {
  try {
    const parsed: unknown = JSON.parse(store().getItem(KEY) || '{}');
    return Object.fromEntries(Object.entries(parsed as Record<string, unknown>).filter((entry): entry is [string, Approval] => isApproval(entry[1])));
  } catch {
    return {};
  }
}

export function writeApprovals(store: () => Store, approvals: Approvals): boolean {
  try {
    store().setItem(KEY, JSON.stringify(approvals));
    return true;
  } catch {
    return false;
  }
}

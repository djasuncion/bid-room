'use client';

import { Check } from 'lucide-react';
import { useEffect } from 'react';
import { Button } from '@/components/ui/button';
import { Textarea } from '@/components/ui/textarea';
import type { Run } from '@/core/schemas';
import { answerHash, approvalOf, type Approvals, type Decision } from '@/lib/approval';
import { SourceNote } from './source-note';
import { StatusLabel } from './status-label';

type Props = {
  run: Run;
  approvals: Approvals;
  storageWorks: boolean;
  onChange: (approvals: Approvals) => void;
  notes: Record<string, string>;
  onNotes: (notes: Record<string, string>) => void;
  focus: string | null;
  onShowRequirement: (id: string) => void;
};

export function DraftView({ run, approvals, storageWorks, onChange, notes, onNotes, focus, onShowRequirement }: Props) {
  const requirements = new Map(run.requirements.map((r) => [r.id, r]));
  const facts = new Map(run.facts.map((f) => [f.id, f]));
  const answerable = run.draft.filter((d) => d.sentences.length > 0);
  const approved = answerable.filter((d) => {
    const a = approvalOf(approvals, d.requirementId, answerHash(d.sentences));
    return a?.decision === 'approved' && !a.stale;
  }).length;

  useEffect(() => {
    if (!focus) return;
    const target = document.getElementById(`answer-${focus}`);
    target?.scrollIntoView({ block: 'start' });
    target?.focus({ preventScroll: true });
  }, [focus]);

  return (
    <div className="h-full overflow-y-auto">
      <div className="mx-auto max-w-3xl px-4 py-6">
        <div className="flex flex-wrap items-end justify-between gap-3">
          <div>
            <h2 className="text-2xl font-semibold">Draft answers</h2>
            <p className="figures">
              {approved} of {answerable.length} answers approved. Nothing is ever submitted.
            </p>
          </div>
          <Button
            variant="outline"
            size="sm"
            onClick={() => {
              onChange({});
              onNotes({});
            }}
          >
            Reset approvals
          </Button>
        </div>
        <p className="mt-2 text-sm text-muted-foreground" role="status">
          {storageWorks ? 'Decisions are kept in this browser only.' : 'This browser blocks storage, so decisions last until you close the page.'}
        </p>
        <ol className="mt-6 space-y-8">
          {run.draft.map((d) => {
            const requirement = requirements.get(d.requirementId)!;
            return (
              <li key={d.requirementId} id={`answer-${d.requirementId}`} tabIndex={-1} className="space-y-3 border-t pt-5">
                <div className="flex flex-wrap items-center gap-2">
                  <StatusLabel status={requirement.status} />
                  <button type="button" className="figures cursor-pointer text-sm underline" onClick={() => onShowRequirement(requirement.id)}>
                    Page {requirement.page}
                  </button>
                </div>
                <h3 className="font-semibold">{requirement.summary}</h3>
                {d.placeholder ? (
                  <p className="rounded-sm border border-dashed p-3 text-muted-foreground">{d.placeholder}</p>
                ) : (
                  <>
                    {d.sentences.map((s) => (
                      <details key={s.id} className="rounded-sm border bg-card p-3">
                        <summary className="cursor-pointer">
                          <span className="font-serif">{s.text}</span> <span className="text-sm text-primary underline">Source</span>
                        </summary>
                        <div className="mt-3 space-y-2">
                          {s.factIds.map((id) => (
                            <SourceNote key={id} fact={facts.get(id)!} />
                          ))}
                        </div>
                      </details>
                    ))}
                    <ApprovalControls
                      id={d.requirementId}
                      label={requirement.summary}
                      hash={answerHash(d.sentences)}
                      approvals={approvals}
                      onChange={onChange}
                      note={notes[d.requirementId] ?? ''}
                      onNote={(note) => onNotes({ ...notes, [d.requirementId]: note })}
                      canApprove={requirement.status === 'proven'}
                    />
                  </>
                )}
              </li>
            );
          })}
        </ol>
      </div>
    </div>
  );
}

type ControlProps = { id: string; label: string; hash: string; approvals: Approvals; onChange: (a: Approvals) => void; note: string; onNote: (note: string) => void; canApprove: boolean };

const PRESSED = 'aria-pressed:border-primary aria-pressed:bg-primary aria-pressed:text-primary-foreground';

function ApprovalControls({ id, label, hash, approvals, onChange, note, onNote, canApprove }: ControlProps) {
  const approval = approvalOf(approvals, id, hash);
  const pressed = (decision: Decision) => approval?.decision === decision && !approval.stale;
  const value = approval?.note ?? note;
  const decide = (decision: Decision) => onChange({ ...approvals, [id]: { decision, note: value, hash } });
  const state = !approval
    ? 'Not decided'
    : approval.stale
      ? 'The answer changed after your decision. Decide again.'
      : approval.decision === 'approved'
        ? 'Approved'
        : 'Sent back';

  return (
    <div className="space-y-2">
      <Textarea
        aria-label={`Note on: ${label}`}
        placeholder="Note (optional)"
        value={value}
        onChange={(event) => {
          onNote(event.target.value);
          if (approval) onChange({ ...approvals, [id]: { ...approval, note: event.target.value } });
        }}
        className="min-h-10 bg-card"
      />
      <div className="flex flex-wrap items-center gap-2">
        <Button size="sm" variant="outline" className={PRESSED} disabled={!canApprove} aria-pressed={pressed('approved')} onClick={() => decide('approved')}>
          {pressed('approved') && <Check aria-hidden />}
          Approve
        </Button>
        <Button size="sm" variant="outline" className={PRESSED} aria-pressed={pressed('sent_back')} onClick={() => decide('sent_back')}>
          {pressed('sent_back') && <Check aria-hidden />}
          Send back
        </Button>
        <span className="text-sm font-semibold" data-testid="approval-state">
          {state}
        </span>
      </div>
    </div>
  );
}

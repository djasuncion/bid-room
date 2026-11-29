'use client';

import { ArrowLeft } from 'lucide-react';
import { useEffect, useRef } from 'react';
import { Button } from '@/components/ui/button';
import { ToggleGroup, ToggleGroupItem } from '@/components/ui/toggle-group';
import type { Requirement, Run } from '@/core/schemas';
import { DocumentPage } from './document-page';
import { SourceNote } from './source-note';
import { STATUS, StatusLabel } from './status-label';

export type Filter = 'all' | Requirement['status'];
// Where keyboard focus should go after the view changes: the opened requirement, or the row it was opened from.
export type FocusTarget = { kind: 'detail' } | { kind: 'row'; id: string } | null;

type Props = {
  run: Run;
  selected: string | null;
  filter: Filter;
  focusTarget: FocusTarget;
  onFilter: (filter: Filter) => void;
  onSelect: (id: string) => void;
  onClose: (id: string) => void;
  onFocused: () => void;
};

export function RequirementsView({ run, selected, filter, focusTarget, onFilter, onSelect, onClose, onFocused }: Props) {
  const list = useRef<HTMLUListElement>(null);
  const heading = useRef<HTMLHeadingElement>(null);
  const back = useRef<HTMLDivElement>(null);
  const shown = run.requirements.filter((r) => filter === 'all' || r.status === filter);
  const requirement = run.requirements.find((r) => r.id === selected) ?? null;
  const facts = requirement ? requirement.evidence.flatMap((id) => run.facts.find((f) => f.id === id) ?? []) : [];
  const count = (status: Filter) => run.requirements.filter((r) => status === 'all' || r.status === status).length;
  const row = (id: string) => list.current?.querySelector<HTMLButtonElement>(`[data-row="${id}"]`);
  const wide = () => window.matchMedia('(min-width: 1024px)').matches;

  useEffect(() => {
    // The list has its own column on a wide screen, so the open requirement stays in sight there.
    if (selected && wide()) row(selected)?.scrollIntoView({ block: 'nearest' });
  }, [selected]);

  useEffect(() => {
    if (!focusTarget) return;
    if (focusTarget.kind === 'row') {
      const button = row(focusTarget.id);
      button?.scrollIntoView({ block: 'center' });
      button?.focus({ preventScroll: true });
    } else {
      heading.current?.focus({ preventScroll: true });
      // On a phone the top of the detail, with its way back, must be what shows.
      if (!wide()) back.current?.scrollIntoView({ block: 'start' });
    }
    onFocused();
  }, [focusTarget, onFocused]);

  return (
    <div className="lg:grid lg:h-full lg:grid-cols-[22rem_minmax(0,1fr)_22rem]">
      <section aria-label="Requirements" className={`min-h-0 flex-col border-r lg:flex ${requirement ? 'hidden' : 'flex'}`}>
        <ToggleGroup
          type="single"
          value={filter}
          onValueChange={(value) => value && onFilter(value as Filter)}
          aria-label="Filter by status"
          className="flex w-full flex-wrap justify-start gap-1 border-b p-2"
        >
          {(['all', 'missing', 'ask', 'proven'] as const).map((value) => (
            <ToggleGroupItem key={value} value={value} variant="outline" size="sm" className="figures data-[state=on]:bg-primary data-[state=on]:text-primary-foreground">
              {value === 'all' ? 'All' : STATUS[value].label} {count(value)}
            </ToggleGroupItem>
          ))}
        </ToggleGroup>
        <ul ref={list} className="min-h-0 flex-1 overflow-y-auto">
          {shown.map((r) => (
            <li key={r.id} className="border-b">
              <button
                type="button"
                data-row={r.id}
                onClick={() => onSelect(r.id)}
                aria-current={r.id === selected ? 'true' : undefined}
                className="flex w-full cursor-pointer flex-col items-start gap-1 px-3 py-2.5 text-left hover:bg-muted aria-[current=true]:bg-accent"
              >
                <span className="flex w-full items-center justify-between gap-2">
                  <span className="figures text-sm text-muted-foreground">Page {r.page}</span>
                  <StatusLabel status={r.status} />
                </span>
                <span>{r.summary}</span>
              </button>
            </li>
          ))}
        </ul>
      </section>

      {requirement ? (
        <>
          <section aria-label="Evidence" className="min-h-0 space-y-5 overflow-y-auto p-4 lg:order-2 lg:border-l">
            <div ref={back} className="lg:hidden">
              <Button variant="outline" size="sm" onClick={() => onClose(requirement.id)}>
                <ArrowLeft aria-hidden /> All requirements
              </Button>
            </div>
            <div className="space-y-2">
              <StatusLabel status={requirement.status} />
              <h2 ref={heading} tabIndex={-1} className="text-lg leading-snug font-semibold">
                {requirement.summary}
              </h2>
              <p className="figures rounded-sm border bg-card p-2.5" data-testid="reason">
                {requirement.reason}
              </p>
              <p className="text-sm text-muted-foreground">The status comes from plain code, not from the AI.</p>
            </div>
            <div className="space-y-2">
              <h3 className="font-semibold">The tender says, page {requirement.page}</h3>
              <blockquote className="border-l-2 border-foreground pl-3 font-serif">“{requirement.quote}”</blockquote>
            </div>
            <div className="space-y-3">
              <h3 className="font-semibold">The company files say</h3>
              {facts.length === 0 ? <p>No proof was found in the company files.</p> : facts.map((f) => <SourceNote key={f.id} fact={f} />)}
            </div>
          </section>
          <section aria-label="Tender page" className="min-h-0 overflow-y-auto bg-desk p-3 sm:p-5 lg:order-1">
            <DocumentPage page={requirement.page} quote={requirement.quote} />
          </section>
        </>
      ) : (
        <div className="hidden items-center justify-center bg-desk p-8 lg:col-span-2 lg:flex">
          <p className="max-w-sm text-center text-muted-foreground">Choose a requirement to see it on its page, with the proof beside it.</p>
        </div>
      )}
    </div>
  );
}

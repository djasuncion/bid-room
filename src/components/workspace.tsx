'use client';

import { TriangleAlert } from 'lucide-react';
import { useCallback, useState, useSyncExternalStore } from 'react';
import type { DemoData } from '@/app/data';
import { Button } from '@/components/ui/button';
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs';
import { readApprovals, writeApprovals, type Approvals } from '@/lib/approval';
import { AboutView } from './about-view';
import { DraftView } from './draft-view';
import { Replay } from './replay';
import { RequirementsView, type Filter, type FocusTarget } from './requirements-view';
import { ReviewView } from './review-view';

type Tab = 'requirements' | 'draft' | 'review' | 'about';
const TABS: [Tab, string][] = [['requirements', 'Requirements'], ['draft', 'Draft'], ['review', 'Review'], ['about', 'About']];

const browserStorage = () => window.localStorage;
const noSubscription = () => () => {};
// Focus would otherwise fall to the top of the page when the replay closes.
const focusOnMount = (element: HTMLElement | null) => element?.focus();

export function Workspace({ demo }: { demo: DemoData }) {
  const { run } = demo;
  const [replaying, setReplaying] = useState(true);
  const [tab, setTab] = useState<Tab>('requirements');
  const [selected, setSelected] = useState<string | null>(null);
  const [focus, setFocus] = useState<string | null>(null);
  const [filter, setFilter] = useState<Filter>('all');
  const [focusTarget, setFocusTarget] = useState<FocusTarget>(null);
  const clearFocusTarget = useCallback(() => setFocusTarget(null), []);
  // Notes typed before a decision. Kept here so that changing view does not lose them.
  const [notes, setNotes] = useState<Record<string, string>>({});
  const [skipped, setSkipped] = useState(false);
  const [changed, setChanged] = useState<{ approvals: Approvals; saved: boolean } | null>(null);
  // False while the page is built and hydrated, true in the browser, where storage can be read.
  const inBrowser = useSyncExternalStore(noSubscription, () => true, () => false);
  const approvals = changed?.approvals ?? (inBrowser ? readApprovals(browserStorage) : {});
  const storageWorks = changed ? changed.saved : !inBrowser || writeProbe();

  // A document that lapses before the submission deadline comes first, ahead of one that lapses before a later date.
  const lapsing = run.requirements.flatMap((r) => (r.status === 'missing' && r.check.type === 'valid_on' && r.reason.startsWith('Expires') ? [{ ...r, atDeadline: r.check.onQuote === null }] : []));
  const expired = lapsing.find((r) => r.atDeadline) ?? lapsing[0];
  const open = (id: string) => {
    setSelected(id);
    setFocusTarget({ kind: 'detail' });
  };
  const show = (id: string) => {
    setFilter('all');
    open(id);
    setTab('requirements');
  };
  const date = new Date(run.meta.finishedAt).toLocaleDateString('en-GB', { day: 'numeric', month: 'long', year: 'numeric', timeZone: 'UTC' });

  return (
    <div className="flex min-h-dvh flex-col lg:h-dvh">
      <header className="border-b px-4 py-2.5">
        <div className="flex flex-wrap items-baseline justify-between gap-x-4">
          <h1 className="font-serif text-xl font-semibold text-primary">Bid Room</h1>
          <p className="figures text-sm">
            <strong>Replay of a saved run</strong> from {date}. Models: {run.meta.models.work}, judge {run.meta.models.judge}.
          </p>
        </div>
        <p className="text-sm text-muted-foreground">Demo data. Not legal or procurement advice.</p>
      </header>

      {replaying ? (
        <Replay run={run} onDone={() => { setReplaying(false); setSkipped(true); }} />
      ) : (
        <Tabs value={tab} onValueChange={(value) => { setTab(value as Tab); setFocus(null); }} className="flex flex-1 flex-col gap-0 lg:min-h-0">
          {expired && (
            <div className="flex flex-wrap items-center gap-x-4 gap-y-2 border-b bg-missing-wash px-4 py-2 text-destructive">
              <p className="flex items-center gap-2 font-semibold">
                <TriangleAlert aria-hidden className="size-4 shrink-0" />
                A required document expires {expired.atDeadline ? 'before the submission deadline' : 'too early'}. Page {expired.page}.
              </p>
              <Button size="sm" variant="outline" className="bg-card" ref={skipped ? focusOnMount : undefined} onClick={() => show(expired.id)}>
                Show me
              </Button>
            </div>
          )}
          <div className="flex flex-wrap items-center justify-between gap-2 border-b px-4 py-2">
            <TabsList>
              {TABS.map(([value, label]) => (
                <TabsTrigger key={value} value={value}>
                  {label}
                </TabsTrigger>
              ))}
            </TabsList>
            <Button size="sm" variant="ghost" onClick={() => setReplaying(true)}>
              Replay again
            </Button>
          </div>
          <main className="flex-1 lg:min-h-0 lg:overflow-hidden">
            <TabsContent value="requirements" className="h-full">
              <RequirementsView
                run={run}
                selected={selected}
                filter={filter}
                focusTarget={focusTarget}
                onFilter={setFilter}
                onSelect={open}
                onClose={(id) => {
                  setSelected(null);
                  setFocusTarget({ kind: 'row', id });
                }}
                onFocused={clearFocusTarget}
              />
            </TabsContent>
            <TabsContent value="draft" className="h-full">
              <DraftView
                run={run}
                approvals={approvals}
                storageWorks={storageWorks}
                onChange={(next) => setChanged({ approvals: next, saved: writeApprovals(browserStorage, next) })}
                notes={notes}
                onNotes={setNotes}
                focus={focus}
                onShowRequirement={show}
              />
            </TabsContent>
            <TabsContent value="review" className="h-full">
              <ReviewView run={run} onShowAnswer={(id) => { setFocus(id); setTab('draft'); }} />
            </TabsContent>
            <TabsContent value="about" className="h-full">
              <AboutView demo={demo} />
            </TabsContent>
          </main>
        </Tabs>
      )}
    </div>
  );
}

function writeProbe(): boolean {
  try {
    window.localStorage.setItem('bid-room.probe', '1');
    window.localStorage.removeItem('bid-room.probe');
    return true;
  } catch {
    return false;
  }
}

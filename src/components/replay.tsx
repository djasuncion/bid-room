'use client';

import { Check, LoaderCircle } from 'lucide-react';
import { useEffect, useState } from 'react';
import { Button } from '@/components/ui/button';
import type { Run } from '@/core/schemas';

const STEP_MS = 2500;

export function replaySteps(run: Run): string[] {
  const count = (status: string) => run.requirements.filter((r) => r.status === status).length;
  const dropped = run.drops.filter((d) => d.stage.startsWith('confirm')).length;
  const sentences = run.draft.reduce((sum, d) => sum + d.sentences.length, 0);
  return [
    'Read the tender and the company files',
    `Found ${run.requirements.length} requirements, each with its page and quote`,
    `Took ${run.facts.length} facts from the company files`,
    dropped === 0 ? 'Checked every quote against its page or paragraph. None failed.' : `Dropped ${dropped} items that failed the quote or batch check`,
    `Plain code set statuses: ${count('proven')} proven, ${count('missing')} missing, ${count('ask')} for a person`,
    `Drafted ${sentences} sentences, each with a source`,
    `A separate reviewer scored the draft ${run.review.total} of 100`,
    'Ready for a person to check. Nothing is submitted.',
  ];
}

export function Replay({ run, onDone }: { run: Run; onDone: () => void }) {
  const steps = replaySteps(run);
  const [done, setDone] = useState(0);

  useEffect(() => {
    // With reduced motion the whole saved run is listed at once.
    if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) {
      const once = setTimeout(() => setDone(steps.length));
      return () => clearTimeout(once);
    }
    const timer = setInterval(() => setDone((value) => Math.min(value + 1, steps.length)), STEP_MS);
    return () => clearInterval(timer);
  }, [steps.length]);

  const finished = done >= steps.length;
  return (
    <main className="flex min-h-0 flex-1 items-start justify-center overflow-y-auto bg-desk px-4 py-10">
      <div className="w-full max-w-xl bg-card p-6 shadow-md sm:p-10">
        <h2 className="font-serif text-2xl font-semibold">Replaying a saved run</h2>
        <p className="mt-1 text-muted-foreground">These steps already happened. Nothing is running now.</p>
        <ol className="figures mt-6 space-y-3" aria-live="polite">
          {steps.slice(0, done + 1).map((step, i) => (
            <li key={step} className="flex gap-3">
              {i < done ? <Check aria-label="Done" className="mt-0.5 size-5 shrink-0 text-primary" /> : <LoaderCircle aria-hidden className="mt-0.5 size-5 shrink-0 animate-spin" />}
              {step}
            </li>
          ))}
        </ol>
        <Button className="mt-8" onClick={onDone} autoFocus>
          {finished ? 'Open the workspace' : 'Skip replay'}
        </Button>
      </div>
    </main>
  );
}

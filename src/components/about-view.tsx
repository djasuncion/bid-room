import type { DemoData, Scores } from '@/app/data';

const REPOSITORY = 'https://github.com/djasuncion/bid-room';

export function AboutView({ demo }: { demo: DemoData }) {
  return (
    <div className="h-full overflow-y-auto">
      <div className="mx-auto max-w-3xl space-y-4 px-4 py-6">
        <h2 className="text-2xl font-semibold">How it works</h2>
        <ol className="list-decimal space-y-1 pl-5">
          <li>AI reads the tender and the company files and quotes what it finds.</li>
          <li>Plain code drops any quote that is not on its stated page or paragraph.</li>
          <li>AI proposes which facts prove each requirement. Plain code compares dates and amounts and sets the status.</li>
          <li>AI drafts answers from proven facts. Plain code removes sentences with a number or date that is found neither in their sources nor in the requirement.</li>
          <li>A separate AI call reviews the draft. A person approves. The app cannot submit anything.</li>
        </ol>
        <p>
          The buyer, the company, the people and every document are invented. The test data, the app and the checking model all come from Claude models, so the scores show how it does on invented tenders, not on real ones.
        </p>
        <p>
          There were two hidden tests, and each ran once. The first failed one mark. The causes were then fixed using only the development test, the code was frozen, and a second test was written without sight of the first one, its results or the code.
        </p>
        <ScoreTable title="Second hidden test" scores={demo.scores.second} empty="The second hidden test has not been run yet." />
        <ScoreTable title="First hidden test" scores={demo.scores.first} empty="No saved first result." />
        <ScoreTable title="Development test, used while building" scores={demo.scores.dev} empty="No saved development score." />
        <p>
          <a className="underline" href={REPOSITORY} target="_blank" rel="noreferrer">
            Source code
          </a>
          {' and '}
          <a className="underline" href={`${REPOSITORY}/blob/main/docs/REPORT.md`} target="_blank" rel="noreferrer">
            full report
          </a>
        </p>
      </div>
    </div>
  );
}

function ScoreTable({ title, scores, empty }: { title: string; scores: Scores | null; empty: string }) {
  return (
    <section>
      <h3 className="mt-4 text-lg font-semibold">{title}</h3>
      {scores?.some((s) => s.misses.length > 0) && (
        <p className="text-sm text-muted-foreground">Misses are shown as the scorer prints them. Ids such as R1 refer to its answer key, not to the list in this app.</p>
      )}
      {!scores ? (
        <p>{empty}</p>
      ) : (
        <ul className="figures mt-2 border-t">
          {scores.map((s) => (
            <li key={s.name} className="border-b py-2">
              <div className="flex flex-wrap justify-between gap-2">
                <span className="font-semibold">{s.name}</span>
                <span className={s.pass ? '' : 'font-semibold text-destructive'}>
                  {s.pass ? 'Met' : 'Missed'}: {s.value} (target {s.target})
                </span>
              </div>
              {s.misses.length > 0 && (
                <details>
                  <summary className="cursor-pointer text-sm underline">Every miss ({s.misses.length})</summary>
                  <ul className="list-disc pl-5 text-sm">
                    {s.misses.map((miss, i) => (
                      <li key={i}>{miss}</li>
                    ))}
                  </ul>
                </details>
              )}
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}

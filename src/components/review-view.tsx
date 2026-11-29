import type { Run } from '@/core/schemas';

export function ReviewView({ run, onShowAnswer }: { run: Run; onShowAnswer: (id: string) => void }) {
  const requirements = new Map(run.requirements.map((r) => [r.id, r]));
  return (
    <div className="h-full overflow-y-auto">
      <div className="mx-auto max-w-3xl px-4 py-6">
        <h2 className="text-2xl font-semibold">Review as the buyer</h2>
        <p>A separate AI call scored the draft on the tender&apos;s criteria. It saw only the criteria, requirements and answers.</p>
        <p className="figures mt-5 text-4xl font-semibold">
          {run.review.total} <span className="text-lg font-normal">of 100</span>
        </p>
        <p className="text-sm text-muted-foreground">Plain code checks each score and adds up the total.</p>
        <table className="figures mt-5 w-full border-t">
          <thead className="sr-only">
            <tr>
              <th>Criterion</th>
              <th>Weight</th>
              <th>Points</th>
            </tr>
          </thead>
          <tbody>
            {run.review.criteria.map((c) => (
              <tr key={c.name} className="border-b align-top">
                <th scope="row" className="py-3 pr-3 text-left">
                  {c.name}
                  <span className="block font-normal text-muted-foreground">{c.reason}</span>
                </th>
                <td className="py-3 pr-3 whitespace-nowrap">weight {c.weight}</td>
                <td className="py-3 text-right font-semibold whitespace-nowrap">
                  {c.points} / {c.maxPoints}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
        <h3 className="mt-8 text-lg font-semibold">Weak answers ({run.review.weak.length})</h3>
        <ul className="mt-2">
          {run.review.weak.map((w) => (
            <li key={w.requirementId} className="border-b py-3">
              <button type="button" className="cursor-pointer text-left font-semibold underline" onClick={() => onShowAnswer(w.requirementId)}>
                {requirements.get(w.requirementId)?.summary ?? w.requirementId}
              </button>
              <p>{w.reason}</p>
            </li>
          ))}
        </ul>
      </div>
    </div>
  );
}

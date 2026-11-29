import { Workspace } from '@/components/workspace';
import { loadDemo } from './data.ts';

export default function Home() {
  const demo = loadDemo();
  if (!demo)
    return (
      <main className="mx-auto max-w-xl px-4 py-24">
        <h1 className="text-2xl font-semibold">Bid Room</h1>
        <p className="mt-3">No saved run is included in this build yet.</p>
        <p className="mt-6 text-sm text-muted-foreground">Demo data. Not legal or procurement advice.</p>
      </main>
    );
  return <Workspace demo={demo} />;
}

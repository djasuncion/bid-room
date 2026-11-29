import { CircleCheck, CircleX, UserRound } from 'lucide-react';
import type { Requirement } from '@/core/schemas';

export const STATUS = {
  proven: { label: 'Proven', icon: CircleCheck, tone: 'text-primary bg-accent' },
  missing: { label: 'Missing', icon: CircleX, tone: 'text-destructive bg-missing-wash' },
  ask: { label: 'Ask a person', icon: UserRound, tone: 'text-ask bg-ask-wash' },
} as const;

export function StatusLabel({ status }: { status: Requirement['status'] }) {
  const { label, icon: Icon, tone } = STATUS[status];
  return (
    <span className={`inline-flex shrink-0 items-center gap-1 rounded-sm px-1.5 py-0.5 text-sm font-semibold ${tone}`}>
      <Icon aria-hidden className="size-3.5" />
      {label}
    </span>
  );
}

import { cn } from '@/lib/utils';
import { FIELD_STATUS_LABEL, type FieldStatus } from '@/lib/tracking';
import { humanize } from '@/lib/labels';

const TONES: Record<string, string> = {
  working: 'bg-primary text-primary-foreground',
  paused: 'bg-amber-100 text-amber-950',
  assigned: 'bg-sky-100 text-sky-900',
  idle: 'bg-stone-100 text-stone-600',
  inactive: 'bg-destructive/10 text-destructive',
  live: 'bg-accent text-accent-foreground',
  reconstructed: 'bg-stone-100 text-stone-600',
  inProgress: 'bg-primary text-primary-foreground',
  in_progress: 'bg-primary text-primary-foreground',
  planned: 'bg-stone-100 text-stone-800',
  submitted: 'bg-sky-100 text-sky-900',
  fm_reviewed: 'bg-sky-100 text-sky-900',
  client_accepted: 'bg-accent text-accent-foreground',
  returned: 'bg-amber-100 text-amber-950',
  open: 'bg-accent text-accent-foreground',
  reopened: 'bg-accent text-accent-foreground',
  completed: 'bg-stone-100 text-stone-800',
  closed: 'bg-stone-100 text-stone-600',
  cancelled: 'bg-destructive/10 text-destructive',
  pending: 'bg-amber-100 text-amber-950',
  overdue: 'bg-destructive/10 text-destructive',
  approved: 'bg-accent text-accent-foreground',
  rejected: 'bg-destructive/10 text-destructive',
  active: 'bg-accent text-accent-foreground',
  resolved: 'bg-stone-100 text-stone-800',
  first: 'bg-amber-100 text-amber-950',
  second: 'bg-orange-100 text-orange-950',
  third: 'bg-destructive/10 text-destructive',
  critical: 'bg-destructive/10 text-destructive',
  high: 'bg-orange-100 text-orange-950',
  urgent: 'bg-destructive/10 text-destructive',
  warning: 'bg-amber-100 text-amber-950',
  info: 'bg-sky-100 text-sky-900',
  low: 'bg-stone-100 text-stone-600',
  medium: 'bg-stone-100 text-stone-800',
};

export function StatusBadge({
  value,
  label,
  className,
}: {
  value?: string | null;
  label?: string;
  className?: string;
}) {
  const key = String(value ?? '').trim();
  if (!key) return <span className="text-muted-foreground">—</span>;
  return (
    <span
      className={cn(
        'inline-flex shrink-0 items-center whitespace-nowrap rounded-full px-2.5 py-0.5 text-[11px] font-semibold uppercase leading-5 tracking-wide',
        TONES[key] ?? 'bg-stone-100 text-stone-600',
        className
      )}
    >
      {label || humanize(key)}
    </span>
  );
}

export function FieldStatusBadge({ status }: { status: FieldStatus }) {
  return <StatusBadge value={status} label={FIELD_STATUS_LABEL[status]} />;
}

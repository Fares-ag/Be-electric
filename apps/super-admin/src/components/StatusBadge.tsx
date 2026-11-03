import { cn } from '@/lib/utils';
import { FIELD_STATUS_LABEL, type FieldStatus } from '@/lib/tracking';

const TONES: Record<string, string> = {
  working: 'bg-primary text-primary-foreground',
  paused: 'bg-amber-100 text-amber-950',
  assigned: 'bg-accent text-accent-foreground',
  idle: 'bg-muted text-muted-foreground',
  inactive: 'bg-destructive/10 text-destructive',
  live: 'bg-accent text-accent-foreground',
  reconstructed: 'bg-muted text-muted-foreground',
  inProgress: 'bg-primary text-primary-foreground',
  in_progress: 'bg-primary text-primary-foreground',
  open: 'bg-accent text-accent-foreground',
  reopened: 'bg-accent text-accent-foreground',
  completed: 'bg-muted text-foreground',
  closed: 'bg-muted text-muted-foreground',
  cancelled: 'bg-destructive/10 text-destructive',
  pending: 'bg-amber-100 text-amber-950',
  overdue: 'bg-destructive/10 text-destructive',
  approved: 'bg-accent text-accent-foreground',
  rejected: 'bg-destructive/10 text-destructive',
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
        'inline-flex items-center rounded-full px-2 py-0.5 text-[10px] font-semibold uppercase tracking-wide',
        TONES[key] ?? 'bg-muted text-muted-foreground',
        className
      )}
    >
      {label || key.replace(/_/g, ' ')}
    </span>
  );
}

export function FieldStatusBadge({ status }: { status: FieldStatus }) {
  return <StatusBadge value={status} label={FIELD_STATUS_LABEL[status]} />;
}

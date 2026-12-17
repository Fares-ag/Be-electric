import { PPM_STATUS_LABELS, type PpmVisitStatus } from '@beelectric/supabase';
import { Badge, type BadgeVariant } from '@/components/ui/Badge';
import { cn } from '@/lib/utils';

const VARIANT: Record<PpmVisitStatus, BadgeVariant> = {
  planned: 'draft',
  in_progress: 'inProgress',
  submitted: 'submitted',
  fm_reviewed: 'assigned',
  client_accepted: 'approved',
  returned: 'reopened',
  cancelled: 'cancelled',
};

export function PpmStatusBadge({ status, className }: { status: string; className?: string }) {
  const s = status as PpmVisitStatus;
  return (
    <Badge variant={VARIANT[s] ?? 'default'} className={cn('whitespace-nowrap', className)}>
      {PPM_STATUS_LABELS[s] ?? status}
    </Badge>
  );
}

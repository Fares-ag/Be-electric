'use client';

import Link from 'next/link';
import { useQuery } from '@tanstack/react-query';
import { PageHeader } from '@/components/PageHeader';
import { SimpleTable } from '@/components/SimpleTable';
import { StatusBadge } from '@/components/StatusBadge';
import { LoadingSpinner } from '@/components/ui/PageStates';
import { formatAgo, formatWhen } from '@/lib/format';
import { fetchTrackingSnapshot } from '@/lib/queries';
import { companyLookup, nameLookup } from '@/lib/tracking';

export default function WorkOrdersPage() {
  const { data, isLoading, error } = useQuery({
    queryKey: ['super-admin-work-orders'],
    queryFn: async () => {
      const snapshot = await fetchTrackingSnapshot();
      return {
        workOrders: snapshot.workOrders,
        companies: companyLookup(snapshot.companies),
        names: nameLookup(snapshot.users),
      };
    },
  });

  if (isLoading) return <LoadingSpinner label="Loading work orders" />;
  if (error) return <p className="text-sm text-destructive">{(error as Error).message}</p>;

  return (
    <div>
      <PageHeader
        title="Work orders"
        description="Read-only operational list across every company, with assignees and field state."
      />
      <SimpleTable
        columns={['Ticket', 'Status', 'Priority', 'Company', 'Technicians', 'Location', 'Started', 'Completed', 'Updated']}
        empty="No work orders."
        rows={(data?.workOrders ?? []).map((wo) => [
          wo.ticketNumber || wo.id,
          <StatusBadge key={`${wo.id}-st`} value={wo.status} />,
          wo.priority || '—',
          (wo.companyId && data?.companies[wo.companyId]) || wo.companyId || '—',
          <span key={`${wo.id}-techs`}>
            {(wo.assignedTechnicianIds ?? []).map((id, index) => (
              <span key={id}>
                {index > 0 ? ', ' : ''}
                <Link href={`/technicians/${id}`} className="text-primary underline-offset-2 hover:underline">
                  {data?.names[id] || id.slice(0, 8)}
                </Link>
              </span>
            ))}
            {(wo.assignedTechnicianIds ?? []).length === 0 ? '—' : null}
          </span>,
          wo.location || '—',
          formatWhen(wo.startedAt),
          formatWhen(wo.completedAt),
          formatAgo(wo.updatedAt),
        ])}
      />
    </div>
  );
}

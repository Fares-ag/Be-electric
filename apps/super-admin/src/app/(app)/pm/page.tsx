'use client';

import Link from 'next/link';
import { useQuery } from '@tanstack/react-query';
import { PageHeader } from '@/components/PageHeader';
import { SimpleTable } from '@/components/SimpleTable';
import { StatusBadge } from '@/components/StatusBadge';
import { LoadingSpinner } from '@/components/ui/PageStates';
import { formatWhen } from '@/lib/format';
import { fetchTrackingSnapshot } from '@/lib/queries';
import { nameLookup } from '@/lib/tracking';

export default function PmPage() {
  const { data, isLoading, error } = useQuery({
    queryKey: ['super-admin-pm'],
    queryFn: async () => {
      const snapshot = await fetchTrackingSnapshot();
      return { occurrences: snapshot.occurrences, names: nameLookup(snapshot.users) };
    },
  });

  if (isLoading) return <LoadingSpinner label="Loading PM occurrences" />;
  if (error) return <p className="text-sm text-destructive">{(error as Error).message}</p>;

  const today = new Date().toISOString().slice(0, 10);

  return (
    <div>
      <PageHeader title="Preventive maintenance" description="Read-only occurrence list with assignees, due dates, and completions." />
      <SimpleTable
        columns={['Occurrence', 'Status', 'Due', 'Assignees', 'Completed by', 'Completed']}
        empty="No PM occurrences."
        rows={(data?.occurrences ?? []).map((row) => {
          const overdue = row.status === 'pending' && row.dueDate && row.dueDate < today;
          return [
            row.id,
            <StatusBadge key={`${row.id}-st`} value={overdue ? 'overdue' : row.status} />,
            row.dueDate || '—',
            (row.assignedTechnicianIds ?? [])
              .map((id) => data?.names[id] || id.slice(0, 8))
              .join(', ') || '—',
            row.completedById ? (
              <Link
                href={`/technicians/${row.completedById}`}
                className="text-primary underline-offset-2 hover:underline"
              >
                {data?.names[row.completedById] || row.completedById}
              </Link>
            ) : (
              '—'
            ),
            formatWhen(row.completedAt),
          ];
        })}
      />
    </div>
  );
}

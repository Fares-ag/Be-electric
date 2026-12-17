'use client';

import Link from 'next/link';
import { useQuery } from '@tanstack/react-query';
import { PageHeader } from '@/components/PageHeader';
import { SimpleTable } from '@/components/SimpleTable';
import { StatusBadge } from '@/components/StatusBadge';
import { ErrorState, LoadingSpinner } from '@/components/ui/PageStates';
import { formatWhen, summarizeParts } from '@/lib/format';
import { fetchTrackingSnapshot } from '@/lib/queries';
import { nameLookup } from '@/lib/tracking';

export default function PartsPage() {
  const { data, isLoading, error } = useQuery({
    queryKey: ['super-admin-parts'],
    queryFn: async () => {
      const snapshot = await fetchTrackingSnapshot();
      return { parts: snapshot.parts, names: nameLookup(snapshot.users) };
    },
  });

  if (isLoading) return <LoadingSpinner label="Loading parts requests" />;
  if (error) return <ErrorState message={(error as Error).message} />;

  return (
    <div>
      <PageHeader title="Parts requests" description="Read-only parts requests from the field, with items and requester." />
      <SimpleTable
        columns={[{ label: 'Parts', wrap: true }, 'Work order', 'Requested by', 'Status', 'Requested']}
        empty="No parts requests."
        rows={(data?.parts ?? []).map((row) => [
          summarizeParts(row.requestedParts),
          row.workOrderId || '—',
          row.requestedBy ? (
            <Link
              href={`/technicians/${row.requestedBy}`}
              className="text-primary underline-offset-2 hover:underline"
            >
              {data?.names[row.requestedBy] || row.requestedBy}
            </Link>
          ) : (
            '—'
          ),
          <StatusBadge key={`${row.id}-st`} value={row.status} />,
          formatWhen(row.requestedAt || row.createdAt),
        ])}
      />
    </div>
  );
}

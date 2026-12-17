'use client';

import { useQuery } from '@tanstack/react-query';
import { PageHeader } from '@/components/PageHeader';
import { SimpleTable } from '@/components/SimpleTable';
import { StatusBadge } from '@/components/StatusBadge';
import { ErrorState, LoadingSpinner } from '@/components/ui/PageStates';
import { formatWhen } from '@/lib/format';
import { fetchSupportRequests, fetchUsers } from '@/lib/queries';
import { nameLookup } from '@/lib/tracking';

export default function SupportPage() {
  const { data, isLoading, error } = useQuery({
    queryKey: ['super-admin-support'],
    queryFn: async () => {
      const [requests, users] = await Promise.all([fetchSupportRequests(), fetchUsers()]);
      return { requests, names: nameLookup(users) };
    },
  });

  if (isLoading) return <LoadingSpinner label="Loading support inbox" />;
  if (error) return <ErrorState message={(error as Error).message} />;

  return (
    <div>
      <PageHeader title="Support" description="Read-only Know How and commissioning inbox." />
      <SimpleTable
        columns={['Type', 'Status', { label: 'Summary', wrap: true }, 'Created by', 'Created']}
        empty="No support requests."
        rows={(data?.requests ?? []).map((row) => {
          const item = row as {
            id: string;
            type?: string;
            status?: string;
            summary?: string | null;
            createdBy?: string | null;
            createdAt?: string | null;
          };
          return [
            item.type || '—',
            <StatusBadge key={`${item.id}-st`} value={item.status} />,
            item.summary || '—',
            (item.createdBy && data?.names[item.createdBy]) || item.createdBy || '—',
            formatWhen(item.createdAt),
          ];
        })}
      />
    </div>
  );
}

'use client';

import { useQuery } from '@tanstack/react-query';
import { PageHeader } from '@/components/PageHeader';
import { SimpleTable } from '@/components/SimpleTable';
import { StatusBadge } from '@/components/StatusBadge';
import { ErrorState, LoadingSpinner } from '@/components/ui/PageStates';
import { fetchCompanies } from '@/lib/queries';

export default function CompaniesPage() {
  const { data, isLoading, error } = useQuery({
    queryKey: ['super-admin-companies'],
    queryFn: fetchCompanies,
  });

  if (isLoading) return <LoadingSpinner label="Loading companies" />;
  if (error) return <ErrorState message={(error as Error).message} />;

  return (
    <div>
      <PageHeader title="Companies" description="Read-only company directory." />
      <SimpleTable
        columns={['Name', { label: 'Address', truncate: true }, 'Contact', 'Phone', 'Active']}
        empty="No companies."
        rows={(data ?? []).map((row) => [
          row.name,
          row.address || '—',
          row.contactEmail || '—',
          row.contactPhone || '—',
          <StatusBadge key={row.id} value={row.isActive === false ? 'inactive' : 'completed'} label={row.isActive === false ? 'Inactive' : 'Active'} />,
        ])}
      />
    </div>
  );
}

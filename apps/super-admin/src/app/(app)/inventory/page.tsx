'use client';

import { useQuery } from '@tanstack/react-query';
import { PageHeader } from '@/components/PageHeader';
import { SimpleTable } from '@/components/SimpleTable';
import { ErrorState, LoadingSpinner } from '@/components/ui/PageStates';
import { fetchInventory } from '@/lib/queries';

export default function InventoryPage() {
  const { data, isLoading, error } = useQuery({
    queryKey: ['super-admin-inventory'],
    queryFn: fetchInventory,
  });

  if (isLoading) return <LoadingSpinner label="Loading inventory" />;
  if (error) return <ErrorState message={(error as Error).message} />;

  return (
    <div>
      <PageHeader title="Inventory" description="Read-only stock levels." />
      <SimpleTable
        columns={['Name', 'SKU', { label: 'Stock', align: 'right' }, { label: 'Min', align: 'right' }]}
        empty="No inventory items."
        rows={(data ?? []).map((row) => {
          const item = row as {
            id: string;
            name: string;
            sku?: string | null;
            currentStock?: number;
            minStock?: number;
          };
          return [item.name, item.sku || '—', item.currentStock ?? '—', item.minStock ?? '—'];
        })}
      />
    </div>
  );
}

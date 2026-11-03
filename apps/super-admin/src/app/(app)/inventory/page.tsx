'use client';

import { useQuery } from '@tanstack/react-query';
import { PageHeader } from '@/components/PageHeader';
import { SimpleTable } from '@/components/SimpleTable';
import { fetchInventory } from '@/lib/queries';

export default function InventoryPage() {
  const { data, isLoading, error } = useQuery({
    queryKey: ['super-admin-inventory'],
    queryFn: fetchInventory,
  });

  if (isLoading) return <p className="text-sm text-muted-foreground">Loading inventory…</p>;
  if (error) return <p className="text-sm text-destructive">{(error as Error).message}</p>;

  return (
    <div>
      <PageHeader title="Inventory" description="Read-only stock levels." />
      <SimpleTable
        columns={['Name', 'SKU', 'Stock', 'Min']}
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

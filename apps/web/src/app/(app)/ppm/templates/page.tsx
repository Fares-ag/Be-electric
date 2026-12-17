'use client';

import Link from 'next/link';
import { useQuery } from '@tanstack/react-query';
import { ListChecks } from 'lucide-react';
import { Card } from '@/components/ui/Card';
import { StatusBadge } from '@/components/ui/Badge';
import { DataTableShell, PageHeader } from '@/components/ui/PageStates';
import { PpmTabs } from '@/components/ppm/PpmTabs';
import { PPM_TEMPLATES_QUERY_KEY, fetchTemplates } from '@/lib/queries/ppm';

export default function PpmTemplatesPage() {
  const query = useQuery({ queryKey: PPM_TEMPLATES_QUERY_KEY, queryFn: fetchTemplates });
  const rows = query.data ?? [];
  return (
    <div className="space-y-6">
      <PageHeader
        title="Inspection checklists"
        description="Manufacturer checklists used for each charger type. A version in use is frozen; clone it to change wording."
      />
      <PpmTabs />
      <Card className="p-0 sm:p-0">
        <DataTableShell
          isLoading={query.isLoading}
          error={query.error}
          isEmpty={rows.length === 0}
          emptyTitle="No checklists"
          emptyIcon={ListChecks}
          onRetry={() => query.refetch()}
        >
          <div className="overflow-x-auto">
            <table className="table-modern w-full text-sm">
              <thead>
                <tr>
                  <th>Checklist</th>
                  <th>Code</th>
                  <th className="text-right">Version</th>
                  <th>Charger types</th>
                  <th className="text-right">Items</th>
                  <th>Status</th>
                </tr>
              </thead>
              <tbody>
                {rows.map((t) => (
                  <tr key={t.id}>
                    <td>
                      <Link href={`/ppm/templates/${t.id}`} className="font-medium text-foreground hover:text-primary hover:underline">
                        {t.name}
                      </Link>
                      <span className="block text-xs text-muted-foreground">
                        {[t.manufacturer, t.model, t.partNumber].filter(Boolean).join(' · ')}
                      </span>
                    </td>
                    <td className="font-mono text-xs">{t.code}</td>
                    <td className="text-right tabular-nums">{t.version}</td>
                    <td>{t.appliesToAssetTypes.join(', ') || '—'}</td>
                    <td className="text-right tabular-nums">{t.items?.[0]?.count ?? 0}</td>
                    <td>
                      <StatusBadge status={t.status} />
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </DataTableShell>
      </Card>
    </div>
  );
}

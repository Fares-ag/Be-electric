'use client';

import Link from 'next/link';
import { useQuery } from '@tanstack/react-query';
import { FileCheck2 } from 'lucide-react';
import { Card } from '@/components/ui/Card';
import { DataTableShell, PageHeader } from '@/components/ui/PageStates';
import { PpmStatusBadge } from '@/components/ppm/PpmStatusBadge';
import { fmtDate } from '@/components/ppm/PpmReport';
import { PPM_VISITS_QUERY_KEY, fetchVisits } from '@/lib/queries/ppm';

const AWAITING = new Set(['submitted', 'fm_reviewed']);

export default function PpmReportsPage() {
  const query = useQuery({ queryKey: PPM_VISITS_QUERY_KEY, queryFn: fetchVisits, staleTime: 30 * 1000 });
  const rows = query.data ?? [];
  const awaiting = rows.filter((r) => AWAITING.has(r.status));

  return (
    <div className="space-y-6">
      <PageHeader
        title="PPM reports"
        description="Preventive maintenance visit reports shared with your company. Open a report to review the results and sign."
      />
      {awaiting.length ? (
        <Card className="border-primary/40 bg-primary/5">
          <p className="text-sm font-medium text-foreground">
            {awaiting.length} report{awaiting.length === 1 ? ' is' : 's are'} waiting for review.
          </p>
        </Card>
      ) : null}
      <Card className="p-0 sm:p-0">
        <DataTableShell
          isLoading={query.isLoading}
          error={query.error}
          isEmpty={rows.length === 0}
          emptyTitle="No PPM reports yet"
          emptyDescription="Reports appear here once the service provider submits a visit for review."
          emptyIcon={FileCheck2}
          onRetry={() => query.refetch()}
        >
          <ul className="divide-y divide-border md:hidden">
            {rows.map((r) => (
              <li key={r.id} className="space-y-2 p-4">
                <div className="flex items-start justify-between gap-3">
                  <p className="font-medium text-foreground">{r.title}</p>
                  <PpmStatusBadge status={r.status} />
                </div>
                <p className="text-sm text-foreground">
                  {r.contractTitle}
                  <span className="block text-xs text-muted-foreground">{r.contractReference}</span>
                </p>
                <p className="text-sm text-muted-foreground">
                  {fmtDate(r.plannedStart)} – {fmtDate(r.plannedEnd)} · {r.completed}/{r.total} chargers
                </p>
                <Link
                  href={`/ppm-reports/${r.id}`}
                  className="inline-flex min-h-[44px] items-center text-sm font-medium text-primary underline-offset-2 hover:underline"
                >
                  {AWAITING.has(r.status) ? 'Review and sign' : 'Open report'}
                </Link>
              </li>
            ))}
          </ul>
          <div className="hidden overflow-x-auto md:block">
            <table className="table-modern w-full text-sm">
              <thead>
                <tr>
                  <th>Visit</th>
                  <th>Contract</th>
                  <th>Dates</th>
                  <th className="text-right">Chargers</th>
                  <th>Status</th>
                  <th />
                </tr>
              </thead>
              <tbody>
                {rows.map((r) => (
                  <tr key={r.id}>
                    <td className="font-medium text-foreground">{r.title}</td>
                    <td>
                      <span className="block text-foreground">{r.contractTitle}</span>
                      <span className="text-xs text-muted-foreground">{r.contractReference}</span>
                    </td>
                    <td className="whitespace-nowrap">
                      {fmtDate(r.plannedStart)} – {fmtDate(r.plannedEnd)}
                    </td>
                    <td className="text-right tabular-nums">
                      {r.completed}/{r.total}
                    </td>
                    <td>
                      <PpmStatusBadge status={r.status} />
                    </td>
                    <td className="text-right">
                      <Link
                        href={`/ppm-reports/${r.id}`}
                        className="whitespace-nowrap text-sm font-medium text-primary underline-offset-2 hover:underline"
                      >
                        {AWAITING.has(r.status) ? 'Review and sign' : 'Open report'}
                      </Link>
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

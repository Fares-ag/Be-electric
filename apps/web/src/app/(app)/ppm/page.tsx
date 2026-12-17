'use client';

import Link from 'next/link';
import { useQuery } from '@tanstack/react-query';
import { Plus, ShieldCheck } from 'lucide-react';
import { ppmNextStep } from '@beelectric/supabase';
import { Card } from '@/components/ui/Card';
import { DataTableShell, PageHeader } from '@/components/ui/PageStates';
import { PpmStatusBadge } from '@/components/ppm/PpmStatusBadge';
import { PpmTabs } from '@/components/ppm/PpmTabs';
import { fmtDate } from '@/components/ppm/PpmReport';
import { PPM_VISITS_QUERY_KEY, fetchVisits } from '@/lib/queries/ppm';

export default function PpmVisitsPage() {
  const query = useQuery({ queryKey: PPM_VISITS_QUERY_KEY, queryFn: fetchVisits, staleTime: 30 * 1000 });
  const rows = query.data ?? [];

  return (
    <div className="space-y-6">
      <PageHeader
        title="PPM visits"
        description="Contract preventive maintenance visits: checklist results per charger, review and client sign-off."
        actions={
          <Link
            href="/ppm/new"
            className="inline-flex h-9 items-center gap-1.5 rounded-lg bg-primary px-4 text-sm font-medium text-primary-foreground shadow-button-primary hover:bg-primary-hover"
          >
            <Plus className="h-4 w-4" aria-hidden />
            Plan visit
          </Link>
        }
      />
      <PpmTabs />
      <Card className="p-0 sm:p-0">
        <DataTableShell
          isLoading={query.isLoading}
          error={query.error}
          isEmpty={rows.length === 0}
          emptyTitle="No PPM visits yet"
          emptyDescription="Create a service contract, then plan its first visit."
          emptyIcon={ShieldCheck}
          onRetry={() => query.refetch()}
          errorHint="If this says the function does not exist, the PPM database migration has not been applied yet."
        >
          <div className="overflow-x-auto">
            <table className="table-modern w-full text-sm">
              <thead>
                <tr>
                  <th>Visit</th>
                  <th>Contract</th>
                  <th>Progress</th>
                  <th className="text-right">Fails</th>
                  <th>Status</th>
                </tr>
              </thead>
              <tbody>
                {rows.map((r) => {
                  const done = r.completed + r.cancelled;
                  const pct = r.total ? Math.round((done / r.total) * 100) : 0;
                  const step = ppmNextStep(
                    { status: r.status as never },
                    {
                      clientCompanyId: r.clientCompanyName,
                      endClientCompanyId: r.endClientCompanyName ?? '',
                      clientCompanyName: r.clientCompanyName,
                      endClientCompanyName: r.endClientCompanyName,
                    }
                  );
                  return (
                    <tr key={r.id}>
                      <td className="min-w-[9rem]">
                        <Link href={`/ppm/${r.id}`} className="font-medium text-foreground hover:text-primary hover:underline">
                          {r.title}
                        </Link>
                        <span className="mt-0.5 block whitespace-nowrap text-xs text-muted-foreground">
                          {fmtDate(r.plannedStart)} – {fmtDate(r.plannedEnd)}
                        </span>
                      </td>
                      <td className="min-w-[11rem]">
                        <span className="block text-foreground">{r.contractTitle}</span>
                        <span className="block whitespace-nowrap text-xs text-muted-foreground">
                          {r.contractReference}
                          {r.endClientCompanyName ? ` · ${r.endClientCompanyName}` : ''}
                        </span>
                      </td>
                      <td className="min-w-[9rem]">
                        <div className="flex items-center gap-2">
                          <div className="h-1.5 flex-1 overflow-hidden rounded-full bg-muted" aria-hidden>
                            <div className="h-full rounded-full bg-primary" style={{ width: `${pct}%` }} />
                          </div>
                          <span className="tabular-nums text-xs text-muted-foreground">
                            {r.completed}/{r.total}
                          </span>
                        </div>
                      </td>
                      <td className={`text-right tabular-nums ${r.failed ? 'font-semibold text-red-700' : ''}`}>{r.failed}</td>
                      <td className="min-w-[11rem]">
                        <PpmStatusBadge status={r.status} />
                        <span className="mt-1 block text-xs text-muted-foreground">{step.label}</span>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </DataTableShell>
      </Card>
    </div>
  );
}

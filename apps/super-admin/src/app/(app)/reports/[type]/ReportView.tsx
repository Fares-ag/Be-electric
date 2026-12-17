'use client';

import { Suspense, useMemo } from 'react';
import { DataNotice } from '@/components/exec/DataNotice';
import { FilterBar } from '@/components/exec/FilterBar';
import { REPORT_BUILDERS } from '@/components/reports/builders';
import { ReportShell } from '@/components/reports/ReportShell';
import { ErrorState, LoadingSpinner } from '@/components/ui/PageStates';
import { findReport, type ReportId } from '@/lib/reports';
import { useScope, useScopedDataset } from '@/lib/use-executive';

export function ReportView({ type }: { type: ReportId }) {
  return (
    <Suspense fallback={<LoadingSpinner label="Loading report" />}>
      <ReportBody type={type} />
    </Suspense>
  );
}

function ReportBody({ type }: { type: ReportId }) {
  const scope = useScope();
  const { data, full, isLoading, error, refetch, isFetching } = useScopedDataset(scope.companyId);
  const meta = findReport(type);

  const built = useMemo(() => {
    if (!data || !full) return null;
    const companyName = scope.companyId ? full.companies.find((c) => c.id === scope.companyId)?.name ?? null : null;
    const now = new Date();
    return {
      now,
      companyName,
      report: REPORT_BUILDERS[type]({ data, full, period: scope.period, companyId: scope.companyId, companyName, now }),
    };
  }, [data, full, scope.companyId, scope.period, type]);

  if (isLoading) return <LoadingSpinner label="Loading report" />;
  if (error) return <ErrorState message={(error as Error).message} />;
  if (!built || !full || !meta) return null;

  return (
    <ReportShell
      title={built.report.title ?? meta.title}
      scopeLabel={`${built.companyName ?? 'All clients'} · ${scope.period.label}`}
      generatedAt={built.now}
      csv={built.report.csv}
      filters={
        <>
          <FilterBar
            preset={scope.preset}
            period={scope.period}
            companyId={scope.companyId}
            companies={full.companies}
            onChange={scope.update}
            fetchedAt={full.fetchedAt}
            onRefresh={() => void refetch()}
            refreshing={isFetching}
          />
          <DataNotice warnings={full.warnings} />
        </>
      }
    >
      {built.report.body}
    </ReportShell>
  );
}

'use client';

import { Suspense, useMemo } from 'react';
import Link from 'next/link';
import { FileText } from 'lucide-react';
import { PageHeader } from '@/components/PageHeader';
import { SectionTitle } from '@/components/SectionTitle';
import { SimpleTable } from '@/components/SimpleTable';
import { Card } from '@/components/ui/Card';
import { ErrorState, LoadingSpinner } from '@/components/ui/PageStates';
import { BarList } from '@/components/exec/BarList';
import { DataNotice } from '@/components/exec/DataNotice';
import { FilterBar } from '@/components/exec/FilterBar';
import { InsightList } from '@/components/exec/InsightList';
import { StatTile } from '@/components/exec/StatTile';
import { SERIES_COLORS, TrendChart } from '@/components/exec/TrendChart';
import { delta, executiveModel } from '@/lib/analytics';
import { formatAgo, formatCurrency, formatHours, formatMinutes, formatNumber, formatPercent } from '@/lib/format';
import { useScope, useScopedDataset } from '@/lib/use-executive';

export default function ExecutivePage() {
  return (
    <Suspense fallback={<LoadingSpinner label="Loading executive dashboard" />}>
      <ExecutiveDashboard />
    </Suspense>
  );
}

const pts = (change: number) => `${Math.round(change * 100)} pts`;

function ExecutiveDashboard() {
  const scope = useScope();
  const { data, full, isLoading, error, refetch, isFetching } = useScopedDataset(scope.companyId);
  const model = useMemo(() => (data ? executiveModel(data, scope.period, new Date()) : null), [data, scope.period]);

  if (isLoading) return <LoadingSpinner label="Loading executive dashboard" />;
  if (error) return <ErrorState message={(error as Error).message} />;
  if (!data || !full || !model) return null;

  const { current, previous, snap } = model;
  const companyName = scope.companyId ? full.companies.find((c) => c.id === scope.companyId)?.name : null;
  const q = scope.scopeQuery;

  return (
    <div>
      <PageHeader
        title="Executive dashboard"
        description={`${companyName ? `${companyName} · ` : ''}${scope.period.label}. Every figure compares with the period before it.`}
        actions={
          <Link
            href={`/reports/executive${q}`}
            className="inline-flex h-9 items-center gap-2 rounded-lg bg-primary px-4 text-sm font-medium text-primary-foreground shadow-button-primary transition-colors hover:bg-primary-hover"
          >
            <FileText className="h-4 w-4" aria-hidden />
            Executive report
          </Link>
        }
      />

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
      <DataNotice warnings={data.warnings} />

      <SectionTitle title="This period" description="Work opened and closed between the dates above." />
      <div className="mb-8 grid grid-cols-2 gap-3 sm:gap-4 lg:grid-cols-4">
        <StatTile
          label="Work orders created"
          value={formatNumber(current.created)}
          delta={delta(current.created, previous.created)}
          goodWhen="neither"
          href={`/reports/work-orders${q}`}
        />
        <StatTile
          label="Completed"
          value={formatNumber(current.completed)}
          delta={delta(current.completed, previous.completed)}
          href={`/reports/work-orders${q}`}
        />
        <StatTile
          label="Completion rate"
          value={formatPercent(current.completionRate)}
          delta={delta(current.completionRate, previous.completionRate)}
          formatChange={pts}
          hint="Of new work, already done"
        />
        <StatTile
          label="Median time to resolve"
          value={formatHours(current.medianResolutionHours)}
          delta={delta(current.medianResolutionHours, previous.medianResolutionHours)}
          goodWhen="down"
          formatChange={formatHours}
          hint={current.avgResolutionHours != null ? `Average ${formatHours(current.avgResolutionHours)}` : 'Nothing completed yet'}
        />
        <StatTile
          label="First response"
          value={formatHours(current.avgFirstResponseHours)}
          delta={delta(current.avgFirstResponseHours, previous.avgFirstResponseHours)}
          goodWhen="down"
          formatChange={formatHours}
          hint="Average time to assign"
        />
        <StatTile
          label="Escalations raised"
          value={formatNumber(current.escalationsRaised)}
          delta={delta(current.escalationsRaised, previous.escalationsRaised)}
          goodWhen="down"
          href={`/reports/escalations${q}`}
        />
        <StatTile
          label="PM compliance"
          value={formatPercent(current.pmCompliance)}
          delta={delta(current.pmCompliance, previous.pmCompliance)}
          formatChange={pts}
          hint={current.pmDue ? `${current.pmOnTime} of ${current.pmDue} done on time` : 'No PM due in this period'}
          href={`/reports/maintenance${q}`}
        />
        <StatTile
          label="Recorded cost"
          value={formatCurrency(current.cost)}
          delta={delta(current.cost, previous.cost)}
          goodWhen="neither"
          formatChange={(value) => formatCurrency(value)}
          hint={current.cost == null ? 'No costs recorded yet' : 'Completed work orders'}
        />
      </div>

      <SectionTitle title="Right now" description="Live state of the operation, whatever the period." />
      <div className="mb-8 grid grid-cols-2 gap-3 sm:gap-4 md:grid-cols-3 xl:grid-cols-6">
        <StatTile label="Open work orders" value={formatNumber(snap.openBacklog)} href="/work-orders?state=open" hint={snap.unassignedOpen ? `${snap.unassignedOpen} unassigned` : 'All assigned'} />
        <StatTile label="Open over 7 days" value={formatNumber(snap.openOver7Days)} href="/work-orders?state=open&age=7" hint={`${snap.openOver30Days} over 30 days`} />
        <StatTile label="Open escalations" value={formatNumber(snap.openEscalations)} href="/escalations" hint={`${snap.thirdLevelEscalations} at level 3`} />
        <StatTile label="Chargers with open work" value={formatNumber(snap.chargersWithOpenWork)} href="/chargers?open=1" hint={`of ${formatNumber(snap.chargers)} chargers`} />
        <StatTile label="Technicians on jobs" value={formatNumber(snap.techniciansOnOpenWork)} href="/technicians" hint={`of ${formatNumber(snap.technicians)} technicians`} />
        <StatTile label="Overdue PM" value={formatNumber(snap.pmOverdue)} href="/pm" hint={`${snap.pendingParts} parts pending`} />
      </div>

      <Card className="mb-4 min-w-0">
        <SectionTitle title="Needs attention" />
        <InsightList items={model.insights} columns />
      </Card>

      <Card className="mb-8 min-w-0">
        <SectionTitle title="Work orders over time" description={`Created and completed per ${scope.period.bucket}.`} />
        <TrendChart
          labels={model.trend.map((point) => point.label)}
          series={[
            { key: 'created', label: 'Created', color: SERIES_COLORS.created, values: model.trend.map((p) => p.created) },
            { key: 'completed', label: 'Completed', color: SERIES_COLORS.completed, values: model.trend.map((p) => p.completed) },
          ]}
          ariaLabel={`Work orders created and completed per ${scope.period.bucket}: ${current.created} created, ${current.completed} completed in total.`}
        />
      </Card>

      <div className="mb-8 grid grid-cols-1 gap-4 md:grid-cols-3">
        <Card className="min-w-0">
          <SectionTitle title="Open work by age" />
          <BarList items={model.aging} emptyLabel="No open work orders." />
        </Card>
        <Card className="min-w-0">
          <SectionTitle title="Open escalations by level" />
          <BarList items={model.openEscalationsByLevel} emptyLabel="No open escalations." hrefFor={() => '/escalations'} />
        </Card>
        <Card className="min-w-0">
          <SectionTitle title="New work by category" />
          <BarList items={model.createdByCategory} limit={6} />
        </Card>
      </div>

      <SectionTitle
        title="Clients"
        description="Sorted by open work. Open a client to see its full report."
        actions={
          <Link href={`/reports/clients${q}`} className="text-sm font-medium text-primary underline-offset-2 hover:underline">
            Client report
          </Link>
        }
      />
      <div className="mb-8">
        <SimpleTable
          columns={[{ label: 'Client', truncate: true }, { label: 'Chargers', align: 'right' }, { label: 'Created', align: 'right' }, { label: 'Completed', align: 'right' }, { label: 'Open', align: 'right' }, { label: 'Escalations', align: 'right' }, { label: 'Avg resolve', align: 'right' }]}
          empty="No clients."
          rows={model.companies.slice(0, 8).map((row) => [
            <Link key={row.id} href={`/reports/clients?${new URLSearchParams({ ...Object.fromEntries(scope.params), company: row.id })}`} className="font-medium text-foreground hover:text-primary hover:underline">
              {row.name}
            </Link>,
            formatNumber(row.chargers),
            formatNumber(row.created),
            formatNumber(row.completed),
            formatNumber(row.open),
            formatNumber(row.openEscalations),
            formatHours(row.avgResolutionHours),
          ])}
        />
      </div>

      <div className="grid grid-cols-1 gap-8 2xl:grid-cols-2 2xl:gap-4">
        <div className="min-w-0">
          <SectionTitle
            title="Technicians"
            actions={
              <Link href={`/reports/technicians${q}`} className="text-sm font-medium text-primary underline-offset-2 hover:underline">
                Technician report
              </Link>
            }
          />
          <SimpleTable
            columns={[{ label: 'Technician', truncate: true }, { label: 'Completed', align: 'right' }, { label: 'Open', align: 'right' }, { label: 'Labour', align: 'right' }, 'Last active']}
            empty="No technicians."
            rows={model.technicians.slice(0, 6).map((row) => [
              <Link key={row.id} href={`/technicians/${row.id}`} className="font-medium text-foreground hover:text-primary hover:underline">
                {row.name}
              </Link>,
              formatNumber(row.completed),
              formatNumber(row.open),
              formatMinutes(row.laborMinutes),
              formatAgo(row.lastActivity),
            ])}
          />
        </div>
        <div className="min-w-0">
          <SectionTitle
            title="Chargers with the most work"
            actions={
              <Link href={`/reports/chargers${q}`} className="text-sm font-medium text-primary underline-offset-2 hover:underline">
                Charger report
              </Link>
            }
          />
          <SimpleTable
            columns={[{ label: 'Charger', truncate: true }, { label: 'Client', truncate: true }, { label: 'Work orders', align: 'right' }, { label: 'Open', align: 'right' }]}
            empty="No chargers."
            rows={model.chargers
              .filter((row) => row.workOrders > 0 || row.open > 0)
              .slice(0, 6)
              .map((row) => [
                <span key={row.asset.id} className="font-medium">{row.asset.name || row.asset.id.slice(0, 8)}</span>,
                row.companyName,
                formatNumber(row.workOrders),
                formatNumber(row.open),
              ])}
          />
        </div>
      </div>
    </div>
  );
}

'use client';

import Link from 'next/link';
import { useMemo, useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { PPM_STATUS_LABELS, type PpmVisitStatus } from '@beelectric/supabase';
import { PageHeader } from '@/components/PageHeader';
import { SectionTitle } from '@/components/SectionTitle';
import { SimpleTable } from '@/components/SimpleTable';
import { StatusBadge } from '@/components/StatusBadge';
import { StatTile } from '@/components/exec/StatTile';
import { ErrorState, LoadingSpinner } from '@/components/ui/PageStates';
import { formatDate, formatMinutes, formatNumber, formatPercent } from '@/lib/format';
import {
  contractCompliance,
  daysUntil,
  fetchPpmExecData,
  inspectionMinutes,
  mostFailedItems,
  supplyByCharger,
} from '@/lib/ppm-exec';

const fmtV = (v: number | null) => (v == null ? '—' : `${v.toFixed(1)} V`);
const fmtPct = (v: number | null) => (v == null ? '—' : `${v.toFixed(2)}%`);
const FREQUENCY_LABELS: Record<string, string> = {
  monthly: 'Monthly',
  quarterly: 'Quarterly',
  semiAnnually: 'Semi-annual',
  annually: 'Annual',
};
const frequencyLabel = (v: string | null) => (v ? FREQUENCY_LABELS[v] ?? v.charAt(0).toUpperCase() + v.slice(1) : '—');
const SUPPLY_PREVIEW = 10;

export default function PpmCompliancePage() {
  const { data, isLoading, error } = useQuery({ queryKey: ['super-admin-ppm'], queryFn: fetchPpmExecData, staleTime: 60_000 });
  const today = new Date().toISOString().slice(0, 10);
  const [showAllSupply, setShowAllSupply] = useState(false);

  const model = useMemo(() => {
    if (!data) return null;
    const compliance = contractCompliance(data.contracts, data.visits, today);
    const failed = mostFailedItems(data.failed, data.occurrences);
    const supply = supplyByCharger(data.readings, data.occurrences);
    const pace = inspectionMinutes(data.occurrences);
    const instruments = data.instruments
      .filter((i) => i.isActive)
      .map((i) => ({ ...i, days: daysUntil(i.calibrationDue, today) }))
      .sort((a, b) => (a.days ?? 9999) - (b.days ?? 9999));
    const completed = data.occurrences.filter((o) => o.status === 'completed').length;
    const awaiting = data.visits.filter((v) => v.status === 'submitted' || v.status === 'fm_reviewed');
    const upcoming = compliance
      .filter((c) => c.contract.status === 'active' && c.nextDue)
      .sort((a, b) => (a.nextDue ?? '').localeCompare(b.nextDue ?? ''));
    return { compliance, failed, supply, pace, instruments, completed, awaiting, upcoming };
  }, [data, today]);

  if (isLoading) return <LoadingSpinner label="Loading PPM compliance" />;
  if (error) {
    return (
      <ErrorState
        message={`${(error as Error).message}. If this mentions a missing table or function, the PPM migration is not applied yet.`}
      />
    );
  }
  if (!data || !model) return null;

  const activeContracts = data.contracts.filter((c) => c.status === 'active').length;
  const expiring = model.instruments.filter((i) => i.days != null && i.days <= 30).length;
  const worstImbalance = model.supply[0]?.phaseImbalancePct ?? null;

  return (
    <div className="space-y-8">
      <PageHeader
        title="PPM compliance"
        description="Contract preventive maintenance across every client: visits due and signed off, recurring defects, supply quality and instrument calibration."
      />

      <div className="grid grid-cols-2 gap-3 sm:gap-4 lg:grid-cols-4">
        <StatTile label="Active contracts" value={formatNumber(activeContracts)} hint={`${data.visits.length} visit${data.visits.length === 1 ? '' : 's'} recorded`} />
        <StatTile
          label="Awaiting client signature"
          value={formatNumber(model.awaiting.length)}
          hint={model.awaiting[0] ? `Oldest: ${model.awaiting[model.awaiting.length - 1].title}` : 'Nothing waiting'}
        />
        <StatTile label="Charger inspections" value={formatNumber(model.completed)} hint={`${data.failed.length} failed checks or readings`} />
        <StatTile
          label="Instruments due ≤ 30 days"
          value={formatNumber(expiring)}
          hint={model.instruments[0]?.calibrationDue ? `Next: ${formatDate(model.instruments[0].calibrationDue)}` : 'No instruments'}
        />
      </div>

      <section>
        <SectionTitle title="Contract compliance" />
        <SimpleTable
          columns={['Contract', 'Client', 'Frequency', 'Signed off / due', 'Next visit due']}
          empty="No contracts yet."
          rows={model.compliance.map((c) => [
            <span key="c">
              <span className="block font-medium text-foreground">{c.contract.reference}</span>
              <span className="text-xs text-muted-foreground">{c.contract.title}</span>
            </span>,
            <span key="cl">
              {c.contract.endClientName ?? '—'}
              {c.contract.clientName ? <span className="block text-xs text-muted-foreground">via {c.contract.clientName}</span> : null}
            </span>,
            frequencyLabel(c.contract.visitFrequency),
            <span key="s" className="whitespace-nowrap">
              {formatNumber(c.done)} of {formatNumber(c.expected)}
              {c.compliance == null ? '' : ` · ${formatPercent(c.compliance)}`}
              {c.awaiting ? (
                <span className="block text-xs text-muted-foreground">{formatNumber(c.awaiting)} awaiting review</span>
              ) : null}
            </span>,
            <span key="n" className={c.overdue ? 'font-semibold text-red-700' : ''}>
              {formatDate(c.nextDue)}
              {c.overdue ? ' · overdue' : ''}
            </span>,
          ])}
        />
      </section>

      <section>
        <SectionTitle title="Visits" />
        <SimpleTable
          columns={['Visit', 'Contract', 'Dates', 'Chargers', 'Fails', 'Status', 'Report']}
          empty="No PPM visits yet."
          rows={data.visits.map((v) => [
            v.title,
            <span key="c">
              {v.contractReference}
              <span className="block text-xs text-muted-foreground">{v.endClientCompanyName}</span>
            </span>,
            `${formatDate(v.plannedStart)} – ${formatDate(v.plannedEnd)}`,
            `${v.completed}/${v.total}`,
            formatNumber(v.failed),
            <StatusBadge key="s" value={v.status} label={PPM_STATUS_LABELS[v.status as PpmVisitStatus] ?? v.status} />,
            <Link key="r" href={`/ppm/${v.id}`} className="text-primary underline-offset-2 hover:underline">
              Open report
            </Link>,
          ])}
        />
      </section>

      <div className="grid gap-8 2xl:grid-cols-2">
        <section className="min-w-0">
          <SectionTitle title="Most failed checks" />
          <SimpleTable
            columns={['Item', 'Checklist', 'Fails', 'Chargers']}
            empty="No failed checks recorded."
            rows={model.failed.slice(0, 15).map((f) => [
              <span key="i">
                <span className="font-medium">{f.itemCode}</span> {f.prompt}
                {f.safetyCritical ? <span className="ml-1 text-[10px] font-semibold uppercase text-red-700">Safety</span> : null}
              </span>,
              f.templateName ?? '—',
              formatNumber(f.count),
              formatNumber(f.chargers),
            ])}
          />
        </section>

        <section className="min-w-0">
          <SectionTitle title="Test instruments" />
          <SimpleTable
            columns={['Instrument', 'Serial', 'Certificate', 'Calibration due']}
            empty="No instruments registered."
            rows={model.instruments.map((i) => [
              i.name,
              i.serialNumber,
              i.certificateNumber ?? '—',
              <span
                key="d"
                className={
                  i.days != null && i.days < 0 ? 'font-semibold text-red-700' : i.days != null && i.days <= 30 ? 'font-semibold text-amber-700' : ''
                }
              >
                {formatDate(i.calibrationDue)}
                {i.days != null ? (i.days < 0 ? ' · expired' : ` · ${i.days} days`) : ''}
              </span>,
            ])}
          />
        </section>
      </div>

      <section>
        <SectionTitle title="Supply voltage by charger (latest visit)" />
        <p className="mb-3 max-w-3xl text-sm text-muted-foreground">
          Sorted by phase imbalance (largest deviation from the average, as a share of it). Above 2% deserves a look; the change column
          compares the average line voltage with the previous visit.
          {worstImbalance != null ? ` Worst at present: ${worstImbalance.toFixed(2)}%.` : ''}
        </p>
        <SimpleTable
          columns={['Charger', 'Measured', 'Avg L–L', 'L–L imbalance', 'Avg L–N', 'L–N imbalance', 'Change vs previous']}
          empty="No voltage readings recorded yet."
          rows={(showAllSupply ? model.supply : model.supply.slice(0, SUPPLY_PREVIEW)).map((s) => [
            s.label,
            formatDate(s.at),
            fmtV(s.phaseAvg),
            <span key="i" className={(s.phaseImbalancePct ?? 0) > 2 ? 'font-semibold text-red-700' : ''}>
              {fmtPct(s.phaseImbalancePct)}
            </span>,
            fmtV(s.neutralAvg),
            fmtPct(s.neutralImbalancePct),
            s.previousPhaseAvg != null && s.phaseAvg != null ? `${(s.phaseAvg - s.previousPhaseAvg).toFixed(1)} V` : 'First visit',
          ])}
        />
        {model.supply.length > SUPPLY_PREVIEW ? (
          <button
            type="button"
            onClick={() => setShowAllSupply((v) => !v)}
            className="mt-3 min-h-[44px] text-sm font-medium text-primary underline-offset-2 hover:underline"
          >
            {showAllSupply ? `Show the ${SUPPLY_PREVIEW} largest only` : `Show all ${formatNumber(model.supply.length)} chargers`}
          </button>
        ) : null}
      </section>

      <div className="grid gap-8 xl:grid-cols-2">
        <section className="min-w-0">
          <SectionTitle title="Upcoming visits" />
          <SimpleTable
            columns={['Contract', 'Client', 'Next visit due']}
            empty="No active contracts."
            rows={model.upcoming.map((c) => [
              c.contract.reference,
              c.contract.endClientName ?? '—',
              <span key="d" className={c.overdue ? 'font-semibold text-red-700' : ''}>
                {formatDate(c.nextDue)}
                {c.overdue ? ' · overdue' : ''}
              </span>,
            ])}
          />
        </section>
        <section className="min-w-0">
          <SectionTitle title="Time per charger" />
          <div className="rounded-xl border border-border bg-card p-5 text-sm">
            {model.pace.count ? (
              <p className="text-foreground">
                Median <span className="font-semibold">{formatMinutes(model.pace.median)}</span>, average{' '}
                <span className="font-semibold">{formatMinutes(model.pace.average)}</span> from opening the checklist to submitting it,
                across {formatNumber(model.pace.count)} app inspections.
              </p>
            ) : (
              <p className="text-muted-foreground">
                Appears once technicians record inspections in the app. Inspections imported from paper reports have no start time.
              </p>
            )}
          </div>
        </section>
      </div>
    </div>
  );
}

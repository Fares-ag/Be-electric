import Link from 'next/link';
import { BarList } from '@/components/exec/BarList';
import { InsightList } from '@/components/exec/InsightList';
import { SERIES_COLORS, TrendChart } from '@/components/exec/TrendChart';
import { StatusBadge } from '@/components/StatusBadge';
import { labelForEvent } from '@/lib/activity-events';
import {
  ageDays,
  chargerRows,
  countBy,
  delta,
  escalationRows,
  executiveModel,
  firstResponseHours,
  humanize,
  resolutionHours,
  technicianIdsFor,
  technicianRows,
  workOrderCost,
  type Delta,
  type ExecutiveModel,
} from '@/lib/analytics';
import type { ExecWorkOrder, ExecutiveDataset } from '@/lib/executive-data';
import {
  formatCurrency,
  formatDate,
  formatHours,
  formatMinutes,
  formatNumber,
  formatPercent,
  formatWhen,
  summarizeParts,
} from '@/lib/format';
import { inRange, type Period } from '@/lib/period';
import type { ReportId } from '@/lib/reports';
import { nameLookup } from '@/lib/tracking';
import { Figure, FigureGrid, ReportSection, ReportTable, type CsvSpec } from './ReportShell';

export type ReportContext = {
  /** Scoped to the chosen client, when there is one. */
  data: ExecutiveDataset;
  /** Everything, for names and lookups. */
  full: ExecutiveDataset;
  period: Period;
  companyId: string | null;
  companyName: string | null;
  now: Date;
};

export type BuiltReport = { title?: string; body: React.ReactNode; csv: CsvSpec[] };

const plain = (value?: string | null) => value || 'Not set';
const DAY_MS = 86_400_000;

function lookups(ctx: ReportContext) {
  const names = nameLookup(ctx.full.users);
  const companies = new Map(ctx.full.companies.map((company) => [company.id, company.name]));
  const assets = new Map(ctx.full.assets.map((asset) => [asset.id, asset]));
  const workOrders = new Map(ctx.full.workOrders.map((wo) => [wo.id, wo]));
  const companyIdOf = (wo: ExecWorkOrder) => wo.companyId ?? (wo.assetId ? assets.get(wo.assetId)?.companyId ?? null : null);
  return {
    names,
    ticket: (wo: ExecWorkOrder) => wo.ticketNumber || wo.id.slice(0, 8),
    techNames: (wo: ExecWorkOrder) => technicianIdsFor(wo).map((id) => names[id] || id.slice(0, 8)).join(', ') || '—',
    clientOf: (wo: ExecWorkOrder) => {
      const id = companyIdOf(wo);
      return id ? companies.get(id) ?? '—' : '—';
    },
    chargerOf: (assetId?: string | null) => (assetId ? assets.get(assetId)?.name || assetId.slice(0, 8) : '—'),
    companyName: (id?: string | null) => (id ? companies.get(id) ?? '—' : '—'),
    workOrder: (id?: string | null) => (id ? workOrders.get(id) : undefined),
    person: (id?: string | null) => (id ? names[id] || id.slice(0, 8) : '—'),
  };
}

function changeText(d: Delta | null, kind: 'count' | 'percent' | 'hours' | 'currency'): string {
  if (!d) return '—';
  if (d.change === 0) return 'No change';
  const sign = d.change > 0 ? '+' : '−';
  const abs = Math.abs(d.change);
  if (kind === 'percent') return `${sign}${Math.round(abs * 100)} pts`;
  if (kind === 'hours') return `${sign}${formatHours(abs)}`;
  if (kind === 'currency') return `${sign}${formatCurrency(abs)}`;
  return d.pct != null ? `${sign}${formatNumber(abs)} (${sign}${Math.round(Math.abs(d.pct) * 100)}%)` : `${sign}${formatNumber(abs)}`;
}

function trendChart(model: ExecutiveModel, period: Period) {
  return (
    <TrendChart
      labels={model.trend.map((point) => point.label)}
      series={[
        { key: 'created', label: 'Created', color: SERIES_COLORS.created, values: model.trend.map((p) => p.created) },
        { key: 'completed', label: 'Completed', color: SERIES_COLORS.completed, values: model.trend.map((p) => p.completed) },
      ]}
      ariaLabel={`Work orders created and completed per ${period.bucket}.`}
    />
  );
}

function BreakdownGrid({ children }: { children: React.ReactNode }) {
  return <div className="grid grid-cols-1 gap-8 md:grid-cols-2 print:grid-cols-2">{children}</div>;
}

function Breakdown({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <div className="min-w-0 break-inside-avoid">
      <h3 className="mb-3 text-sm font-semibold text-foreground">{title}</h3>
      {children}
    </div>
  );
}

// ---------------------------------------------------------------- executive

function executiveReport(ctx: ReportContext): BuiltReport {
  const m = executiveModel(ctx.data, ctx.period, ctx.now);
  const { current: c, previous: p, snap } = m;
  const metrics: Array<{ label: string; cur: number | null; prev: number | null; kind: 'count' | 'percent' | 'hours' | 'currency' }> = [
    { label: 'Work orders created', cur: c.created, prev: p.created, kind: 'count' },
    { label: 'Work orders completed', cur: c.completed, prev: p.completed, kind: 'count' },
    { label: 'Completion rate of new work', cur: c.completionRate, prev: p.completionRate, kind: 'percent' },
    { label: 'Median time to resolve', cur: c.medianResolutionHours, prev: p.medianResolutionHours, kind: 'hours' },
    { label: 'Average time to resolve', cur: c.avgResolutionHours, prev: p.avgResolutionHours, kind: 'hours' },
    { label: 'Average first response', cur: c.avgFirstResponseHours, prev: p.avgFirstResponseHours, kind: 'hours' },
    { label: 'Escalations raised', cur: c.escalationsRaised, prev: p.escalationsRaised, kind: 'count' },
    { label: 'Escalations resolved', cur: c.escalationsResolved, prev: p.escalationsResolved, kind: 'count' },
    { label: 'PM due', cur: c.pmDue, prev: p.pmDue, kind: 'count' },
    { label: 'PM compliance (on time)', cur: c.pmCompliance, prev: p.pmCompliance, kind: 'percent' },
    { label: 'Parts requests', cur: c.partsRequested, prev: p.partsRequested, kind: 'count' },
    { label: 'Technicians active', cur: c.activeTechnicians, prev: p.activeTechnicians, kind: 'count' },
    { label: 'Recorded cost (QAR)', cur: c.cost, prev: p.cost, kind: 'currency' },
  ];
  const fmt = (value: number | null, kind: string) =>
    kind === 'percent' ? formatPercent(value) : kind === 'hours' ? formatHours(value) : kind === 'currency' ? formatCurrency(value) : formatNumber(value);

  const summary = [
    `${formatNumber(c.created)} work orders were opened and ${formatNumber(c.completed)} completed in this period`,
    c.completionRate != null ? `, and ${formatPercent(c.completionRate)} of the new work is already done.` : '.',
    c.medianResolutionHours != null ? ` The median job took ${formatHours(c.medianResolutionHours)} from report to completion.` : '',
    ` ${formatNumber(snap.openBacklog)} work orders are open now, ${formatNumber(snap.openOver7Days)} of them for more than a week,`,
    ` and ${formatNumber(snap.openEscalations)} escalations are unresolved (${formatNumber(snap.thirdLevelEscalations)} at level 3).`,
  ].join('');

  return {
    body: (
      <>
        <ReportSection title="Summary" avoidBreak>
          <p className="max-w-3xl text-sm leading-6 text-foreground">{summary}</p>
          <FigureGrid className="mt-5">
            <Figure label="Created" value={formatNumber(c.created)} hint={`${changeText(delta(c.created, p.created), 'count')} vs before`} />
            <Figure label="Completed" value={formatNumber(c.completed)} hint={`${changeText(delta(c.completed, p.completed), 'count')} vs before`} />
            <Figure label="Median time to resolve" value={formatHours(c.medianResolutionHours)} hint={`${changeText(delta(c.medianResolutionHours, p.medianResolutionHours), 'hours')} vs before`} />
            <Figure label="PM compliance" value={formatPercent(c.pmCompliance)} hint={c.pmDue ? `${c.pmOnTime} of ${c.pmDue} on time` : 'No PM due'} />
          </FigureGrid>
        </ReportSection>

        <ReportSection title="Key figures" description="This period against the period of the same length before it." avoidBreak>
          <ReportTable
            columns={['Metric', { label: 'This period', align: 'right' }, { label: 'Previous period', align: 'right' }, { label: 'Change', align: 'right' }]}
            empty="No figures."
            rows={metrics.map((row) => [row.label, fmt(row.cur, row.kind), fmt(row.prev, row.kind), changeText(delta(row.cur, row.prev), row.kind)])}
          />
        </ReportSection>

        <ReportSection title="Right now" description="Live state when this report was generated." avoidBreak>
          <FigureGrid className="lg:grid-cols-3 print:grid-cols-3">
            <Figure label="Open work orders" value={formatNumber(snap.openBacklog)} hint={`${snap.unassignedOpen} unassigned, ${snap.pausedOpen} paused`} />
            <Figure label="Open over 7 days" value={formatNumber(snap.openOver7Days)} hint={`${snap.openOver30Days} over 30 days`} />
            <Figure label="Open escalations" value={formatNumber(snap.openEscalations)} hint={`${snap.thirdLevelEscalations} at level 3`} />
            <Figure label="Chargers with open work" value={formatNumber(snap.chargersWithOpenWork)} hint={`of ${formatNumber(snap.chargers)} chargers`} />
            <Figure label="Technicians on jobs" value={formatNumber(snap.techniciansOnOpenWork)} hint={`of ${formatNumber(snap.technicians)} technicians`} />
            <Figure label="Overdue PM" value={formatNumber(snap.pmOverdue)} hint={`${snap.chargersWithoutPm} chargers with nothing scheduled`} />
          </FigureGrid>
        </ReportSection>

        <ReportSection title="Needs attention" avoidBreak>
          <InsightList items={m.insights} />
        </ReportSection>

        <ReportSection title="Work orders over time" description={`Created and completed per ${ctx.period.bucket}.`} avoidBreak>
          {trendChart(m, ctx.period)}
        </ReportSection>

        <ReportSection title="Where the work is">
          <BreakdownGrid>
            <Breakdown title="New work by category">
              <BarList items={m.createdByCategory} limit={8} />
            </Breakdown>
            <Breakdown title="New work by priority">
              <BarList items={m.createdByPriority} />
            </Breakdown>
            <Breakdown title="Open work by age">
              <BarList items={m.aging} emptyLabel="No open work orders." />
            </Breakdown>
            <Breakdown title="Open escalations by level">
              <BarList items={m.openEscalationsByLevel} emptyLabel="No open escalations." />
            </Breakdown>
          </BreakdownGrid>
        </ReportSection>

        <ReportSection title="Clients" description="Sorted by open work.">
          <ReportTable
            columns={['Client', { label: 'Chargers', align: 'right' }, { label: 'Created', align: 'right' }, { label: 'Completed', align: 'right' }, { label: 'Open', align: 'right' }, { label: 'Escalations', align: 'right' }, { label: 'Avg resolve', align: 'right' }]}
            empty="No clients."
            rows={m.companies.map((row) => [row.name, formatNumber(row.chargers), formatNumber(row.created), formatNumber(row.completed), formatNumber(row.open), formatNumber(row.openEscalations), formatHours(row.avgResolutionHours)])}
          />
        </ReportSection>

        <ReportSection title="Technicians" description="Sorted by work completed in the period.">
          <ReportTable
            columns={['Technician', { label: 'Assigned', align: 'right' }, { label: 'Completed', align: 'right' }, { label: 'Open', align: 'right' }, { label: 'Labour', align: 'right' }, { label: 'Avg resolve', align: 'right' }]}
            empty="No technicians."
            rows={m.technicians.map((row) => [row.name, formatNumber(row.assigned), formatNumber(row.completed), formatNumber(row.open), formatMinutes(row.laborMinutes), formatHours(row.avgResolutionHours)])}
          />
        </ReportSection>

        <ReportSection title="Chargers with the most work" description="Work orders opened in the period, top 10.">
          <ReportTable
            columns={['Charger', 'Type', 'Client', { label: 'Work orders', align: 'right' }, { label: 'Open now', align: 'right' }, 'Last work order']}
            empty="No charger had work in this period."
            rows={m.chargers
              .filter((row) => row.workOrders > 0)
              .slice(0, 10)
              .map((row) => [row.asset.name || row.asset.id.slice(0, 8), humanize(row.asset.assetType), row.companyName, formatNumber(row.workOrders), formatNumber(row.open), formatDate(row.lastWorkOrderAt)])}
          />
        </ReportSection>
      </>
    ),
    csv: [
      {
        label: 'Key figures CSV',
        filename: 'executive-key-figures',
        headers: ['Metric', 'This period', 'Previous period', 'Change'],
        rows: metrics.map((row) => [row.label, row.cur, row.prev, row.cur != null && row.prev != null ? row.cur - row.prev : null]),
      },
      {
        label: 'Clients CSV',
        filename: 'executive-clients',
        headers: ['Client', 'Chargers', 'Created', 'Completed', 'Open', 'Open escalations', 'Avg resolve (hours)', 'Cost (QAR)'],
        rows: m.companies.map((row) => [row.name, row.chargers, row.created, row.completed, row.open, row.openEscalations, round1(row.avgResolutionHours), row.cost]),
      },
    ],
  };
}

function round1(value: number | null | undefined): number | null {
  return value == null ? null : Math.round(value * 10) / 10;
}

// ---------------------------------------------------------------- work orders

function workOrdersReport(ctx: ReportContext): BuiltReport {
  const m = executiveModel(ctx.data, ctx.period, ctx.now);
  const t = lookups(ctx);
  const created = [...m.createdInPeriod].sort((a, b) => (b.createdAt ?? '').localeCompare(a.createdAt ?? ''));
  const open = [...m.open].sort((a, b) => (a.createdAt ?? '').localeCompare(b.createdAt ?? ''));
  return {
    body: (
      <>
        <ReportSection title="Headline figures" avoidBreak>
          <FigureGrid className="lg:grid-cols-3 print:grid-cols-3">
            <Figure label="Created" value={formatNumber(m.current.created)} hint={`${changeText(delta(m.current.created, m.previous.created), 'count')} vs before`} />
            <Figure label="Completed" value={formatNumber(m.current.completed)} hint={`${formatPercent(m.current.completionRate)} of new work done`} />
            <Figure label="Open now" value={formatNumber(m.snap.openBacklog)} hint={`${m.snap.openOver7Days} open over 7 days`} />
            <Figure label="Median time to resolve" value={formatHours(m.current.medianResolutionHours)} hint={`Average ${formatHours(m.current.avgResolutionHours)}`} />
            <Figure label="First response" value={formatHours(m.current.avgFirstResponseHours)} hint="Average, created to assigned or started" />
            <Figure label="Recorded cost" value={formatCurrency(m.current.cost)} hint="On completed work orders" />
          </FigureGrid>
        </ReportSection>
        <ReportSection title="Over time" avoidBreak>
          {trendChart(m, ctx.period)}
        </ReportSection>
        <ReportSection title="Breakdown of new work">
          <BreakdownGrid>
            <Breakdown title="By status today">
              <BarList items={countBy(created, (wo) => wo.status)} />
            </Breakdown>
            <Breakdown title="By category">
              <BarList items={m.createdByCategory} />
            </Breakdown>
            <Breakdown title="By priority">
              <BarList items={m.createdByPriority} />
            </Breakdown>
            <Breakdown title="Open backlog by age">
              <BarList items={m.aging} emptyLabel="No open work orders." />
            </Breakdown>
          </BreakdownGrid>
        </ReportSection>
        <ReportSection title={`Work orders opened (${formatNumber(created.length)})`}>
          <ReportTable
            columns={['Ticket', 'Created', 'Status', 'Priority', 'Category', 'Client', 'Charger', 'Technicians', 'Completed', { label: 'To resolve', align: 'right' }, { label: 'Cost', align: 'right' }]}
            empty="No work orders were opened in this period."
            rows={created.map((wo) => [
              <span key="t" className="font-medium">{t.ticket(wo)}</span>,
              formatWhen(wo.createdAt),
              <StatusBadge key="s" value={wo.status} />,
              humanize(wo.priority),
              humanize(wo.category),
              t.clientOf(wo),
              t.chargerOf(wo.assetId),
              t.techNames(wo),
              formatWhen(wo.completedAt),
              formatHours(resolutionHours(wo)),
              formatCurrency(workOrderCost(wo)),
            ])}
          />
        </ReportSection>
        <ReportSection title={`Open backlog (${formatNumber(open.length)})`} description="Every open work order, oldest first, whenever it was opened.">
          <ReportTable
            columns={['Ticket', 'Opened', { label: 'Age', align: 'right' }, 'Status', 'Priority', 'Client', 'Charger', 'Technicians']}
            empty="No open work orders."
            rows={open.map((wo) => [
              <span key="t" className="font-medium">{t.ticket(wo)}</span>,
              formatWhen(wo.createdAt),
              `${Math.floor(ageDays(wo.createdAt, ctx.now) ?? 0)}d`,
              <StatusBadge key="s" value={wo.status} />,
              humanize(wo.priority),
              t.clientOf(wo),
              t.chargerOf(wo.assetId),
              t.techNames(wo),
            ])}
          />
        </ReportSection>
      </>
    ),
    csv: [
      {
        label: 'Work orders CSV',
        filename: 'work-orders',
        headers: ['Ticket', 'Created', 'Status', 'Priority', 'Category', 'Client', 'Charger', 'Location', 'Technicians', 'Requestor', 'Assigned', 'Started', 'Completed', 'First response (hours)', 'Time to resolve (hours)', 'Labour cost', 'Parts cost', 'Total cost', 'Problem'],
        rows: created.map((wo) => [
          t.ticket(wo), wo.createdAt, wo.status, wo.priority, wo.category, t.clientOf(wo), t.chargerOf(wo.assetId), wo.location, t.techNames(wo), wo.requestorName,
          wo.assignedAt, wo.startedAt, wo.completedAt, round1(firstResponseHours(wo)), round1(resolutionHours(wo)), wo.laborCost, wo.partsCost, workOrderCost(wo), wo.problemDescription,
        ]),
      },
      {
        label: 'Open backlog CSV',
        filename: 'open-backlog',
        headers: ['Ticket', 'Opened', 'Age (days)', 'Status', 'Priority', 'Client', 'Charger', 'Technicians', 'Paused', 'Problem'],
        rows: open.map((wo) => [t.ticket(wo), wo.createdAt, Math.floor(ageDays(wo.createdAt, ctx.now) ?? 0), wo.status, wo.priority, t.clientOf(wo), t.chargerOf(wo.assetId), t.techNames(wo), !!wo.isPaused, wo.problemDescription]),
      },
    ],
  };
}

// ---------------------------------------------------------------- technicians

function techniciansReport(ctx: ReportContext): BuiltReport {
  const rows = technicianRows(ctx.data, ctx.period.from, ctx.period.to);
  const m = executiveModel(ctx.data, ctx.period, ctx.now);
  const completed = rows.reduce((sum, row) => sum + row.completed, 0);
  const labour = rows.reduce((sum, row) => sum + (row.laborMinutes ?? 0), 0);
  return {
    body: (
      <>
        <ReportSection title="Headline figures" avoidBreak>
          <FigureGrid>
            <Figure label="Technicians" value={formatNumber(rows.length)} hint={`${rows.filter((r) => r.isActive).length} active accounts`} />
            <Figure label="Active this period" value={formatNumber(m.current.activeTechnicians)} hint="Worked on or logged activity" />
            <Figure label="Jobs completed" value={formatNumber(completed)} hint={rows.length ? `${(completed / rows.length).toFixed(1)} per technician` : undefined} />
            <Figure label="Labour on completed work" value={formatMinutes(labour)} />
          </FigureGrid>
        </ReportSection>
        <ReportSection title="Completed jobs by technician" avoidBreak>
          <BarList items={rows.map((row) => ({ key: row.id, label: row.name, value: row.completed }))} limit={12} emptyLabel="No completed work in this period." />
        </ReportSection>
        <ReportSection title="Every technician">
          <ReportTable
            columns={['Technician', 'Account', { label: 'Assigned', align: 'right' }, { label: 'Completed', align: 'right' }, { label: 'Open now', align: 'right' }, { label: 'Labour', align: 'right' }, { label: 'Avg resolve', align: 'right' }, 'Last activity']}
            empty="No technicians."
            rows={rows.map((row) => [
              <Link key="n" href={`/technicians/${row.id}`} className="font-medium text-foreground hover:text-primary">{row.name}</Link>,
              row.isActive ? 'Active' : 'Inactive',
              formatNumber(row.assigned),
              formatNumber(row.completed),
              formatNumber(row.open),
              formatMinutes(row.laborMinutes),
              formatHours(row.avgResolutionHours),
              formatWhen(row.lastActivity),
            ])}
          />
        </ReportSection>
      </>
    ),
    csv: [
      {
        label: 'Technicians CSV',
        filename: 'technician-performance',
        headers: ['Technician', 'Email', 'Account', 'Assigned', 'Completed', 'Open now', 'Labour (minutes)', 'Avg resolve (hours)', 'Last activity'],
        rows: rows.map((row) => [row.name, row.email, row.isActive ? 'Active' : 'Inactive', row.assigned, row.completed, row.open, row.laborMinutes, round1(row.avgResolutionHours), row.lastActivity]),
      },
    ],
  };
}

// ---------------------------------------------------------------- clients

function clientsReport(ctx: ReportContext): BuiltReport {
  const m = executiveModel(ctx.data, ctx.period, ctx.now);
  const t = lookups(ctx);
  if (!ctx.companyId) {
    return {
      body: (
        <>
          <ReportSection title="Open work by client" avoidBreak>
            <BarList
              items={m.companies.map((row) => ({ key: row.id, label: row.name, value: row.open }))}
              hrefFor={(item) => `/reports/clients?company=${item.key}`}
              emptyLabel="No open work orders."
            />
          </ReportSection>
          <ReportSection title="All clients" description="Choose a client in the filter above for its full report.">
            <ReportTable
              columns={['Client', { label: 'Chargers', align: 'right' }, { label: 'Created', align: 'right' }, { label: 'Completed', align: 'right' }, { label: 'Open', align: 'right' }, { label: 'Escalations', align: 'right' }, { label: 'Avg resolve', align: 'right' }, { label: 'Cost', align: 'right' }]}
              empty="No clients."
              rows={m.companies.map((row) => [
                <Link key="n" href={`/reports/clients?company=${row.id}`} className="font-medium text-foreground hover:text-primary">{row.name}</Link>,
                formatNumber(row.chargers), formatNumber(row.created), formatNumber(row.completed), formatNumber(row.open), formatNumber(row.openEscalations), formatHours(row.avgResolutionHours), formatCurrency(row.cost),
              ])}
            />
          </ReportSection>
        </>
      ),
      csv: [
        {
          label: 'Clients CSV',
          filename: 'clients',
          headers: ['Client', 'Chargers', 'Created', 'Completed', 'Open', 'Open escalations', 'Avg resolve (hours)', 'Cost (QAR)'],
          rows: m.companies.map((row) => [row.name, row.chargers, row.created, row.completed, row.open, row.openEscalations, round1(row.avgResolutionHours), row.cost]),
        },
      ],
    };
  }

  const created = [...m.createdInPeriod].sort((a, b) => (b.createdAt ?? '').localeCompare(a.createdAt ?? ''));
  const escalations = escalationRows(ctx.data, ctx.now).filter((row) => !row.escalation.resolvedAt);
  const chargers = chargerRows(ctx.data, ctx.period.from, ctx.period.to);
  return {
    title: `Client report: ${ctx.companyName ?? 'Client'}`,
    body: (
      <>
        <ReportSection title="Headline figures" avoidBreak>
          <FigureGrid>
            <Figure label="Chargers" value={formatNumber(m.snap.chargers)} hint={`${m.snap.chargersWithOpenWork} with open work`} />
            <Figure label="Work orders created" value={formatNumber(m.current.created)} hint={`${changeText(delta(m.current.created, m.previous.created), 'count')} vs before`} />
            <Figure label="Completed" value={formatNumber(m.current.completed)} hint={`${formatPercent(m.current.completionRate)} of new work done`} />
            <Figure label="Open now" value={formatNumber(m.snap.openBacklog)} hint={`${m.snap.openOver7Days} over 7 days`} />
            <Figure label="Median time to resolve" value={formatHours(m.current.medianResolutionHours)} />
            <Figure label="Open escalations" value={formatNumber(m.snap.openEscalations)} hint={`${m.snap.thirdLevelEscalations} at level 3`} />
            <Figure label="PM compliance" value={formatPercent(m.current.pmCompliance)} hint={m.current.pmDue ? `${m.current.pmOnTime} of ${m.current.pmDue} on time` : 'No PM due'} />
            <Figure label="Recorded cost" value={formatCurrency(m.current.cost)} />
          </FigureGrid>
        </ReportSection>
        <ReportSection title="Work orders over time" avoidBreak>
          {trendChart(m, ctx.period)}
        </ReportSection>
        <ReportSection title="Breakdown">
          <BreakdownGrid>
            <Breakdown title="New work by category">
              <BarList items={m.createdByCategory} />
            </Breakdown>
            <Breakdown title="Chargers by type">
              <BarList items={countBy(ctx.data.assets, (asset) => asset.assetType)} />
            </Breakdown>
          </BreakdownGrid>
        </ReportSection>
        <ReportSection title={`Work orders opened (${formatNumber(created.length)})`}>
          <ReportTable
            columns={['Ticket', 'Created', 'Status', 'Category', 'Charger', 'Technicians', 'Completed', { label: 'To resolve', align: 'right' }]}
            empty="No work orders were opened in this period."
            rows={created.map((wo) => [t.ticket(wo), formatWhen(wo.createdAt), <StatusBadge key="s" value={wo.status} />, humanize(wo.category), t.chargerOf(wo.assetId), t.techNames(wo), formatWhen(wo.completedAt), formatHours(resolutionHours(wo))])}
          />
        </ReportSection>
        <ReportSection title={`Open escalations (${formatNumber(escalations.length)})`}>
          <ReportTable
            columns={['Ticket', 'Level', 'Raised', { label: 'Waiting', align: 'right' }, 'Work order status']}
            empty="No open escalations."
            rows={escalations.map((row) => [row.ticket, <StatusBadge key="l" value={row.escalation.currentLevel} />, formatWhen(row.escalation.createdAt), `${Math.floor(row.ageDays ?? 0)}d`, humanize(row.workOrderStatus)])}
          />
        </ReportSection>
        <ReportSection title={`Chargers (${formatNumber(chargers.length)})`}>
          <ReportTable
            columns={['Charger', 'Type', 'Location', { label: 'Work orders', align: 'right' }, { label: 'Open', align: 'right' }, 'Last work order', 'Next maintenance']}
            empty="No chargers for this client."
            rows={chargers.map((row) => [row.asset.name || row.asset.id.slice(0, 8), humanize(row.asset.assetType), row.asset.location || '—', formatNumber(row.workOrders), formatNumber(row.open), formatDate(row.lastWorkOrderAt), formatDate(row.asset.nextMaintenanceDate)])}
          />
        </ReportSection>
      </>
    ),
    csv: [
      {
        label: 'Work orders CSV',
        filename: `${ctx.companyName ?? 'client'}-work-orders`,
        headers: ['Ticket', 'Created', 'Status', 'Priority', 'Category', 'Charger', 'Technicians', 'Completed', 'Time to resolve (hours)', 'Cost (QAR)', 'Problem'],
        rows: created.map((wo) => [t.ticket(wo), wo.createdAt, wo.status, wo.priority, wo.category, t.chargerOf(wo.assetId), t.techNames(wo), wo.completedAt, round1(resolutionHours(wo)), workOrderCost(wo), wo.problemDescription]),
      },
      {
        label: 'Chargers CSV',
        filename: `${ctx.companyName ?? 'client'}-chargers`,
        headers: ['Charger', 'Type', 'Location', 'Serial number', 'Status', 'Work orders in period', 'Open', 'Last work order', 'Last maintenance', 'Next maintenance'],
        rows: chargers.map((row) => [row.asset.name, row.asset.assetType, row.asset.location, row.asset.serialNumber, row.asset.status, row.workOrders, row.open, row.lastWorkOrderAt, row.asset.lastMaintenanceDate, row.asset.nextMaintenanceDate]),
      },
    ],
  };
}

// ---------------------------------------------------------------- chargers

function chargersReport(ctx: ReportContext): BuiltReport {
  const rows = chargerRows(ctx.data, ctx.period.from, ctx.period.to);
  const t = lookups(ctx);
  const withWork = rows.filter((row) => row.workOrders > 0);
  const scheduled = new Set(ctx.data.occurrences.filter((o) => o.assetId && !o.completedAt && o.status !== 'completed').map((o) => o.assetId));
  const noPm = rows.filter((row) => !row.asset.nextMaintenanceDate && !scheduled.has(row.asset.id));
  return {
    body: (
      <>
        <ReportSection title="Headline figures" avoidBreak>
          <FigureGrid>
            <Figure label="Chargers" value={formatNumber(rows.length)} hint={`${rows.filter((r) => r.asset.status === 'active').length} active`} />
            <Figure label="With open work" value={formatNumber(rows.filter((r) => r.open > 0).length)} />
            <Figure label="Needed work this period" value={formatNumber(withWork.length)} hint={rows.length ? `${formatPercent(withWork.length / rows.length)} of the estate` : undefined} />
            <Figure label="Nothing scheduled" value={formatNumber(noPm.length)} hint="No next maintenance date or PM task" />
          </FigureGrid>
        </ReportSection>
        <ReportSection title="The estate">
          <BreakdownGrid>
            <Breakdown title="Chargers by type">
              <BarList items={countBy(ctx.data.assets, (asset) => asset.assetType)} />
            </Breakdown>
            <Breakdown title="Chargers by client">
              <BarList items={countBy(ctx.data.assets, (asset) => t.companyName(asset.companyId), plain)} limit={10} />
            </Breakdown>
          </BreakdownGrid>
        </ReportSection>
        <ReportSection title="Chargers that needed work" description="Work orders opened in the period, most first.">
          <ReportTable
            columns={['Charger', 'Type', 'Client', 'Location', { label: 'Work orders', align: 'right' }, { label: 'Open now', align: 'right' }, 'Last work order']}
            empty="No charger needed work in this period."
            rows={withWork.map((row) => [row.asset.name || row.asset.id.slice(0, 8), humanize(row.asset.assetType), row.companyName, row.asset.location || '—', formatNumber(row.workOrders), formatNumber(row.open), formatDate(row.lastWorkOrderAt)])}
          />
        </ReportSection>
        <ReportSection title={`All chargers (${formatNumber(rows.length)})`}>
          <ReportTable
            columns={['Charger', 'Type', 'Client', 'Location', 'Status', { label: 'Open', align: 'right' }, 'Last maintenance', 'Next maintenance']}
            empty="No chargers."
            rows={[...rows]
              .sort((a, b) => (a.asset.name ?? '').localeCompare(b.asset.name ?? ''))
              .map((row) => [row.asset.name || row.asset.id.slice(0, 8), humanize(row.asset.assetType), row.companyName, row.asset.location || '—', <StatusBadge key="s" value={row.asset.status} />, formatNumber(row.open), formatDate(row.asset.lastMaintenanceDate), formatDate(row.asset.nextMaintenanceDate)])}
          />
        </ReportSection>
      </>
    ),
    csv: [
      {
        label: 'Chargers CSV',
        filename: 'chargers',
        headers: ['Charger', 'Type', 'Client', 'Location', 'Manufacturer', 'Model', 'Serial number', 'Status', 'Installed', 'Work orders in period', 'Open', 'Last work order', 'Last maintenance', 'Next maintenance', 'Cost in period (QAR)'],
        rows: rows.map((row) => [row.asset.name, row.asset.assetType, row.companyName, row.asset.location, row.asset.manufacturer, row.asset.model, row.asset.serialNumber, row.asset.status, row.asset.installationDate, row.workOrders, row.open, row.lastWorkOrderAt, row.asset.lastMaintenanceDate, row.asset.nextMaintenanceDate, row.cost]),
      },
    ],
  };
}

// ---------------------------------------------------------------- maintenance

function maintenanceReport(ctx: ReportContext): BuiltReport {
  const t = lookups(ctx);
  const m = executiveModel(ctx.data, ctx.period, ctx.now);
  const schedules = new Map(ctx.data.schedules.map((row) => [row.id, row]));
  const done = (row: { completedAt?: string | null; status?: string | null }) => !!row.completedAt || row.status === 'completed';
  const task = (row: { scheduleId?: string | null }) => (row.scheduleId ? schedules.get(row.scheduleId)?.taskName || 'PM task' : 'PM task');
  const due = ctx.data.occurrences
    .filter((row) => inRange(row.dueDate, ctx.period.from, ctx.period.to))
    .sort((a, b) => (a.dueDate ?? '').localeCompare(b.dueDate ?? ''));
  const onTime = (row: (typeof due)[number]) => {
    if (!done(row)) return null;
    const dueAt = row.dueDate ? new Date(row.dueDate).getTime() : null;
    const doneAt = row.completedAt ? new Date(row.completedAt).getTime() : null;
    return dueAt == null || doneAt == null || doneAt < dueAt + DAY_MS;
  };
  const overdue = ctx.data.occurrences
    .filter((row) => !done(row) && row.dueDate && new Date(row.dueDate).getTime() + DAY_MS <= ctx.now.getTime())
    .sort((a, b) => (a.dueDate ?? '').localeCompare(b.dueDate ?? ''));
  const scheduled = new Set(ctx.data.occurrences.filter((o) => o.assetId && !done(o)).map((o) => o.assetId));
  const noPm = ctx.data.assets.filter((asset) => !asset.nextMaintenanceDate && !scheduled.has(asset.id));
  return {
    body: (
      <>
        <ReportSection title="Headline figures" avoidBreak>
          <FigureGrid className="lg:grid-cols-3 print:grid-cols-3">
            <Figure label="PM schedules" value={formatNumber(ctx.data.schedules.length)} />
            <Figure label="Due this period" value={formatNumber(m.current.pmDue)} hint={`${m.current.pmCompleted} completed`} />
            <Figure label="On-time compliance" value={formatPercent(m.current.pmCompliance)} hint={`${changeText(delta(m.current.pmCompliance, m.previous.pmCompliance), 'percent')} vs before`} />
            <Figure label="Overdue now" value={formatNumber(overdue.length)} />
            <Figure label="Chargers with nothing scheduled" value={formatNumber(noPm.length)} hint={`of ${formatNumber(ctx.data.assets.length)} chargers`} />
            <Figure label="Last maintenance recorded" value={formatNumber(ctx.data.assets.filter((a) => a.lastMaintenanceDate).length)} hint="Chargers with a last maintenance date" />
          </FigureGrid>
        </ReportSection>
        <ReportSection title={`PM due this period (${formatNumber(due.length)})`}>
          <ReportTable
            columns={['Due', 'Task', 'Charger', 'Status', 'Completed', 'Completed by', 'On time']}
            empty="No preventive maintenance was due in this period."
            rows={due.map((row) => {
              const ok = onTime(row);
              return [formatDate(row.dueDate), task(row), t.chargerOf(row.assetId), <StatusBadge key="s" value={row.status} />, formatWhen(row.completedAt), t.person(row.completedById), ok == null ? '—' : ok ? 'Yes' : 'Late'];
            })}
          />
        </ReportSection>
        <ReportSection title={`Overdue PM (${formatNumber(overdue.length)})`}>
          <ReportTable
            columns={['Due', 'Task', 'Charger', { label: 'Days overdue', align: 'right' }]}
            empty="Nothing is overdue."
            rows={overdue.map((row) => [formatDate(row.dueDate), task(row), t.chargerOf(row.assetId), formatNumber(Math.floor(ageDays(row.dueDate, ctx.now) ?? 0))])}
          />
        </ReportSection>
        <ReportSection title={`Chargers with no maintenance scheduled (${formatNumber(noPm.length)})`} description="No next maintenance date on the charger and no pending PM task.">
          <ReportTable
            columns={['Charger', 'Type', 'Client', 'Last maintenance']}
            empty="Every charger has maintenance scheduled."
            limit={60}
            rows={noPm.map((asset) => [asset.name || asset.id.slice(0, 8), humanize(asset.assetType), t.companyName(asset.companyId), formatDate(asset.lastMaintenanceDate)])}
          />
        </ReportSection>
      </>
    ),
    csv: [
      {
        label: 'PM due CSV',
        filename: 'pm-due',
        headers: ['Due', 'Task', 'Charger', 'Status', 'Completed', 'Completed by', 'On time'],
        rows: due.map((row) => {
          const ok = onTime(row);
          return [row.dueDate, task(row), t.chargerOf(row.assetId), row.status, row.completedAt, t.person(row.completedById), ok == null ? '' : ok ? 'Yes' : 'Late'];
        }),
      },
      {
        label: 'Unscheduled chargers CSV',
        filename: 'chargers-without-pm',
        headers: ['Charger', 'Type', 'Client', 'Location', 'Last maintenance'],
        rows: noPm.map((asset) => [asset.name, asset.assetType, t.companyName(asset.companyId), asset.location, asset.lastMaintenanceDate]),
      },
    ],
  };
}

// ---------------------------------------------------------------- escalations

function escalationsReport(ctx: ReportContext): BuiltReport {
  const m = executiveModel(ctx.data, ctx.period, ctx.now);
  const rows = escalationRows(ctx.data, ctx.now);
  const open = rows.filter((row) => !row.escalation.resolvedAt);
  const listed = rows.filter((row) => !row.escalation.resolvedAt || inRange(row.escalation.createdAt, ctx.period.from, ctx.period.to));
  const oldest = Math.max(0, ...open.map((row) => row.ageDays ?? 0));
  return {
    body: (
      <>
        <ReportSection title="Headline figures" avoidBreak>
          <FigureGrid className="lg:grid-cols-3 print:grid-cols-3">
            <Figure label="Open now" value={formatNumber(open.length)} />
            <Figure label="Raised this period" value={formatNumber(m.current.escalationsRaised)} hint={`${changeText(delta(m.current.escalationsRaised, m.previous.escalationsRaised), 'count')} vs before`} />
            <Figure label="Resolved this period" value={formatNumber(m.current.escalationsResolved)} />
            <Figure label="Open at level 3" value={formatNumber(m.snap.thirdLevelEscalations)} />
            <Figure label="Oldest open" value={open.length ? `${Math.floor(oldest)} days` : '—'} />
            <Figure label="Work orders escalated" value={formatNumber(new Set(open.map((r) => r.escalation.itemId)).size)} hint="Distinct, still open" />
          </FigureGrid>
        </ReportSection>
        <ReportSection title="Where they are">
          <BreakdownGrid>
            <Breakdown title="Open by level">
              <BarList items={m.openEscalationsByLevel} emptyLabel="No open escalations." />
            </Breakdown>
            <Breakdown title="Open by client">
              <BarList items={countBy(open, (row) => row.companyName, plain)} limit={10} emptyLabel="No open escalations." />
            </Breakdown>
          </BreakdownGrid>
        </ReportSection>
        <ReportSection title={`Open and raised this period (${formatNumber(listed.length)})`} description="Open first, highest level and longest waiting at the top.">
          <ReportTable
            columns={['Ticket', 'Client', 'Level', 'Reason', 'Raised', { label: 'Waiting', align: 'right' }, 'Work order status', 'Resolved']}
            empty="No escalations."
            rows={listed.map((row) => [
              <span key="t" className="font-medium">{row.ticket}</span>,
              row.companyName,
              <StatusBadge key="l" value={row.escalation.currentLevel} />,
              humanize(row.escalation.type),
              formatWhen(row.escalation.createdAt),
              row.ageDays != null ? `${Math.floor(row.ageDays)}d` : '—',
              humanize(row.workOrderStatus),
              formatWhen(row.escalation.resolvedAt),
            ])}
          />
        </ReportSection>
      </>
    ),
    csv: [
      {
        label: 'Escalations CSV',
        filename: 'escalations',
        headers: ['Ticket', 'Client', 'Level', 'Reason', 'Item type', 'Raised', 'Waiting (days)', 'Work order status', 'Resolved', 'Notes'],
        rows: listed.map((row) => [row.ticket, row.companyName, row.escalation.currentLevel, row.escalation.type, row.escalation.itemType, row.escalation.createdAt, row.ageDays != null ? Math.floor(row.ageDays) : null, row.workOrderStatus, row.escalation.resolvedAt, row.escalation.notes]),
      },
    ],
  };
}

// ---------------------------------------------------------------- parts & purchasing

function partsReport(ctx: ReportContext): BuiltReport {
  const t = lookups(ctx);
  const parts = ctx.data.parts
    .filter((row) => inRange(row.requestedAt || row.createdAt, ctx.period.from, ctx.period.to))
    .sort((a, b) => (b.requestedAt || b.createdAt || '').localeCompare(a.requestedAt || a.createdAt || ''));
  const orders = ctx.data.purchaseOrders
    .filter((row) => inRange(row.orderedAt || row.createdAt, ctx.period.from, ctx.period.to))
    .sort((a, b) => (b.orderedAt || b.createdAt || '').localeCompare(a.orderedAt || a.createdAt || ''));
  const spend = orders.reduce((sum, row) => sum + (row.totalAmount ?? 0), 0);
  const lowStock = ctx.data.inventory.filter(
    (item) => typeof item.currentStock === 'number' && typeof item.minStock === 'number' && item.currentStock <= item.minStock
  );
  const ticketFor = (id?: string | null) => {
    const wo = t.workOrder(id);
    return wo ? t.ticket(wo) : id ? id.slice(0, 8) : '—';
  };
  return {
    body: (
      <>
        <ReportSection title="Headline figures" avoidBreak>
          <FigureGrid className="lg:grid-cols-3 print:grid-cols-3">
            <Figure label="Parts requests" value={formatNumber(parts.length)} hint={`${parts.filter((r) => r.status === 'approved').length} approved`} />
            <Figure label="Pending now" value={formatNumber(ctx.data.parts.filter((r) => r.status === 'pending').length)} />
            <Figure label="Purchase orders" value={formatNumber(orders.length)} />
            <Figure label="Purchase order value" value={orders.length ? formatCurrency(spend) : '—'} />
            <Figure label="Active vendors" value={formatNumber(ctx.data.vendors.filter((v) => v.isActive !== false).length)} />
            <Figure label="Low stock items" value={formatNumber(lowStock.length)} hint="At or below minimum" />
          </FigureGrid>
        </ReportSection>
        <ReportSection title="Status">
          <BreakdownGrid>
            <Breakdown title="Parts requests by status">
              <BarList items={countBy(parts, (row) => row.status)} />
            </Breakdown>
            <Breakdown title="Purchase orders by status">
              <BarList items={countBy(orders, (row) => row.status)} emptyLabel="No purchase orders in this period." />
            </Breakdown>
          </BreakdownGrid>
        </ReportSection>
        <ReportSection title={`Parts requests (${formatNumber(parts.length)})`}>
          <ReportTable
            columns={['Requested', 'Work order', 'Technician', { label: 'Parts', wrap: true }, 'Status', 'Decided']}
            empty="No parts were requested in this period."
            rows={parts.map((row) => [formatWhen(row.requestedAt || row.createdAt), ticketFor(row.workOrderId), t.person(row.requestedBy), summarizeParts(row.requestedParts), <StatusBadge key="s" value={row.status} />, formatWhen(row.approvedAt || row.rejectedAt)])}
          />
        </ReportSection>
        <ReportSection title={`Purchase orders (${formatNumber(orders.length)})`}>
          <ReportTable
            columns={['Order', 'Status', 'Ordered', 'Received', 'Requested by', { label: 'Amount', align: 'right' }]}
            empty="No purchase orders in this period."
            rows={orders.map((row) => [row.orderNumber || row.id.slice(0, 8), <StatusBadge key="s" value={row.status} />, formatWhen(row.orderedAt || row.createdAt), formatWhen(row.receivedAt), t.person(row.requestedBy), formatCurrency(row.totalAmount)])}
          />
        </ReportSection>
        <ReportSection title={`Low stock (${formatNumber(lowStock.length)})`}>
          <ReportTable
            columns={['Item', 'SKU', { label: 'In stock', align: 'right' }, { label: 'Minimum', align: 'right' }]}
            empty="No inventory item is at or below its minimum."
            rows={lowStock.map((item) => [item.name || '—', item.sku || '—', formatNumber(item.currentStock), formatNumber(item.minStock)])}
          />
        </ReportSection>
      </>
    ),
    csv: [
      {
        label: 'Parts requests CSV',
        filename: 'parts-requests',
        headers: ['Requested', 'Work order', 'Technician', 'Parts', 'Status', 'Approved', 'Rejected', 'Rejection reason'],
        rows: parts.map((row) => [row.requestedAt || row.createdAt, ticketFor(row.workOrderId), t.person(row.requestedBy), summarizeParts(row.requestedParts), row.status, row.approvedAt, row.rejectedAt, row.rejectionReason]),
      },
      {
        label: 'Purchase orders CSV',
        filename: 'purchase-orders',
        headers: ['Order', 'Status', 'Ordered', 'Received', 'Requested by', 'Amount (QAR)'],
        rows: orders.map((row) => [row.orderNumber, row.status, row.orderedAt || row.createdAt, row.receivedAt, t.person(row.requestedBy), row.totalAmount]),
      },
    ],
  };
}

// ---------------------------------------------------------------- activity & audit

function activityReport(ctx: ReportContext): BuiltReport {
  const t = lookups(ctx);
  const events = ctx.data.events
    .filter((event) => inRange(event.occurred_at, ctx.period.from, ctx.period.to))
    .sort((a, b) => b.occurred_at.localeCompare(a.occurred_at));
  const audit = ctx.data.audit
    .filter((row) => inRange(row.timestamp, ctx.period.from, ctx.period.to))
    .sort((a, b) => (b.timestamp ?? '').localeCompare(a.timestamp ?? ''));
  const serious = audit.filter((row) => ['warning', 'error', 'critical', 'high'].includes(String(row.severity ?? '').toLowerCase()));
  const ticketFor = (id?: string | null) => {
    const wo = t.workOrder(id);
    return wo ? t.ticket(wo) : id ? id.slice(0, 8) : '—';
  };
  return {
    body: (
      <>
        <ReportSection title="Headline figures" avoidBreak>
          <FigureGrid>
            <Figure label="App events" value={formatNumber(events.length)} hint="From the technician app" />
            <Figure label="Technicians active in the app" value={formatNumber(new Set(events.map((e) => e.actor_user_id)).size)} />
            <Figure label="Audit entries" value={formatNumber(audit.length)} />
            <Figure label="Warnings and errors" value={formatNumber(serious.length)} hint="Audit entries by severity" />
          </FigureGrid>
          <p className="mt-3 text-xs text-muted-foreground">App events come from the most recent 1,000 loaded; audit entries from the most recent 5,000.</p>
        </ReportSection>
        <ReportSection title="What happened">
          <BreakdownGrid>
            <Breakdown title="App events by type">
              <BarList items={countBy(events, (event) => event.event_type, (value) => (value ? labelForEvent(value) : 'Not set'))} limit={10} emptyLabel="No app events in this period." />
            </Breakdown>
            <Breakdown title="Audit entries by type">
              <BarList items={countBy(audit, (row) => row.type)} limit={10} emptyLabel="No audit entries in this period." />
            </Breakdown>
          </BreakdownGrid>
        </ReportSection>
        <ReportSection title={`App events (${formatNumber(events.length)})`}>
          <ReportTable
            columns={['When', 'Technician', 'Event', 'Work order']}
            empty="No app events in this period."
            rows={events.map((event) => [formatWhen(event.occurred_at), t.person(event.actor_user_id), labelForEvent(event.event_type), ticketFor(event.work_order_id)])}
          />
        </ReportSection>
        <ReportSection title={`Audit trail (${formatNumber(audit.length)})`}>
          <ReportTable
            columns={['When', 'User', 'Type', 'Severity', { label: 'Description', wrap: true }, 'Resource']}
            empty="No audit entries in this period."
            rows={audit.map((row) => [formatWhen(row.timestamp), row.userName || t.person(row.userId), humanize(row.type), <StatusBadge key="s" value={row.severity} />, row.description || '—', row.resourceType ? humanize(row.resourceType) : '—'])}
          />
        </ReportSection>
      </>
    ),
    csv: [
      {
        label: 'App events CSV',
        filename: 'app-events',
        headers: ['When', 'Technician', 'Event', 'Work order', 'Client'],
        rows: events.map((event) => [event.occurred_at, t.person(event.actor_user_id), labelForEvent(event.event_type), ticketFor(event.work_order_id), t.companyName(event.company_id)]),
      },
      {
        label: 'Audit CSV',
        filename: 'audit-trail',
        headers: ['When', 'User', 'Type', 'Severity', 'Description', 'Resource type', 'Resource id'],
        rows: audit.map((row) => [row.timestamp, row.userName || t.person(row.userId), row.type, row.severity, row.description, row.resourceType, row.resourceId]),
      },
    ],
  };
}

export const REPORT_BUILDERS: Record<ReportId, (ctx: ReportContext) => BuiltReport> = {
  executive: executiveReport,
  'work-orders': workOrdersReport,
  technicians: techniciansReport,
  clients: clientsReport,
  chargers: chargersReport,
  maintenance: maintenanceReport,
  escalations: escalationsReport,
  parts: partsReport,
  activity: activityReport,
};


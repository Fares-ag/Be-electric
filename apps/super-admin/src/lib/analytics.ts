/**
 * Pure metric functions behind the executive dashboard and reports. Everything
 * here takes the loaded dataset plus a period and returns plain numbers/rows,
 * so it is unit-tested without the network.
 */
import type { Asset, Escalation, ExecWorkOrder, ExecutiveDataset } from './executive-data';
import { bucketKey, bucketsFor, inRange, type Period } from './period';
import { isActiveWorkOrderStatus, laborMinutesFor } from './tracking';
import { humanize } from './labels';

const HOUR_MS = 3_600_000;
const DAY_MS = 86_400_000;

export { humanize } from './labels';

// ---------------------------------------------------------------- work order helpers

const COMPLETED_STATUSES = new Set(['completed', 'closed', 'done', 'resolved']);
const CANCELLED_STATUSES = new Set(['cancelled', 'canceled', 'rejected']);

export function isCompletedStatus(status?: string | null): boolean {
  return COMPLETED_STATUSES.has(String(status ?? ''));
}

export function isCancelledStatus(status?: string | null): boolean {
  return CANCELLED_STATUSES.has(String(status ?? ''));
}

function time(value?: string | null): number | null {
  if (!value) return null;
  const t = new Date(value).getTime();
  return Number.isNaN(t) ? null : t;
}

/** Every technician on the job: the assigned list plus the primary/assigned columns. */
export function technicianIdsFor(wo: ExecWorkOrder): string[] {
  const ids = new Set<string>((wo.assignedTechnicianIds ?? []).map(String));
  if (wo.primaryTechnicianId) ids.add(String(wo.primaryTechnicianId));
  if (wo.assignedTechnicianId) ids.add(String(wo.assignedTechnicianId));
  return [...ids];
}

/** Recorded cost: total, else labour + parts, else actual. Null when nothing was recorded. */
export function workOrderCost(wo: ExecWorkOrder): number | null {
  if (typeof wo.totalCost === 'number') return wo.totalCost;
  if (typeof wo.laborCost === 'number' || typeof wo.partsCost === 'number') {
    return (wo.laborCost ?? 0) + (wo.partsCost ?? 0);
  }
  if (typeof wo.actualCost === 'number') return wo.actualCost;
  return null;
}

export function resolutionHours(wo: ExecWorkOrder): number | null {
  const start = time(wo.createdAt);
  const end = time(wo.completedAt);
  if (start == null || end == null || end < start) return null;
  return (end - start) / HOUR_MS;
}

export function firstResponseHours(wo: ExecWorkOrder): number | null {
  const start = time(wo.createdAt);
  const response = time(wo.startedAt) ?? time(wo.assignedAt);
  if (start == null || response == null || response < start) return null;
  return (response - start) / HOUR_MS;
}

export function ageDays(iso: string | null | undefined, now: Date): number | null {
  const t = time(iso);
  return t == null ? null : Math.max(0, (now.getTime() - t) / DAY_MS);
}

function mean(values: number[]): number | null {
  return values.length ? values.reduce((sum, v) => sum + v, 0) / values.length : null;
}

export function median(values: number[]): number | null {
  if (!values.length) return null;
  const sorted = [...values].sort((a, b) => a - b);
  const mid = Math.floor(sorted.length / 2);
  return sorted.length % 2 ? sorted[mid] : (sorted[mid - 1] + sorted[mid]) / 2;
}

function sumOrNull(values: Array<number | null>): number | null {
  const present = values.filter((v): v is number => typeof v === 'number');
  return present.length ? present.reduce((sum, v) => sum + v, 0) : null;
}

// ---------------------------------------------------------------- scoping

/**
 * Narrows the dataset to one client company. Work orders use their own company,
 * falling back to the charger's; escalations, parts, PM and events follow the
 * scoped work orders and chargers. Purchase orders, vendors and the audit log
 * are platform-wide and stay as they are.
 */
export function scopeDataset(data: ExecutiveDataset, companyId?: string | null): ExecutiveDataset {
  if (!companyId) return data;
  const assets = data.assets.filter((asset) => asset.companyId === companyId);
  const assetIds = new Set(assets.map((asset) => asset.id));
  const assetCompany = new Map(data.assets.map((asset) => [asset.id, asset.companyId]));
  const workOrders = data.workOrders.filter(
    (wo) => (wo.companyId ?? (wo.assetId ? assetCompany.get(wo.assetId) : null)) === companyId
  );
  const woIds = new Set(workOrders.map((wo) => wo.id));
  const schedules = data.schedules.filter((row) => row.companyId === companyId);
  const scheduleIds = new Set(schedules.map((row) => row.id));
  const techIds = new Set(workOrders.flatMap(technicianIdsFor));
  return {
    ...data,
    companies: data.companies.filter((company) => company.id === companyId),
    workOrders,
    assets,
    escalations: data.escalations.filter((row) => row.itemId && woIds.has(row.itemId)),
    parts: data.parts.filter((row) => row.workOrderId && woIds.has(row.workOrderId)),
    occurrences: data.occurrences.filter(
      (row) => (row.assetId && assetIds.has(row.assetId)) || (row.scheduleId && scheduleIds.has(row.scheduleId))
    ),
    schedules,
    support: data.support.filter((row) => row.companyId === companyId),
    events: data.events.filter((event) => event.company_id === companyId),
    technicians: data.technicians.filter((tech) => techIds.has(tech.id) || tech.companyId === companyId),
  };
}

// ---------------------------------------------------------------- period KPIs

export type PeriodKpis = {
  created: number;
  completed: number;
  /** Of the work orders created in the period, the share already completed (0–1). */
  completionRate: number | null;
  avgResolutionHours: number | null;
  medianResolutionHours: number | null;
  avgFirstResponseHours: number | null;
  escalationsRaised: number;
  escalationsResolved: number;
  cost: number | null;
  pmDue: number;
  pmCompleted: number;
  pmOnTime: number;
  /** On-time PM completions over PM due (0–1). */
  pmCompliance: number | null;
  partsRequested: number;
  activeTechnicians: number;
};

function occurrenceDone(row: { status?: string | null; completedAt?: string | null }): boolean {
  return !!row.completedAt || row.status === 'completed';
}

export function periodKpis(data: ExecutiveDataset, from: Date, to: Date): PeriodKpis {
  const created = data.workOrders.filter((wo) => inRange(wo.createdAt, from, to));
  const completed = data.workOrders.filter(
    (wo) => inRange(wo.completedAt, from, to) && !isCancelledStatus(wo.status)
  );
  const createdDone = created.filter((wo) => isCompletedStatus(wo.status) || !!wo.completedAt);
  const resolution = completed.map(resolutionHours).filter((v): v is number => v != null);
  const response = created.map(firstResponseHours).filter((v): v is number => v != null);

  const pmDueRows = data.occurrences.filter((row) => inRange(row.dueDate, from, to));
  const pmOnTime = pmDueRows.filter((row) => {
    if (!occurrenceDone(row)) return false;
    const due = time(row.dueDate);
    const done = time(row.completedAt);
    // Due dates are calendar days: anything finished by the end of that day counts.
    return due == null || done == null || done < due + DAY_MS;
  });

  const activeTechs = new Set<string>();
  for (const wo of data.workOrders) {
    const touched =
      inRange(wo.createdAt, from, to) ||
      inRange(wo.startedAt, from, to) ||
      inRange(wo.completedAt, from, to) ||
      inRange(wo.assignedAt, from, to);
    if (touched) technicianIdsFor(wo).forEach((id) => activeTechs.add(id));
  }
  for (const event of data.events) {
    if (inRange(event.occurred_at, from, to)) activeTechs.add(event.actor_user_id);
  }
  const techIds = new Set(data.technicians.map((tech) => tech.id));

  return {
    created: created.length,
    completed: completed.length,
    completionRate: created.length ? createdDone.length / created.length : null,
    avgResolutionHours: mean(resolution),
    medianResolutionHours: median(resolution),
    avgFirstResponseHours: mean(response),
    escalationsRaised: data.escalations.filter((row) => inRange(row.createdAt, from, to)).length,
    escalationsResolved: data.escalations.filter((row) => inRange(row.resolvedAt, from, to)).length,
    cost: sumOrNull(completed.map(workOrderCost)),
    pmDue: pmDueRows.length,
    pmCompleted: pmDueRows.filter(occurrenceDone).length,
    pmOnTime: pmOnTime.length,
    pmCompliance: pmDueRows.length ? pmOnTime.length / pmDueRows.length : null,
    partsRequested: data.parts.filter((row) => inRange(row.requestedAt || row.createdAt, from, to)).length,
    activeTechnicians: [...activeTechs].filter((id) => techIds.has(id)).length,
  };
}

// ---------------------------------------------------------------- snapshot (as of now)

export type Snapshot = {
  openBacklog: number;
  openOver7Days: number;
  openOver30Days: number;
  unassignedOpen: number;
  pausedOpen: number;
  openEscalations: number;
  thirdLevelEscalations: number;
  chargers: number;
  chargersWithOpenWork: number;
  chargersWithoutPm: number;
  technicians: number;
  techniciansActiveAccounts: number;
  techniciansOnOpenWork: number;
  pmOverdue: number;
  pendingParts: number;
  openSupport: number;
  lowStockItems: number;
};

export function snapshot(data: ExecutiveDataset, now: Date): Snapshot {
  const open = data.workOrders.filter((wo) => isActiveWorkOrderStatus(wo.status));
  const openAssets = new Set(open.map((wo) => wo.assetId).filter(Boolean));
  const openTechs = new Set(open.flatMap(technicianIdsFor));
  const openEscalations = data.escalations.filter((row) => !row.resolvedAt);
  const scheduledAssets = new Set(
    data.occurrences.filter((row) => row.assetId && !occurrenceDone(row)).map((row) => row.assetId)
  );
  const today = now.getTime();
  return {
    openBacklog: open.length,
    openOver7Days: open.filter((wo) => (ageDays(wo.createdAt, now) ?? 0) > 7).length,
    openOver30Days: open.filter((wo) => (ageDays(wo.createdAt, now) ?? 0) > 30).length,
    unassignedOpen: open.filter((wo) => technicianIdsFor(wo).length === 0).length,
    pausedOpen: open.filter((wo) => wo.isPaused).length,
    openEscalations: openEscalations.length,
    thirdLevelEscalations: openEscalations.filter((row) => row.currentLevel === 'third').length,
    chargers: data.assets.length,
    chargersWithOpenWork: data.assets.filter((asset) => openAssets.has(asset.id)).length,
    chargersWithoutPm: data.assets.filter(
      (asset) => !asset.nextMaintenanceDate && !scheduledAssets.has(asset.id)
    ).length,
    technicians: data.technicians.length,
    techniciansActiveAccounts: data.technicians.filter((tech) => tech.isActive).length,
    techniciansOnOpenWork: data.technicians.filter((tech) => openTechs.has(tech.id)).length,
    pmOverdue: data.occurrences.filter((row) => {
      const due = time(row.dueDate);
      return !occurrenceDone(row) && due != null && due + DAY_MS <= today;
    }).length,
    pendingParts: data.parts.filter((row) => row.status === 'pending').length,
    openSupport: data.support.filter((row) => !['resolved', 'closed', 'done'].includes(String(row.status ?? ''))).length,
    lowStockItems: data.inventory.filter(
      (item) => typeof item.currentStock === 'number' && typeof item.minStock === 'number' && item.currentStock <= item.minStock
    ).length,
  };
}

// ---------------------------------------------------------------- trends & breakdowns

export type TrendPoint = { key: string; label: string; created: number; completed: number };

export function workOrderTrend(data: ExecutiveDataset, period: Pick<Period, 'from' | 'to' | 'bucket'>): TrendPoint[] {
  const buckets = bucketsFor(period);
  const index = new Map(buckets.map((bucket) => [bucket.key, { key: bucket.key, label: bucket.label, created: 0, completed: 0 }]));
  for (const wo of data.workOrders) {
    if (inRange(wo.createdAt, period.from, period.to)) {
      const point = index.get(bucketKey(new Date(wo.createdAt as string), period.bucket));
      if (point) point.created += 1;
    }
    if (inRange(wo.completedAt, period.from, period.to) && !isCancelledStatus(wo.status)) {
      const point = index.get(bucketKey(new Date(wo.completedAt as string), period.bucket));
      if (point) point.completed += 1;
    }
  }
  return [...index.values()];
}

export type Ranked = { key: string; label: string; value: number };

export function countBy<T>(rows: T[], keyOf: (row: T) => string | null | undefined, labelOf = humanize): Ranked[] {
  const counts = new Map<string, number>();
  for (const row of rows) {
    const key = keyOf(row) ?? '';
    counts.set(key, (counts.get(key) ?? 0) + 1);
  }
  return [...counts.entries()]
    .map(([key, value]) => ({ key, label: labelOf(key || null), value }))
    .sort((a, b) => b.value - a.value || a.label.localeCompare(b.label));
}

export const AGING_BUCKETS = [
  { key: '0-2', label: '0–2 days', max: 2 },
  { key: '3-7', label: '3–7 days', max: 7 },
  { key: '8-30', label: '8–30 days', max: 30 },
  { key: '30+', label: 'Over 30 days', max: Infinity },
] as const;

export function backlogAging(data: ExecutiveDataset, now: Date): Ranked[] {
  const open = data.workOrders.filter((wo) => isActiveWorkOrderStatus(wo.status));
  return AGING_BUCKETS.map((bucket, index) => {
    const min = index === 0 ? -1 : AGING_BUCKETS[index - 1].max;
    const value = open.filter((wo) => {
      const age = ageDays(wo.createdAt, now) ?? 0;
      return age > min && age <= bucket.max;
    }).length;
    return { key: bucket.key, label: bucket.label, value };
  });
}

// ---------------------------------------------------------------- entity rows

export type CompanyRowStats = {
  id: string;
  name: string;
  chargers: number;
  created: number;
  completed: number;
  open: number;
  openEscalations: number;
  avgResolutionHours: number | null;
  cost: number | null;
};

export function companyRows(data: ExecutiveDataset, from: Date, to: Date): CompanyRowStats[] {
  const assetCompany = new Map(data.assets.map((asset) => [asset.id, asset.companyId]));
  const companyOf = (wo: ExecWorkOrder) => wo.companyId ?? (wo.assetId ? assetCompany.get(wo.assetId) ?? null : null);
  const woCompany = new Map(data.workOrders.map((wo) => [wo.id, companyOf(wo)]));
  return data.companies
    .map((company) => {
      const wos = data.workOrders.filter((wo) => companyOf(wo) === company.id);
      const completed = wos.filter((wo) => inRange(wo.completedAt, from, to) && !isCancelledStatus(wo.status));
      return {
        id: company.id,
        name: company.name,
        chargers: data.assets.filter((asset) => asset.companyId === company.id).length,
        created: wos.filter((wo) => inRange(wo.createdAt, from, to)).length,
        completed: completed.length,
        open: wos.filter((wo) => isActiveWorkOrderStatus(wo.status)).length,
        openEscalations: data.escalations.filter(
          (row) => !row.resolvedAt && row.itemId && woCompany.get(row.itemId) === company.id
        ).length,
        avgResolutionHours: mean(completed.map(resolutionHours).filter((v): v is number => v != null)),
        cost: sumOrNull(completed.map(workOrderCost)),
      };
    })
    .sort((a, b) => b.open - a.open || b.created - a.created || a.name.localeCompare(b.name));
}

export type TechnicianRowStats = {
  id: string;
  name: string;
  email: string;
  isActive: boolean;
  assigned: number;
  completed: number;
  open: number;
  laborMinutes: number | null;
  avgResolutionHours: number | null;
  lastActivity: string | null;
};

export function technicianRows(data: ExecutiveDataset, from: Date, to: Date): TechnicianRowStats[] {
  const byTech = new Map<string, ExecWorkOrder[]>();
  for (const wo of data.workOrders) {
    for (const id of technicianIdsFor(wo)) {
      const list = byTech.get(id) ?? [];
      list.push(wo);
      byTech.set(id, list);
    }
  }
  const lastEvent = new Map<string, string>();
  for (const event of data.events) {
    const prev = lastEvent.get(event.actor_user_id);
    if (!prev || event.occurred_at > prev) lastEvent.set(event.actor_user_id, event.occurred_at);
  }
  return data.technicians
    .map((tech) => {
      const wos = byTech.get(tech.id) ?? [];
      const completed = wos.filter((wo) => inRange(wo.completedAt, from, to) && !isCancelledStatus(wo.status));
      const touched = wos.flatMap((wo) => [wo.completedAt, wo.startedAt, wo.assignedAt, wo.updatedAt]);
      const lastActivity =
        [lastEvent.get(tech.id), tech.lastLoginAt, ...touched]
          .filter((v): v is string => !!v && time(v) != null)
          .sort((a, b) => (time(b) ?? 0) - (time(a) ?? 0))[0] ?? null;
      return {
        id: tech.id,
        name: tech.name || tech.email,
        email: tech.email,
        isActive: tech.isActive,
        assigned: wos.filter((wo) => inRange(wo.assignedAt ?? wo.createdAt, from, to)).length,
        completed: completed.length,
        open: wos.filter((wo) => isActiveWorkOrderStatus(wo.status)).length,
        laborMinutes: sumOrNull(completed.map((wo) => laborMinutesFor(wo, tech.id))),
        avgResolutionHours: mean(completed.map(resolutionHours).filter((v): v is number => v != null)),
        lastActivity,
      };
    })
    .sort((a, b) => b.completed - a.completed || b.open - a.open || a.name.localeCompare(b.name));
}

export type ChargerRowStats = {
  asset: Asset;
  companyName: string;
  workOrders: number;
  open: number;
  lastWorkOrderAt: string | null;
  cost: number | null;
};

export function chargerRows(data: ExecutiveDataset, from: Date, to: Date): ChargerRowStats[] {
  const companies = new Map(data.companies.map((company) => [company.id, company.name]));
  const byAsset = new Map<string, ExecWorkOrder[]>();
  for (const wo of data.workOrders) {
    if (!wo.assetId) continue;
    const list = byAsset.get(wo.assetId) ?? [];
    list.push(wo);
    byAsset.set(wo.assetId, list);
  }
  return data.assets
    .map((asset) => {
      const wos = byAsset.get(asset.id) ?? [];
      const inPeriod = wos.filter((wo) => inRange(wo.createdAt, from, to));
      return {
        asset,
        companyName: asset.companyId ? companies.get(asset.companyId) ?? '—' : '—',
        workOrders: inPeriod.length,
        open: wos.filter((wo) => isActiveWorkOrderStatus(wo.status)).length,
        lastWorkOrderAt:
          wos.map((wo) => wo.createdAt).filter((v): v is string => !!v).sort().reverse()[0] ?? null,
        cost: sumOrNull(inPeriod.map(workOrderCost)),
      };
    })
    .sort(
      (a, b) =>
        b.workOrders - a.workOrders || b.open - a.open || (a.asset.name ?? '').localeCompare(b.asset.name ?? '')
    );
}

export type EscalationRow = {
  escalation: Escalation;
  ticket: string;
  companyName: string;
  ageDays: number | null;
  workOrderStatus: string | null;
};

export function escalationRows(data: ExecutiveDataset, now: Date): EscalationRow[] {
  const woById = new Map(data.workOrders.map((wo) => [wo.id, wo]));
  const assetCompany = new Map(data.assets.map((asset) => [asset.id, asset.companyId]));
  const companies = new Map(data.companies.map((company) => [company.id, company.name]));
  const levelRank: Record<string, number> = { third: 3, second: 2, first: 1 };
  return data.escalations
    .map((escalation) => {
      const wo = escalation.itemId ? woById.get(escalation.itemId) : undefined;
      const companyId = wo ? wo.companyId ?? (wo.assetId ? assetCompany.get(wo.assetId) : null) : null;
      return {
        escalation,
        ticket: wo?.ticketNumber || (escalation.itemId ? escalation.itemId.slice(0, 8) : '—'),
        companyName: companyId ? companies.get(companyId) ?? '—' : '—',
        ageDays: escalation.resolvedAt ? null : ageDays(escalation.createdAt, now),
        workOrderStatus: wo?.status ?? null,
      };
    })
    .sort((a, b) => {
      const openA = a.escalation.resolvedAt ? 0 : 1;
      const openB = b.escalation.resolvedAt ? 0 : 1;
      if (openA !== openB) return openB - openA;
      const level = (levelRank[b.escalation.currentLevel ?? ''] ?? 0) - (levelRank[a.escalation.currentLevel ?? ''] ?? 0);
      if (level) return level;
      return (b.ageDays ?? 0) - (a.ageDays ?? 0);
    });
}

// ---------------------------------------------------------------- deltas

export type Delta = { change: number; pct: number | null };

export function delta(current: number | null, previous: number | null): Delta | null {
  if (current == null || previous == null) return null;
  const change = current - previous;
  return { change, pct: previous === 0 ? null : change / Math.abs(previous) };
}

// ---------------------------------------------------------------- insights

export type Insight = {
  tone: 'critical' | 'warning' | 'info';
  title: string;
  detail: string;
  href?: string;
};

export function buildInsights(input: {
  current: PeriodKpis;
  previous: PeriodKpis;
  snap: Snapshot;
  companies: CompanyRowStats[];
  technicians: TechnicianRowStats[];
  warnings: string[];
}): Insight[] {
  const { current, previous, snap, companies, technicians } = input;
  const out: Insight[] = [];
  const plural = (n: number, one: string, many = `${one}s`) => `${n} ${n === 1 ? one : many}`;

  if (snap.thirdLevelEscalations > 0) {
    out.push({
      tone: 'critical',
      title: `${plural(snap.thirdLevelEscalations, 'escalation')} at level 3`,
      detail: 'The highest escalation level and still unresolved.',
      href: '/escalations',
    });
  }
  if (snap.openOver30Days > 0) {
    out.push({
      tone: 'critical',
      title: `${plural(snap.openOver30Days, 'work order')} open over 30 days`,
      detail: 'Long-running jobs in the backlog.',
      href: '/work-orders?age=30',
    });
  }
  if (snap.unassignedOpen > 0) {
    out.push({
      tone: 'warning',
      title: `${plural(snap.unassignedOpen, 'open work order')} without a technician`,
      detail: 'No one is assigned yet.',
      href: '/work-orders?assignee=none',
    });
  }
  if (snap.pmOverdue > 0) {
    out.push({
      tone: 'warning',
      title: `${plural(snap.pmOverdue, 'PM task')} overdue`,
      detail: 'Past their due date and not completed.',
      href: '/pm',
    });
  }
  if (
    current.completionRate != null &&
    previous.completionRate != null &&
    current.completionRate < previous.completionRate - 0.1
  ) {
    out.push({
      tone: 'warning',
      title: 'Completion rate is down',
      detail: `${Math.round(current.completionRate * 100)}% this period against ${Math.round(previous.completionRate * 100)}% before.`,
    });
  }
  if (snap.chargers > 0 && snap.chargersWithoutPm > 0) {
    out.push({
      tone: snap.chargersWithoutPm === snap.chargers ? 'warning' : 'info',
      title: `${plural(snap.chargersWithoutPm, 'charger')} with no maintenance scheduled`,
      detail: 'No next-maintenance date and no pending PM task.',
      href: '/chargers?pm=none',
    });
  }
  const busiest = companies.find((row) => row.open > 0);
  if (busiest && companies.filter((row) => row.open > 0).length > 1) {
    out.push({
      tone: 'info',
      title: `${busiest.name} has the most open work`,
      detail: `${plural(busiest.open, 'open work order')}${busiest.openEscalations ? `, ${plural(busiest.openEscalations, 'open escalation')}` : ''}.`,
      href: `/reports/clients?company=${busiest.id}`,
    });
  }
  const idle = technicians.filter((row) => row.isActive && row.completed === 0 && row.open === 0).length;
  if (idle > 0) {
    out.push({
      tone: 'info',
      title: `${plural(idle, 'technician')} with no work this period`,
      detail: 'Active accounts with nothing completed and nothing open.',
      href: '/reports/technicians',
    });
  }
  if (snap.lowStockItems > 0) {
    out.push({
      tone: 'warning',
      title: `${plural(snap.lowStockItems, 'inventory item')} at or below minimum stock`,
      detail: 'Reorder before the next job needs them.',
      href: '/inventory',
    });
  }
  return out;
}

// ---------------------------------------------------------------- executive model

export const ESCALATION_LEVELS = ['first', 'second', 'third'] as const;

export function executiveModel(data: ExecutiveDataset, period: Period, now: Date) {
  const current = periodKpis(data, period.from, period.to);
  const previous = periodKpis(data, period.previous.from, period.previous.to);
  const snap = snapshot(data, now);
  const companies = companyRows(data, period.from, period.to);
  const technicians = technicianRows(data, period.from, period.to);
  const createdInPeriod = data.workOrders.filter((wo) => inRange(wo.createdAt, period.from, period.to));
  const open = data.workOrders.filter((wo) => isActiveWorkOrderStatus(wo.status));
  const openEscalations = data.escalations.filter((row) => !row.resolvedAt);
  return {
    current,
    previous,
    snap,
    companies,
    technicians,
    chargers: chargerRows(data, period.from, period.to),
    trend: workOrderTrend(data, period),
    aging: backlogAging(data, now),
    createdInPeriod,
    open,
    openByStatus: countBy(open, (wo) => wo.status),
    createdByCategory: countBy(createdInPeriod, (wo) => wo.category),
    createdByPriority: countBy(createdInPeriod, (wo) => wo.priority),
    openEscalationsByLevel: ESCALATION_LEVELS.map((level) => ({
      key: level,
      label: humanize(level),
      value: openEscalations.filter((row) => row.currentLevel === level).length,
    })),
    insights: buildInsights({ current, previous, snap, companies, technicians, warnings: data.warnings }),
  };
}

export type ExecutiveModel = ReturnType<typeof executiveModel>;

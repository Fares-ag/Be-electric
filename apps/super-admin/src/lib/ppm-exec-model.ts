import { addMonthsIso, type PpmVisitListRow } from '@beelectric/supabase';

/** Executive PPM views: contract compliance, recurring defects, supply quality, instruments, pace. */

const FREQ_MONTHS: Record<string, number> = { monthly: 1, quarterly: 3, semiAnnually: 6, annually: 12 };
const DONE = new Set(['submitted', 'fm_reviewed', 'client_accepted']);
const AWAITING = new Set(['submitted', 'fm_reviewed']);

export type ExecContract = {
  id: string;
  reference: string;
  title: string;
  status: string;
  startDate: string | null;
  endDate: string | null;
  visitFrequency: string;
  visitsPerYear: number;
  clientName: string | null;
  endClientName: string | null;
};

export type ExecInstrument = {
  id: string;
  name: string;
  kind: string;
  serialNumber: string;
  certificateNumber: string | null;
  calibrationDue: string | null;
  isActive: boolean;
};

export type FailedRow = {
  result: string | null;
  comment: string | null;
  occurrenceId: string;
  itemCode: string;
  prompt: string;
  kind: string;
  isSafetyCritical: boolean;
  templateName: string | null;
};

export type ReadingRow = {
  value: number;
  itemCode: string;
  assetId: string;
  visitId: string | null;
  completedAt: string | null;
};

export type VisitOccurrence = {
  id: string;
  assetId: string;
  visitId: string | null;
  status: string;
  startedAt: string | null;
  completedAt: string | null;
  inspectionSource: string | null;
  label: string;
};

export type PpmExecData = {
  visits: PpmVisitListRow[];
  contracts: ExecContract[];
  instruments: ExecInstrument[];
  failed: FailedRow[];
  readings: ReadingRow[];
  occurrences: VisitOccurrence[];
};

// ─────────────────────────────────────────────────────────────────────────────
// Pure calculations (unit-tested)
// ─────────────────────────────────────────────────────────────────────────────

export type ContractCompliance = {
  contract: ExecContract;
  expected: number;
  done: number;
  awaiting: number;
  open: number;
  compliance: number | null;
  lastVisit: PpmVisitListRow | null;
  nextDue: string | null;
  overdue: boolean;
};

/** Visits due so far under each contract against visits submitted for review or accepted. */
export function contractCompliance(contracts: ExecContract[], visits: PpmVisitListRow[], today: string): ContractCompliance[] {
  return contracts.map((contract) => {
    const mine = visits
      .filter((v) => v.contractId === contract.id && v.status !== 'cancelled')
      .sort((a, b) => a.plannedStart.localeCompare(b.plannedStart));
    const months = FREQ_MONTHS[contract.visitFrequency] ?? 3;
    let expected = 0;
    if (contract.startDate && contract.startDate <= today) {
      let due = contract.startDate;
      while (due <= today && (!contract.endDate || due <= contract.endDate) && expected < 1000) {
        expected += 1;
        due = addMonthsIso(due, months);
      }
    }
    const done = mine.filter((v) => DONE.has(v.status)).length;
    const awaiting = mine.filter((v) => AWAITING.has(v.status)).length;
    const open = mine.filter((v) => !DONE.has(v.status)).length;
    const lastVisit = mine[mine.length - 1] ?? null;
    const nextDue = lastVisit ? addMonthsIso(lastVisit.plannedStart, months) : contract.startDate;
    return {
      contract,
      expected,
      done,
      awaiting,
      open,
      compliance: expected ? Math.min(done / expected, 1) : null,
      lastVisit,
      nextDue,
      overdue: contract.status === 'active' && !!nextDue && nextDue < today && !mine.some((v) => v.plannedStart >= nextDue),
    };
  });
}

export type FailedItemSummary = {
  key: string;
  itemCode: string;
  prompt: string;
  templateName: string | null;
  kind: string;
  safetyCritical: boolean;
  count: number;
  chargers: number;
};

/** Checks and readings that failed most often, across every visit. */
export function mostFailedItems(rows: FailedRow[], occurrences: VisitOccurrence[]): FailedItemSummary[] {
  const assetOf = new Map(occurrences.map((o) => [o.id, o.assetId]));
  const map = new Map<string, FailedItemSummary & { assets: Set<string> }>();
  for (const r of rows) {
    const key = `${r.templateName}|${r.itemCode}`;
    const e =
      map.get(key) ??
      { key, itemCode: r.itemCode, prompt: r.prompt, templateName: r.templateName, kind: r.kind, safetyCritical: r.isSafetyCritical, count: 0, chargers: 0, assets: new Set<string>() };
    e.count += 1;
    e.assets.add(assetOf.get(r.occurrenceId) ?? r.occurrenceId);
    map.set(key, e);
  }
  return [...map.values()]
    .map(({ assets, ...rest }) => ({ ...rest, chargers: assets.size }))
    .sort((a, b) => Number(b.safetyCritical) - Number(a.safetyCritical) || b.count - a.count);
}

export type SupplySummary = {
  assetId: string;
  label: string;
  visitId: string | null;
  at: string | null;
  phaseAvg: number | null;
  phaseImbalancePct: number | null;
  neutralAvg: number | null;
  neutralImbalancePct: number | null;
  previousPhaseAvg: number | null;
};

const PHASE = ['12.V1', '12.V2', '12.V3'];
const NEUTRAL = ['12.V4', '12.V5', '12.V6'];

/** Largest deviation from the mean as a share of the mean (the NEMA definition), in percent. */
export function imbalancePct(values: number[]): number | null {
  if (values.length < 2) return null;
  const avg = values.reduce((s, v) => s + v, 0) / values.length;
  if (!avg) return null;
  return (Math.max(...values.map((v) => Math.abs(v - avg))) / avg) * 100;
}

/** Latest supply readings per charger, with the change in average line voltage since the previous visit. */
export function supplyByCharger(readings: ReadingRow[], occurrences: VisitOccurrence[]): SupplySummary[] {
  const labelOf = new Map(occurrences.map((o) => [o.assetId, o.label]));
  const byAssetVisit = new Map<string, Map<string, ReadingRow[]>>();
  for (const r of readings) {
    if (!r.assetId) continue;
    const visits = byAssetVisit.get(r.assetId) ?? new Map<string, ReadingRow[]>();
    const key = r.visitId ?? r.completedAt ?? 'none';
    visits.set(key, [...(visits.get(key) ?? []), r]);
    byAssetVisit.set(r.assetId, visits);
  }
  const avg = (rows: ReadingRow[], codes: string[]) => {
    const vals = rows.filter((r) => codes.includes(r.itemCode)).map((r) => r.value);
    return vals.length ? vals.reduce((s, v) => s + v, 0) / vals.length : null;
  };
  const out: SupplySummary[] = [];
  for (const [assetId, visits] of byAssetVisit) {
    const ordered = [...visits.values()].sort((a, b) => (a[0].completedAt ?? '').localeCompare(b[0].completedAt ?? ''));
    const latest = ordered[ordered.length - 1];
    const previous = ordered.length > 1 ? ordered[ordered.length - 2] : null;
    out.push({
      assetId,
      label: labelOf.get(assetId) ?? assetId,
      visitId: latest[0].visitId,
      at: latest[0].completedAt,
      phaseAvg: avg(latest, PHASE),
      phaseImbalancePct: imbalancePct(latest.filter((r) => PHASE.includes(r.itemCode)).map((r) => r.value)),
      neutralAvg: avg(latest, NEUTRAL),
      neutralImbalancePct: imbalancePct(latest.filter((r) => NEUTRAL.includes(r.itemCode)).map((r) => r.value)),
      previousPhaseAvg: previous ? avg(previous, PHASE) : null,
    });
  }
  return out.sort((a, b) => (b.phaseImbalancePct ?? -1) - (a.phaseImbalancePct ?? -1));
}

/** Minutes from start to finish for inspections recorded in the technician app. */
export function inspectionMinutes(occurrences: VisitOccurrence[]): { count: number; median: number | null; average: number | null } {
  const mins = occurrences
    .filter((o) => o.status === 'completed' && o.inspectionSource === 'app' && o.startedAt && o.completedAt)
    .map((o) => (new Date(o.completedAt!).getTime() - new Date(o.startedAt!).getTime()) / 60_000)
    .filter((m) => m > 0 && m < 24 * 60)
    .sort((a, b) => a - b);
  if (!mins.length) return { count: 0, median: null, average: null };
  const mid = Math.floor(mins.length / 2);
  return {
    count: mins.length,
    median: mins.length % 2 ? mins[mid] : (mins[mid - 1] + mins[mid]) / 2,
    average: mins.reduce((s, m) => s + m, 0) / mins.length,
  };
}

export function daysUntil(dateIso: string | null, today: string): number | null {
  if (!dateIso) return null;
  return Math.round((Date.parse(`${dateIso.slice(0, 10)}T00:00:00Z`) - Date.parse(`${today}T00:00:00Z`)) / 86_400_000);
}

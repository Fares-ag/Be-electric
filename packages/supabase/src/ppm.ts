/**
 * PPM inspections: shared types, the report model and API calls used by the
 * admin/requestor web app and the Super Admin portal.
 *
 * Data comes from the `pm_visit_bundle` / `pm_visit_list` functions
 * (supabase/migrations/20261217190000_ppm_inspections.sql).
 */
import type { SupabaseClient } from '@supabase/supabase-js';
import type { Database, Json } from '../../../supabase/database.types';

type Client = SupabaseClient<Database>;

export const PPM_EVIDENCE_BUCKET = 'pm-evidence';

export type PpmVisitStatus =
  | 'planned'
  | 'in_progress'
  | 'submitted'
  | 'fm_reviewed'
  | 'client_accepted'
  | 'returned'
  | 'cancelled';

export type PpmResultValue = 'pass' | 'fail' | 'na';
export type PpmSignoffRole = 'provider' | 'fm_contractor' | 'client';
export type PpmEvidenceKind =
  | 'nameplate'
  | 'before'
  | 'after'
  | 'defect'
  | 'torque_mark'
  | 'general'
  | 'document';

export interface PpmChecklistItem {
  id: string;
  templateId: string;
  position: number;
  kind: 'check' | 'reading';
  sectionNo: number;
  itemCode: string;
  prompt: string;
  allowedResults: PpmResultValue[];
  unit: string | null;
  minValue: number | null;
  maxValue: number | null;
  isRequired: boolean;
  isSafetyCritical: boolean;
  photoRequired: boolean;
  photoOnFail: boolean;
  noteLabel: string | null;
  noteRequired: boolean;
  tracksParts: boolean;
  guidance: string | null;
}

export interface PpmTemplate {
  id: string;
  code: string;
  version: number;
  name: string;
  manufacturer: string | null;
  model: string | null;
  partNumber: string | null;
  appliesToAssetTypes: string[];
  status: 'draft' | 'active' | 'retired';
  introduction: string | null;
  requireNameplatePhoto: boolean;
  items: PpmChecklistItem[];
}

export interface PpmResult {
  itemId: string;
  result?: PpmResultValue;
  numericValue?: number;
  textValue?: string;
  comment?: string;
  minValue?: number;
  maxValue?: number;
  partQuantity?: number;
  partInventoryItemId?: string;
  workOrderId?: string;
}

export interface PpmAsset {
  id: string;
  name: string | null;
  assetType: string | null;
  location: string | null;
  manufacturer: string | null;
  model: string | null;
  serialNumber: string | null;
  partNumber: string | null;
  clientAssetTag: string | null;
  cluster: string | null;
  level: string | null;
  zone: string | null;
}

export interface PpmOccurrence {
  id: string;
  assetId: string;
  dueDate: string;
  status: 'pending' | 'completed' | 'overdue' | 'cancelled';
  outcome: 'pass' | 'fail' | null;
  startedAt: string | null;
  completedAt: string | null;
  completedById: string | null;
  completedByName: string | null;
  completionNotes: string | null;
  cancelReason: string | null;
  checklistTemplateId: string | null;
  technicianSignature: string | null;
  technicianSignedName: string | null;
  inspectionSource: 'app' | 'admin' | 'import' | null;
  metadata: Record<string, unknown> | null;
  assignedTechnicianNames: string[];
  asset: PpmAsset | null;
  results: PpmResult[];
  instrumentIds: string[];
}

export interface PpmInstrument {
  id: string;
  name: string;
  kind: string;
  manufacturer: string | null;
  model: string | null;
  serialNumber: string;
  rangeText: string | null;
  certificateNumber: string | null;
  calibrationLab: string | null;
  calibratedOn: string | null;
  calibrationDue: string | null;
  certificatePath: string | null;
  isActive: boolean;
  notes: string | null;
}

export interface PpmEvidence {
  id: string;
  visitId: string;
  occurrenceId: string | null;
  itemId: string | null;
  kind: PpmEvidenceKind;
  storagePath: string;
  fileName: string | null;
  mimeType: string | null;
  caption: string | null;
  takenAt: string | null;
  takenById: string | null;
  createdAt: string;
}

export interface PpmSignoff {
  id: string;
  visitId: string;
  role: PpmSignoffRole;
  decision: 'approved' | 'returned';
  signerUserId: string | null;
  signerName: string;
  signerTitle: string | null;
  companyId: string | null;
  companyName: string | null;
  signature: string | null;
  comment: string | null;
  signedAt: string;
}

export interface PpmContract {
  id: string;
  reference: string;
  title: string;
  clientCompanyId: string | null;
  endClientCompanyId: string;
  clientCompanyName: string | null;
  endClientCompanyName: string | null;
  siteId: string | null;
  startDate: string | null;
  endDate: string | null;
  visitFrequency: 'monthly' | 'quarterly' | 'semiAnnually' | 'annually';
  visitsPerYear: number;
  status: 'draft' | 'active' | 'expired' | 'terminated';
  scopeNotes: string | null;
}

/** Free-text summary sections of the visit report (editable before submission). */
export interface PpmVisitSummary {
  reactive?: string;
  majorIssues?: string;
  incidents?: string;
  constraints?: string;
  dependencies?: string;
  longLeadItems?: string;
  outOfScope?: string;
  risks?: string;
  recommendations?: string;
  notes?: string;
  dataGaps?: string[];
}

export const PPM_SUMMARY_FIELDS: { key: keyof Omit<PpmVisitSummary, 'dataGaps'>; label: string }[] = [
  { key: 'reactive', label: 'Reactive maintenance' },
  { key: 'majorIssues', label: 'Major issues' },
  { key: 'incidents', label: 'Incidents' },
  { key: 'constraints', label: 'Constraints' },
  { key: 'dependencies', label: 'Dependencies' },
  { key: 'longLeadItems', label: 'Long-lead items' },
  { key: 'outOfScope', label: 'Out-of-scope work' },
  { key: 'risks', label: 'Risks' },
  { key: 'recommendations', label: 'Recommendations' },
  { key: 'notes', label: 'Notes' },
];

export interface PpmVisit {
  id: string;
  contractId: string;
  scheduleId: string | null;
  visitNumber: number;
  title: string;
  plannedStart: string;
  plannedEnd: string;
  status: PpmVisitStatus;
  summary: PpmVisitSummary;
  submittedAt: string | null;
  fmReviewedAt: string | null;
  clientAcceptedAt: string | null;
  returnedAt: string | null;
  returnReason: string | null;
  createdAt: string;
  updatedAt: string;
}

export interface PpmSite {
  id: string;
  companyId: string;
  name: string;
  address: string | null;
}

export interface PpmPart {
  id: string;
  name: string;
  sku: string | null;
  unit: string | null;
}

export interface PpmVisitBundle {
  visit: PpmVisit;
  contract: PpmContract;
  site: PpmSite | null;
  templates: PpmTemplate[];
  occurrences: PpmOccurrence[];
  instruments: PpmInstrument[];
  evidence: PpmEvidence[];
  signoffs: PpmSignoff[];
  parts: PpmPart[];
}

export type PpmVisitListRow = Database['public']['Functions']['pm_visit_list']['Returns'][number];

// ─────────────────────────────────────────────────────────────────────────────
// Labels and workflow
// ─────────────────────────────────────────────────────────────────────────────

export const PPM_STATUS_LABELS: Record<PpmVisitStatus, string> = {
  planned: 'Planned',
  in_progress: 'In progress',
  submitted: 'Awaiting review',
  fm_reviewed: 'Awaiting client acceptance',
  client_accepted: 'Accepted',
  returned: 'Returned',
  cancelled: 'Cancelled',
};

export const PPM_SIGNOFF_ROLE_LABELS: Record<PpmSignoffRole, string> = {
  provider: 'Service provider',
  fm_contractor: 'FM contractor review',
  client: 'Client acceptance',
};

export function contractNeedsFmReview(contract: Pick<PpmContract, 'clientCompanyId' | 'endClientCompanyId'>): boolean {
  return !!contract.clientCompanyId && contract.clientCompanyId !== contract.endClientCompanyId;
}

export interface PpmNextStep {
  /** Who acts next, or null when the visit is finished or cancelled. */
  role: PpmSignoffRole | 'technician' | null;
  companyId: string | null;
  companyName: string | null;
  label: string;
}

export function ppmNextStep(
  visit: Pick<PpmVisit, 'status'>,
  contract: Pick<
    PpmContract,
    'clientCompanyId' | 'endClientCompanyId' | 'clientCompanyName' | 'endClientCompanyName'
  >
): PpmNextStep {
  const fm = contractNeedsFmReview(contract);
  switch (visit.status) {
    case 'planned':
    case 'in_progress':
      return { role: 'technician', companyId: null, companyName: null, label: 'Inspections in progress' };
    case 'returned':
      return { role: 'provider', companyId: null, companyName: null, label: 'Returned — fix and resubmit' };
    case 'submitted':
      return fm
        ? {
            role: 'fm_contractor',
            companyId: contract.clientCompanyId,
            companyName: contract.clientCompanyName,
            label: `Waiting for ${contract.clientCompanyName ?? 'the FM contractor'} to review`,
          }
        : {
            role: 'client',
            companyId: contract.endClientCompanyId,
            companyName: contract.endClientCompanyName,
            label: `Waiting for ${contract.endClientCompanyName ?? 'the client'} to accept`,
          };
    case 'fm_reviewed':
      return {
        role: 'client',
        companyId: contract.endClientCompanyId,
        companyName: contract.endClientCompanyName,
        label: `Waiting for ${contract.endClientCompanyName ?? 'the client'} to accept`,
      };
    case 'client_accepted':
      return { role: null, companyId: null, companyName: null, label: 'Accepted by the client' };
    default:
      return { role: null, companyId: null, companyName: null, label: 'Cancelled' };
  }
}

const FREQUENCY_MONTHS: Record<PpmContract['visitFrequency'], number> = {
  monthly: 1,
  quarterly: 3,
  semiAnnually: 6,
  annually: 12,
};

export function addMonthsIso(isoDate: string, months: number): string {
  const [y, m, d] = isoDate.slice(0, 10).split('-').map(Number);
  const target = new Date(Date.UTC(y, m - 1 + months, 1));
  const lastDay = new Date(Date.UTC(target.getUTCFullYear(), target.getUTCMonth() + 1, 0)).getUTCDate();
  target.setUTCDate(Math.min(d, lastDay));
  return target.toISOString().slice(0, 10);
}

export function nextVisitDue(visit: Pick<PpmVisit, 'plannedStart'>, contract: Pick<PpmContract, 'visitFrequency'>): string {
  return addMonthsIso(visit.plannedStart, FREQUENCY_MONTHS[contract.visitFrequency] ?? 3);
}

/** "527-01-30-/EV-08" → "EV-08"; falls back to the asset name. */
export function chargerLabel(asset: Pick<PpmAsset, 'clientAssetTag' | 'name' | 'id'> | null | undefined): string {
  const tag = asset?.clientAssetTag ?? '';
  const match = /EV-?\s*(\d+)/i.exec(tag) ?? /EV-?\s*(\d+)/i.exec(asset?.name ?? '');
  if (match) return `EV-${match[1].padStart(2, '0')}`;
  return asset?.name ?? asset?.id ?? 'Charger';
}

function chargerSortKey(asset: PpmAsset | null): [number, string] {
  const label = chargerLabel(asset);
  const n = /^EV-(\d+)$/.exec(label);
  return [n ? Number(n[1]) : Number.MAX_SAFE_INTEGER, label];
}

// ─────────────────────────────────────────────────────────────────────────────
// Report model
// ─────────────────────────────────────────────────────────────────────────────

export type Rag = 'green' | 'amber' | 'red';

export interface PpmRagLine {
  key: 'ppm' | 'defects' | 'readings' | 'evidence';
  label: string;
  status: Rag;
  detail: string;
}

export interface PpmReadingColumn {
  itemCode: string;
  label: string;
  unit: string;
}

export interface PpmRegisterRow {
  occurrenceId: string;
  label: string;
  asset: PpmAsset | null;
  templateName: string | null;
  dueDate: string;
  completedAt: string | null;
  status: PpmOccurrence['status'];
  outcome: PpmOccurrence['outcome'];
  passed: number;
  failed: number;
  na: number;
  unanswered: number;
  readings: Record<string, { value: number; outOfLimit: boolean } | null>;
  readingsMissing: boolean;
  technician: string | null;
  photos: number;
  source: PpmOccurrence['inspectionSource'];
}

export interface PpmException {
  occurrenceId: string;
  charger: string;
  kind: 'fail' | 'out_of_limit' | 'carried_forward' | 'missing_readings';
  itemCode: string | null;
  prompt: string;
  detail: string;
  safetyCritical: boolean;
  workOrderId: string | null;
}

export interface PpmNaGroup {
  templateName: string;
  itemCode: string;
  prompt: string;
  count: number;
  reasons: string[];
}

export interface PpmReportModel {
  bundle: PpmVisitBundle;
  title: string;
  nextStep: PpmNextStep;
  nextVisitDue: string;
  actualStart: string | null;
  actualEnd: string | null;
  kpis: {
    scheduled: number;
    completed: number;
    carriedForward: number;
    open: number;
    completionRate: number;
    checks: number;
    checksPassed: number;
    checksFailed: number;
    checksNa: number;
    readings: number;
    readingsOutOfLimit: number;
    chargersWithReadings: number;
    chargersWithFindings: number;
    photos: number;
  };
  rag: { overall: Rag; lines: PpmRagLine[] };
  readingColumns: PpmReadingColumn[];
  register: PpmRegisterRow[];
  exceptions: PpmException[];
  naGroups: PpmNaGroup[];
  partsUsed: { name: string; unit: string | null; quantity: number; chargers: number }[];
  instruments: (PpmInstrument & { validOnVisit: boolean })[];
  templateById: Map<string, PpmTemplate>;
  itemById: Map<string, PpmChecklistItem>;
  dataGaps: string[];
}

const RAG_ORDER: Record<Rag, number> = { green: 0, amber: 1, red: 2 };
const worst = (a: Rag, b: Rag): Rag => (RAG_ORDER[b] > RAG_ORDER[a] ? b : a);

function shortReadingLabel(prompt: string): string {
  return prompt.replace(/^Voltage\s+/i, '');
}

export function buildPpmReport(bundle: PpmVisitBundle): PpmReportModel {
  const templateById = new Map(bundle.templates.map((t) => [t.id, t]));
  const itemById = new Map<string, PpmChecklistItem>();
  for (const t of bundle.templates) for (const i of t.items) itemById.set(i.id, i);

  // Reading columns: union across templates, in item-code order.
  const readingCols = new Map<string, PpmReadingColumn>();
  for (const t of bundle.templates) {
    for (const i of t.items) {
      if (i.kind === 'reading' && !readingCols.has(i.itemCode)) {
        readingCols.set(i.itemCode, { itemCode: i.itemCode, label: shortReadingLabel(i.prompt), unit: i.unit ?? '' });
      }
    }
  }
  const readingColumns = [...readingCols.values()].sort((a, b) =>
    a.itemCode.localeCompare(b.itemCode, undefined, { numeric: true })
  );

  const photosByOccurrence = new Map<string, number>();
  for (const e of bundle.evidence) {
    if (e.occurrenceId && e.kind !== 'document') {
      photosByOccurrence.set(e.occurrenceId, (photosByOccurrence.get(e.occurrenceId) ?? 0) + 1);
    }
  }

  const sorted = [...bundle.occurrences].sort((a, b) => {
    const [na, la] = chargerSortKey(a.asset);
    const [nb, lb] = chargerSortKey(b.asset);
    return na - nb || la.localeCompare(lb) || a.dueDate.localeCompare(b.dueDate);
  });

  const exceptions: PpmException[] = [];
  const naMap = new Map<string, PpmNaGroup>();
  const partsMap = new Map<string, { name: string; unit: string | null; quantity: number; chargers: Set<string> }>();
  const partById = new Map(bundle.parts.map((p) => [p.id, p]));

  let checks = 0;
  let checksPassed = 0;
  let checksFailed = 0;
  let checksNa = 0;
  let readings = 0;
  let readingsOutOfLimit = 0;
  let chargersWithReadings = 0;
  let chargersWithFindings = 0;
  let safetyFail = false;

  const register: PpmRegisterRow[] = sorted.map((occ) => {
    const label = chargerLabel(occ.asset);
    const template = occ.checklistTemplateId ? templateById.get(occ.checklistTemplateId) ?? null : null;
    const resultByItem = new Map(occ.results.map((r) => [r.itemId, r]));
    let passed = 0;
    let failed = 0;
    let na = 0;
    let unanswered = 0;
    const row: PpmRegisterRow['readings'] = {};
    let requiredReadingsMissing = false;
    let anyReading = false;

    for (const item of template?.items ?? []) {
      const res = resultByItem.get(item.id);
      if (item.kind === 'check') {
        if (!res?.result) {
          if (occ.status === 'completed' && item.isRequired) unanswered += 1;
          continue;
        }
        checks += 1;
        if (res.result === 'pass') {
          passed += 1;
          checksPassed += 1;
        } else if (res.result === 'fail') {
          failed += 1;
          checksFailed += 1;
          if (item.isSafetyCritical) safetyFail = true;
          exceptions.push({
            occurrenceId: occ.id,
            charger: label,
            kind: 'fail',
            itemCode: item.itemCode,
            prompt: item.prompt,
            detail: res.comment ?? 'No description recorded',
            safetyCritical: item.isSafetyCritical,
            workOrderId: res.workOrderId ?? null,
          });
        } else {
          na += 1;
          checksNa += 1;
          const key = `${template?.id}:${item.itemCode}`;
          const group = naMap.get(key) ?? {
            templateName: template?.name ?? '',
            itemCode: item.itemCode,
            prompt: item.prompt,
            count: 0,
            reasons: [],
          };
          group.count += 1;
          if (res.comment && !group.reasons.includes(res.comment)) group.reasons.push(res.comment);
          naMap.set(key, group);
        }
        if (item.tracksParts && res.partQuantity && res.partQuantity > 0) {
          const part = res.partInventoryItemId ? partById.get(res.partInventoryItemId) : undefined;
          const key = res.partInventoryItemId ?? `item:${item.prompt}`;
          const entry = partsMap.get(key) ?? {
            name: part?.name ?? item.prompt,
            unit: part?.unit ?? null,
            quantity: 0,
            chargers: new Set<string>(),
          };
          entry.quantity += res.partQuantity;
          entry.chargers.add(occ.id);
          partsMap.set(key, entry);
        }
      } else {
        const value = res?.numericValue;
        if (typeof value === 'number') {
          anyReading = true;
          readings += 1;
          const min = res?.minValue ?? item.minValue;
          const max = res?.maxValue ?? item.maxValue;
          const out = (min != null && value < min) || (max != null && value > max);
          if (out) {
            readingsOutOfLimit += 1;
            exceptions.push({
              occurrenceId: occ.id,
              charger: label,
              kind: 'out_of_limit',
              itemCode: item.itemCode,
              prompt: item.prompt,
              detail: `${value} ${item.unit ?? ''} (limits ${min ?? '—'}–${max ?? '—'})${res?.comment ? ` — ${res.comment}` : ''}`,
              safetyCritical: false,
              workOrderId: res?.workOrderId ?? null,
            });
          }
          row[item.itemCode] = { value, outOfLimit: out };
        } else {
          row[item.itemCode] = null;
          if (item.isRequired && res?.result !== 'na') requiredReadingsMissing = true;
        }
      }
    }

    const readingsMissing = occ.status === 'completed' && requiredReadingsMissing;
    if (anyReading) chargersWithReadings += 1;
    if (failed > 0 || Object.values(row).some((r) => r?.outOfLimit)) chargersWithFindings += 1;

    if (occ.status === 'cancelled') {
      exceptions.push({
        occurrenceId: occ.id,
        charger: label,
        kind: 'carried_forward',
        itemCode: null,
        prompt: 'Not inspected on this visit',
        detail: occ.cancelReason ?? 'Carried forward',
        safetyCritical: false,
        workOrderId: null,
      });
    } else if (readingsMissing) {
      exceptions.push({
        occurrenceId: occ.id,
        charger: label,
        kind: 'missing_readings',
        itemCode: null,
        prompt: 'Voltage readings not recorded',
        detail: 'Required readings are missing for this charger',
        safetyCritical: false,
        workOrderId: null,
      });
    }

    return {
      occurrenceId: occ.id,
      label,
      asset: occ.asset,
      templateName: template?.name ?? null,
      dueDate: occ.dueDate,
      completedAt: occ.completedAt,
      status: occ.status,
      outcome: occ.outcome,
      passed,
      failed,
      na,
      unanswered,
      readings: row,
      readingsMissing,
      technician: occ.completedByName ?? occ.technicianSignedName ?? occ.assignedTechnicianNames[0] ?? null,
      photos: photosByOccurrence.get(occ.id) ?? 0,
      source: occ.inspectionSource,
    };
  });

  const scheduled = bundle.occurrences.length;
  const completed = bundle.occurrences.filter((o) => o.status === 'completed').length;
  const carriedForward = bundle.occurrences.filter((o) => o.status === 'cancelled').length;
  const open = scheduled - completed - carriedForward;
  const completionRate = scheduled ? completed / scheduled : 0;
  const missingReadingChargers = register.filter((r) => r.readingsMissing).length;
  const photos = bundle.evidence.filter((e) => e.kind !== 'document').length;
  const chargersWithPhotos = register.filter((r) => r.photos > 0).length;

  const completedDates = bundle.occurrences
    .map((o) => o.completedAt)
    .filter((d): d is string => !!d)
    .sort();

  const lines: PpmRagLine[] = [
    {
      key: 'ppm',
      label: 'PPM completion',
      status: completionRate >= 1 ? 'green' : completionRate >= 0.9 ? 'amber' : 'red',
      detail: `${completed} of ${scheduled} chargers inspected${carriedForward ? `, ${carriedForward} carried forward` : ''}`,
    },
    {
      key: 'defects',
      label: 'Defects',
      status: safetyFail ? 'red' : checksFailed > 0 ? 'amber' : 'green',
      detail:
        checksFailed === 0
          ? 'No failed checks'
          : `${checksFailed} failed check${checksFailed === 1 ? '' : 's'} on ${
              new Set(exceptions.filter((e) => e.kind === 'fail').map((e) => e.occurrenceId)).size
            } charger(s)${safetyFail ? ', including a safety-critical item' : ''}`,
    },
    {
      key: 'readings',
      label: 'Electrical readings',
      status: readingsOutOfLimit > 0 ? 'red' : missingReadingChargers > 0 ? 'amber' : 'green',
      detail:
        readingsOutOfLimit > 0
          ? `${readingsOutOfLimit} reading(s) outside limits`
          : missingReadingChargers > 0
            ? `Readings missing for ${missingReadingChargers} charger(s)`
            : `${readings} readings, all within limits`,
    },
    {
      key: 'evidence',
      label: 'Photo evidence',
      status: completed === 0 || chargersWithPhotos >= completed ? 'green' : 'amber',
      detail:
        completed === 0
          ? 'No inspections yet'
          : `${chargersWithPhotos} of ${completed} inspected chargers have photos linked`,
    },
  ];
  const overall = lines.reduce<Rag>((acc, l) => worst(acc, l.status), 'green');

  const visitDate = bundle.visit.plannedEnd;
  const instruments = bundle.instruments.map((i) => ({
    ...i,
    validOnVisit: !i.calibrationDue || i.calibrationDue >= (completedDates[completedDates.length - 1] ?? visitDate).slice(0, 10),
  }));

  const dataGaps = [...(bundle.visit.summary?.dataGaps ?? [])];

  return {
    bundle,
    title: `${bundle.contract.title} — ${bundle.visit.title}`,
    nextStep:
      (bundle.visit.status === 'planned' || bundle.visit.status === 'in_progress') && scheduled > 0 && open === 0
        ? { role: 'provider', companyId: null, companyName: null, label: 'All chargers done — ready for the provider to sign and submit' }
        : ppmNextStep(bundle.visit, bundle.contract),
    nextVisitDue: nextVisitDue(bundle.visit, bundle.contract),
    actualStart: completedDates[0] ?? null,
    actualEnd: completedDates[completedDates.length - 1] ?? null,
    kpis: {
      scheduled,
      completed,
      carriedForward,
      open,
      completionRate,
      checks,
      checksPassed,
      checksFailed,
      checksNa,
      readings,
      readingsOutOfLimit,
      chargersWithReadings,
      chargersWithFindings,
      photos,
    },
    rag: { overall, lines },
    readingColumns,
    register,
    exceptions: exceptions.sort(
      (a, b) =>
        Number(b.safetyCritical) - Number(a.safetyCritical) ||
        a.charger.localeCompare(b.charger, undefined, { numeric: true })
    ),
    naGroups: [...naMap.values()].sort((a, b) => b.count - a.count),
    partsUsed: [...partsMap.values()].map((p) => ({
      name: p.name,
      unit: p.unit,
      quantity: p.quantity,
      chargers: p.chargers.size,
    })),
    instruments,
    templateById,
    itemById,
    dataGaps,
  };
}

// ─────────────────────────────────────────────────────────────────────────────
// API
// ─────────────────────────────────────────────────────────────────────────────

function asError(error: { message?: string } | null, fallback: string): Error {
  return new Error(error?.message || fallback);
}

export async function fetchPpmVisitList(client: Client): Promise<PpmVisitListRow[]> {
  const { data, error } = await client.rpc('pm_visit_list');
  if (error) throw asError(error, 'Could not load PPM visits');
  return data ?? [];
}

export async function fetchPpmVisitBundle(client: Client, visitId: string): Promise<PpmVisitBundle> {
  const { data, error } = await client.rpc('pm_visit_bundle', { p_visit_id: visitId });
  if (error) throw asError(error, 'Could not load the PPM visit');
  if (!data) throw new Error('PPM visit not found');
  const bundle = data as unknown as PpmVisitBundle;
  bundle.visit.summary = (bundle.visit.summary ?? {}) as PpmVisitSummary;
  return bundle;
}

export interface PpmSignaturePayload {
  signerName: string;
  signerTitle?: string;
  signature?: string;
  comment?: string;
}

export async function submitPpmVisit(
  client: Client,
  visitId: string,
  payload: PpmSignaturePayload & { summary?: PpmVisitSummary }
): Promise<void> {
  const { error } = await client.rpc('pm_visit_submit', {
    p_visit_id: visitId,
    p_payload: payload as unknown as Json,
  });
  if (error) throw asError(error, 'Could not submit the visit');
}

export async function reviewPpmVisit(
  client: Client,
  visitId: string,
  decision: 'approved' | 'returned',
  payload: PpmSignaturePayload
): Promise<void> {
  const { error } = await client.rpc('pm_visit_review', {
    p_visit_id: visitId,
    p_decision: decision,
    p_payload: payload as unknown as Json,
  });
  if (error) throw asError(error, 'Could not record your decision');
}

export interface PpmCreateVisitInput {
  contractId: string;
  title?: string;
  visitNumber?: number;
  plannedStart: string;
  plannedEnd: string;
  assetIds: string[];
  technicianIds: string[];
  templateIds?: Record<string, string>;
  dueDates?: Record<string, string>;
}

export async function createPpmVisit(client: Client, input: PpmCreateVisitInput): Promise<string> {
  const { data, error } = await client.rpc('pm_create_visit', { p_payload: input as unknown as Json });
  if (error) throw asError(error, 'Could not plan the visit');
  return (data as { visitId: string }).visitId;
}

/** Signed URLs for private evidence files, keyed by storage path. */
export async function signPpmEvidenceUrls(
  client: Client,
  paths: string[],
  expiresInSeconds = 60 * 60
): Promise<Map<string, string>> {
  const unique = [...new Set(paths.filter(Boolean))];
  const out = new Map<string, string>();
  for (let i = 0; i < unique.length; i += 100) {
    const chunk = unique.slice(i, i + 100);
    const { data, error } = await client.storage.from(PPM_EVIDENCE_BUCKET).createSignedUrls(chunk, expiresInSeconds);
    if (error) throw asError(error, 'Could not load photos');
    for (const row of data ?? []) {
      if (row.path && row.signedUrl) out.set(row.path, row.signedUrl);
    }
  }
  return out;
}

import { describe, expect, it } from 'vitest';
import {
  addMonthsIso,
  buildPpmReport,
  chargerLabel,
  ppmNextStep,
  type PpmChecklistItem,
  type PpmOccurrence,
  type PpmVisitBundle,
} from '@beelectric/supabase';
import { notificationRelatedHref } from '@/lib/notifications';
import { canAccessRoute } from '@/lib/roles';

function item(partial: Partial<PpmChecklistItem> & Pick<PpmChecklistItem, 'id' | 'itemCode'>): PpmChecklistItem {
  return {
    templateId: 'tpl',
    position: 1,
    kind: 'check',
    sectionNo: 1,
    prompt: `Check ${partial.itemCode}`,
    allowedResults: ['pass', 'fail', 'na'],
    unit: null,
    minValue: null,
    maxValue: null,
    isRequired: true,
    isSafetyCritical: false,
    photoRequired: false,
    photoOnFail: true,
    noteLabel: null,
    noteRequired: false,
    tracksParts: false,
    guidance: null,
    ...partial,
  };
}

const items: PpmChecklistItem[] = [
  item({ id: 'i1', itemCode: '1.1', isSafetyCritical: true }),
  item({ id: 'i2', itemCode: '1.2' }),
  item({ id: 'i3', itemCode: '16.2' }),
  item({ id: 'v1', itemCode: '12.V1', kind: 'reading', sectionNo: 12, prompt: 'Voltage L1–L2', unit: 'V', minValue: 360, maxValue: 440 }),
  item({ id: 'v7', itemCode: '12.V7', kind: 'reading', sectionNo: 12, prompt: 'Voltage N–PE', unit: 'V', isRequired: false }),
];

function occ(id: string, tag: string, partial: Partial<PpmOccurrence>): PpmOccurrence {
  return {
    id,
    assetId: `asset-${id}`,
    dueDate: '2026-11-22',
    status: 'completed',
    outcome: 'pass',
    startedAt: null,
    completedAt: '2026-11-22T09:00:00Z',
    completedById: 'tech',
    completedByName: 'Tech One',
    completionNotes: null,
    cancelReason: null,
    checklistTemplateId: 'tpl',
    technicianSignature: null,
    technicianSignedName: null,
    inspectionSource: 'import',
    metadata: null,
    assignedTechnicianNames: [],
    asset: {
      id: `asset-${id}`,
      name: `Charger ${id}`,
      assetType: '22kW AC',
      location: null,
      manufacturer: 'Siemens',
      model: null,
      serialNumber: `SN-${id}`,
      partNumber: null,
      clientAssetTag: tag,
      cluster: 'A',
      level: 'Basement-1',
      zone: 'ZONE-1',
    },
    results: [],
    instrumentIds: ['inst'],
    ...partial,
  };
}

function bundle(occurrences: PpmOccurrence[]): PpmVisitBundle {
  return {
    visit: {
      id: 'visit',
      contractId: 'contract',
      scheduleId: null,
      visitNumber: 1,
      title: 'Visit 1',
      plannedStart: '2026-11-22',
      plannedEnd: '2026-11-29',
      status: 'in_progress',
      summary: { dataGaps: ['Readings for EV-25 to EV-34 were not in the paper register.'] },
      submittedAt: null,
      fmReviewedAt: null,
      clientAcceptedAt: null,
      returnedAt: null,
      returnReason: null,
      createdAt: '2026-11-20T00:00:00Z',
      updatedAt: '2026-11-20T00:00:00Z',
    },
    contract: {
      id: 'contract',
      reference: 'REF-1',
      title: 'EV charger PPM',
      clientCompanyId: 'fm',
      endClientCompanyId: 'client',
      clientCompanyName: 'FM Co',
      endClientCompanyName: 'Client Co',
      siteId: null,
      startDate: '2026-11-22',
      endDate: null,
      visitFrequency: 'quarterly',
      visitsPerYear: 4,
      status: 'active',
      scopeNotes: null,
    },
    site: null,
    templates: [
      {
        id: 'tpl',
        code: 'AC22',
        version: 1,
        name: 'AC checklist',
        manufacturer: 'Siemens',
        model: null,
        partNumber: null,
        appliesToAssetTypes: ['22kW AC'],
        status: 'active',
        introduction: null,
        requireNameplatePhoto: true,
        items,
      },
    ],
    occurrences,
    instruments: [
      {
        id: 'inst',
        name: 'Multimeter',
        kind: 'multimeter',
        manufacturer: 'Fluke',
        model: '87V',
        serialNumber: '1',
        rangeText: null,
        certificateNumber: 'C1',
        calibrationLab: null,
        calibratedOn: '2026-11-21',
        calibrationDue: '2027-11-21',
        certificatePath: null,
        isActive: true,
        notes: null,
      },
    ],
    evidence: [],
    signoffs: [],
    parts: [],
  };
}

const allPass = (extra: PpmOccurrence['results'] = []): PpmOccurrence['results'] => [
  { itemId: 'i1', result: 'pass' },
  { itemId: 'i2', result: 'pass' },
  { itemId: 'i3', result: 'na', comment: 'No cable management fitted' },
  ...extra,
];

describe('buildPpmReport', () => {
  it('summarises a clean visit as green apart from missing evidence', () => {
    const report = buildPpmReport(
      bundle([
        occ('a', '527-01-30-/EV-02', { results: allPass([{ itemId: 'v1', numericValue: 421.4 }]) }),
        occ('b', '527-01-30-/EV-01', { results: allPass([{ itemId: 'v1', numericValue: 419 }]) }),
      ])
    );
    expect(report.register.map((r) => r.label)).toEqual(['EV-01', 'EV-02']);
    expect(report.kpis).toMatchObject({
      scheduled: 2,
      completed: 2,
      checksPassed: 4,
      checksNa: 2,
      checksFailed: 0,
      readings: 2,
      readingsOutOfLimit: 0,
    });
    expect(report.rag.lines.find((l) => l.key === 'ppm')?.status).toBe('green');
    expect(report.rag.lines.find((l) => l.key === 'defects')?.status).toBe('green');
    expect(report.rag.lines.find((l) => l.key === 'readings')?.status).toBe('green');
    expect(report.naGroups).toEqual([
      expect.objectContaining({ itemCode: '16.2', count: 2, reasons: ['No cable management fitted'] }),
    ]);
    expect(report.readingColumns.map((c) => c.itemCode)).toEqual(['12.V1', '12.V7']);
    expect(report.dataGaps).toHaveLength(1);
    expect(report.nextVisitDue).toBe('2027-02-22');
  });

  it('flags safety-critical fails, out-of-limit and missing readings', () => {
    const report = buildPpmReport(
      bundle([
        occ('a', 'EV-01', {
          outcome: 'fail',
          results: [
            { itemId: 'i1', result: 'fail', comment: 'Earth bond loose' },
            { itemId: 'i2', result: 'pass' },
            { itemId: 'i3', result: 'pass' },
            { itemId: 'v1', numericValue: 455 },
          ],
        }),
        occ('b', 'EV-02', { results: allPass() }),
      ])
    );
    expect(report.rag.overall).toBe('red');
    expect(report.rag.lines.find((l) => l.key === 'defects')?.status).toBe('red');
    expect(report.rag.lines.find((l) => l.key === 'readings')?.status).toBe('red');
    expect(report.exceptions[0]).toMatchObject({ charger: 'EV-01', kind: 'fail', safetyCritical: true });
    expect(report.exceptions.map((e) => e.kind).sort()).toEqual(['fail', 'missing_readings', 'out_of_limit']);
    expect(report.register[1].readingsMissing).toBe(true);
    expect(report.kpis.chargersWithFindings).toBe(1);
  });

  it('counts carried-forward chargers and amber completion', () => {
    const occurrences = Array.from({ length: 10 }, (_, i) =>
      occ(`o${i}`, `EV-${i + 1}`, { results: allPass([{ itemId: 'v1', numericValue: 420 }]) })
    );
    occurrences[9] = { ...occurrences[9], status: 'cancelled', outcome: null, completedAt: null, cancelReason: 'Bay occupied', results: [] };
    const report = buildPpmReport(bundle(occurrences));
    expect(report.kpis.carriedForward).toBe(1);
    expect(report.kpis.completionRate).toBeCloseTo(0.9);
    expect(report.rag.lines.find((l) => l.key === 'ppm')?.status).toBe('amber');
    expect(report.exceptions.find((e) => e.kind === 'carried_forward')?.detail).toBe('Bay occupied');
  });
});

describe('PPM workflow helpers', () => {
  const contract = {
    clientCompanyId: 'fm',
    endClientCompanyId: 'client',
    clientCompanyName: 'FM Co',
    endClientCompanyName: 'Client Co',
  };

  it('routes a submitted visit to the FM contractor, then the client', () => {
    expect(ppmNextStep({ status: 'submitted' }, contract)).toMatchObject({ role: 'fm_contractor', companyId: 'fm' });
    expect(ppmNextStep({ status: 'fm_reviewed' }, contract)).toMatchObject({ role: 'client', companyId: 'client' });
    expect(ppmNextStep({ status: 'submitted' }, { ...contract, clientCompanyId: null })).toMatchObject({
      role: 'client',
    });
    expect(ppmNextStep({ status: 'client_accepted' }, contract).role).toBeNull();
  });

  it('adds months without overflowing short months', () => {
    expect(addMonthsIso('2026-11-30', 3)).toBe('2027-02-28');
    expect(addMonthsIso('2026-11-22', 12)).toBe('2027-11-22');
  });

  it('labels chargers by their EV tag', () => {
    expect(chargerLabel({ id: 'x', name: 'Charger', clientAssetTag: '527-01-30-/EV-7' })).toBe('EV-07');
    expect(chargerLabel({ id: 'x', name: 'Plaza DC', clientAssetTag: null })).toBe('Plaza DC');
  });

  it('links PPM notifications by role and lets requestors open reports', () => {
    expect(notificationRelatedHref({ relatedId: 'v1', relatedType: 'pm_visit' }, 'admin')).toBe('/ppm/v1');
    expect(notificationRelatedHref({ relatedId: 'v1', relatedType: 'pm_visit' }, 'requestor')).toBe('/ppm-reports/v1');
    expect(canAccessRoute('/ppm-reports/v1', 'requestor')).toBe(true);
    expect(canAccessRoute('/ppm-reports/v1', 'admin')).toBe(true);
    expect(canAccessRoute('/ppm/v1', 'requestor')).toBe(false);
    expect(canAccessRoute('/ppm/templates', 'manager')).toBe(true);
  });
});

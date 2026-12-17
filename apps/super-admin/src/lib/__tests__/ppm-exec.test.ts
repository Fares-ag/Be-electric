import { describe, expect, it } from 'vitest';
import type { PpmVisitListRow } from '@beelectric/supabase';
import {
  contractCompliance,
  daysUntil,
  imbalancePct,
  inspectionMinutes,
  mostFailedItems,
  supplyByCharger,
  type ExecContract,
  type VisitOccurrence,
} from '@/lib/ppm-exec-model';

const contract: ExecContract = {
  id: 'c1',
  reference: 'REF',
  title: 'PPM',
  status: 'active',
  startDate: '2026-11-22',
  endDate: null,
  visitFrequency: 'quarterly',
  visitsPerYear: 4,
  clientName: 'FM',
  endClientName: 'Client',
};

function visit(partial: Partial<PpmVisitListRow>): PpmVisitListRow {
  return {
    id: 'v1',
    contractId: 'c1',
    contractReference: 'REF',
    contractTitle: 'PPM',
    clientCompanyName: 'FM',
    endClientCompanyName: 'Client',
    visitNumber: 1,
    title: 'Visit 1',
    plannedStart: '2026-11-22',
    plannedEnd: '2026-11-29',
    status: 'client_accepted',
    submittedAt: null,
    clientAcceptedAt: null,
    total: 47,
    completed: 47,
    cancelled: 0,
    failed: 0,
    lastActivityAt: null,
    ...partial,
  };
}

const occ = (id: string, assetId: string, label: string, extra: Partial<VisitOccurrence> = {}): VisitOccurrence => ({
  id,
  assetId,
  visitId: 'v1',
  status: 'completed',
  startedAt: null,
  completedAt: '2026-11-22T09:00:00Z',
  inspectionSource: 'import',
  label,
  ...extra,
});

describe('contractCompliance', () => {
  it('counts visits due since the start date and flags an overdue next visit', () => {
    const [c] = contractCompliance([contract], [visit({})], '2027-03-01');
    expect(c.expected).toBe(2);
    expect(c.done).toBe(1);
    expect(c.compliance).toBe(0.5);
    expect(c.nextDue).toBe('2027-02-22');
    expect(c.overdue).toBe(true);
  });

  it('is on track before the next visit is due', () => {
    const [c] = contractCompliance([contract], [visit({ status: 'submitted' })], '2026-12-17');
    expect(c).toMatchObject({ expected: 1, done: 1, awaiting: 1, compliance: 1, overdue: false });
  });
});

describe('mostFailedItems', () => {
  it('groups fails by checklist item and counts distinct chargers', () => {
    const rows = [
      { result: 'fail', comment: null, occurrenceId: 'o1', itemCode: '3.8', prompt: 'Filter', kind: 'check', isSafetyCritical: false, templateName: 'AC' },
      { result: 'fail', comment: null, occurrenceId: 'o2', itemCode: '3.8', prompt: 'Filter', kind: 'check', isSafetyCritical: false, templateName: 'AC' },
      { result: 'fail', comment: null, occurrenceId: 'o3', itemCode: '1.1', prompt: 'Isolate', kind: 'check', isSafetyCritical: true, templateName: 'AC' },
    ];
    const out = mostFailedItems(rows, [occ('o1', 'a1', 'EV-01'), occ('o2', 'a1', 'EV-01'), occ('o3', 'a2', 'EV-02')]);
    expect(out[0]).toMatchObject({ itemCode: '1.1', safetyCritical: true, count: 1 });
    expect(out[1]).toMatchObject({ itemCode: '3.8', count: 2, chargers: 1 });
  });
});

describe('supply voltages', () => {
  it('computes imbalance as the largest deviation from the mean', () => {
    expect(imbalancePct([423.3, 418.7, 422.2])).toBeCloseTo(0.6407, 3);
    expect(imbalancePct([400])).toBeNull();
  });

  it('reports the latest visit per charger and the change since the previous one', () => {
    const mk = (visitId: string, at: string, vals: number[]) =>
      vals.map((value, i) => ({ value, itemCode: `12.V${i + 1}`, assetId: 'a1', visitId, completedAt: at }));
    const out = supplyByCharger(
      [...mk('v1', '2026-11-22T09:00:00Z', [420, 420, 420, 240, 240, 240]), ...mk('v2', '2027-02-22T09:00:00Z', [410, 412, 414, 236, 237, 238])],
      [occ('o1', 'a1', 'EV-01')]
    );
    expect(out).toHaveLength(1);
    expect(out[0].label).toBe('EV-01');
    expect(out[0].phaseAvg).toBeCloseTo(412);
    expect(out[0].previousPhaseAvg).toBeCloseTo(420);
    expect(out[0].neutralAvg).toBeCloseTo(237);
  });
});

describe('inspection pace and dates', () => {
  it('uses only app inspections with a real duration', () => {
    const out = inspectionMinutes([
      occ('o1', 'a1', 'EV-01', { inspectionSource: 'app', startedAt: '2026-11-22T09:00:00Z', completedAt: '2026-11-22T09:30:00Z' }),
      occ('o2', 'a2', 'EV-02', { inspectionSource: 'app', startedAt: '2026-11-22T10:00:00Z', completedAt: '2026-11-22T10:50:00Z' }),
      occ('o3', 'a3', 'EV-03', { inspectionSource: 'import', startedAt: '2026-11-22T12:00:00Z', completedAt: '2026-11-22T12:00:00Z' }),
    ]);
    expect(out).toEqual({ count: 2, median: 40, average: 40 });
  });

  it('counts days until a calibration date', () => {
    expect(daysUntil('2027-11-21', '2026-12-17')).toBe(339);
    expect(daysUntil(null, '2026-12-17')).toBeNull();
  });
});

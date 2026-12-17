import { describe, expect, it } from 'vitest';
import {
  backlogAging,
  buildInsights,
  chargerRows,
  companyRows,
  delta,
  escalationRows,
  executiveModel,
  humanize,
  median,
  periodKpis,
  scopeDataset,
  snapshot,
  technicianIdsFor,
  technicianRows,
  workOrderCost,
  workOrderTrend,
} from '../analytics';
import type { ExecWorkOrder, ExecutiveDataset } from '../executive-data';
import { bucketsFor, resolvePeriod } from '../period';

const NOW = new Date(2026, 11, 17, 12, 0, 0); // 17 Dec 2026, local noon

function iso(daysAgo: number, hour = 9): string {
  return new Date(2026, 11, 17 - daysAgo, hour, 0, 0).toISOString();
}

function wo(partial: Partial<ExecWorkOrder> & { id: string }): ExecWorkOrder {
  return { status: 'open', priority: 'medium', createdAt: iso(1), ...partial };
}

function dataset(partial: Partial<ExecutiveDataset> = {}): ExecutiveDataset {
  return {
    fetchedAt: NOW.toISOString(),
    users: [],
    technicians: [
      { id: 't1', name: 'Amal', email: 'amal@example.com', role: 'technician', isActive: true, companyId: null, department: null },
      { id: 't2', name: 'Badr', email: 'badr@example.com', role: 'technician', isActive: true, companyId: null, department: null },
    ],
    companies: [
      { id: 'c1', name: 'Alpha Mall' },
      { id: 'c2', name: 'Beta Towers' },
    ],
    workOrders: [],
    assets: [
      { id: 'a1', name: 'AM-01', assetType: '22kWAC', location: 'P1', manufacturer: null, model: null, serialNumber: null, installationDate: null, lastMaintenanceDate: null, nextMaintenanceDate: null, status: 'active', companyId: 'c1', createdAt: null },
      { id: 'a2', name: 'BT-01', assetType: '60kW.DC', location: 'B2', manufacturer: null, model: null, serialNumber: null, installationDate: null, lastMaintenanceDate: null, nextMaintenanceDate: '2027-01-10', status: 'active', companyId: 'c2', createdAt: null },
    ],
    parts: [],
    occurrences: [],
    schedules: [],
    escalations: [],
    purchaseOrders: [],
    vendors: [],
    support: [],
    inventory: [],
    audit: [],
    events: [],
    warnings: [],
    ...partial,
  };
}

describe('humanize', () => {
  it('uses overrides, splits camelCase and snake_case', () => {
    expect(humanize('mechanicalHvac')).toBe('Mechanical & HVAC');
    expect(humanize('inProgress')).toBe('In progress');
    expect(humanize('reactive')).toBe('Reactive');
    expect(humanize('needs_review')).toBe('Needs review');
    expect(humanize(null)).toBe('Not set');
  });
});

describe('work order helpers', () => {
  it('merges every technician column without duplicates', () => {
    expect(technicianIdsFor(wo({ id: 'w', assignedTechnicianIds: ['t1'], primaryTechnicianId: 't1', assignedTechnicianId: 't2' })).sort()).toEqual(['t1', 't2']);
  });

  it('prefers total cost, then labour + parts, then actual', () => {
    expect(workOrderCost(wo({ id: 'w', totalCost: 500, laborCost: 1 }))).toBe(500);
    expect(workOrderCost(wo({ id: 'w', laborCost: 100, partsCost: null }))).toBe(100);
    expect(workOrderCost(wo({ id: 'w', actualCost: 70 }))).toBe(70);
    expect(workOrderCost(wo({ id: 'w' }))).toBeNull();
  });

  it('computes medians for odd and even lengths', () => {
    expect(median([5, 1, 3])).toBe(3);
    expect(median([4, 1, 3, 2])).toBe(2.5);
    expect(median([])).toBeNull();
  });
});

describe('periodKpis', () => {
  const period = resolvePeriod('7d', NOW);
  const data = dataset({
    workOrders: [
      wo({ id: 'w1', createdAt: iso(2, 8), assignedAt: iso(2, 9), completedAt: iso(2, 12), status: 'completed', totalCost: 200 }),
      wo({ id: 'w2', createdAt: iso(3, 8), startedAt: iso(3, 10), status: 'inProgress', assignedTechnicianIds: ['t1'] }),
      wo({ id: 'w3', createdAt: iso(20), completedAt: iso(1, 8), status: 'completed', assignedTechnicianIds: ['t2'] }),
      wo({ id: 'w4', createdAt: iso(1), completedAt: iso(1, 10), status: 'cancelled' }),
    ],
    escalations: [
      { id: 'e1', ruleId: null, type: 'workOrderOverdue', itemId: 'w2', itemType: 'work_order', currentLevel: 'first', createdAt: iso(1), resolvedAt: null, resolvedBy: null, notes: null },
    ],
    occurrences: [
      { id: 'p1', dueDate: '2026-12-15', completedAt: new Date(2026, 11, 15, 18).toISOString(), status: 'completed', assetId: 'a1' },
      { id: 'p2', dueDate: '2026-12-14', completedAt: new Date(2026, 11, 16, 9).toISOString(), status: 'completed', assetId: 'a1' },
      { id: 'p3', dueDate: '2026-12-13', status: 'pending', assetId: 'a2' },
    ],
  });
  const kpis = periodKpis(data, period.from, period.to);

  it('counts created and completed, excluding cancellations from completions', () => {
    expect(kpis.created).toBe(3); // w1, w2, w4
    expect(kpis.completed).toBe(2); // w1, w3 (w4 cancelled)
  });

  it('completion rate is the share of new work already done', () => {
    expect(kpis.completionRate).toBeCloseTo(2 / 3); // w1 completed, w4 has completedAt
  });

  it('measures resolution and first response in hours', () => {
    expect(kpis.medianResolutionHours).not.toBeNull();
    expect(kpis.avgFirstResponseHours).toBeCloseTo((1 + 2) / 2); // w1 assigned after 1h, w2 started after 2h
  });

  it('PM compliance counts same-day completion as on time', () => {
    expect(kpis.pmDue).toBe(3);
    expect(kpis.pmOnTime).toBe(1);
    expect(kpis.pmCompliance).toBeCloseTo(1 / 3);
  });

  it('sums recorded cost and counts active technicians', () => {
    expect(kpis.cost).toBe(200);
    expect(kpis.activeTechnicians).toBe(2);
    expect(kpis.escalationsRaised).toBe(1);
  });
});

describe('snapshot, aging and trend', () => {
  const data = dataset({
    workOrders: [
      wo({ id: 'w1', createdAt: iso(1), status: 'open', assetId: 'a1', assignedTechnicianIds: ['t1'] }),
      wo({ id: 'w2', createdAt: iso(10), status: 'inProgress', assetId: 'a1' }),
      wo({ id: 'w3', createdAt: iso(40), status: 'assigned', isPaused: true, assignedTechnicianIds: ['t2'] }),
      wo({ id: 'w4', createdAt: iso(5), completedAt: iso(4), status: 'completed' }),
    ],
    escalations: [
      { id: 'e1', ruleId: null, type: 'workOrderOverdue', itemId: 'w3', itemType: 'work_order', currentLevel: 'third', createdAt: iso(3), resolvedAt: null, resolvedBy: null, notes: null },
    ],
  });

  it('describes the live state', () => {
    const snap = snapshot(data, NOW);
    expect(snap.openBacklog).toBe(3);
    expect(snap.openOver7Days).toBe(2);
    expect(snap.openOver30Days).toBe(1);
    expect(snap.unassignedOpen).toBe(1);
    expect(snap.pausedOpen).toBe(1);
    expect(snap.thirdLevelEscalations).toBe(1);
    expect(snap.chargersWithOpenWork).toBe(1);
    expect(snap.chargersWithoutPm).toBe(1); // a1 has no next date; a2 does
    expect(snap.techniciansOnOpenWork).toBe(2);
  });

  it('buckets open work by age', () => {
    expect(backlogAging(data, NOW).map((row) => row.value)).toEqual([1, 0, 1, 1]);
  });

  it('puts created and completed into the period buckets', () => {
    const period = resolvePeriod('30d', NOW);
    const trend = workOrderTrend(data, period);
    expect(trend).toHaveLength(bucketsFor(period).length);
    expect(trend.reduce((sum, p) => sum + p.created, 0)).toBe(3); // w3 is outside 30 days
    expect(trend.reduce((sum, p) => sum + p.completed, 0)).toBe(1);
  });
});

describe('entity rows and scoping', () => {
  const period = resolvePeriod('30d', NOW);
  const data = dataset({
    workOrders: [
      wo({ id: 'w1', assetId: 'a1', status: 'open', assignedTechnicianIds: ['t1'] }),
      wo({ id: 'w2', companyId: 'c2', status: 'completed', createdAt: iso(3), completedAt: iso(2), assignedTechnicianIds: ['t2'], laborHours: 1.5 }),
    ],
    escalations: [
      { id: 'e1', ruleId: null, type: 'workOrderOverdue', itemId: 'w1', itemType: 'work_order', currentLevel: 'second', createdAt: iso(2), resolvedAt: null, resolvedBy: null, notes: null },
    ],
  });

  it('attributes work to a client through the charger when the work order has none', () => {
    const rows = companyRows(data, period.from, period.to);
    expect(rows.find((row) => row.id === 'c1')).toMatchObject({ open: 1, chargers: 1, openEscalations: 1 });
    expect(rows.find((row) => row.id === 'c2')).toMatchObject({ completed: 1, open: 0 });
  });

  it('scopes every related table to one client', () => {
    const scoped = scopeDataset(data, 'c1');
    expect(scoped.workOrders.map((row) => row.id)).toEqual(['w1']);
    expect(scoped.assets.map((row) => row.id)).toEqual(['a1']);
    expect(scoped.escalations).toHaveLength(1);
    expect(scoped.technicians.map((row) => row.id)).toEqual(['t1']);
    expect(scopeDataset(data, null)).toBe(data);
  });

  it('ranks technicians by completed work with labour time', () => {
    const rows = technicianRows(data, period.from, period.to);
    expect(rows[0]).toMatchObject({ id: 't2', completed: 1, laborMinutes: 90 });
    expect(rows[1]).toMatchObject({ id: 't1', open: 1, completed: 0 });
  });

  it('counts work per charger and sorts open escalations first', () => {
    expect(chargerRows(data, period.from, period.to)[0]).toMatchObject({ workOrders: 1, open: 1, companyName: 'Alpha Mall' });
    expect(escalationRows(data, NOW)[0]).toMatchObject({ companyName: 'Alpha Mall', ticket: 'w1' });
  });
});

describe('delta and insights', () => {
  it('handles zero and missing baselines', () => {
    expect(delta(10, 5)).toEqual({ change: 5, pct: 1 });
    expect(delta(3, 0)).toEqual({ change: 3, pct: null });
    expect(delta(null, 4)).toBeNull();
  });

  it('flags level-3 escalations and old backlog as critical', () => {
    const data = dataset({
      workOrders: [wo({ id: 'w1', createdAt: iso(45) })],
      escalations: [
        { id: 'e1', ruleId: null, type: 'workOrderOverdue', itemId: 'w1', itemType: 'work_order', currentLevel: 'third', createdAt: iso(3), resolvedAt: null, resolvedBy: null, notes: null },
      ],
    });
    const model = executiveModel(data, resolvePeriod('30d', NOW), NOW);
    const critical = model.insights.filter((item) => item.tone === 'critical').map((item) => item.title);
    expect(critical).toEqual(['1 escalation at level 3', '1 work order open over 30 days']);
    expect(buildInsights({ ...model, snap: { ...model.snap, thirdLevelEscalations: 0, openOver30Days: 0, unassignedOpen: 0, chargersWithoutPm: 0 }, warnings: [] }).some((i) => i.tone === 'critical')).toBe(false);
  });
});

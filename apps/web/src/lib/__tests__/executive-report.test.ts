import { describe, expect, it } from 'vitest';
import { buildExecutiveReportHtml } from '@/lib/executive-report/html';
import type { ExecutiveReportData } from '@/lib/executive-report/types';

const sampleData: ExecutiveReportData = {
  generatedAt: '2026-08-27T12:00:00.000Z',
  periodLabel: 'All operations data',
  logoDataUri: null,
  kpis: {
    totalWorkOrders: 46,
    openWorkOrders: 3,
    activeWorkOrders: 5,
    completedWorkOrders: 38,
    completionRate: 83,
    mttrDays: 4.2,
    totalChargers: 120,
    totalCompanies: 9,
    overduePm: 2,
    openSupportRequests: 1,
  },
  workOrderStatus: [{ name: 'completed', value: 38 }],
  workOrderPriority: [{ name: 'medium', value: 40 }],
  workOrdersByMonth: [
    { name: 'Mar 2026', value: 8 },
    { name: 'Apr 2026', value: 10 },
    { name: 'May 2026', value: 6 },
    { name: 'Jun 2026', value: 12 },
    { name: 'Jul 2026', value: 9 },
    { name: 'Aug 2026', value: 12 },
  ],
  workOrdersCompletedByMonth: [
    { name: 'Mar 2026', value: 6 },
    { name: 'Apr 2026', value: 9 },
    { name: 'May 2026', value: 7 },
    { name: 'Jun 2026', value: 11 },
    { name: 'Jul 2026', value: 10 },
    { name: 'Aug 2026', value: 8 },
  ],
  trendSummary: {
    createdLatest: 12,
    createdPrevious: 9,
    completedLatest: 8,
    completedPrevious: 10,
  },
  topCompanies: [{ name: 'Doha Festival City', value: 20 }],
  chargersByManufacturer: [{ name: 'Kostad', value: 80 }],
  chargersByCompany: [{ name: 'Doha Festival City', value: 30 }],
  pmOccurrenceStatus: [{ name: 'completed', value: 10 }],
  recentCompletedWorkOrders: [
    {
      ticketNumber: 'WO-BMMS-001',
      companyName: 'Doha Festival City',
      problemDescription: 'Charger offline',
      completedAt: '2026-08-20T12:00:00.000Z',
    },
  ],
  companySummary: [
    { name: 'Doha Festival City', chargerCount: 30, workOrderCount: 20, openWorkOrders: 1 },
  ],
};

describe('executive-report html', () => {
  it('builds branded HTML with executive sections', () => {
    const html = buildExecutiveReportHtml(sampleData);
    expect(html).toContain('Be Electric');
    expect(html).toContain('Operations Performance');
    expect(html).toContain('Work order trend');
    expect(html).toContain('trend-svg');
    expect(html).toContain('Chargers &amp; companies');
    expect(html).toContain('WO-BMMS-001');
  });
});

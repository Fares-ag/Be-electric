import type { SupabaseClient } from '@supabase/supabase-js';
import {
  computeAnalyticsMetrics,
  computePmOccurrenceStatusData,
  type AnalyticsWorkOrder,
} from '@/lib/analytics-metrics';
import { deriveOccurrenceStatus } from '@/lib/pm-schedule';
import { fetchAllPages } from '@/lib/supabase-pagination';
import type { ExecutiveChartDatum, ExecutiveReportData } from '@/lib/executive-report/types';

const MONTH_LABELS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];

function monthKey(iso: string): string {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return 'unknown';
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`;
}

function formatMonthLabel(key: string): string {
  const [year, month] = key.split('-');
  const idx = Number(month) - 1;
  if (Number.isNaN(idx) || idx < 0 || idx > 11) return key;
  return `${MONTH_LABELS[idx]} ${year}`;
}

function buildMonthlyTrend(
  workOrders: AnalyticsWorkOrder[],
  pickDate: (wo: AnalyticsWorkOrder) => string | null | undefined,
  months = 6
): ExecutiveChartDatum[] {
  const now = new Date();
  const keys: string[] = [];
  for (let i = months - 1; i >= 0; i -= 1) {
    const d = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth() - i, 1));
    keys.push(`${d.getUTCFullYear()}-${String(d.getUTCMonth() + 1).padStart(2, '0')}`);
  }

  const counts = workOrders.reduce<Record<string, number>>((acc, wo) => {
    const iso = pickDate(wo);
    if (!iso) return acc;
    const key = monthKey(iso);
    if (!keys.includes(key)) return acc;
    acc[key] = (acc[key] ?? 0) + 1;
    return acc;
  }, {});

  return keys.map((key) => ({
    name: formatMonthLabel(key),
    value: counts[key] ?? 0,
  }));
}

function buildTrendSummary(created: ExecutiveChartDatum[], completed: ExecutiveChartDatum[]) {
  const latest = created.length - 1;
  const previous = created.length - 2;
  return {
    createdLatest: created[latest]?.value ?? 0,
    createdPrevious: previous >= 0 ? created[previous]?.value ?? 0 : 0,
    completedLatest: completed[latest]?.value ?? 0,
    completedPrevious: previous >= 0 ? completed[previous]?.value ?? 0 : 0,
  };
}

function topN(data: ExecutiveChartDatum[], n = 5): ExecutiveChartDatum[] {
  return [...data].sort((a, b) => b.value - a.value).slice(0, n);
}

type CompanyEmbed = { name?: string | null } | { name?: string | null }[] | null;

function companyName(company: CompanyEmbed | undefined): string | null {
  if (!company) return null;
  const row = Array.isArray(company) ? company[0] : company;
  const name = row?.name?.trim();
  return name || null;
}

function countByField<T>(
  rows: T[],
  pick: (row: T) => string | null | undefined,
  fallback = 'Unknown'
): ExecutiveChartDatum[] {
  const counts = rows.reduce<Record<string, number>>((acc, row) => {
    const key = pick(row)?.trim() || fallback;
    acc[key] = (acc[key] ?? 0) + 1;
    return acc;
  }, {});
  return Object.entries(counts).map(([name, value]) => ({ name, value }));
}

export async function fetchExecutiveReportData(
  supabase: SupabaseClient
): Promise<ExecutiveReportData> {
  type ReportWorkOrder = AnalyticsWorkOrder & {
    ticketNumber: string | null;
    problemDescription: string | null;
    company?: CompanyEmbed;
  };
  type ReportAsset = {
    id: string;
    manufacturer: string | null;
    company?: CompanyEmbed;
  };

  const workOrders = await fetchAllPages<ReportWorkOrder>(async (from, to) => {
    const { data, error } = await supabase
      .from('work_orders')
      .select(
        'id, ticketNumber, problemDescription, status, priority, createdAt, completedAt, closedAt, company:companies(name)'
      )
      .order('createdAt', { ascending: false })
      .range(from, to);
    return {
      data: (data ?? []) as unknown as ReportWorkOrder[],
      error: error ? new Error(error.message) : null,
    };
  });

  const assets = await fetchAllPages<ReportAsset>(async (from, to) => {
    const { data, error } = await supabase
      .from('assets')
      .select('id, manufacturer, company:companies(name)')
      .range(from, to);
    return {
      data: (data ?? []) as unknown as ReportAsset[],
      error: error ? new Error(error.message) : null,
    };
  });

  const companies = await fetchAllPages<{ id: string; name: string; isActive: boolean | null }>(
    async (from, to) => {
      const { data, error } = await supabase
        .from('companies')
        .select('id, name, isActive')
        .order('name')
        .range(from, to);
      return {
        data: data as typeof data,
        error: error ? new Error(error.message) : null,
      };
    }
  );

  const pmOccurrences = await fetchAllPages<{ status: string; dueDate: string }>(
    async (from, to) => {
      const { data, error } = await supabase
        .from('pm_task_occurrences')
        .select('status, dueDate')
        .range(from, to);
      return {
        data: data as typeof data,
        error: error ? new Error(error.message) : null,
      };
    }
  );

  const { count: openSupportCount, error: supportError } = await supabase
    .from('support_requests')
    .select('id', { count: 'exact', head: true })
    .in('status', ['submitted', 'in_progress']);
  if (supportError) throw new Error(supportError.message);

  const todayIso = new Date().toISOString().slice(0, 10);
  const overduePm = pmOccurrences.filter(
    (row) => deriveOccurrenceStatus(row.status, row.dueDate, todayIso) === 'overdue'
  ).length;

  const analytics = computeAnalyticsMetrics(workOrders, []);
  const pmOccurrenceStatus = computePmOccurrenceStatusData(
    pmOccurrences,
    deriveOccurrenceStatus,
    todayIso
  );

  const workOrdersByCompany = countByField(workOrders, (wo) => companyName(wo.company));
  const chargersByCompany = countByField(assets, (asset) => companyName(asset.company));
  const chargersByManufacturer = countByField(assets, (asset) => asset.manufacturer ?? 'Unassigned');

  const companySummary = companies
    .filter((c) => c.isActive !== false)
    .map((company) => {
      const companyWorkOrders = workOrders.filter((wo) => companyName(wo.company) === company.name);
      return {
        name: company.name,
        chargerCount: assets.filter((a) => companyName(a.company) === company.name).length,
        workOrderCount: companyWorkOrders.length,
        openWorkOrders: companyWorkOrders.filter((wo) => wo.status === 'open').length,
      };
    })
    .filter((row) => row.chargerCount > 0 || row.workOrderCount > 0)
    .sort((a, b) => b.workOrderCount - a.workOrderCount);

  const recentCompletedWorkOrders = workOrders
    .filter((wo) => ['completed', 'closed'].includes(wo.status ?? ''))
    .slice(0, 12)
    .map((wo) => ({
      ticketNumber: wo.ticketNumber ?? '—',
      companyName: companyName(wo.company) ?? '—',
      problemDescription: wo.problemDescription ?? '—',
      completedAt: wo.completedAt ?? wo.closedAt ?? wo.createdAt,
    }));

  const workOrdersByMonth = buildMonthlyTrend(workOrders, (wo) => wo.createdAt);
  const workOrdersCompletedByMonth = buildMonthlyTrend(
    workOrders,
    (wo) => wo.completedAt ?? wo.closedAt
  );
  const trendSummary = buildTrendSummary(workOrdersByMonth, workOrdersCompletedByMonth);

  return {
    generatedAt: new Date().toISOString(),
    periodLabel: 'All operations data',
    logoDataUri: null,
    kpis: {
      totalWorkOrders: analytics.totalWorkOrders,
      openWorkOrders: analytics.openCount,
      activeWorkOrders: analytics.inProgressCount,
      completedWorkOrders: analytics.completedCount,
      completionRate: analytics.completionRate,
      mttrDays: analytics.mttrDays,
      totalChargers: assets.length,
      totalCompanies: companies.filter((c) => c.isActive !== false).length,
      overduePm,
      openSupportRequests: openSupportCount ?? 0,
    },
    workOrderStatus: analytics.statusData,
    workOrderPriority: analytics.priorityData,
    workOrdersByMonth,
    workOrdersCompletedByMonth,
    trendSummary,
    topCompanies: topN(workOrdersByCompany, 6),
    chargersByManufacturer,
    chargersByCompany: topN(chargersByCompany, 6),
    pmOccurrenceStatus,
    recentCompletedWorkOrders,
    companySummary: companySummary.slice(0, 10),
  };
}

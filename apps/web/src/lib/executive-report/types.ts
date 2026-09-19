export type ExecutiveChartDatum = { name: string; value: number };

export type ExecutiveReportData = {
  generatedAt: string;
  periodLabel: string;
  logoDataUri: string | null;
  kpis: {
    totalWorkOrders: number;
    openWorkOrders: number;
    activeWorkOrders: number;
    completedWorkOrders: number;
    completionRate: number;
    mttrDays: number;
    totalChargers: number;
    totalCompanies: number;
    overduePm: number;
    openSupportRequests: number;
  };
  workOrderStatus: ExecutiveChartDatum[];
  workOrderPriority: ExecutiveChartDatum[];
  workOrdersByMonth: ExecutiveChartDatum[];
  workOrdersCompletedByMonth: ExecutiveChartDatum[];
  trendSummary: {
    createdLatest: number;
    createdPrevious: number;
    completedLatest: number;
    completedPrevious: number;
  };
  topCompanies: ExecutiveChartDatum[];
  chargersByManufacturer: ExecutiveChartDatum[];
  chargersByCompany: ExecutiveChartDatum[];
  pmOccurrenceStatus: ExecutiveChartDatum[];
  recentCompletedWorkOrders: Array<{
    ticketNumber: string;
    companyName: string;
    problemDescription: string;
    completedAt: string;
  }>;
  companySummary: Array<{
    name: string;
    chargerCount: number;
    workOrderCount: number;
    openWorkOrders: number;
  }>;
};

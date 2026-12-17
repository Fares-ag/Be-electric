/** The report catalogue: ids double as the /reports/[type] route segment. */
export const REPORTS = [
  {
    id: 'executive',
    title: 'Executive summary',
    description: 'Headline KPIs against the previous period, live risks, trends, clients, technicians and chargers on a few pages.',
  },
  {
    id: 'work-orders',
    title: 'Work orders',
    description: 'Every work order opened in the period with status, priority, client, charger, technicians, time to resolve and cost, plus the open backlog.',
  },
  {
    id: 'technicians',
    title: 'Technician performance',
    description: 'Assigned, completed and open work, labour time, resolution speed and last activity for each technician.',
  },
  {
    id: 'clients',
    title: 'Clients',
    description: 'All clients side by side, or pick one client for a deep dive into its chargers, work orders and escalations.',
  },
  {
    id: 'chargers',
    title: 'Chargers',
    description: 'The charger estate by type and client, the chargers that needed the most work, and maintenance dates.',
  },
  {
    id: 'maintenance',
    title: 'Preventive maintenance',
    description: 'PM due and completed in the period, on-time compliance, overdue tasks and chargers with nothing scheduled.',
  },
  {
    id: 'escalations',
    title: 'Escalations',
    description: 'Escalations raised and resolved, what is still open at each level, and how long it has been waiting.',
  },
  {
    id: 'parts',
    title: 'Parts & purchasing',
    description: 'Parts requests by status, purchase orders and spend, vendors, and inventory at or below minimum stock.',
  },
  {
    id: 'activity',
    title: 'Activity & audit',
    description: 'What technicians did in the apps and the audit trail of changes made in the system.',
  },
] as const;

export type ReportId = (typeof REPORTS)[number]['id'];

export function findReport(id: string) {
  return REPORTS.find((report) => report.id === id) ?? null;
}

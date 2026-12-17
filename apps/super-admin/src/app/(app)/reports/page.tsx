'use client';

import { Suspense } from 'react';
import Link from 'next/link';
import {
  Activity,
  AlertOctagon,
  ArrowRight,
  BatteryCharging,
  Building2,
  CalendarCheck,
  LineChart,
  Package,
  Users,
  Wrench,
  type LucideIcon,
} from 'lucide-react';
import { PageHeader } from '@/components/PageHeader';
import { LoadingSpinner } from '@/components/ui/PageStates';
import { REPORTS, type ReportId } from '@/lib/reports';
import { useScope } from '@/lib/use-executive';

const ICONS: Record<ReportId, LucideIcon> = {
  executive: LineChart,
  'work-orders': Wrench,
  technicians: Users,
  clients: Building2,
  chargers: BatteryCharging,
  maintenance: CalendarCheck,
  escalations: AlertOctagon,
  parts: Package,
  activity: Activity,
};

export default function ReportsPage() {
  return (
    <Suspense fallback={<LoadingSpinner label="Loading reports" />}>
      <ReportsCatalogue />
    </Suspense>
  );
}

function ReportsCatalogue() {
  const { scopeQuery } = useScope();
  return (
    <div>
      <PageHeader
        title="Reports"
        description="Pick a report, choose the period and client, then print it, save it as PDF or download the data as CSV."
      />
      <ul className="grid grid-cols-1 gap-3 sm:grid-cols-2 sm:gap-4 xl:grid-cols-3">
        {REPORTS.map((report) => {
          const Icon = ICONS[report.id];
          return (
            <li key={report.id} className="min-w-0">
              <Link
                href={`/reports/${report.id}${scopeQuery}`}
                className="group flex h-full flex-col rounded-xl border border-border bg-card p-5 shadow-card transition-colors hover:border-primary/30 hover:bg-accent/30 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary/40"
              >
                <span className="flex h-10 w-10 items-center justify-center rounded-lg bg-accent text-primary">
                  <Icon className="h-5 w-5" aria-hidden />
                </span>
                <span className="mt-4 font-display text-base font-semibold tracking-tight text-foreground">{report.title}</span>
                <span className="mt-1 flex-1 text-sm text-muted-foreground">{report.description}</span>
                <span className="mt-4 inline-flex items-center gap-1.5 text-sm font-medium text-primary">
                  Open report
                  <ArrowRight className="h-4 w-4 transition-transform group-hover:translate-x-0.5 motion-reduce:transition-none" aria-hidden />
                </span>
              </Link>
            </li>
          );
        })}
      </ul>
      <Link
        href="/ppm"
        className="group mt-4 flex flex-col gap-1 rounded-xl border border-border bg-card p-5 shadow-card transition-colors hover:border-primary/30 hover:bg-accent/30 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary/40 sm:flex-row sm:items-center sm:justify-between"
      >
        <span>
          <span className="block font-display text-base font-semibold tracking-tight text-foreground">PPM visit reports</span>
          <span className="block text-sm text-muted-foreground">
            Contract compliance, recurring defects, supply voltages and instruments, with a printable report for each visit.
          </span>
        </span>
        <span className="inline-flex items-center gap-1.5 text-sm font-medium text-primary">
          Open PPM compliance
          <ArrowRight className="h-4 w-4 transition-transform group-hover:translate-x-0.5 motion-reduce:transition-none" aria-hidden />
        </span>
      </Link>
    </div>
  );
}

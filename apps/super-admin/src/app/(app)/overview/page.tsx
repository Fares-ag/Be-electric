'use client';

import Link from 'next/link';
import { useQuery } from '@tanstack/react-query';
import { KpiCard } from '@/components/KpiCard';
import { PageHeader } from '@/components/PageHeader';
import { SectionTitle } from '@/components/SectionTitle';
import { FieldStatusBadge } from '@/components/StatusBadge';
import { TimelineList } from '@/components/TimelineList';
import { ErrorState, LoadingSpinner } from '@/components/ui/PageStates';
import { Card } from '@/components/ui/Card';
import { formatAgo } from '@/lib/format';
import { fetchTrackingSnapshot } from '@/lib/queries';
import {
  buildPlatformTimeline,
  companyLookup,
  currentJob,
  fieldStatusFor,
  isActiveWorkOrderStatus,
  lastSeenAt,
} from '@/lib/tracking';

export default function OverviewPage() {
  const { data, isLoading, error } = useQuery({
    queryKey: ['super-admin-overview'],
    queryFn: async () => {
      const snapshot = await fetchTrackingSnapshot();
      const companies = companyLookup(snapshot.companies);
      const today = new Date().toISOString().slice(0, 10);
      const rows = snapshot.technicians.map((tech) => {
        const assigned = snapshot.workOrders.filter((wo) =>
          (wo.assignedTechnicianIds ?? []).includes(tech.id)
        );
        const status = fieldStatusFor(tech, snapshot.workOrders);
        const job = currentJob(snapshot.workOrders, tech.id);
        return {
          tech,
          status,
          job,
          lastSeen: lastSeenAt({
            lastLoginAt: tech.lastLoginAt,
            events: snapshot.events.filter((event) => event.actor_user_id === tech.id),
            workOrders: assigned,
            parts: snapshot.parts.filter((row) => row.requestedBy === tech.id),
            occurrences: snapshot.occurrences.filter(
              (row) =>
                row.completedById === tech.id ||
                (row.assignedTechnicianIds ?? []).includes(tech.id)
            ),
          }),
        };
      });
      const overduePm = snapshot.occurrences.filter(
        (row) => row.status === 'pending' && row.dueDate && row.dueDate < today
      ).length;
      return {
        companies,
        openWorkOrders: snapshot.workOrders.filter((wo) => isActiveWorkOrderStatus(wo.status)).length,
        overduePm,
        pendingParts: snapshot.parts.filter((row) => row.status === 'pending').length,
        technicians: snapshot.technicians.length,
        working: rows.filter((row) => row.status === 'working').length,
        paused: rows.filter((row) => row.status === 'paused').length,
        rows: rows.sort((a, b) => (b.lastSeen || '').localeCompare(a.lastSeen || '')),
        recent: buildPlatformTimeline({
          technicians: snapshot.technicians,
          events: snapshot.events,
          workOrders: snapshot.workOrders,
          parts: snapshot.parts,
          occurrences: snapshot.occurrences,
          companies,
        }).slice(0, 20),
      };
    },
  });

  if (isLoading) return <LoadingSpinner label="Loading overview" />;
  if (error) return <ErrorState message={(error as Error).message} />;

  return (
    <div>
      <PageHeader
        title="Overview"
        description="Live field board plus reconstructed technician tracking from work orders, PM, parts, and Flutter events."
      />
      <div className="mb-8 grid grid-cols-2 gap-3 sm:gap-4 lg:grid-cols-3 xl:grid-cols-6">
        <KpiCard label="Open work orders" value={data?.openWorkOrders ?? 0} />
        <KpiCard label="Overdue PM" value={data?.overduePm ?? 0} />
        <KpiCard label="Pending parts" value={data?.pendingParts ?? 0} />
        <KpiCard label="Technicians" value={data?.technicians ?? 0} />
        <KpiCard label="In the field" value={data?.working ?? 0} hint="Started, not completed" />
        <KpiCard label="Paused now" value={data?.paused ?? 0} />
      </div>

      <SectionTitle
        title="Field board"
        description="Every technician’s current job and last observed action."
      />
      <div className="mb-8 grid grid-cols-1 gap-3 sm:gap-4 xl:grid-cols-2">
        {(data?.rows ?? []).map((row) => {
          const jobLabel = row.job?.ticketNumber || row.job?.id;
          return (
            <Card key={row.tech.id} className="hover:shadow-card">
              <div className="flex items-start justify-between gap-3">
                <div className="min-w-0">
                  <Link
                    href={`/technicians/${row.tech.id}`}
                    className="block truncate font-medium text-foreground underline-offset-2 hover:text-primary hover:underline"
                  >
                    {row.tech.name || row.tech.email}
                  </Link>
                  <p className="mt-0.5 truncate text-sm text-muted-foreground">{row.tech.email}</p>
                </div>
                <FieldStatusBadge status={row.status} />
              </div>
              <p className="mt-3 text-sm text-foreground">
                {jobLabel ? (
                  <>
                    Current job <span className="font-medium">{jobLabel}</span>
                    {row.job?.location ? ` · ${row.job.location}` : ''}
                    {row.job?.status ? ` · ${row.job.status}` : ''}
                  </>
                ) : (
                  'No active assignment'
                )}
              </p>
              {row.job?.problemDescription ? (
                <p className="mt-1 line-clamp-2 text-sm text-muted-foreground">
                  {row.job.problemDescription}
                </p>
              ) : null}
              <p className="mt-2 text-xs text-muted-foreground">
                Last seen {formatAgo(row.lastSeen)}
                {row.tech.companyId && data?.companies[row.tech.companyId]
                  ? ` · ${data.companies[row.tech.companyId]}`
                  : ''}
              </p>
            </Card>
          );
        })}
      </div>

      <SectionTitle title="Recent technician activity" description="Live Flutter events first, then reconstructed history." />
      <TimelineList items={data?.recent ?? []} showActor />
    </div>
  );
}

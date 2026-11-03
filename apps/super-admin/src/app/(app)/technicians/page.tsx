'use client';

import Link from 'next/link';
import { useMemo, useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { PageHeader } from '@/components/PageHeader';
import { SimpleTable } from '@/components/SimpleTable';
import { FieldStatusBadge } from '@/components/StatusBadge';
import { LoadingSpinner } from '@/components/ui/PageStates';
import { formatAgo, formatWhen } from '@/lib/format';
import { labelForEvent } from '@/lib/activity-events';
import { fetchTrackingSnapshot } from '@/lib/queries';
import { buildAppSessions, latestSession } from '@/lib/session-log';
import {
  companyLookup,
  completedOnDay,
  currentJob,
  fieldStatusFor,
  isActiveWorkOrderStatus,
  lastSeenAt,
  type FieldStatus,
} from '@/lib/tracking';

const FILTERS: Array<{ id: FieldStatus | 'all'; label: string }> = [
  { id: 'all', label: 'All' },
  { id: 'working', label: 'In the field' },
  { id: 'paused', label: 'Paused' },
  { id: 'assigned', label: 'Assigned' },
  { id: 'idle', label: 'Idle' },
  { id: 'inactive', label: 'Inactive' },
];

export default function TechniciansPage() {
  const [filter, setFilter] = useState<FieldStatus | 'all'>('all');
  const { data, isLoading, error } = useQuery({
    queryKey: ['super-admin-technicians'],
    queryFn: async () => {
      const snapshot = await fetchTrackingSnapshot();
      const companies = companyLookup(snapshot.companies);
      const today = new Date().toISOString().slice(0, 10);
      return snapshot.technicians.map((tech) => {
        const assigned = snapshot.workOrders.filter((wo) =>
          (wo.assignedTechnicianIds ?? []).includes(tech.id)
        );
        const events = snapshot.events.filter((event) => event.actor_user_id === tech.id);
        const lastEvent = events[0];
        const job = currentJob(snapshot.workOrders, tech.id);
        return {
          tech,
          status: fieldStatusFor(tech, snapshot.workOrders),
          company: tech.companyId ? companies[tech.companyId] : '—',
          open: assigned.filter((wo) => isActiveWorkOrderStatus(wo.status)).length,
          paused: assigned.filter((wo) => wo.isPaused && isActiveWorkOrderStatus(wo.status)).length,
          completedToday: assigned.filter((wo) => completedOnDay(wo, today)).length,
          current: job,
          lastEvent,
          lastSeen: lastSeenAt({
            lastLoginAt: tech.lastLoginAt,
            events,
            workOrders: assigned,
            parts: snapshot.parts.filter((row) => row.requestedBy === tech.id),
          }),
          session: latestSession(
            buildAppSessions({
              technicianId: tech.id,
              events,
              timeline: [],
              lastLoginAt: tech.lastLoginAt,
            })
          ),
        };
      });
    },
  });

  const rows = useMemo(() => {
    const list = data ?? [];
    return filter === 'all' ? list : list.filter((row) => row.status === filter);
  }, [data, filter]);

  if (isLoading) return <LoadingSpinner label="Loading technicians" />;
  if (error) return <p className="text-sm text-destructive">{(error as Error).message}</p>;

  return (
    <div>
      <PageHeader
        title="Technicians"
        description="Full field roster: current job, pauses, completions, and last reconstructed or live event."
      />
      <div className="mb-4 flex flex-wrap gap-2">
        {FILTERS.map((item) => (
          <button
            key={item.id}
            type="button"
            onClick={() => setFilter(item.id)}
            className={
              filter === item.id
                ? 'rounded-full bg-primary px-3 py-1.5 text-xs font-medium text-primary-foreground'
                : 'rounded-full bg-muted px-3 py-1.5 text-xs font-medium text-muted-foreground hover:text-foreground'
            }
          >
            {item.label}
            {item.id === 'all' ? ` (${data?.length ?? 0})` : ` (${(data ?? []).filter((row) => row.status === item.id).length})`}
          </button>
        ))}
      </div>
      <SimpleTable
        columns={[
          'Technician',
          'Status',
          'Company',
          'Current job',
          'Location',
          'Open',
          'Paused',
          'Done today',
          'Last action',
          'App opened',
          'App closed',
          'Last seen',
        ]}
        empty="No technicians match this filter."
        rows={rows.map((row) => [
          <Link
            key={row.tech.id}
            href={`/technicians/${row.tech.id}`}
            className="font-medium text-primary underline-offset-2 hover:underline"
          >
            {row.tech.name || row.tech.email}
          </Link>,
          <FieldStatusBadge key={`${row.tech.id}-status`} status={row.status} />,
          row.company,
          row.current?.ticketNumber || row.current?.id || '—',
          row.current?.location || '—',
          row.open,
          row.paused,
          row.completedToday,
          row.lastEvent
            ? `${labelForEvent(row.lastEvent.event_type)}`
            : row.current
              ? row.current.status || 'Assigned'
              : 'No live events yet',
          row.session?.openedAt ? formatWhen(row.session.openedAt) : '—',
          row.session?.status === 'open'
            ? 'Still open'
            : row.session?.closedAt
              ? formatWhen(row.session.closedAt)
              : '—',
          formatAgo(row.lastSeen),
        ])}
      />
    </div>
  );
}

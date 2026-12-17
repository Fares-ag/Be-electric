'use client';

import { useEffect } from 'react';
import { useParams } from 'next/navigation';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { KpiCard } from '@/components/KpiCard';
import { PageHeader } from '@/components/PageHeader';
import { SectionTitle } from '@/components/SectionTitle';
import { SimpleTable } from '@/components/SimpleTable';
import { FieldStatusBadge, StatusBadge } from '@/components/StatusBadge';
import { TimelineList } from '@/components/TimelineList';
import { Card } from '@/components/ui/Card';
import { ErrorState, LoadingSpinner } from '@/components/ui/PageStates';
import { formatAgo, formatDuration, formatMinutes, formatWhen, summarizeParts } from '@/lib/format';
import { supabase } from '@/lib/supabase';
import { buildAppSessions, latestSession } from '@/lib/session-log';
import { buildTechnicianTimeline } from '@/lib/technician-timeline';
import {
  companyLookup,
  completedOnDay,
  currentJob,
  fieldStatusFor,
  isActiveWorkOrderStatus,
  laborMinutesFor,
  lastSeenAt,
} from '@/lib/tracking';
import {
  fetchCompanies,
  fetchLegacyPmForTechnician,
  fetchPartsForTechnician,
  fetchPmOccurrencesForTechnician,
  fetchTechnicians,
  fetchWorkOrdersForTechnician,
  listActivity,
} from '@/lib/queries';

export default function TechnicianDossierPage() {
  const params = useParams<{ id: string }>();
  const technicianId = params.id;
  const queryClient = useQueryClient();

  const { data, isLoading, error } = useQuery({
    queryKey: ['super-admin-technician', technicianId],
    enabled: !!technicianId,
    queryFn: async () => {
      const [technicians, events, workOrders, parts, occurrences, legacyTasks, companies] =
        await Promise.all([
          fetchTechnicians(),
          listActivity({ actorUserId: technicianId, limit: 400 }),
          fetchWorkOrdersForTechnician(technicianId),
          fetchPartsForTechnician(technicianId),
          fetchPmOccurrencesForTechnician(technicianId),
          fetchLegacyPmForTechnician(technicianId),
          fetchCompanies(),
        ]);
      const tech = technicians.find((row) => row.id === technicianId);
      const today = new Date().toISOString().slice(0, 10);
      const weekAgo = new Date(Date.now() - 7 * 24 * 60 * 60 * 1000).toISOString();
      const job = currentJob(workOrders, technicianId);
      const laborWeek = workOrders
        .filter((wo) => (wo.completedAt || wo.startedAt || '') >= weekAgo)
        .reduce((sum, wo) => sum + (laborMinutesFor(wo, technicianId) ?? 0), 0);
      return {
        tech,
        workOrders,
        parts,
        occurrences,
        companies: companyLookup(companies),
        status: tech ? fieldStatusFor(tech, workOrders) : 'idle',
        job,
        lastSeen: lastSeenAt({
          lastLoginAt: tech?.lastLoginAt,
          events,
          workOrders,
          parts,
          occurrences,
        }),
        kpis: {
          open: workOrders.filter((wo) => isActiveWorkOrderStatus(wo.status)).length,
          completedToday: workOrders.filter((wo) => completedOnDay(wo, today)).length,
          completedWeek: workOrders.filter((wo) => wo.completedAt && wo.completedAt >= weekAgo).length,
          pendingParts: parts.filter((row) => row.status === 'pending').length,
          overduePm: occurrences.filter(
            (row) => row.status === 'pending' && row.dueDate && row.dueDate < today
          ).length,
          laborWeek,
        },
        events,
        timeline: buildTechnicianTimeline({
          technicianId,
          events,
          workOrders,
          parts,
          occurrences,
          legacyTasks,
          lastLoginAt: tech?.lastLoginAt,
        }),
      };
    },
  });

  const sessions = data
    ? buildAppSessions({
        technicianId,
        events: data.events,
        timeline: data.timeline,
        lastLoginAt: data.tech?.lastLoginAt,
      })
    : [];
  const session = latestSession(sessions);

  useEffect(() => {
    if (!technicianId) return;
    const channel = supabase
      .channel(`tech-activity-${technicianId}`)
      .on(
        'postgres_changes',
        {
          event: 'INSERT',
          schema: 'public',
          table: 'technician_activity_events',
          filter: `actor_user_id=eq.${technicianId}`,
        },
        () => {
          void queryClient.invalidateQueries({ queryKey: ['super-admin-technician', technicianId] });
        }
      )
      .on(
        'postgres_changes',
        { event: '*', schema: 'public', table: 'work_orders' },
        () => {
          void queryClient.invalidateQueries({ queryKey: ['super-admin-technician', technicianId] });
        }
      )
      .subscribe();
    return () => {
      void supabase.removeChannel(channel);
    };
  }, [technicianId, queryClient]);

  if (isLoading) return <LoadingSpinner label="Loading technician dossier" />;
  if (error) return <ErrorState message={(error as Error).message} />;

  const tech = data?.tech;
  const companyName = tech?.companyId ? data?.companies[tech.companyId] : null;

  return (
    <div className="space-y-8">
      <PageHeader
        title={tech?.name || 'Technician'}
        description={`${tech?.email ?? technicianId} · reconstructed history plus live Flutter events`}
        actions={data ? <FieldStatusBadge status={data.status} /> : null}
      />

      <Card>
        <dl className="grid grid-cols-2 gap-x-4 gap-y-5 text-sm lg:grid-cols-4">
          <div>
            <dt className="text-xs font-semibold uppercase tracking-wider text-muted-foreground">Email</dt>
            <dd className="mt-1 break-all text-foreground">{tech?.email || '—'}</dd>
          </div>
          <div>
            <dt className="text-xs font-semibold uppercase tracking-wider text-muted-foreground">Company</dt>
            <dd className="mt-1 text-foreground">{companyName || tech?.companyId || '—'}</dd>
          </div>
          <div>
            <dt className="text-xs font-semibold uppercase tracking-wider text-muted-foreground">Department</dt>
            <dd className="mt-1 text-foreground">{tech?.department || '—'}</dd>
          </div>
          <div>
            <dt className="text-xs font-semibold uppercase tracking-wider text-muted-foreground">Account</dt>
            <dd className="mt-1 text-foreground">{tech?.isActive === false ? 'Inactive' : 'Active'}</dd>
          </div>
          <div>
            <dt className="text-xs font-semibold uppercase tracking-wider text-muted-foreground">Last login</dt>
            <dd className="mt-1 text-foreground" title={formatWhen(tech?.lastLoginAt)}>
              {formatAgo(tech?.lastLoginAt)}
            </dd>
          </div>
          <div>
            <dt className="text-xs font-semibold uppercase tracking-wider text-muted-foreground">Last seen</dt>
            <dd className="mt-1 text-foreground" title={formatWhen(data?.lastSeen)}>
              {formatAgo(data?.lastSeen)}
            </dd>
          </div>
          <div>
            <dt className="text-xs font-semibold uppercase tracking-wider text-muted-foreground">App opened</dt>
            <dd className="mt-1 text-foreground" title={formatWhen(session?.openedAt)}>
              {session?.openedAt ? formatWhen(session.openedAt) : '—'}
            </dd>
          </div>
          <div>
            <dt className="text-xs font-semibold uppercase tracking-wider text-muted-foreground">App closed</dt>
            <dd className="mt-1 text-foreground" title={formatWhen(session?.closedAt)}>
              {session?.status === 'open'
                ? 'Still open'
                : session?.closedAt
                  ? formatWhen(session.closedAt)
                  : '—'}
            </dd>
          </div>
        </dl>
      </Card>

      <section>
        <SectionTitle
          title="App sessions"
          description="Opened and closed times from live Flutter events, or reconstructed from last login and later work."
        />
        <SimpleTable
          columns={['Opened', 'Closed', { label: 'Duration', align: 'right' }, 'Status', 'Open event', 'Close event']}
          empty="No app open/close logs yet. These appear when the technician app emits them, or from last login."
          rows={sessions.map((row) => [
            formatWhen(row.openedAt),
            row.status === 'open' ? 'Still open' : formatWhen(row.closedAt),
            row.durationLabel,
            row.status === 'open' ? 'Open now' : row.status === 'inferred' ? 'Inferred close' : 'Closed',
            row.openEvent,
            row.closeEvent || '—',
          ])}
        />
      </section>

      <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 sm:gap-4 xl:grid-cols-6">
        <KpiCard label="Open WOs" value={data?.kpis.open ?? 0} />
        <KpiCard label="Completed today" value={data?.kpis.completedToday ?? 0} />
        <KpiCard label="Completed 7d" value={data?.kpis.completedWeek ?? 0} />
        <KpiCard label="Pending parts" value={data?.kpis.pendingParts ?? 0} />
        <KpiCard label="Overdue PM" value={data?.kpis.overduePm ?? 0} />
        <KpiCard label="Effort 7d" value={formatMinutes(data?.kpis.laborWeek)} />
      </div>

      {data?.job ? (
        <section>
          <SectionTitle title="Current job" description="Active or paused assignment reconstructed from work-order columns." />
          <Card>
            <div className="flex flex-wrap items-start justify-between gap-3">
              <div className="min-w-0">
                <p className="font-display text-lg font-semibold text-foreground">
                  {data.job.ticketNumber || data.job.id}
                </p>
                <p className="mt-1 text-sm text-muted-foreground">{data.job.problemDescription || 'No description'}</p>
              </div>
              <StatusBadge value={data.job.status} />
            </div>
            <dl className="mt-4 grid grid-cols-2 gap-x-4 gap-y-4 text-sm lg:grid-cols-4">
              <div>
                <dt className="text-xs font-semibold uppercase tracking-wider text-muted-foreground">Location</dt>
                <dd className="mt-1">{data.job.location || '—'}</dd>
              </div>
              <div>
                <dt className="text-xs font-semibold uppercase tracking-wider text-muted-foreground">Priority</dt>
                <dd className="mt-1">{data.job.priority || '—'}</dd>
              </div>
              <div>
                <dt className="text-xs font-semibold uppercase tracking-wider text-muted-foreground">Started</dt>
                <dd className="mt-1">{formatWhen(data.job.startedAt)}</dd>
              </div>
              <div>
                <dt className="text-xs font-semibold uppercase tracking-wider text-muted-foreground">Elapsed</dt>
                <dd className="mt-1">{formatDuration(data.job.startedAt, data.job.completedAt)}</dd>
              </div>
              <div>
                <dt className="text-xs font-semibold uppercase tracking-wider text-muted-foreground">Paused</dt>
                <dd className="mt-1">{data.job.isPaused ? data.job.pauseReason || 'Yes' : 'No'}</dd>
              </div>
              <div>
                <dt className="text-xs font-semibold uppercase tracking-wider text-muted-foreground">Sync</dt>
                <dd className="mt-1">
                  {data.job.isOffline ? 'Offline / pending' : formatAgo(data.job.lastSyncedAt)}
                </dd>
              </div>
              <div>
                <dt className="text-xs font-semibold uppercase tracking-wider text-muted-foreground">Requestor</dt>
                <dd className="mt-1">{data.job.requestorName || '—'}</dd>
              </div>
              <div>
                <dt className="text-xs font-semibold uppercase tracking-wider text-muted-foreground">Notes</dt>
                <dd className="mt-1">{data.job.technicianNotes || '—'}</dd>
              </div>
            </dl>
          </Card>
        </section>
      ) : null}

      <section>
        <SectionTitle title="Assigned work orders" description="Every job this technician has been assigned, with time and sync state." />
        <SimpleTable
          columns={['Ticket', 'Status', 'Priority', { label: 'Location', truncate: true }, 'Started', { label: 'Elapsed', align: 'right' }, 'Completed', 'Sync']}
          empty="No assigned work orders."
          rows={(data?.workOrders ?? []).map((wo) => [
            wo.ticketNumber || wo.id,
            <StatusBadge key={`${wo.id}-st`} value={wo.status} />,
            wo.priority || '—',
            wo.location || '—',
            formatWhen(wo.startedAt),
            formatMinutes(laborMinutesFor(wo, technicianId)),
            formatWhen(wo.completedAt),
            wo.isOffline ? 'Offline' : formatAgo(wo.lastSyncedAt),
          ])}
        />
      </section>

      <section>
        <SectionTitle title="Parts requests" />
        <SimpleTable
          columns={[{ label: 'Parts', wrap: true }, 'Work order', 'Status', 'Requested', 'Decision']}
          empty="No parts requests."
          rows={(data?.parts ?? []).map((row) => [
            summarizeParts(row.requestedParts),
            row.workOrderId || '—',
            <StatusBadge key={`${row.id}-st`} value={row.status} />,
            formatWhen(row.requestedAt || row.createdAt),
            row.approvedAt
              ? `Approved ${formatAgo(row.approvedAt)}`
              : row.rejectedAt
                ? `Rejected ${formatAgo(row.rejectedAt)}`
                : '—',
          ])}
        />
      </section>

      <section>
        <SectionTitle title="Preventive maintenance" />
        <SimpleTable
          columns={['Occurrence', 'Status', 'Due', 'Completed', { label: 'Notes', wrap: true }]}
          empty="No PM occurrences."
          rows={(data?.occurrences ?? []).map((row) => [
            row.id,
            <StatusBadge
              key={`${row.id}-st`}
              value={
                row.status === 'pending' && row.dueDate && row.dueDate < new Date().toISOString().slice(0, 10)
                  ? 'overdue'
                  : row.status
              }
            />,
            row.dueDate || '—',
            formatWhen(row.completedAt),
            row.completionNotes || '—',
          ])}
        />
      </section>

      <section>
        <SectionTitle
          title="Activity timeline"
          description="Every reconstructed start, pause, resume, complete, photo, sync, parts, and PM action — plus live Flutter events when they arrive."
        />
        <TimelineList items={data?.timeline ?? []} />
      </section>
    </div>
  );
}

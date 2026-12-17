'use client';

import { useMemo, useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { PageHeader } from '@/components/PageHeader';
import { TimelineList } from '@/components/TimelineList';
import { ErrorState, LoadingSpinner } from '@/components/ui/PageStates';
import { EVENT_LABELS, TECHNICIAN_EVENT_TYPES } from '@/lib/activity-events';
import { fetchTrackingSnapshot } from '@/lib/queries';
import { buildPlatformTimeline, companyLookup } from '@/lib/tracking';

const FILTER_TYPES = [
  ...TECHNICIAN_EVENT_TYPES,
  'wo.assigned',
  'pm.occurrence_assigned',
  'pm.occurrence_overdue',
] as const;

export default function ActivityPage() {
  const [actorUserId, setActorUserId] = useState('');
  const [eventType, setEventType] = useState('');
  const [source, setSource] = useState<'all' | 'live' | 'reconstructed'>('all');

  const { data, isLoading, error } = useQuery({
    queryKey: ['super-admin-activity-board'],
    queryFn: async () => {
      const snapshot = await fetchTrackingSnapshot();
      const companies = companyLookup(snapshot.companies);
      return {
        technicians: snapshot.technicians,
        items: buildPlatformTimeline({
          technicians: snapshot.technicians,
          events: snapshot.events,
          workOrders: snapshot.workOrders,
          parts: snapshot.parts,
          occurrences: snapshot.occurrences,
          companies,
        }),
      };
    },
  });

  const items = useMemo(() => {
    return (data?.items ?? []).filter((item) => {
      if (actorUserId && item.actorUserId !== actorUserId) return false;
      if (eventType && item.eventType !== eventType) return false;
      if (source !== 'all' && item.source !== source) return false;
      return true;
    });
  }, [data?.items, actorUserId, eventType, source]);

  const selectClass =
    'h-10 w-full min-w-0 rounded-lg border border-input bg-card px-3 text-sm focus:border-primary focus:outline-none focus:ring-2 focus:ring-primary/20';

  return (
    <div>
      <PageHeader
        title="Activity"
        description="Full forensic feed: live mobile events merged with reconstructed work-order, PM, and parts history."
      />
      <div className="mb-6 grid grid-cols-1 gap-3 sm:grid-cols-3">
        <select aria-label="Technician" value={actorUserId} onChange={(e) => setActorUserId(e.target.value)} className={selectClass}>
          <option value="">All technicians</option>
          {(data?.technicians ?? []).map((tech) => (
            <option key={tech.id} value={tech.id}>
              {tech.name || tech.email}
            </option>
          ))}
        </select>
        <select aria-label="Event type" value={eventType} onChange={(e) => setEventType(e.target.value)} className={selectClass}>
          <option value="">All event types</option>
          {FILTER_TYPES.map((type) => (
            <option key={type} value={type}>
              {EVENT_LABELS[type] ?? type}
            </option>
          ))}
        </select>
        <select
          aria-label="Source"
          value={source}
          onChange={(e) => setSource(e.target.value as 'all' | 'live' | 'reconstructed')}
          className={selectClass}
        >
          <option value="all">Live + reconstructed</option>
          <option value="live">Live Flutter events</option>
          <option value="reconstructed">Reconstructed only</option>
        </select>
      </div>
      {isLoading ? <LoadingSpinner label="Loading activity" /> : null}
      {error ? <ErrorState message={(error as Error).message} /> : null}
      {!isLoading && !error ? (
        <TimelineList
          items={items}
          showActor
          emptyTitle="No activity for these filters"
          emptyDescription="Try clearing filters. History is rebuilt from work orders even before Flutter emits live events."
        />
      ) : null}
    </div>
  );
}

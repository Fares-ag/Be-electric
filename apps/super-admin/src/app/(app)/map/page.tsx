'use client';

import dynamic from 'next/dynamic';
import Link from 'next/link';
import { useEffect, useMemo, useRef, useState } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { AlertTriangle, Crosshair, MapPinOff, X } from 'lucide-react';
import { PageHeader } from '@/components/PageHeader';
import { FieldStatusBadge } from '@/components/StatusBadge';
import type { TechnicianMapMarker } from '@/components/TechnicianMap';
import { Button } from '@/components/ui/Button';
import { Card } from '@/components/ui/Card';
import { ErrorState, LoadingSpinner } from '@/components/ui/PageStates';
import { formatAgo, formatWhen } from '@/lib/format';
import {
  applyLocation,
  compareByState,
  formatAccuracy,
  formatSpeed,
  hasPosition,
  initialsFor,
  LOCATION_STATE_LABEL,
  locationsById,
  locationState,
  mapLocationRow,
  markerTone,
  type LocationsById,
  type LocationState,
  type MarkerTone,
  type TechnicianLocation,
} from '@/lib/locations';
import {
  fetchAllWorkOrders,
  fetchCompanies,
  fetchTechnicianLocations,
  fetchTechnicians,
  type SuperAdminUser,
} from '@/lib/queries';
import { supabase } from '@/lib/supabase';
import type { ReconstructWorkOrder } from '@/lib/technician-timeline';
import { companyLookup, currentJob, fieldStatusFor, type FieldStatus } from '@/lib/tracking';
import { cn } from '@/lib/utils';

const TechnicianMap = dynamic(() => import('@/components/TechnicianMap'), {
  ssr: false,
  loading: () => <LoadingSpinner label="Loading map" className="h-full" />,
});

const ROSTER_KEY = ['super-admin-map-roster'] as const;
const LOCATIONS_KEY = ['super-admin-map-locations'] as const;

type LiveStatus = 'connecting' | 'live' | 'offline';

type Row = {
  tech: SuperAdminUser;
  name: string;
  location: TechnicianLocation | undefined;
  state: LocationState;
  fieldStatus: FieldStatus;
  tone: MarkerTone;
  company: string | null;
  job: ReconstructWorkOrder | null;
};

const LEGEND: Array<{ tone: MarkerTone; label: string }> = [
  { tone: 'working', label: 'In the field' },
  { tone: 'paused', label: 'Paused' },
  { tone: 'assigned', label: 'Assigned' },
  { tone: 'idle', label: 'Idle' },
  { tone: 'stale', label: 'Signal lost' },
];

export default function LiveMapPage() {
  const queryClient = useQueryClient();
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [fitRequest, setFitRequest] = useState(0);
  const [now, setNow] = useState(() => Date.now());
  const [liveStatus, setLiveStatus] = useState<LiveStatus>('connecting');
  const [listTab, setListTab] = useState<'on' | 'off'>('on');

  const roster = useQuery({
    queryKey: ROSTER_KEY,
    queryFn: async () => {
      const [technicians, companies, workOrders] = await Promise.all([
        fetchTechnicians(),
        fetchCompanies(),
        fetchAllWorkOrders(),
      ]);
      return { technicians, companies: companyLookup(companies), workOrders };
    },
  });

  const locations = useQuery({
    queryKey: LOCATIONS_KEY,
    queryFn: async () => locationsById(await fetchTechnicianLocations()),
  });

  // Re-evaluate "signal lost" without waiting for new data.
  useEffect(() => {
    const timer = window.setInterval(() => setNow(Date.now()), 30_000);
    return () => window.clearInterval(timer);
  }, []);

  const rosterRefreshTimer = useRef<number | null>(null);

  useEffect(() => {
    let subscribedBefore = false;
    const channel = supabase
      .channel('super-admin-live-map')
      .on(
        'postgres_changes',
        { event: '*', schema: 'public', table: 'technician_locations' },
        (payload) => {
          if (payload.eventType === 'DELETE') {
            const id = (payload.old as Record<string, unknown> | undefined)?.technician_id;
            if (typeof id !== 'string') return;
            queryClient.setQueryData<LocationsById>(LOCATIONS_KEY, (prev) => {
              if (!prev?.[id]) return prev;
              const next = { ...prev };
              delete next[id];
              return next;
            });
            return;
          }
          const next = mapLocationRow(payload.new as Record<string, unknown>);
          if (!next) return;
          queryClient.setQueryData<LocationsById>(LOCATIONS_KEY, (prev) =>
            applyLocation(prev ?? {}, next)
          );
        }
      )
      .on('postgres_changes', { event: '*', schema: 'public', table: 'work_orders' }, () => {
        // Work order bursts (bulk assign, sync) collapse into one refetch.
        if (rosterRefreshTimer.current !== null) return;
        rosterRefreshTimer.current = window.setTimeout(() => {
          rosterRefreshTimer.current = null;
          void queryClient.invalidateQueries({ queryKey: ROSTER_KEY });
        }, 2_000);
      })
      .subscribe((status) => {
        if (status === 'SUBSCRIBED') {
          setLiveStatus('live');
          // After a reconnect, reload positions that changed while we were away.
          if (subscribedBefore) void queryClient.invalidateQueries({ queryKey: LOCATIONS_KEY });
          subscribedBefore = true;
        } else if (status === 'CHANNEL_ERROR' || status === 'TIMED_OUT' || status === 'CLOSED') {
          setLiveStatus('offline');
        }
      });

    return () => {
      if (rosterRefreshTimer.current !== null) {
        window.clearTimeout(rosterRefreshTimer.current);
        rosterRefreshTimer.current = null;
      }
      void supabase.removeChannel(channel);
    };
  }, [queryClient]);

  const rows = useMemo<Row[]>(() => {
    if (!roster.data) return [];
    const { technicians, companies, workOrders } = roster.data;
    const byId = locations.data ?? {};
    return technicians
      .map((tech) => {
        const location = byId[tech.id];
        const state = locationState(location, now);
        const fieldStatus = fieldStatusFor(tech, workOrders);
        return {
          tech,
          name: tech.name || tech.email || tech.id,
          location,
          state,
          fieldStatus,
          tone: markerTone(state, fieldStatus),
          company: tech.companyId ? companies[tech.companyId] ?? null : null,
          job: currentJob(workOrders, tech.id),
        };
      })
      .sort((a, b) => compareByState(a.state, b.state) || a.name.localeCompare(b.name));
  }, [roster.data, locations.data, now]);

  const markers = useMemo<TechnicianMapMarker[]>(() => {
    const list: TechnicianMapMarker[] = [];
    for (const row of rows) {
      if (row.state !== 'live' && row.state !== 'stale') continue;
      if (!hasPosition(row.location)) continue;
      list.push({
        id: row.tech.id,
        latitude: row.location.latitude,
        longitude: row.location.longitude,
        accuracyM: row.location.accuracyM,
        initials: initialsFor(row.name),
        name: row.name,
        tone: row.tone,
      });
    }
    return list;
  }, [rows]);

  const onShift = rows.filter((row) => row.state === 'live' || row.state === 'stale');
  const offShift = rows.filter((row) => row.state === 'off_duty' || row.state === 'none');
  const liveCount = rows.filter((row) => row.state === 'live').length;
  const staleCount = onShift.length - liveCount;
  const selected = rows.find((row) => row.tech.id === selectedId) ?? null;
  const visibleRows = listTab === 'on' ? onShift : offShift;

  const isLoading = roster.isLoading || locations.isLoading;
  const loadError = (roster.error || locations.error) as Error | null;

  return (
    <div>
      <PageHeader
        title="Live map"
        description="Technicians share their location from the technician app while they are on shift."
        actions={
          <>
            <LiveIndicator status={liveStatus} />
            <Button
              variant="outline"
              onClick={() => setFitRequest((n) => n + 1)}
              disabled={markers.length === 0}
            >
              <Crosshair className="mr-2 h-4 w-4" aria-hidden />
              Show everyone
            </Button>
          </>
        }
      />

      {loadError ? <ErrorState className="mb-4" message={loadError.message} /> : null}

      <div className="grid grid-cols-1 gap-4 lg:grid-cols-[minmax(0,1fr)_22rem] lg:gap-6">
        {/* `isolate` keeps Leaflet's internal z-indexes below the app's menus. */}
        <div className="relative isolate z-0 h-[58vh] min-h-[360px] overflow-hidden rounded-xl border border-border bg-muted shadow-card lg:h-[calc(100dvh-11rem)] lg:min-h-[560px]">
          <TechnicianMap
            markers={markers}
            selectedId={selectedId}
            onSelect={setSelectedId}
            fitRequest={fitRequest}
          />

          <ul
            className="absolute left-3 right-3 top-3 z-[1000] flex flex-wrap items-center gap-x-3 gap-y-1 rounded-lg border border-border bg-card/95 px-3 py-2 text-xs text-muted-foreground shadow-soft backdrop-blur-sm sm:right-auto sm:flex-nowrap"
            aria-label="Map legend"
          >
            {LEGEND.map((item) => (
              <li key={item.tone} className="flex shrink-0 items-center gap-1.5 whitespace-nowrap">
                <span className={cn('tech-dot tech-dot--sm', `tech-dot--${item.tone}`)} aria-hidden />
                {item.label}
              </li>
            ))}
          </ul>

          {!isLoading && markers.length === 0 ? (
            <div className="pointer-events-none absolute inset-0 z-[999] flex items-center justify-center p-6">
              <div className="pointer-events-auto max-w-xs rounded-xl border border-border bg-card/95 px-5 py-5 text-center shadow-soft backdrop-blur-sm">
                <span className="mx-auto mb-3 flex h-11 w-11 items-center justify-center rounded-full bg-accent text-primary">
                  <MapPinOff className="h-5 w-5" aria-hidden />
                </span>
                <p className="font-medium text-foreground">No one is on shift</p>
                <p className="mt-1 text-sm text-muted-foreground">
                  Technicians appear here when they tap Start shift in the technician app.
                </p>
              </div>
            </div>
          ) : null}

          {selected ? (
            <div className="absolute inset-x-3 bottom-3 z-[1000] sm:inset-x-auto sm:left-3 sm:w-80">
              <SelectedTechnician row={selected} onClose={() => setSelectedId(null)} />
            </div>
          ) : null}
        </div>

        <Card className="flex min-h-0 flex-col p-0 sm:p-0 lg:h-[calc(100dvh-11rem)] lg:min-h-[560px]">
          <div className="border-b border-border p-3">
            <div className="grid grid-cols-2 gap-1 rounded-lg bg-stone-100 p-1" role="tablist" aria-label="Technicians">
              <TabButton active={listTab === 'on'} onClick={() => setListTab('on')}>
                On shift <span className="tabular-nums">({onShift.length})</span>
              </TabButton>
              <TabButton active={listTab === 'off'} onClick={() => setListTab('off')}>
                Off shift <span className="tabular-nums">({offShift.length})</span>
              </TabButton>
            </div>
            <p className="mt-2 px-1 text-xs text-muted-foreground">
              {listTab === 'on'
                ? `${liveCount} live · ${staleCount} signal lost`
                : 'Not sharing their location right now'}
            </p>
          </div>
          {isLoading ? (
            <LoadingSpinner label="Loading technicians" />
          ) : visibleRows.length === 0 ? (
            <p className="px-4 py-8 text-center text-sm text-muted-foreground">
              {listTab === 'on' ? 'Nobody is on shift.' : 'Everyone is on shift.'}
            </p>
          ) : (
            <ul className="max-h-[50vh] flex-1 divide-y divide-border overflow-y-auto lg:max-h-none">
              {visibleRows.map((row) => (
                <TechnicianListItem
                  key={row.tech.id}
                  row={row}
                  selected={row.tech.id === selectedId}
                  onSelect={setSelectedId}
                />
              ))}
            </ul>
          )}
        </Card>
      </div>
    </div>
  );
}

function TabButton({
  active,
  onClick,
  children,
}: {
  active: boolean;
  onClick: () => void;
  children: React.ReactNode;
}) {
  return (
    <button
      type="button"
      role="tab"
      aria-selected={active}
      onClick={onClick}
      className={cn(
        'h-8 rounded-md text-sm font-medium transition-colors',
        active ? 'bg-card text-primary shadow-card' : 'text-muted-foreground hover:text-foreground'
      )}
    >
      {children}
    </button>
  );
}

function LiveIndicator({ status }: { status: LiveStatus }) {
  const label =
    status === 'live' ? 'Live' : status === 'connecting' ? 'Connecting…' : 'Live updates off';
  return (
    <span
      className={cn(
        'inline-flex h-9 items-center gap-2 rounded-lg border px-3 text-sm font-medium',
        status === 'live'
          ? 'border-primary/15 bg-accent text-primary'
          : 'border-border bg-card text-muted-foreground'
      )}
      role="status"
      aria-live="polite"
    >
      <span className="relative flex h-2 w-2" aria-hidden>
        {status === 'live' ? (
          <span className="absolute inline-flex h-full w-full animate-ping rounded-full bg-primary/60 motion-reduce:animate-none" />
        ) : null}
        <span
          className={cn(
            'relative inline-flex h-2 w-2 rounded-full',
            status === 'live' && 'bg-primary',
            status === 'connecting' && 'bg-amber-500',
            status === 'offline' && 'bg-destructive'
          )}
        />
      </span>
      {label}
    </span>
  );
}

function stateDetail(row: Row): string {
  const loc = row.location;
  switch (row.state) {
    case 'live':
      return `Updated ${formatAgo(loc?.recordedAt)}`;
    case 'stale':
      return `Signal lost · last update ${formatAgo(loc?.recordedAt)}`;
    case 'off_duty':
      return loc?.shiftEndedAt ? `Shift ended ${formatAgo(loc.shiftEndedAt)}` : 'Off shift';
    default:
      return 'Has not shared a location';
  }
}

function TechnicianListItem({
  row,
  selected,
  onSelect,
}: {
  row: Row;
  selected: boolean;
  onSelect: (id: string) => void;
}) {
  const onMap = row.state === 'live' || row.state === 'stale';
  return (
    <li>
      <button
        type="button"
        onClick={() => onSelect(row.tech.id)}
        aria-pressed={selected}
        className={cn(
          'relative flex w-full items-center gap-3 px-4 py-3 text-left transition-colors hover:bg-stone-50 focus-visible:bg-stone-50 focus-visible:outline-none',
          selected && 'bg-accent hover:bg-accent'
        )}
      >
        {selected ? <span className="absolute inset-y-2 left-0 w-1 rounded-r bg-primary" aria-hidden /> : null}
        <span className={cn('tech-dot', onMap ? `tech-dot--${row.tone}` : 'tech-dot--off')} aria-hidden>
          {initialsFor(row.name)}
        </span>
        <span className="min-w-0 flex-1">
          <span className="block truncate text-sm font-medium text-foreground">{row.name}</span>
          <span className="block truncate text-xs text-muted-foreground">{stateDetail(row)}</span>
          {row.job && onMap ? (
            <span className="block truncate text-xs text-muted-foreground">
              {row.job.ticketNumber || row.job.id}
              {row.job.location ? ` · ${row.job.location}` : ''}
            </span>
          ) : null}
        </span>
      </button>
    </li>
  );
}

function SelectedTechnician({ row, onClose }: { row: Row; onClose: () => void }) {
  const loc = row.location;
  const onMap = row.state === 'live' || row.state === 'stale';
  return (
    <div className="rounded-xl border border-border bg-card p-4 shadow-lg">
      <div className="flex items-start gap-3">
        <span className={cn('tech-dot', onMap ? `tech-dot--${row.tone}` : 'tech-dot--off')} aria-hidden>
          {initialsFor(row.name)}
        </span>
        <div className="min-w-0 flex-1">
          <Link
            href={`/technicians/${row.tech.id}`}
            className="block truncate font-display text-base font-semibold text-foreground underline-offset-2 hover:text-primary hover:underline"
          >
            {row.name}
          </Link>
          <p className="truncate text-xs text-muted-foreground">{row.company || 'No company'}</p>
        </div>
        <button
          type="button"
          onClick={onClose}
          aria-label="Close details"
          className="-mr-1 -mt-1 flex h-8 w-8 shrink-0 items-center justify-center rounded-lg text-muted-foreground hover:bg-muted hover:text-foreground"
        >
          <X className="h-4 w-4" aria-hidden />
        </button>
      </div>

      <div className="mt-3 flex flex-wrap items-center gap-2">
        <FieldStatusBadge status={row.fieldStatus} />
        <span className="text-xs text-muted-foreground">{LOCATION_STATE_LABEL[row.state]}</span>
      </div>

      {loc?.isMocked && onMap ? (
        <p className="mt-3 flex items-start gap-2 rounded-lg bg-amber-50 px-3 py-2 text-xs text-amber-900">
          <AlertTriangle className="mt-0.5 h-3.5 w-3.5 shrink-0" aria-hidden />
          The phone reported a fake GPS app. This position may not be real.
        </p>
      ) : null}

      <dl className="mt-3 grid grid-cols-2 gap-x-4 gap-y-2.5 border-t border-border pt-3 text-xs">
        <Detail label="Current job">
          {row.job ? row.job.ticketNumber || row.job.id : '—'}
        </Detail>
        <Detail label="Job location">{row.job?.location || '—'}</Detail>
        {onMap ? (
          <>
            <Detail label="Updated" title={formatWhen(loc?.recordedAt)}>
              {formatAgo(loc?.recordedAt)}
            </Detail>
            <Detail label="Accuracy">{formatAccuracy(loc?.accuracyM)}</Detail>
            <Detail label="Speed">{formatSpeed(loc?.speedMps)}</Detail>
            <Detail label="Shift started" title={formatWhen(loc?.shiftStartedAt)}>
              {loc?.shiftStartedAt
                ? new Date(loc.shiftStartedAt).toLocaleTimeString([], {
                    hour: '2-digit',
                    minute: '2-digit',
                  })
                : '—'}
            </Detail>
          </>
        ) : (
          <Detail label="Location">{stateDetail(row)}</Detail>
        )}
      </dl>
    </div>
  );
}

function Detail({
  label,
  title,
  children,
}: {
  label: string;
  title?: string;
  children: React.ReactNode;
}) {
  return (
    <div className="min-w-0">
      <dt className="text-[11px] font-semibold uppercase tracking-wider text-muted-foreground">{label}</dt>
      <dd className="mt-0.5 truncate text-sm text-foreground" title={title}>
        {children}
      </dd>
    </div>
  );
}

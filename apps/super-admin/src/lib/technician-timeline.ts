import {
  asRecord,
  labelForEvent,
  type TechnicianActivityEvent,
  type TimelineItem,
} from './activity-events';
import { reconstructSessionTimeline } from './session-log';

export type ReconstructWorkOrder = {
  id: string;
  ticketNumber?: string | null;
  problemDescription?: string | null;
  status?: string | null;
  priority?: string | null;
  location?: string | null;
  category?: string | null;
  startedAt?: string | null;
  completedAt?: string | null;
  assignedAt?: string | null;
  lastSyncedAt?: string | null;
  updatedAt?: string | null;
  createdAt?: string | null;
  isOffline?: boolean | null;
  isPaused?: boolean | null;
  pausedAt?: string | null;
  pauseReason?: string | null;
  resumedAt?: string | null;
  completionPhotoPath?: string | null;
  beforePhotoPath?: string | null;
  afterPhotoPath?: string | null;
  photoPath?: string | null;
  activityHistory?: unknown;
  pauseHistory?: unknown;
  assignedTechnicianIds?: string[] | null;
  companyId?: string | null;
  requestorName?: string | null;
  technicianNotes?: string | null;
  laborHours?: number | null;
  technicianEffortMinutes?: unknown;
  assetId?: string | null;
};

export type ReconstructPartsRequest = {
  id: string;
  workOrderId?: string | null;
  requestedBy?: string | null;
  requestedAt?: string | null;
  createdAt?: string | null;
  status?: string | null;
  requestedParts?: unknown;
  approvedAt?: string | null;
  rejectedAt?: string | null;
  rejectionReason?: string | null;
};

export type ReconstructPmOccurrence = {
  id: string;
  completedAt?: string | null;
  completedById?: string | null;
  completionNotes?: string | null;
  completionPhotoPath?: string | null;
  assignedTechnicianIds?: string[] | null;
  status?: string | null;
  dueDate?: string | null;
  assetId?: string | null;
  scheduleId?: string | null;
};

export type ReconstructPmTask = {
  id: string;
  lastCompletedDate?: string | null;
  completionPhotoPath?: string | null;
  assignedTechnicianIds?: string[] | null;
  status?: string | null;
};

type ActivityHistoryEntry = { at?: string; type?: string; note?: string };
type PauseHistoryEntry = { at?: string; reason?: string; type?: string };

function asItems(value: unknown): unknown[] {
  return Array.isArray(value) ? value : [];
}

function ticketLabel(wo: ReconstructWorkOrder): string {
  return wo.ticketNumber || wo.id;
}

function woDetail(wo: ReconstructWorkOrder, extra?: string): string {
  return [ticketLabel(wo), wo.location, wo.priority ? `Priority ${wo.priority}` : null, extra, wo.problemDescription]
    .filter(Boolean)
    .join(' · ');
}

function payloadDetail(payload: Record<string, unknown>, fallback?: string): string | undefined {
  const parts = [
    typeof payload.note === 'string' ? payload.note : null,
    typeof payload.reason === 'string' ? payload.reason : null,
    typeof payload.ticketNumber === 'string' ? payload.ticketNumber : null,
    typeof payload.status === 'string' ? `Status ${payload.status}` : null,
    typeof payload.path === 'string' ? payload.path : null,
  ].filter(Boolean);
  if (parts.length === 0) return fallback;
  return parts.join(' · ');
}

function liveKey(event: TechnicianActivityEvent): string {
  return [
    event.event_type,
    event.entity_id ?? event.work_order_id ?? '',
    event.occurred_at.slice(0, 16),
  ].join('|');
}

function reconstructedKey(eventType: string, entityId: string, at: string): string {
  return [eventType, entityId, at.slice(0, 16)].join('|');
}

export function eventsToTimeline(events: TechnicianActivityEvent[]): TimelineItem[] {
  return events.map((event) => {
    const payload = asRecord(event.payload);
    const client = asRecord(event.client);
    const clientBits = [
      typeof client.app === 'string' ? client.app : null,
      typeof client.version === 'string' ? `v${client.version}` : null,
      typeof client.platform === 'string' ? client.platform : null,
      client.offline === true ? 'offline' : null,
    ].filter(Boolean);
    return {
      id: event.id,
      at: event.client_occurred_at || event.occurred_at,
      eventType: event.event_type,
      title: labelForEvent(event.event_type),
      detail: payloadDetail(payload, clientBits.length ? clientBits.join(' · ') : undefined),
      actorUserId: event.actor_user_id,
      workOrderId: event.work_order_id,
      ticketNumber: typeof payload.ticketNumber === 'string' ? payload.ticketNumber : null,
      entityType: event.entity_type,
      entityId: event.entity_id,
      source: 'live',
      payload,
      client,
    };
  });
}

export function reconstructWorkOrderTimeline(
  technicianId: string,
  workOrders: ReconstructWorkOrder[]
): TimelineItem[] {
  const items: TimelineItem[] = [];

  for (const wo of workOrders) {
    const assigned = (wo.assignedTechnicianIds ?? []).map(String);
    if (assigned.length > 0 && !assigned.includes(technicianId)) continue;

    const assignedAt = wo.assignedAt || wo.updatedAt || wo.createdAt;
    if (assignedAt) {
      items.push({
        id: `recon-wo-assigned-${wo.id}`,
        at: assignedAt,
        eventType: 'wo.assigned',
        title: 'Assigned to work order',
        detail: woDetail(wo, wo.status ? `Status ${wo.status}` : undefined),
        actorUserId: technicianId,
        workOrderId: wo.id,
        ticketNumber: wo.ticketNumber,
        entityType: 'work_order',
        entityId: wo.id,
        source: 'reconstructed',
        payload: {
          ticketNumber: wo.ticketNumber,
          location: wo.location,
          priority: wo.priority,
          status: wo.status,
        },
      });
    }

    if (wo.startedAt) {
      items.push({
        id: `recon-wo-started-${wo.id}`,
        at: wo.startedAt,
        eventType: 'wo.work_started',
        title: labelForEvent('wo.work_started'),
        detail: woDetail(wo),
        actorUserId: technicianId,
        workOrderId: wo.id,
        ticketNumber: wo.ticketNumber,
        entityType: 'work_order',
        entityId: wo.id,
        source: 'reconstructed',
        payload: { ticketNumber: wo.ticketNumber, status: wo.status, location: wo.location },
      });
    }

    for (const raw of asItems(wo.activityHistory)) {
      const entry = raw as ActivityHistoryEntry;
      if (!entry.at || !entry.type) continue;
      const mapped =
        entry.type === 'started'
          ? 'wo.work_started'
          : entry.type === 'paused'
            ? 'wo.work_paused'
            : entry.type === 'resumed'
              ? 'wo.work_resumed'
              : entry.type === 'completed'
                ? 'wo.work_completed'
                : `wo.${entry.type}`;
      items.push({
        id: `recon-wo-history-${wo.id}-${entry.type}-${entry.at}`,
        at: entry.at,
        eventType: mapped,
        title: labelForEvent(mapped),
        detail: entry.note || woDetail(wo),
        actorUserId: technicianId,
        workOrderId: wo.id,
        ticketNumber: wo.ticketNumber,
        entityType: 'work_order',
        entityId: wo.id,
        source: 'reconstructed',
        payload: { ticketNumber: wo.ticketNumber, note: entry.note },
      });
    }

    for (const raw of asItems(wo.pauseHistory)) {
      const entry = raw as PauseHistoryEntry;
      if (!entry.at) continue;
      items.push({
        id: `recon-wo-pause-${wo.id}-${entry.at}`,
        at: entry.at,
        eventType: 'wo.work_paused',
        title: labelForEvent('wo.work_paused'),
        detail: entry.reason || woDetail(wo),
        actorUserId: technicianId,
        workOrderId: wo.id,
        ticketNumber: wo.ticketNumber,
        entityType: 'work_order',
        entityId: wo.id,
        source: 'reconstructed',
        payload: { reason: entry.reason, ticketNumber: wo.ticketNumber },
      });
    }

    if (wo.completedAt) {
      items.push({
        id: `recon-wo-completed-${wo.id}`,
        at: wo.completedAt,
        eventType: 'wo.work_completed',
        title: labelForEvent('wo.work_completed'),
        detail: woDetail(wo, wo.technicianNotes ?? undefined),
        actorUserId: technicianId,
        workOrderId: wo.id,
        ticketNumber: wo.ticketNumber,
        entityType: 'work_order',
        entityId: wo.id,
        source: 'reconstructed',
        payload: { ticketNumber: wo.ticketNumber, status: wo.status, notes: wo.technicianNotes },
      });
    }

    const photoPath =
      wo.completionPhotoPath || wo.afterPhotoPath || wo.beforePhotoPath || wo.photoPath;
    if (photoPath && (wo.completedAt || wo.startedAt)) {
      items.push({
        id: `recon-wo-photo-${wo.id}`,
        at: wo.completedAt || wo.startedAt || '',
        eventType: 'wo.photo_upload_completed',
        title: labelForEvent('wo.photo_upload_completed'),
        detail: woDetail(wo),
        actorUserId: technicianId,
        workOrderId: wo.id,
        ticketNumber: wo.ticketNumber,
        entityType: 'work_order',
        entityId: wo.id,
        source: 'reconstructed',
        payload: { path: photoPath, ticketNumber: wo.ticketNumber },
      });
    }

    if (wo.lastSyncedAt) {
      items.push({
        id: `recon-wo-sync-${wo.id}`,
        at: wo.lastSyncedAt,
        eventType: wo.isOffline ? 'wo.offline_sync_failed' : 'wo.offline_sync_succeeded',
        title: labelForEvent(wo.isOffline ? 'wo.offline_sync_failed' : 'wo.offline_sync_succeeded'),
        detail: woDetail(wo),
        actorUserId: technicianId,
        workOrderId: wo.id,
        ticketNumber: wo.ticketNumber,
        entityType: 'work_order',
        entityId: wo.id,
        source: 'reconstructed',
        payload: { isOffline: wo.isOffline, ticketNumber: wo.ticketNumber },
      });
    }
  }

  return items;
}

export function reconstructPartsTimeline(
  technicianId: string,
  parts: ReconstructPartsRequest[]
): TimelineItem[] {
  return parts
    .filter((row) => !row.requestedBy || row.requestedBy === technicianId)
    .map((row) => ({
      id: `recon-parts-${row.id}`,
      at: row.requestedAt || row.createdAt || '',
      eventType: 'parts.request_created',
      title: labelForEvent('parts.request_created'),
      detail: [row.status ? `Status ${row.status}` : null, row.workOrderId ? `WO ${row.workOrderId}` : null]
        .filter(Boolean)
        .join(' · ') || undefined,
      actorUserId: technicianId,
      workOrderId: row.workOrderId,
      entityType: 'parts_request',
      entityId: row.id,
      source: 'reconstructed' as const,
      payload: { status: row.status, requestedParts: row.requestedParts },
    }))
    .filter((item) => item.at);
}

export function reconstructPmTimeline(
  technicianId: string,
  occurrences: ReconstructPmOccurrence[],
  legacyTasks: ReconstructPmTask[] = []
): TimelineItem[] {
  const items: TimelineItem[] = [];

  const today = new Date().toISOString().slice(0, 10);

  for (const row of occurrences) {
    const assigned = (row.assignedTechnicianIds ?? []).map(String);
    const isAssignee = assigned.includes(technicianId);
    if (row.completedById === technicianId && row.completedAt) {
      items.push({
        id: `recon-pm-occ-${row.id}`,
        at: row.completedAt,
        eventType: 'pm.occurrence_completed',
        title: labelForEvent('pm.occurrence_completed'),
        detail: row.completionNotes ?? undefined,
        actorUserId: technicianId,
        entityType: 'pm_occurrence',
        entityId: row.id,
        source: 'reconstructed',
        payload: { photoPath: row.completionPhotoPath, status: row.status, dueDate: row.dueDate },
      });
      continue;
    }
    if (!isAssignee || row.completedAt || row.status === 'cancelled') continue;
    const overdue = !!row.dueDate && row.dueDate < today && row.status === 'pending';
    items.push({
      id: `recon-pm-open-${row.id}`,
      at: row.dueDate || row.completedAt || '',
      eventType: overdue ? 'pm.occurrence_overdue' : 'pm.occurrence_assigned',
      title: labelForEvent(overdue ? 'pm.occurrence_overdue' : 'pm.occurrence_assigned'),
      detail: row.dueDate ? `Due ${row.dueDate}` : undefined,
      actorUserId: technicianId,
      entityType: 'pm_occurrence',
      entityId: row.id,
      source: 'reconstructed',
      payload: { status: row.status, dueDate: row.dueDate },
    });
  }

  for (const row of legacyTasks) {
    const assigned = (row.assignedTechnicianIds ?? []).map(String);
    if (assigned.length > 0 && !assigned.includes(technicianId)) continue;
    if (!row.lastCompletedDate) continue;
    items.push({
      id: `recon-pm-legacy-${row.id}`,
      at: row.lastCompletedDate,
      eventType: 'pm.legacy_task_completed',
      title: labelForEvent('pm.legacy_task_completed'),
      actorUserId: technicianId,
      entityType: 'pm_task',
      entityId: row.id,
      source: 'reconstructed',
      payload: { photoPath: row.completionPhotoPath, status: row.status },
    });
  }

  return items.filter((item) => item.at);
}

/** Prefer live Flutter events when they cover the same action in the same minute. */
export function mergeTechnicianTimeline(
  live: TechnicianActivityEvent[],
  reconstructed: TimelineItem[]
): TimelineItem[] {
  const liveItems = eventsToTimeline(live);
  const liveKeys = new Set(live.map(liveKey));
  const filtered = reconstructed.filter(
    (item) => !liveKeys.has(reconstructedKey(item.eventType, item.entityId ?? '', item.at))
  );
  return [...liveItems, ...filtered].sort((a, b) => {
    const time = b.at.localeCompare(a.at);
    if (time !== 0) return time;
    if (a.source !== b.source) return a.source === 'live' ? -1 : 1;
    return a.id.localeCompare(b.id);
  });
}

export function buildTechnicianTimeline(input: {
  technicianId: string;
  events: TechnicianActivityEvent[];
  workOrders: ReconstructWorkOrder[];
  parts: ReconstructPartsRequest[];
  occurrences: ReconstructPmOccurrence[];
  legacyTasks?: ReconstructPmTask[];
  lastLoginAt?: string | null;
}): TimelineItem[] {
  const reconstructed = [
    ...reconstructSessionTimeline(input.technicianId, input.lastLoginAt),
    ...reconstructWorkOrderTimeline(input.technicianId, input.workOrders),
    ...reconstructPartsTimeline(input.technicianId, input.parts),
    ...reconstructPmTimeline(input.technicianId, input.occurrences, input.legacyTasks ?? []),
  ];
  return mergeTechnicianTimeline(input.events, reconstructed);
}

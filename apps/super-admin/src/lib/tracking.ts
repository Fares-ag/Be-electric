import { parseWhen } from './format';

function latestIso(values: Array<string | null | undefined>): string | null {
  return (
    values
      .filter((value): value is string => typeof value === 'string' && value.length > 0)
      .sort((a, b) => b.localeCompare(a))[0] ?? null
  );
}
import type { TechnicianActivityEvent, TimelineItem } from './activity-events';
import type { SuperAdminUser } from './queries';
import {
  buildTechnicianTimeline,
  type ReconstructPartsRequest,
  type ReconstructPmOccurrence,
  type ReconstructPmTask,
  type ReconstructWorkOrder,
} from './technician-timeline';

export const ACTIVE_WO_STATUSES = new Set([
  'open',
  'assigned',
  'inProgress',
  'in_progress',
  'reopened',
]);

export type FieldStatus = 'working' | 'paused' | 'assigned' | 'idle' | 'inactive';

export const FIELD_STATUS_LABEL: Record<FieldStatus, string> = {
  working: 'In the field',
  paused: 'Paused',
  assigned: 'Assigned',
  idle: 'Idle',
  inactive: 'Inactive',
};

export function isActiveWorkOrderStatus(status?: string | null): boolean {
  return ACTIVE_WO_STATUSES.has(String(status ?? ''));
}

export function assignedTechnicianIds(wo: ReconstructWorkOrder): string[] {
  return (wo.assignedTechnicianIds ?? []).map(String);
}

export function isAssignedTo(wo: ReconstructWorkOrder, technicianId: string): boolean {
  return assignedTechnicianIds(wo).includes(technicianId);
}

export function workOrdersForTechnician(
  workOrders: ReconstructWorkOrder[],
  technicianId: string
): ReconstructWorkOrder[] {
  return workOrders.filter((wo) => isAssignedTo(wo, technicianId));
}

export function isPausedWorkOrder(wo: ReconstructWorkOrder): boolean {
  if (wo.completedAt) return false;
  if (wo.isPaused === true) return true;
  if (wo.pausedAt && !wo.resumedAt) return true;
  return false;
}

export function currentJob(
  workOrders: ReconstructWorkOrder[],
  technicianId: string
): ReconstructWorkOrder | null {
  const assigned = workOrdersForTechnician(workOrders, technicianId).filter((wo) =>
    isActiveWorkOrderStatus(wo.status)
  );
  return (
    assigned.find((wo) => wo.startedAt && !wo.completedAt && isPausedWorkOrder(wo)) ??
    assigned.find((wo) => wo.startedAt && !wo.completedAt) ??
    assigned.find((wo) => !wo.startedAt) ??
    null
  );
}

export function fieldStatusFor(
  tech: SuperAdminUser,
  workOrders: ReconstructWorkOrder[]
): FieldStatus {
  if (!tech.isActive) return 'inactive';
  const job = currentJob(workOrders, tech.id);
  if (!job) return 'idle';
  if (job.startedAt && !job.completedAt && isPausedWorkOrder(job)) return 'paused';
  if (job.startedAt && !job.completedAt) return 'working';
  return 'assigned';
}

export function lastSeenAt(input: {
  lastLoginAt?: string | null;
  events?: TechnicianActivityEvent[];
  workOrders?: ReconstructWorkOrder[];
  parts?: ReconstructPartsRequest[];
  occurrences?: ReconstructPmOccurrence[];
}): string | null {
  return latestIso([
    input.lastLoginAt,
    ...(input.events ?? []).flatMap((event) => [event.client_occurred_at, event.occurred_at]),
    ...(input.workOrders ?? []).flatMap((wo) => [
      wo.lastSyncedAt,
      wo.completedAt,
      wo.startedAt,
      wo.assignedAt,
      wo.updatedAt,
    ]),
    ...(input.parts ?? []).map((row) => row.requestedAt || row.createdAt),
    ...(input.occurrences ?? []).map((row) => row.completedAt),
  ]);
}

export function laborMinutesFor(wo: ReconstructWorkOrder, technicianId?: string): number | null {
  const effort = wo.technicianEffortMinutes;
  if (effort && typeof effort === 'object' && !Array.isArray(effort) && technicianId) {
    const value = (effort as Record<string, unknown>)[technicianId];
    if (typeof value === 'number') return value;
  }
  if (typeof wo.laborHours === 'number') return Math.round(wo.laborHours * 60);
  const start = parseWhen(wo.startedAt);
  if (!start) return null;
  const end = parseWhen(wo.completedAt) ?? new Date();
  return Math.max(0, Math.round((end.getTime() - start.getTime()) / 60_000));
}

export function completedOnDay(wo: ReconstructWorkOrder, day: string): boolean {
  return !!wo.completedAt?.startsWith(day);
}

export function nameLookup(
  users: Array<{ id: string; name?: string | null; email?: string | null }>
): Record<string, string> {
  return Object.fromEntries(users.map((user) => [user.id, user.name || user.email || user.id]));
}

export function companyLookup(companies: Array<{ id: string; name: string }>): Record<string, string> {
  return Object.fromEntries(companies.map((company) => [company.id, company.name]));
}

export function attachActorNames(
  items: TimelineItem[],
  names: Record<string, string>,
  companies?: Record<string, string>,
  users?: SuperAdminUser[]
): TimelineItem[] {
  const userById = new Map((users ?? []).map((user) => [user.id, user]));
  return items.map((item) => {
    const user = userById.get(item.actorUserId);
    return {
      ...item,
      actorName: item.actorName || names[item.actorUserId],
      companyName:
        item.companyName ||
        (user?.companyId && companies ? companies[user.companyId] : undefined),
      ticketNumber:
        item.ticketNumber ||
        (typeof item.payload.ticketNumber === 'string' ? item.payload.ticketNumber : null),
    };
  });
}

export function buildPlatformTimeline(input: {
  technicians: SuperAdminUser[];
  events: TechnicianActivityEvent[];
  workOrders: ReconstructWorkOrder[];
  parts: ReconstructPartsRequest[];
  occurrences: ReconstructPmOccurrence[];
  legacyTasks?: ReconstructPmTask[];
  companies?: Record<string, string>;
}): TimelineItem[] {
  const names = nameLookup(input.technicians);
  const items = input.technicians.flatMap((tech) =>
    buildTechnicianTimeline({
      technicianId: tech.id,
      events: input.events.filter((event) => event.actor_user_id === tech.id),
      workOrders: input.workOrders,
      parts: input.parts.filter((row) => !row.requestedBy || row.requestedBy === tech.id),
      occurrences: input.occurrences,
      legacyTasks: input.legacyTasks,
      lastLoginAt: tech.lastLoginAt,
    }).map((item) => ({
      ...item,
      actorName: tech.name || tech.email,
      companyName: tech.companyId ? input.companies?.[tech.companyId] : undefined,
    }))
  );

  return items.sort((a, b) => {
    const time = b.at.localeCompare(a.at);
    if (time !== 0) return time;
    return a.id.localeCompare(b.id);
  });
}

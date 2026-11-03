import { labelForEvent, type TechnicianActivityEvent, type TimelineItem } from './activity-events';
import { formatMinutes, parseWhen } from './format';

export const APP_OPEN_TYPES = new Set([
  'app.opened',
  'auth.login_success',
  'auth.session_restored',
]);

export const APP_CLOSE_TYPES = new Set(['app.closed', 'auth.logout']);

export type AppSession = {
  id: string;
  openedAt: string;
  closedAt: string | null;
  durationLabel: string;
  status: 'open' | 'closed' | 'inferred';
  openEvent: string;
  closeEvent: string | null;
  source: 'live' | 'reconstructed' | 'mixed';
};

export function reconstructSessionTimeline(
  technicianId: string,
  lastLoginAt?: string | null
): TimelineItem[] {
  if (!lastLoginAt) return [];
  return [
    {
      id: `recon-app-opened-${technicianId}-${lastLoginAt}`,
      at: lastLoginAt,
      eventType: 'app.opened',
      title: labelForEvent('app.opened'),
      detail: 'Reconstructed from last login timestamp',
      actorUserId: technicianId,
      entityType: 'session',
      entityId: technicianId,
      source: 'reconstructed',
      payload: { lastLoginAt },
    },
  ];
}

function eventAt(event: TechnicianActivityEvent): string {
  return event.client_occurred_at || event.occurred_at;
}

function itemSource(open: TimelineItem, close?: TimelineItem | null): AppSession['source'] {
  if (!close) return open.source;
  if (open.source === close.source) return open.source;
  return 'mixed';
}

/** Pair open/close app events into sessions; infer an end from the last later activity. */
export function buildAppSessions(input: {
  technicianId: string;
  events: TechnicianActivityEvent[];
  timeline: TimelineItem[];
  lastLoginAt?: string | null;
}): AppSession[] {
  const liveItems = input.events.map((event) => ({
    at: eventAt(event),
    eventType: event.event_type,
    source: 'live' as const,
    id: event.id,
  }));
  const reconstructedOpens = reconstructSessionTimeline(input.technicianId, input.lastLoginAt);
  const points = [...liveItems, ...reconstructedOpens]
    .filter((item) => APP_OPEN_TYPES.has(item.eventType) || APP_CLOSE_TYPES.has(item.eventType))
    .sort((a, b) => a.at.localeCompare(b.at))
    .filter((item, index, list) => {
      const prev = list[index - 1];
      return !(prev && prev.eventType === item.eventType && prev.at.slice(0, 16) === item.at.slice(0, 16));
    });

  const sessions: AppSession[] = [];
  let open: (typeof points)[number] | null = null;

  for (const point of points) {
    if (APP_OPEN_TYPES.has(point.eventType)) {
      if (open) {
        sessions.push(sessionFrom(open, point, 'inferred', point.eventType));
      }
      open = point;
      continue;
    }
    if (APP_CLOSE_TYPES.has(point.eventType) && open) {
      sessions.push(sessionFrom(open, point, 'closed', point.eventType));
      open = null;
    }
  }

  if (open) {
    const laterActivity = input.timeline
      .filter((item) => item.at > open!.at && !APP_OPEN_TYPES.has(item.eventType))
      .sort((a, b) => b.at.localeCompare(a.at))[0];
    if (laterActivity) {
      sessions.push(sessionFrom(open, laterActivity, 'inferred', laterActivity.eventType));
    } else {
      sessions.push(sessionFrom(open, null, 'open', null));
    }
  }

  return sessions.sort((a, b) => b.openedAt.localeCompare(a.openedAt));
}

function sessionFrom(
  open: { id: string; at: string; eventType: string; source: 'live' | 'reconstructed' },
  close: { at: string; eventType: string; source: 'live' | 'reconstructed' } | null,
  status: AppSession['status'],
  closeEvent: string | null
): AppSession {
  const closeItem = close
    ? ({ at: close.at, eventType: close.eventType, source: close.source } as TimelineItem)
    : null;
  return {
    id: `${open.id}-${close?.at ?? 'open'}`,
    openedAt: open.at,
    closedAt: close?.at ?? null,
    durationLabel: formatMinutes(minutesBetween(open.at, close?.at)),
    status,
    openEvent: open.eventType,
    closeEvent,
    source: itemSource(open as TimelineItem, closeItem),
  };
}

function minutesBetween(start: string, end?: string | null): number | null {
  const from = parseWhen(start);
  if (!from) return null;
  const to = parseWhen(end) ?? new Date();
  return Math.max(0, Math.round((to.getTime() - from.getTime()) / 60_000));
}

export function latestSession(sessions: AppSession[]): AppSession | null {
  return sessions[0] ?? null;
}

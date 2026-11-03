export const TECHNICIAN_EVENT_TYPES = [
  'app.opened',
  'app.closed',
  'app.foregrounded',
  'app.backgrounded',
  'auth.login_success',
  'auth.logout',
  'auth.session_restored',
  'wo.detail_opened',
  'wo.work_started',
  'wo.work_paused',
  'wo.work_resumed',
  'wo.work_completed',
  'wo.photo_upload_completed',
  'wo.offline_sync_succeeded',
  'wo.offline_sync_failed',
  'parts.request_created',
  'pm.occurrence_opened',
  'pm.occurrence_completed',
  'pm.legacy_task_completed',
  'asset.qr_scanned',
  'asset.detail_viewed',
] as const;

export type TechnicianEventType = (typeof TECHNICIAN_EVENT_TYPES)[number];

export type ActivitySource = 'live' | 'reconstructed';

export type TechnicianActivityEvent = {
  id: string;
  occurred_at: string;
  client_occurred_at: string | null;
  actor_user_id: string;
  company_id: string | null;
  work_order_id: string | null;
  event_type: string;
  entity_type: string | null;
  entity_id: string | null;
  payload: Record<string, unknown>;
  client: Record<string, unknown>;
};

export type TimelineItem = {
  id: string;
  at: string;
  eventType: string;
  title: string;
  detail?: string;
  actorUserId: string;
  actorName?: string;
  workOrderId?: string | null;
  ticketNumber?: string | null;
  companyName?: string | null;
  entityType?: string | null;
  entityId?: string | null;
  source: ActivitySource;
  payload: Record<string, unknown>;
  client?: Record<string, unknown>;
};

export const EVENT_LABELS: Record<string, string> = {
  'app.opened': 'Opened app',
  'app.closed': 'Closed app',
  'app.foregrounded': 'Brought app to foreground',
  'app.backgrounded': 'Sent app to background',
  'auth.login_success': 'Signed in',
  'auth.logout': 'Signed out',
  'auth.session_restored': 'Session restored',
  'wo.detail_opened': 'Opened work order',
  'wo.work_started': 'Started work',
  'wo.work_paused': 'Paused work',
  'wo.work_resumed': 'Resumed work',
  'wo.work_completed': 'Completed work',
  'wo.photo_upload_completed': 'Uploaded photo',
  'wo.offline_sync_succeeded': 'Offline sync succeeded',
  'wo.offline_sync_failed': 'Offline sync failed',
  'parts.request_created': 'Created parts request',
  'pm.occurrence_opened': 'Opened PM occurrence',
  'pm.occurrence_completed': 'Completed PM occurrence',
  'pm.legacy_task_completed': 'Completed legacy PM task',
  'asset.qr_scanned': 'Scanned asset QR',
  'asset.detail_viewed': 'Viewed asset',
  'wo.assigned': 'Assigned to work order',
  'pm.occurrence_assigned': 'Assigned PM occurrence',
  'pm.occurrence_overdue': 'Overdue PM occurrence',
};

export function labelForEvent(eventType: string): string {
  return EVENT_LABELS[eventType] ?? eventType;
}

export function asRecord(value: unknown): Record<string, unknown> {
  return value && typeof value === 'object' && !Array.isArray(value)
    ? (value as Record<string, unknown>)
    : {};
}

import { supabase } from './supabase';
import { asRecord, type TechnicianActivityEvent } from './activity-events';
import { mapLocationRow, type TechnicianLocation } from './locations';
import type {
  ReconstructPartsRequest,
  ReconstructPmOccurrence,
  ReconstructPmTask,
  ReconstructWorkOrder,
} from './technician-timeline';

export type SuperAdminUser = {
  id: string;
  name: string;
  email: string;
  role: string;
  isActive: boolean;
  companyId: string | null;
  department: string | null;
  lastLoginAt?: string | null;
};

export type NamedRow = { id: string; name: string };

export type CompanyRow = NamedRow & {
  address?: string | null;
  contactEmail?: string | null;
  contactPhone?: string | null;
  isActive?: boolean | null;
};

const WORK_ORDER_TRACKING_SELECT =
  'id, ticketNumber, problemDescription, status, priority, location, category, startedAt, completedAt, assignedAt, lastSyncedAt, updatedAt, createdAt, isOffline, isPaused, pausedAt, pauseReason, resumedAt, completionPhotoPath, beforePhotoPath, afterPhotoPath, photoPath, activityHistory, pauseHistory, assignedTechnicianIds, companyId, requestorName, technicianNotes, laborHours, technicianEffortMinutes, assetId';

const PARTS_TRACKING_SELECT =
  'id, workOrderId, requestedBy, requestedAt, createdAt, status, requestedParts, approvedAt, rejectedAt, rejectionReason';

const PM_TRACKING_SELECT =
  'id, completedAt, completedById, completionNotes, completionPhotoPath, assignedTechnicianIds, status, dueDate, assetId, scheduleId';

function mapUser(row: Record<string, unknown>): SuperAdminUser {
  return {
    id: String(row.id ?? ''),
    name: String(row.name ?? ''),
    email: String(row.email ?? ''),
    role: String(row.role ?? ''),
    isActive: row.isActive !== false,
    companyId: row.companyId != null ? String(row.companyId) : null,
    department: row.department != null ? String(row.department) : null,
    lastLoginAt: row.lastLoginAt != null ? String(row.lastLoginAt) : null,
  };
}

export async function fetchUsers(): Promise<SuperAdminUser[]> {
  const { data, error } = await supabase.rpc('get_users_list');
  if (error) throw error;
  return ((data ?? []) as Record<string, unknown>[]).map(mapUser);
}

export async function fetchTechnicians(): Promise<SuperAdminUser[]> {
  const users = await fetchUsers();
  return users.filter((user) => user.role === 'technician');
}

export async function fetchCompanies(): Promise<CompanyRow[]> {
  const { data, error } = await supabase
    .from('companies')
    .select('id, name, address, contactEmail, contactPhone, isActive')
    .order('name');
  if (error) throw error;
  return (data ?? []) as CompanyRow[];
}

export async function listActivity(filters?: {
  actorUserId?: string;
  companyId?: string;
  eventType?: string;
  workOrderId?: string;
  limit?: number;
}): Promise<TechnicianActivityEvent[]> {
  const { data, error } = await supabase.rpc('list_technician_activity', {
    p_actor_user_id: filters?.actorUserId ?? undefined,
    p_company_id: filters?.companyId ?? undefined,
    p_event_type: filters?.eventType ?? undefined,
    p_work_order_id: filters?.workOrderId ?? undefined,
    p_limit: filters?.limit ?? 200,
    p_offset: 0,
  });
  if (error) throw error;
  return ((data ?? []) as Record<string, unknown>[]).map((row) => ({
    id: String(row.id),
    occurred_at: String(row.occurred_at),
    client_occurred_at: row.client_occurred_at != null ? String(row.client_occurred_at) : null,
    actor_user_id: String(row.actor_user_id),
    company_id: row.company_id != null ? String(row.company_id) : null,
    work_order_id: row.work_order_id != null ? String(row.work_order_id) : null,
    event_type: String(row.event_type),
    entity_type: row.entity_type != null ? String(row.entity_type) : null,
    entity_id: row.entity_id != null ? String(row.entity_id) : null,
    payload: asRecord(row.payload),
    client: asRecord(row.client),
  }));
}

export async function fetchWorkOrdersForTechnician(
  technicianId: string
): Promise<ReconstructWorkOrder[]> {
  const { data, error } = await supabase
    .from('work_orders')
    .select(WORK_ORDER_TRACKING_SELECT)
    .contains('assignedTechnicianIds', [technicianId])
    .order('updatedAt', { ascending: false })
    .limit(200);
  if (error) throw error;
  return (data ?? []) as ReconstructWorkOrder[];
}

export async function fetchAllWorkOrders(): Promise<ReconstructWorkOrder[]> {
  const { data, error } = await supabase
    .from('work_orders')
    .select(WORK_ORDER_TRACKING_SELECT)
    .order('updatedAt', { ascending: false })
    .limit(500);
  if (error) throw error;
  return (data ?? []) as ReconstructWorkOrder[];
}

export async function fetchPartsForTechnician(
  technicianId: string
): Promise<ReconstructPartsRequest[]> {
  const { data, error } = await supabase
    .from('parts_requests')
    .select(PARTS_TRACKING_SELECT)
    .eq('requestedBy', technicianId)
    .order('requestedAt', { ascending: false })
    .limit(200);
  if (error) throw error;
  return (data ?? []) as ReconstructPartsRequest[];
}

export async function fetchAllParts(): Promise<ReconstructPartsRequest[]> {
  const { data, error } = await supabase
    .from('parts_requests')
    .select(PARTS_TRACKING_SELECT)
    .order('requestedAt', { ascending: false })
    .limit(300);
  if (error) throw error;
  return (data ?? []) as ReconstructPartsRequest[];
}

export async function fetchPmOccurrencesForTechnician(
  technicianId: string
): Promise<ReconstructPmOccurrence[]> {
  const { data, error } = await supabase
    .from('pm_task_occurrences')
    .select(PM_TRACKING_SELECT)
    .or(`completedById.eq.${technicianId},assignedTechnicianIds.cs.{${technicianId}}`)
    .order('completedAt', { ascending: false, nullsFirst: false })
    .limit(200);
  if (error) {
    const fallback = await supabase
      .from('pm_task_occurrences')
      .select(PM_TRACKING_SELECT)
      .eq('completedById', technicianId)
      .limit(200);
    if (fallback.error) throw error;
    return (fallback.data ?? []) as ReconstructPmOccurrence[];
  }
  return (data ?? []) as ReconstructPmOccurrence[];
}

export async function fetchAllPmOccurrences(): Promise<ReconstructPmOccurrence[]> {
  const { data, error } = await supabase
    .from('pm_task_occurrences')
    .select(PM_TRACKING_SELECT)
    .order('dueDate', { ascending: false })
    .limit(500);
  if (error) throw error;
  return (data ?? []) as ReconstructPmOccurrence[];
}

export async function fetchTechnicianLocations(): Promise<TechnicianLocation[]> {
  const { data, error } = await supabase
    .from('technician_locations')
    .select(
      'technician_id, company_id, latitude, longitude, accuracy_m, heading_deg, speed_mps, is_mocked, on_duty, shift_started_at, shift_ended_at, recorded_at, received_at'
    );
  if (error) throw error;
  return ((data ?? []) as Record<string, unknown>[])
    .map((row) => mapLocationRow(row))
    .filter((row): row is TechnicianLocation => row !== null);
}

export async function fetchTrackingSnapshot() {
  const [users, companies, workOrders, parts, occurrences, events] = await Promise.all([
    fetchUsers(),
    fetchCompanies(),
    fetchAllWorkOrders(),
    fetchAllParts(),
    fetchAllPmOccurrences(),
    listActivity({ limit: 400 }),
  ]);
  return {
    users,
    technicians: users.filter((user) => user.role === 'technician'),
    companies,
    workOrders,
    parts,
    occurrences,
    events,
  };
}

export async function fetchLegacyPmForTechnician(
  technicianId: string
): Promise<ReconstructPmTask[]> {
  const { data, error } = await supabase
    .from('pm_tasks')
    .select('id, lastCompletedDate, completionPhotoPath, assignedTechnicianIds, status')
    .contains('assignedTechnicianIds', [technicianId])
    .limit(100);
  if (error) return [];
  return (data ?? []) as ReconstructPmTask[];
}

export async function fetchSupportRequests() {
  const { data, error } = await supabase
    .from('support_requests')
    .select('id, type, status, summary, createdBy, createdAt, companyId')
    .order('createdAt', { ascending: false })
    .limit(200);
  if (error) throw error;
  return data ?? [];
}

export async function fetchInventory() {
  const { data, error } = await supabase
    .from('inventory_items')
    .select('id, name, sku, currentStock, minStock')
    .order('name')
    .limit(300);
  if (error) throw error;
  return data ?? [];
}

export async function setSuperAdminFlag(email: string, enabled: boolean) {
  const { error } = await supabase.rpc('set_super_admin', {
    p_email: email,
    p_enabled: enabled,
  });
  if (error) throw error;
}

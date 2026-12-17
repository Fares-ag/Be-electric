/**
 * Loads everything the executive dashboard and reports need, page by page so
 * nothing is silently capped. Tables beyond the core three are optional: if one
 * can't be read, its rows come back empty and a warning names it.
 */
import { supabase } from './supabase';
import { fetchCompanies, fetchUsers, listActivity, type CompanyRow, type SuperAdminUser } from './queries';
import type { TechnicianActivityEvent } from './activity-events';
import type {
  ReconstructPartsRequest,
  ReconstructPmOccurrence,
  ReconstructWorkOrder,
} from './technician-timeline';

export type ExecWorkOrder = ReconstructWorkOrder & {
  closedAt?: string | null;
  requestorId?: string | null;
  primaryTechnicianId?: string | null;
  assignedTechnicianId?: string | null;
  estimatedCost?: number | null;
  actualCost?: number | null;
  totalCost?: number | null;
  laborCost?: number | null;
  partsCost?: number | null;
  customerName?: string | null;
};

export type Asset = {
  id: string;
  name: string | null;
  assetType: string | null;
  location: string | null;
  manufacturer: string | null;
  model: string | null;
  serialNumber: string | null;
  installationDate: string | null;
  lastMaintenanceDate: string | null;
  nextMaintenanceDate: string | null;
  status: string | null;
  companyId: string | null;
  createdAt: string | null;
};

export type Escalation = {
  id: string;
  ruleId: string | null;
  type: string | null;
  itemId: string | null;
  itemType: string | null;
  currentLevel: string | null;
  createdAt: string | null;
  resolvedAt: string | null;
  resolvedBy: string | null;
  notes: string | null;
};

export type PurchaseOrder = {
  id: string;
  orderNumber: string | null;
  requestedBy: string | null;
  orderedItems: unknown;
  status: string | null;
  totalAmount: number | null;
  orderedAt: string | null;
  receivedAt: string | null;
  createdAt: string | null;
};

export type Vendor = {
  id: string;
  name: string | null;
  contactEmail: string | null;
  contactPhone: string | null;
  rating: number | null;
  isActive: boolean | null;
};

export type AuditEvent = {
  id: string;
  type: string | null;
  severity: string | null;
  userId: string | null;
  userName: string | null;
  timestamp: string | null;
  description: string | null;
  resourceType: string | null;
  resourceId: string | null;
};

export type PmSchedule = {
  id: string;
  taskName: string | null;
  frequency: string | null;
  companyId: string | null;
  assignedTechnicianIds: string[] | null;
  scheduleStartDate: string | null;
  scheduleEndDate: string | null;
};

export type SupportRequest = {
  id: string;
  type: string | null;
  status: string | null;
  summary: string | null;
  createdBy: string | null;
  createdAt: string | null;
  companyId: string | null;
};

export type InventoryItem = {
  id: string;
  name: string | null;
  sku: string | null;
  currentStock: number | null;
  minStock: number | null;
};

export type ExecutiveDataset = {
  fetchedAt: string;
  users: SuperAdminUser[];
  technicians: SuperAdminUser[];
  companies: CompanyRow[];
  workOrders: ExecWorkOrder[];
  assets: Asset[];
  parts: ReconstructPartsRequest[];
  occurrences: ReconstructPmOccurrence[];
  schedules: PmSchedule[];
  escalations: Escalation[];
  purchaseOrders: PurchaseOrder[];
  vendors: Vendor[];
  support: SupportRequest[];
  inventory: InventoryItem[];
  audit: AuditEvent[];
  events: TechnicianActivityEvent[];
  /** Tables that could not be read (permissions or schema); their lists are empty. */
  warnings: string[];
};

const WORK_ORDER_SELECT =
  'id, ticketNumber, problemDescription, status, priority, location, category, startedAt, completedAt, closedAt, assignedAt, lastSyncedAt, updatedAt, createdAt, isOffline, isPaused, pausedAt, pauseReason, resumedAt, assignedTechnicianIds, primaryTechnicianId, assignedTechnicianId, companyId, requestorId, requestorName, customerName, technicianNotes, laborHours, technicianEffortMinutes, assetId, estimatedCost, actualCost, totalCost, laborCost, partsCost';

const PAGE_SIZE = 1000;
const MAX_ROWS = 50_000;

type PageResult = PromiseLike<{ data: unknown[] | null; error: { message: string } | null }>;

async function fetchAllRows<T>(page: (from: number, to: number) => PageResult): Promise<T[]> {
  const rows: T[] = [];
  for (let from = 0; from < MAX_ROWS; from += PAGE_SIZE) {
    const { data, error } = await page(from, from + PAGE_SIZE - 1);
    if (error) throw new Error(error.message);
    const batch = (data ?? []) as T[];
    rows.push(...batch);
    if (batch.length < PAGE_SIZE) break;
  }
  return rows;
}

function toNumber(value: unknown): number | null {
  if (value == null || value === '') return null;
  const n = typeof value === 'number' ? value : Number(value);
  return Number.isFinite(n) ? n : null;
}

function normalizeWorkOrder(row: ExecWorkOrder): ExecWorkOrder {
  return {
    ...row,
    estimatedCost: toNumber(row.estimatedCost),
    actualCost: toNumber(row.actualCost),
    totalCost: toNumber(row.totalCost),
    laborCost: toNumber(row.laborCost),
    partsCost: toNumber(row.partsCost),
    laborHours: toNumber(row.laborHours),
  };
}

export async function fetchExecutiveDataset(): Promise<ExecutiveDataset> {
  const warnings: string[] = [];
  async function optional<T>(label: string, load: () => Promise<T[]>): Promise<T[]> {
    try {
      return await load();
    } catch (err) {
      warnings.push(`${label}: ${err instanceof Error ? err.message : String(err)}`);
      return [];
    }
  }

  const [users, companies, workOrders] = await Promise.all([
    fetchUsers(),
    fetchCompanies(),
    fetchAllRows<ExecWorkOrder>((from, to) =>
      supabase.from('work_orders').select(WORK_ORDER_SELECT).order('createdAt', { ascending: false }).range(from, to)
    ),
  ]);

  const [assets, parts, occurrences, schedules, escalations, purchaseOrders, vendors, support, inventory, audit, events] =
    await Promise.all([
      optional<Asset>('Chargers', () =>
        fetchAllRows((from, to) =>
          supabase
            .from('assets')
            .select('id, name, assetType, location, manufacturer, model, serialNumber, installationDate, lastMaintenanceDate, nextMaintenanceDate, status, companyId, createdAt')
            .order('name')
            .range(from, to)
        )
      ),
      optional<ReconstructPartsRequest>('Parts requests', () =>
        fetchAllRows((from, to) =>
          supabase
            .from('parts_requests')
            .select('id, workOrderId, requestedBy, requestedAt, createdAt, status, requestedParts, approvedAt, rejectedAt, rejectionReason')
            .order('createdAt', { ascending: false })
            .range(from, to)
        )
      ),
      optional<ReconstructPmOccurrence>('PM occurrences', () =>
        fetchAllRows((from, to) =>
          supabase
            .from('pm_task_occurrences')
            .select('id, completedAt, completedById, completionNotes, assignedTechnicianIds, status, dueDate, assetId, scheduleId')
            .order('dueDate', { ascending: false })
            .range(from, to)
        )
      ),
      optional<PmSchedule>('PM schedules', () =>
        fetchAllRows((from, to) =>
          supabase
            .from('pm_schedules')
            .select('id, taskName, frequency, companyId, assignedTechnicianIds, scheduleStartDate, scheduleEndDate')
            .range(from, to)
        )
      ),
      optional<Escalation>('Escalations', () =>
        fetchAllRows((from, to) =>
          supabase
            .from('escalation_events')
            .select('id, ruleId, type, itemId, itemType, currentLevel, createdAt, resolvedAt, resolvedBy, notes')
            .order('createdAt', { ascending: false })
            .range(from, to)
        )
      ),
      optional<PurchaseOrder>('Purchase orders', () =>
        fetchAllRows((from, to) =>
          supabase
            .from('purchase_orders')
            .select('id, orderNumber, requestedBy, orderedItems, status, totalAmount, orderedAt, receivedAt, createdAt')
            .order('createdAt', { ascending: false })
            .range(from, to)
        ).then((rows) =>
          (rows as PurchaseOrder[]).map((row) => ({ ...row, totalAmount: toNumber(row.totalAmount) }))
        )
      ),
      optional<Vendor>('Vendors', () =>
        fetchAllRows((from, to) =>
          supabase.from('vendors').select('id, name, contactEmail, contactPhone, rating, isActive').order('name').range(from, to)
        )
      ),
      optional<SupportRequest>('Support requests', () =>
        fetchAllRows((from, to) =>
          supabase
            .from('support_requests')
            .select('id, type, status, summary, createdBy, createdAt, companyId')
            .order('createdAt', { ascending: false })
            .range(from, to)
        )
      ),
      optional<InventoryItem>('Inventory', () =>
        fetchAllRows((from, to) =>
          supabase.from('inventory_items').select('id, name, sku, currentStock, minStock').order('name').range(from, to)
        )
      ),
      optional<AuditEvent>('Audit log', () =>
        // Most recent 5,000 entries: enough for any reporting window without paging the whole history.
        fetchAllRows<AuditEvent>((from, to) =>
          supabase
            .from('audit_events')
            .select('id, type, severity, userId, userName, timestamp, description, resourceType, resourceId')
            .order('timestamp', { ascending: false })
            .range(from, Math.min(to, 4_999))
        )
      ),
      optional<TechnicianActivityEvent>('Technician activity', () => listActivity({ limit: 1000 })),
    ]);

  return {
    fetchedAt: new Date().toISOString(),
    users,
    technicians: users.filter((user) => user.role === 'technician'),
    companies,
    workOrders: workOrders.map(normalizeWorkOrder),
    assets,
    parts,
    occurrences,
    schedules,
    escalations,
    purchaseOrders,
    vendors,
    support,
    inventory,
    audit,
    events,
    warnings,
  };
}

export const EXECUTIVE_DATASET_KEY = ['super-admin-executive-dataset'] as const;

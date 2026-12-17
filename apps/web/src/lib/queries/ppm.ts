import {
  createPpmVisit,
  fetchPpmVisitBundle,
  fetchPpmVisitList,
  reviewPpmVisit,
  signPpmEvidenceUrls,
  submitPpmVisit,
  type PpmCreateVisitInput,
  type PpmSignaturePayload,
  type PpmVisitSummary,
} from '@beelectric/supabase';
import type { Database } from '@beelectric/supabase';
import { supabase } from '@/lib/supabase';
import { upsertWorkOrderViaRpc } from '@/lib/work-order-create';

type Tables = Database['public']['Tables'];
export type ServiceContractRow = Tables['service_contracts']['Row'];
export type ChecklistTemplateRow = Tables['pm_checklist_templates']['Row'];
export type ChecklistItemRow = Tables['pm_checklist_items']['Row'];
export type TestInstrumentRow = Tables['test_instruments']['Row'];
export type SiteRow = Tables['sites']['Row'];

export const PPM_VISITS_QUERY_KEY = ['ppm-visits'] as const;
export const ppmVisitQueryKey = (id: string) => ['ppm-visit', id] as const;
export const PPM_CONTRACTS_QUERY_KEY = ['ppm-contracts'] as const;
export const PPM_TEMPLATES_QUERY_KEY = ['ppm-templates'] as const;
export const ppmTemplateQueryKey = (id: string) => ['ppm-template', id] as const;
export const PPM_INSTRUMENTS_QUERY_KEY = ['ppm-instruments'] as const;
export const PPM_SITES_QUERY_KEY = ['ppm-sites'] as const;

export const fetchVisits = () => fetchPpmVisitList(supabase);
export const fetchVisit = (id: string) => fetchPpmVisitBundle(supabase, id);
export const signEvidence = (paths: string[]) => signPpmEvidenceUrls(supabase, paths);
export const planVisit = (input: PpmCreateVisitInput) => createPpmVisit(supabase, input);
export const submitVisit = (id: string, payload: PpmSignaturePayload & { summary?: PpmVisitSummary }) =>
  submitPpmVisit(supabase, id, payload);
export const reviewVisit = (id: string, decision: 'approved' | 'returned', payload: PpmSignaturePayload) =>
  reviewPpmVisit(supabase, id, decision, payload);

export async function saveVisitSummary(id: string, summary: PpmVisitSummary): Promise<void> {
  const { error } = await supabase
    .from('pm_visits')
    .update({ summary: summary as unknown as Database['public']['Tables']['pm_visits']['Update']['summary'] })
    .eq('id', id);
  if (error) throw error;
}

export async function cancelOccurrence(id: string, reason: string, userId: string | null): Promise<void> {
  const { error } = await supabase
    .from('pm_task_occurrences')
    .update({
      status: 'cancelled',
      cancelReason: reason,
      cancelledAt: new Date().toISOString(),
      cancelledById: userId,
    })
    .eq('id', id);
  if (error) throw error;
}

export async function fetchContracts() {
  const { data, error } = await supabase
    .from('service_contracts')
    .select(
      '*, client:companies!service_contracts_clientCompanyId_fkey(id,name), endClient:companies!service_contracts_endClientCompanyId_fkey(id,name), site:sites(id,name)'
    )
    .order('createdAt', { ascending: false });
  if (error) throw error;
  return (data ?? []) as (ServiceContractRow & {
    client: { id: string; name: string } | null;
    endClient: { id: string; name: string } | null;
    site: { id: string; name: string } | null;
  })[];
}

export async function fetchSites() {
  const { data, error } = await supabase.from('sites').select('*').order('name');
  if (error) throw error;
  return data ?? [];
}

export async function fetchTemplates() {
  const { data, error } = await supabase
    .from('pm_checklist_templates')
    .select('*, items:pm_checklist_items(count)')
    .order('code')
    .order('version', { ascending: false });
  if (error) throw error;
  return (data ?? []) as (ChecklistTemplateRow & { items: { count: number }[] })[];
}

export async function fetchTemplate(id: string) {
  const [tpl, items, used] = await Promise.all([
    supabase.from('pm_checklist_templates').select('*').eq('id', id).single(),
    supabase.from('pm_checklist_items').select('*').eq('templateId', id).order('sectionNo').order('position'),
    supabase
      .from('pm_task_occurrences')
      .select('id', { count: 'exact', head: true })
      .eq('checklistTemplateId', id),
  ]);
  if (tpl.error) throw tpl.error;
  if (items.error) throw items.error;
  return { template: tpl.data, items: items.data ?? [], usedCount: used.count ?? 0 };
}

export async function fetchInstruments() {
  const { data, error } = await supabase.from('test_instruments').select('*').order('name');
  if (error) throw error;
  return data ?? [];
}

export async function fetchCompanyOptions() {
  const { data, error } = await supabase.from('companies').select('id,name').order('name');
  if (error) throw error;
  return data ?? [];
}

export async function fetchTechnicianOptions() {
  const { data, error } = await supabase
    .from('users')
    .select('id,name,email')
    .eq('role', 'technician')
    .order('name');
  if (error) throw error;
  return data ?? [];
}

export async function fetchCompanyChargers(companyId: string) {
  const { data, error } = await supabase
    .from('assets')
    .select('id,name,assetType,location,serialNumber,manufacturer,clientAssetTag,cluster,level,zone,metadata')
    .eq('companyId', companyId)
    .order('name');
  if (error) throw error;
  return data ?? [];
}

/** Creates a corrective work order from a failed check and links it to the result. */
export async function createCorrectiveWorkOrder(input: {
  occurrenceId: string;
  itemId: string;
  assetId: string;
  companyId: string | null;
  location: string | null;
  description: string;
  notes: string;
  requestorId: string;
  requestorName: string;
}): Promise<string> {
  const workOrderId = crypto.randomUUID();
  await upsertWorkOrderViaRpc({
    id: workOrderId,
    ticketNumber: `WO-${Date.now()}`,
    problemDescription: input.description,
    priority: 'high',
    requestorId: input.requestorId,
    requestorName: input.requestorName,
    companyId: input.companyId,
    assetId: input.assetId,
    location: input.location,
    notes: input.notes,
    photoUrls: [],
    onBehalfSubmittedBy: input.requestorId,
  });
  const link = await supabase
    .from('pm_check_results')
    .update({ workOrderId })
    .eq('occurrenceId', input.occurrenceId)
    .eq('itemId', input.itemId);
  if (link.error) throw link.error;
  return workOrderId;
}

import { chargerLabel, fetchPpmVisitList } from '@beelectric/supabase';
import { supabase } from '@/lib/supabase';
import type { PpmExecData } from '@/lib/ppm-exec-model';

export * from '@/lib/ppm-exec-model';

async function pageAll<T>(fetchPage: (from: number, to: number) => PromiseLike<{ data: T[] | null; error: { message: string } | null }>) {
  const size = 1000;
  const out: T[] = [];
  for (let from = 0; from < 50_000; from += size) {
    const { data, error } = await fetchPage(from, from + size - 1);
    if (error) throw new Error(error.message);
    out.push(...(data ?? []));
    if (!data || data.length < size) break;
  }
  return out;
}

type One<T> = T | T[] | null;
const first = <T,>(v: One<T>): T | null => (Array.isArray(v) ? v[0] ?? null : v);

export async function fetchPpmExecData(): Promise<PpmExecData> {
  const [visits, contractsRes, instrumentsRes, failedRaw, readingsRaw, occRaw] = await Promise.all([
    fetchPpmVisitList(supabase),
    supabase
      .from('service_contracts')
      .select(
        'id, reference, title, status, startDate, endDate, visitFrequency, visitsPerYear, client:companies!service_contracts_clientCompanyId_fkey(name), endClient:companies!service_contracts_endClientCompanyId_fkey(name)'
      ),
    supabase.from('test_instruments').select('id, name, kind, serialNumber, certificateNumber, calibrationDue, isActive'),
    pageAll((from, to) =>
      supabase
        .from('pm_check_results')
        .select('result, comment, occurrenceId, item:pm_checklist_items(itemCode, prompt, kind, isSafetyCritical, template:pm_checklist_templates(name))')
        .eq('result', 'fail')
        .range(from, to)
    ),
    pageAll((from, to) =>
      supabase
        .from('pm_check_results')
        .select('numericValue, item:pm_checklist_items!inner(itemCode), occurrence:pm_task_occurrences!inner(assetId, visitId, completedAt)')
        .not('numericValue', 'is', null)
        .range(from, to)
    ),
    pageAll((from, to) =>
      supabase
        .from('pm_task_occurrences')
        .select('id, assetId, visitId, status, startedAt, completedAt, inspectionSource, asset:assets(id, name, clientAssetTag, metadata)')
        .not('visitId', 'is', null)
        .range(from, to)
    ),
  ]);
  if (contractsRes.error) throw new Error(contractsRes.error.message);
  if (instrumentsRes.error) throw new Error(instrumentsRes.error.message);

  return {
    visits,
    contracts: (contractsRes.data ?? []).map((c) => ({
      id: c.id,
      reference: c.reference,
      title: c.title,
      status: c.status,
      startDate: c.startDate,
      endDate: c.endDate,
      visitFrequency: c.visitFrequency,
      visitsPerYear: c.visitsPerYear,
      clientName: first(c.client as One<{ name: string }>)?.name ?? null,
      endClientName: first(c.endClient as One<{ name: string }>)?.name ?? null,
    })),
    instruments: instrumentsRes.data ?? [],
    failed: (failedRaw as Array<Record<string, unknown>>).map((r) => {
      const item = first(r.item as One<Record<string, unknown>>) ?? {};
      const template = first(item.template as One<{ name: string }>);
      return {
        result: (r.result as string) ?? null,
        comment: (r.comment as string) ?? null,
        occurrenceId: r.occurrenceId as string,
        itemCode: String(item.itemCode ?? ''),
        prompt: String(item.prompt ?? ''),
        kind: String(item.kind ?? 'check'),
        isSafetyCritical: Boolean(item.isSafetyCritical),
        templateName: template?.name ?? null,
      };
    }),
    readings: (readingsRaw as Array<Record<string, unknown>>).map((r) => {
      const item = first(r.item as One<{ itemCode: string }>);
      const occ = first(r.occurrence as One<{ assetId: string; visitId: string | null; completedAt: string | null }>);
      return {
        value: Number(r.numericValue),
        itemCode: item?.itemCode ?? '',
        assetId: occ?.assetId ?? '',
        visitId: occ?.visitId ?? null,
        completedAt: occ?.completedAt ?? null,
      };
    }),
    occurrences: (occRaw as Array<Record<string, unknown>>).map((o) => {
      const asset = first(o.asset as One<{ id: string; name: string | null; clientAssetTag: string | null; metadata: Record<string, unknown> | null }>);
      return {
        id: o.id as string,
        assetId: o.assetId as string,
        visitId: (o.visitId as string) ?? null,
        status: o.status as string,
        startedAt: (o.startedAt as string) ?? null,
        completedAt: (o.completedAt as string) ?? null,
        inspectionSource: (o.inspectionSource as string) ?? null,
        label: chargerLabel({
          id: o.assetId as string,
          name: asset?.name ?? null,
          clientAssetTag: asset?.clientAssetTag ?? ((asset?.metadata?.clientTag as string | undefined) ?? null),
        }),
      };
    }),
  };
}


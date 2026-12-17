'use client';

import { useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { FileSignature, Plus } from 'lucide-react';
import { Button } from '@/components/ui/Button';
import { Card } from '@/components/ui/Card';
import { Modal, ModalActions } from '@/components/ui/Modal';
import { DataTableShell, PageHeader } from '@/components/ui/PageStates';
import { StatusBadge } from '@/components/ui/Badge';
import { PpmTabs } from '@/components/ppm/PpmTabs';
import { fmtDate } from '@/components/ppm/PpmReport';
import { supabase } from '@/lib/supabase';
import {
  PPM_CONTRACTS_QUERY_KEY,
  PPM_SITES_QUERY_KEY,
  fetchCompanyOptions,
  fetchContracts,
  fetchSites,
  type ServiceContractRow,
} from '@/lib/queries/ppm';

const inputClass =
  'w-full rounded-lg border border-input bg-background px-3 py-2 text-sm text-foreground focus:outline-none focus:ring-2 focus:ring-primary';

const FREQUENCIES = [
  { value: 'monthly', label: 'Monthly', perYear: 12 },
  { value: 'quarterly', label: 'Quarterly', perYear: 4 },
  { value: 'semiAnnually', label: 'Semi-annual', perYear: 2 },
  { value: 'annually', label: 'Annual', perYear: 1 },
] as const;

type Draft = {
  id?: string;
  reference: string;
  title: string;
  clientCompanyId: string;
  endClientCompanyId: string;
  siteId: string;
  newSiteName: string;
  startDate: string;
  endDate: string;
  visitFrequency: string;
  visitsPerYear: number;
  status: string;
  scopeNotes: string;
};

const EMPTY: Draft = {
  reference: '',
  title: '',
  clientCompanyId: '',
  endClientCompanyId: '',
  siteId: '',
  newSiteName: '',
  startDate: '',
  endDate: '',
  visitFrequency: 'quarterly',
  visitsPerYear: 4,
  status: 'active',
  scopeNotes: '',
};

function toDraft(c: ServiceContractRow): Draft {
  return {
    id: c.id,
    reference: c.reference,
    title: c.title,
    clientCompanyId: c.clientCompanyId ?? '',
    endClientCompanyId: c.endClientCompanyId,
    siteId: c.siteId ?? '',
    newSiteName: '',
    startDate: c.startDate ?? '',
    endDate: c.endDate ?? '',
    visitFrequency: c.visitFrequency,
    visitsPerYear: c.visitsPerYear,
    status: c.status,
    scopeNotes: c.scopeNotes ?? '',
  };
}

export default function PpmContractsPage() {
  const queryClient = useQueryClient();
  const contractsQuery = useQuery({ queryKey: PPM_CONTRACTS_QUERY_KEY, queryFn: fetchContracts });
  const companiesQuery = useQuery({ queryKey: ['ppm-company-options'], queryFn: fetchCompanyOptions });
  const sitesQuery = useQuery({ queryKey: PPM_SITES_QUERY_KEY, queryFn: fetchSites });
  const [draft, setDraft] = useState<Draft | null>(null);

  const save = useMutation({
    mutationFn: async (d: Draft) => {
      let siteId = d.siteId || null;
      if (!siteId && d.newSiteName.trim()) {
        const { data, error } = await supabase
          .from('sites')
          .insert({ companyId: d.endClientCompanyId, name: d.newSiteName.trim() })
          .select('id')
          .single();
        if (error) throw error;
        siteId = data.id;
      }
      const row = {
        reference: d.reference.trim(),
        title: d.title.trim(),
        clientCompanyId: d.clientCompanyId || null,
        endClientCompanyId: d.endClientCompanyId,
        siteId,
        startDate: d.startDate || null,
        endDate: d.endDate || null,
        visitFrequency: d.visitFrequency,
        visitsPerYear: d.visitsPerYear,
        status: d.status,
        scopeNotes: d.scopeNotes.trim() || null,
      };
      const { error } = d.id
        ? await supabase.from('service_contracts').update(row).eq('id', d.id)
        : await supabase.from('service_contracts').insert(row);
      if (error) throw error;
    },
    onSuccess: () => {
      setDraft(null);
      queryClient.invalidateQueries({ queryKey: PPM_CONTRACTS_QUERY_KEY });
      queryClient.invalidateQueries({ queryKey: PPM_SITES_QUERY_KEY });
    },
  });

  const rows = contractsQuery.data ?? [];
  const sitesForClient = (sitesQuery.data ?? []).filter((s) => s.companyId === draft?.endClientCompanyId);
  const valid = !!draft && draft.reference.trim() && draft.title.trim() && draft.endClientCompanyId;

  return (
    <div className="space-y-6">
      <PageHeader
        title="Service contracts"
        description="Who the PPM work is for: the FM contractor that reviews each report and the client that accepts it."
        actions={
          <Button type="button" onClick={() => setDraft({ ...EMPTY })} className="gap-1.5">
            <Plus className="h-4 w-4" aria-hidden />
            New contract
          </Button>
        }
      />
      <PpmTabs />
      <Card className="p-0 sm:p-0">
        <DataTableShell
          isLoading={contractsQuery.isLoading}
          error={contractsQuery.error}
          isEmpty={rows.length === 0}
          emptyTitle="No contracts yet"
          emptyIcon={FileSignature}
          onRetry={() => contractsQuery.refetch()}
        >
          <div className="overflow-x-auto">
            <table className="table-modern w-full text-sm">
              <thead>
                <tr>
                  <th>Contract</th>
                  <th>FM contractor</th>
                  <th>Client</th>
                  <th>Term</th>
                  <th>Frequency</th>
                  <th>Status</th>
                  <th />
                </tr>
              </thead>
              <tbody>
                {rows.map((c) => (
                  <tr key={c.id}>
                    <td>
                      <span className="block font-medium text-foreground">{c.title}</span>
                      <span className="block whitespace-nowrap text-xs text-muted-foreground">
                        {c.reference}
                        {c.site?.name ? ` · ${c.site.name}` : ''}
                      </span>
                    </td>
                    <td>{c.client?.name ?? '—'}</td>
                    <td>{c.endClient?.name ?? '—'}</td>
                    <td className="whitespace-nowrap">
                      {c.endDate ? `${fmtDate(c.startDate)} – ${fmtDate(c.endDate)}` : `From ${fmtDate(c.startDate)}`}
                    </td>
                    <td>{FREQUENCIES.find((f) => f.value === c.visitFrequency)?.label ?? c.visitFrequency}</td>
                    <td>
                      <StatusBadge status={c.status} />
                    </td>
                    <td className="text-right">
                      <Button type="button" variant="ghost" size="sm" onClick={() => setDraft(toDraft(c))}>
                        Edit
                      </Button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </DataTableShell>
      </Card>

      <Modal open={!!draft} onClose={() => setDraft(null)} title={draft?.id ? 'Edit contract' : 'New contract'} className="max-w-2xl">
        {draft ? (
          <div className="grid gap-3 sm:grid-cols-2">
            <label className="space-y-1">
              <span className="text-sm font-medium">Reference</span>
              <input className={inputClass} value={draft.reference} onChange={(e) => setDraft({ ...draft, reference: e.target.value })} />
            </label>
            <label className="space-y-1">
              <span className="text-sm font-medium">Status</span>
              <select className={inputClass} value={draft.status} onChange={(e) => setDraft({ ...draft, status: e.target.value })}>
                {['draft', 'active', 'expired', 'terminated'].map((s) => (
                  <option key={s} value={s}>
                    {s[0].toUpperCase() + s.slice(1)}
                  </option>
                ))}
              </select>
            </label>
            <label className="space-y-1 sm:col-span-2">
              <span className="text-sm font-medium">Title</span>
              <input className={inputClass} value={draft.title} onChange={(e) => setDraft({ ...draft, title: e.target.value })} />
            </label>
            <label className="space-y-1">
              <span className="text-sm font-medium">Client (owns the chargers)</span>
              <select
                className={inputClass}
                value={draft.endClientCompanyId}
                onChange={(e) => setDraft({ ...draft, endClientCompanyId: e.target.value, siteId: '' })}
              >
                <option value="">Select…</option>
                {(companiesQuery.data ?? []).map((c) => (
                  <option key={c.id} value={c.id}>
                    {c.name}
                  </option>
                ))}
              </select>
            </label>
            <label className="space-y-1">
              <span className="text-sm font-medium">FM contractor (reviews first)</span>
              <select
                className={inputClass}
                value={draft.clientCompanyId}
                onChange={(e) => setDraft({ ...draft, clientCompanyId: e.target.value })}
              >
                <option value="">None — client reviews directly</option>
                {(companiesQuery.data ?? [])
                  .filter((c) => c.id !== draft.endClientCompanyId)
                  .map((c) => (
                    <option key={c.id} value={c.id}>
                      {c.name}
                    </option>
                  ))}
              </select>
            </label>
            <label className="space-y-1">
              <span className="text-sm font-medium">Site</span>
              <select
                className={inputClass}
                value={draft.siteId}
                disabled={!draft.endClientCompanyId}
                onChange={(e) => setDraft({ ...draft, siteId: e.target.value })}
              >
                <option value="">{sitesForClient.length ? 'Select or add below…' : 'Add a site below'}</option>
                {sitesForClient.map((s) => (
                  <option key={s.id} value={s.id}>
                    {s.name}
                  </option>
                ))}
              </select>
            </label>
            <label className="space-y-1">
              <span className="text-sm font-medium">New site name</span>
              <input
                className={inputClass}
                value={draft.newSiteName}
                disabled={!!draft.siteId || !draft.endClientCompanyId}
                onChange={(e) => setDraft({ ...draft, newSiteName: e.target.value })}
                placeholder="e.g. Head office car park"
              />
            </label>
            <label className="space-y-1">
              <span className="text-sm font-medium">Start date</span>
              <input type="date" className={inputClass} value={draft.startDate} onChange={(e) => setDraft({ ...draft, startDate: e.target.value })} />
            </label>
            <label className="space-y-1">
              <span className="text-sm font-medium">End date</span>
              <input type="date" className={inputClass} value={draft.endDate} onChange={(e) => setDraft({ ...draft, endDate: e.target.value })} />
            </label>
            <label className="space-y-1">
              <span className="text-sm font-medium">Visit frequency</span>
              <select
                className={inputClass}
                value={draft.visitFrequency}
                onChange={(e) =>
                  setDraft({
                    ...draft,
                    visitFrequency: e.target.value,
                    visitsPerYear: FREQUENCIES.find((f) => f.value === e.target.value)?.perYear ?? draft.visitsPerYear,
                  })
                }
              >
                {FREQUENCIES.map((f) => (
                  <option key={f.value} value={f.value}>
                    {f.label}
                  </option>
                ))}
              </select>
            </label>
            <label className="space-y-1">
              <span className="text-sm font-medium">Visits per year</span>
              <input
                type="number"
                min={1}
                max={52}
                className={inputClass}
                value={draft.visitsPerYear}
                onChange={(e) => setDraft({ ...draft, visitsPerYear: Number(e.target.value) || 1 })}
              />
            </label>
            <label className="space-y-1 sm:col-span-2">
              <span className="text-sm font-medium">Scope notes</span>
              <textarea className={inputClass} rows={3} value={draft.scopeNotes} onChange={(e) => setDraft({ ...draft, scopeNotes: e.target.value })} />
            </label>
            {save.error ? (
              <p className="text-sm text-destructive sm:col-span-2" role="alert">
                {save.error instanceof Error ? save.error.message : 'Save failed'}
              </p>
            ) : null}
          </div>
        ) : null}
        <ModalActions>
          <Button type="button" variant="ghost" onClick={() => setDraft(null)}>
            Cancel
          </Button>
          <Button type="button" disabled={!valid || save.isPending} onClick={() => draft && save.mutate(draft)}>
            {save.isPending ? 'Saving…' : 'Save contract'}
          </Button>
        </ModalActions>
      </Modal>
    </div>
  );
}

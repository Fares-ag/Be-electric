'use client';

import { useEffect, useMemo, useState } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Button } from '@/components/ui/Button';
import { Card } from '@/components/ui/Card';
import { LoadingSpinner, PageHeader } from '@/components/ui/PageStates';
import {
  PPM_CONTRACTS_QUERY_KEY,
  PPM_TEMPLATES_QUERY_KEY,
  PPM_VISITS_QUERY_KEY,
  fetchCompanyChargers,
  fetchContracts,
  fetchTechnicianOptions,
  fetchTemplates,
  planVisit,
} from '@/lib/queries/ppm';

const inputClass =
  'w-full rounded-lg border border-input bg-background px-3 py-2 text-sm text-foreground focus:outline-none focus:ring-2 focus:ring-primary';

function evLabel(tag: string | null | undefined, name: string | null): string {
  const m = /EV-?\s*(\d+)/i.exec(tag ?? '') ?? /EV-?\s*(\d+)/i.exec(name ?? '');
  return m ? `EV-${m[1].padStart(2, '0')}` : name ?? '';
}

export default function PlanPpmVisitPage() {
  const router = useRouter();
  const queryClient = useQueryClient();
  const contractsQuery = useQuery({ queryKey: PPM_CONTRACTS_QUERY_KEY, queryFn: fetchContracts });
  const templatesQuery = useQuery({ queryKey: PPM_TEMPLATES_QUERY_KEY, queryFn: fetchTemplates });
  const techQuery = useQuery({ queryKey: ['ppm-technicians'], queryFn: fetchTechnicianOptions });

  const [contractId, setContractId] = useState('');
  const [title, setTitle] = useState('');
  const [start, setStart] = useState('');
  const [end, setEnd] = useState('');
  const [assetIds, setAssetIds] = useState<Set<string>>(new Set());
  const [techIds, setTechIds] = useState<Set<string>>(new Set());
  const [filter, setFilter] = useState('');

  const contract = contractsQuery.data?.find((c) => c.id === contractId);
  const chargersQuery = useQuery({
    queryKey: ['ppm-company-chargers', contract?.endClientCompanyId],
    queryFn: () => fetchCompanyChargers(contract!.endClientCompanyId),
    enabled: !!contract,
  });

  useEffect(() => {
    setAssetIds(new Set((chargersQuery.data ?? []).map((a) => a.id)));
  }, [chargersQuery.data]);

  const activeTemplates = (templatesQuery.data ?? []).filter((t) => t.status === 'active');
  /** Mirrors pm_create_visit: active, type listed, manufacturer compatible, highest version. */
  const templateFor = (asset: { assetType: string | null; manufacturer: string | null }) =>
    activeTemplates
      .filter(
        (t) =>
          !!asset.assetType &&
          t.appliesToAssetTypes.includes(asset.assetType) &&
          (!asset.manufacturer || !t.manufacturer || asset.manufacturer.toLowerCase() === t.manufacturer.toLowerCase())
      )
      .sort((a, b) => b.version - a.version)[0];

  const chargers = useMemo(() => {
    const rows = (chargersQuery.data ?? []).map((a) => ({
      ...a,
      label: evLabel(a.clientAssetTag ?? ((a.metadata as Record<string, unknown> | null)?.clientTag as string | undefined), a.name),
    }));
    rows.sort((a, b) => a.label.localeCompare(b.label, undefined, { numeric: true }));
    const q = filter.trim().toLowerCase();
    return q
      ? rows.filter((a) => [a.label, a.name, a.serialNumber, a.location, a.cluster].some((v) => v?.toLowerCase().includes(q)))
      : rows;
  }, [chargersQuery.data, filter]);

  const unmatched = chargers.filter((a) => assetIds.has(a.id) && !templateFor(a));

  const create = useMutation({
    mutationFn: () =>
      planVisit({
        contractId,
        title: title.trim() || undefined,
        plannedStart: start,
        plannedEnd: end || start,
        assetIds: [...assetIds],
        technicianIds: [...techIds],
      }),
    onSuccess: (visitId) => {
      queryClient.invalidateQueries({ queryKey: PPM_VISITS_QUERY_KEY });
      router.push(`/ppm/${visitId}`);
    },
  });

  const canSubmit = !!contractId && !!start && assetIds.size > 0 && techIds.size > 0 && unmatched.length === 0;

  if (contractsQuery.isLoading) return <LoadingSpinner />;

  return (
    <div className="space-y-6">
      <PageHeader
        title="Plan PPM visit"
        description="Creates one inspection per charger, each using the checklist that matches its charger type."
        breadcrumbs={[{ label: 'PPM visits', href: '/ppm' }, { label: 'Plan visit' }]}
      />

      {(contractsQuery.data ?? []).length === 0 ? (
        <Card>
          <p className="text-sm text-muted-foreground">
            No service contracts yet.{' '}
            <Link href="/ppm/contracts" className="font-medium text-primary underline underline-offset-2">
              Create a contract
            </Link>{' '}
            first.
          </p>
        </Card>
      ) : null}

      <Card className="space-y-4">
        <div className="grid gap-4 sm:grid-cols-2">
          <label className="space-y-1 sm:col-span-2">
            <span className="text-sm font-medium text-foreground">Contract</span>
            <select className={inputClass} value={contractId} onChange={(e) => setContractId(e.target.value)}>
              <option value="">Select a contract…</option>
              {(contractsQuery.data ?? [])
                .filter((c) => c.status === 'active')
                .map((c) => (
                  <option key={c.id} value={c.id}>
                    {c.reference} — {c.title} ({c.endClient?.name ?? 'client'})
                  </option>
                ))}
            </select>
          </label>
          <label className="space-y-1">
            <span className="text-sm font-medium text-foreground">First day</span>
            <input type="date" className={inputClass} value={start} onChange={(e) => setStart(e.target.value)} />
          </label>
          <label className="space-y-1">
            <span className="text-sm font-medium text-foreground">Last day</span>
            <input type="date" className={inputClass} value={end} min={start} onChange={(e) => setEnd(e.target.value)} />
          </label>
          <label className="space-y-1 sm:col-span-2">
            <span className="text-sm font-medium text-foreground">
              Title <span className="font-normal text-muted-foreground">(optional — defaults to “Visit N”)</span>
            </span>
            <input className={inputClass} value={title} onChange={(e) => setTitle(e.target.value)} placeholder="e.g. Q1 2027 PPM" />
          </label>
        </div>
      </Card>

      <Card className="space-y-3">
        <h2 className="font-display text-base font-semibold text-foreground">Technicians</h2>
        <div className="flex flex-wrap gap-2">
          {(techQuery.data ?? []).map((t) => {
            const on = techIds.has(t.id);
            return (
              <button
                key={t.id}
                type="button"
                onClick={() =>
                  setTechIds((prev) => {
                    const next = new Set(prev);
                    if (on) next.delete(t.id);
                    else next.add(t.id);
                    return next;
                  })
                }
                className={`rounded-full border px-3 py-1.5 text-sm transition-colors ${
                  on ? 'border-primary bg-primary text-primary-foreground' : 'border-border text-foreground hover:bg-muted'
                }`}
                aria-pressed={on}
              >
                {t.name ?? t.email}
              </button>
            );
          })}
        </div>
      </Card>

      {contract ? (
        <Card className="space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h2 className="font-display text-base font-semibold text-foreground">
              Chargers <span className="font-normal text-muted-foreground">({assetIds.size} selected)</span>
            </h2>
            <div className="flex gap-2">
              <input
                className={`${inputClass} w-48`}
                placeholder="Filter…"
                value={filter}
                onChange={(e) => setFilter(e.target.value)}
              />
              <Button type="button" variant="outline" size="sm" onClick={() => setAssetIds(new Set(chargers.map((a) => a.id)))}>
                All
              </Button>
              <Button type="button" variant="outline" size="sm" onClick={() => setAssetIds(new Set())}>
                None
              </Button>
            </div>
          </div>
          {chargersQuery.isLoading ? (
            <LoadingSpinner />
          ) : (
            <div className="grid gap-2 sm:grid-cols-2 lg:grid-cols-3">
              {chargers.map((a) => {
                const tpl = templateFor(a);
                const on = assetIds.has(a.id);
                return (
                  <label
                    key={a.id}
                    className={`flex cursor-pointer items-start gap-2 rounded-lg border p-2.5 text-sm ${
                      on ? 'border-primary/50 bg-primary/5' : 'border-border'
                    }`}
                  >
                    <input
                      type="checkbox"
                      className="mt-0.5 h-4 w-4"
                      checked={on}
                      onChange={() =>
                        setAssetIds((prev) => {
                          const next = new Set(prev);
                          if (on) next.delete(a.id);
                          else next.add(a.id);
                          return next;
                        })
                      }
                    />
                    <span className="min-w-0">
                      <span className="block font-medium text-foreground">
                        {a.label} <span className="font-normal text-muted-foreground">· {a.assetType ?? 'type?'}</span>
                      </span>
                      <span className="block truncate text-xs text-muted-foreground">
                        {a.serialNumber ?? 'no serial'} · {a.location ?? '—'}
                      </span>
                      <span className={`block text-xs ${tpl ? 'text-muted-foreground' : 'font-medium text-red-700'}`}>
                        {tpl ? `${tpl.code} v${tpl.version}` : 'No active checklist for this type'}
                      </span>
                    </span>
                  </label>
                );
              })}
            </div>
          )}
        </Card>
      ) : null}

      {unmatched.length ? (
        <p className="text-sm text-destructive" role="alert">
          {unmatched.length} selected charger(s) have no active checklist for their type. Add the type to a checklist or
          deselect them.
        </p>
      ) : null}
      {create.error ? (
        <p className="text-sm text-destructive" role="alert">
          {create.error instanceof Error ? create.error.message : 'Could not plan the visit'}
        </p>
      ) : null}
      <div className="flex gap-2">
        <Button type="button" onClick={() => create.mutate()} disabled={!canSubmit || create.isPending}>
          {create.isPending ? 'Creating…' : `Create visit with ${assetIds.size} charger${assetIds.size === 1 ? '' : 's'}`}
        </Button>
        <Link href="/ppm" className="inline-flex h-9 items-center rounded-lg px-4 text-sm font-medium hover:bg-muted">
          Cancel
        </Link>
      </div>
    </div>
  );
}

'use client';

import { useEffect, useMemo, useState } from 'react';
import Link from 'next/link';
import { useParams } from 'next/navigation';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import { FileText, Wrench } from 'lucide-react';
import {
  PPM_SUMMARY_FIELDS,
  contractNeedsFmReview,
  type PpmException,
  type PpmSignaturePayload,
  type PpmVisitSummary,
} from '@beelectric/supabase';
import { Button } from '@/components/ui/Button';
import { Card } from '@/components/ui/Card';
import { Modal, ModalActions } from '@/components/ui/Modal';
import { LoadingSpinner, PageHeader, QueryErrorState } from '@/components/ui/PageStates';
import { RagPill, fmtDate, fmtDateTime } from '@/components/ppm/PpmReport';
import { PpmSignForm } from '@/components/ppm/PpmSignForm';
import { PpmStatusBadge } from '@/components/ppm/PpmStatusBadge';
import { PpmTabs } from '@/components/ppm/PpmTabs';
import { usePpmVisit } from '@/components/ppm/usePpmVisit';
import {
  PPM_VISITS_QUERY_KEY,
  cancelOccurrence,
  createCorrectiveWorkOrder,
  ppmVisitQueryKey,
  saveVisitSummary,
  submitVisit,
} from '@/lib/queries/ppm';
import { useAuthStore } from '@/stores/auth-store';
import { cn } from '@/lib/utils';

const inputClass =
  'w-full rounded-lg border border-input bg-background px-3 py-2 text-sm text-foreground focus:outline-none focus:ring-2 focus:ring-primary';

const EDITABLE = new Set(['planned', 'in_progress', 'returned']);

export default function PpmVisitAdminPage() {
  const params = useParams();
  const id = String(params.id ?? '');
  const user = useAuthStore((s) => s.user);
  const queryClient = useQueryClient();
  const { bundleQuery, model } = usePpmVisit(id);
  const [summary, setSummary] = useState<PpmVisitSummary>({});
  const [gapsText, setGapsText] = useState('');
  const [carry, setCarry] = useState<{ id: string; label: string } | null>(null);
  const [carryReason, setCarryReason] = useState('');
  const [woFor, setWoFor] = useState<PpmException | null>(null);
  const [woText, setWoText] = useState('');

  useEffect(() => {
    if (bundleQuery.data) {
      setSummary(bundleQuery.data.visit.summary ?? {});
      setGapsText((bundleQuery.data.visit.summary?.dataGaps ?? []).join('\n'));
    }
  }, [bundleQuery.data]);

  const refresh = () => {
    queryClient.invalidateQueries({ queryKey: ppmVisitQueryKey(id) });
    queryClient.invalidateQueries({ queryKey: PPM_VISITS_QUERY_KEY });
  };

  const fullSummary = (): PpmVisitSummary => ({
    ...summary,
    dataGaps: gapsText
      .split('\n')
      .map((l) => l.trim())
      .filter(Boolean),
  });

  const save = useMutation({ mutationFn: () => saveVisitSummary(id, fullSummary()), onSuccess: refresh });
  const submit = useMutation({
    mutationFn: (payload: PpmSignaturePayload) => submitVisit(id, { ...payload, summary: fullSummary() }),
    onSuccess: refresh,
  });
  const carryForward = useMutation({
    mutationFn: () => cancelOccurrence(carry!.id, carryReason.trim(), user?.id ?? null),
    onSuccess: () => {
      setCarry(null);
      setCarryReason('');
      refresh();
    },
  });
  const workOrder = useMutation({
    mutationFn: () => {
      const occ = model!.bundle.occurrences.find((o) => o.id === woFor!.occurrenceId)!;
      const item = model!.bundle.templates.flatMap((t) => t.items).find((i) => i.itemCode === woFor!.itemCode && i.templateId === occ.checklistTemplateId)!;
      return createCorrectiveWorkOrder({
        occurrenceId: occ.id,
        itemId: item.id,
        assetId: occ.assetId,
        companyId: model!.bundle.contract.endClientCompanyId,
        location: occ.asset?.location ?? null,
        description: woText.trim(),
        notes: `Raised from PPM ${model!.bundle.visit.title} (${model!.bundle.contract.reference}), check ${item.itemCode}.`,
        requestorId: user!.id,
        requestorName: user!.name,
      });
    },
    onSuccess: () => {
      setWoFor(null);
      refresh();
    },
  });

  const clusters = useMemo(() => {
    const map = new Map<string, { total: number; done: number; fails: number }>();
    for (const r of model?.register ?? []) {
      const key = [r.asset?.cluster, r.asset?.level].filter(Boolean).join(' · ') || 'Unassigned';
      const e = map.get(key) ?? { total: 0, done: 0, fails: 0 };
      e.total += 1;
      if (r.status === 'completed' || r.status === 'cancelled') e.done += 1;
      if (r.outcome === 'fail') e.fails += 1;
      map.set(key, e);
    }
    return [...map.entries()].sort((a, b) => a[0].localeCompare(b[0]));
  }, [model]);

  if (bundleQuery.isLoading) return <LoadingSpinner />;
  if (bundleQuery.error || !model) {
    return (
      <QueryErrorState
        message={bundleQuery.error instanceof Error ? bundleQuery.error.message : 'Visit not found'}
        onRetry={() => bundleQuery.refetch()}
      />
    );
  }

  const { visit, contract } = model.bundle;
  const editable = EDITABLE.has(visit.status);
  const allDone = model.kpis.open === 0 && model.kpis.scheduled > 0;
  const pct = Math.round(model.kpis.completionRate * 100);

  return (
    <div className="space-y-6">
      <PageHeader
        title={visit.title}
        description={`${contract.title} · ${contract.reference} · ${contract.endClientCompanyName ?? ''}`}
        breadcrumbs={[{ label: 'PPM visits', href: '/ppm' }, { label: visit.title }]}
        actions={
          <Link
            href={`/ppm-reports/${id}`}
            className="inline-flex h-9 items-center gap-1.5 rounded-lg border border-border bg-background px-4 text-sm font-medium hover:bg-muted"
          >
            <FileText className="h-4 w-4" aria-hidden />
            Open report
          </Link>
        }
      />
      <PpmTabs />

      <div className="grid gap-4 lg:grid-cols-3">
        <Card className="space-y-3 lg:col-span-2">
          <div className="flex flex-wrap items-center gap-3">
            <PpmStatusBadge status={visit.status} />
            <RagPill status={model.rag.overall} />
            <span className="text-sm text-muted-foreground">{model.nextStep.label}</span>
          </div>
          <div>
            <div className="flex justify-between text-sm">
              <span className="text-muted-foreground">
                {model.kpis.completed} inspected · {model.kpis.carriedForward} carried forward · {model.kpis.open} open
              </span>
              <span className="font-semibold tabular-nums">{pct}%</span>
            </div>
            <div className="mt-1.5 h-2 overflow-hidden rounded-full bg-muted" aria-hidden>
              <div className="h-full rounded-full bg-primary" style={{ width: `${pct}%` }} />
            </div>
          </div>
          <ul className="grid gap-2 text-sm sm:grid-cols-2">
            {model.rag.lines.map((l) => (
              <li key={l.key} className="flex items-start gap-2">
                <RagPill status={l.status} className="shrink-0" />
                <span>
                  <span className="font-medium text-foreground">{l.label}:</span>{' '}
                  <span className="text-muted-foreground">{l.detail}</span>
                </span>
              </li>
            ))}
          </ul>
          {visit.returnReason && visit.status === 'returned' ? (
            <p className="rounded-lg border border-amber-300 bg-amber-50 p-3 text-sm text-amber-900">
              <span className="font-semibold">Returned {fmtDateTime(visit.returnedAt)}:</span> {visit.returnReason}
            </p>
          ) : null}
        </Card>
        <Card className="space-y-2">
          <h2 className="font-display text-base font-semibold text-foreground">Progress by area</h2>
          <ul className="space-y-1.5 text-sm">
            {clusters.map(([k, v]) => (
              <li key={k} className="flex items-center justify-between gap-2">
                <span className="truncate text-foreground">{k}</span>
                <span className="tabular-nums text-muted-foreground">
                  {v.done}/{v.total}
                  {v.fails ? <span className="ml-1 font-semibold text-red-700">· {v.fails} fail</span> : null}
                </span>
              </li>
            ))}
          </ul>
        </Card>
      </div>

      <Card className="p-0 sm:p-0">
        <div className="flex items-center justify-between p-4 sm:px-6">
          <h2 className="font-display text-base font-semibold text-foreground">Chargers</h2>
          <span className="text-xs text-muted-foreground">Planned {fmtDate(visit.plannedStart)} – {fmtDate(visit.plannedEnd)}</span>
        </div>
        <div className="table-scroll overflow-x-auto">
          <table className="table-modern w-full text-sm">
            <thead>
              <tr>
                <th>Charger</th>
                <th>Area</th>
                <th>Serial</th>
                <th>Status</th>
                <th className="whitespace-nowrap text-center">P / F / NA</th>
                <th>Technician</th>
                <th />
              </tr>
            </thead>
            <tbody>
              {model.register.map((r) => (
                <tr key={r.occurrenceId}>
                  <td className="whitespace-nowrap font-medium text-foreground">{r.label}</td>
                  <td className="text-muted-foreground">{[r.asset?.cluster, r.asset?.level, r.asset?.zone].filter(Boolean).join(' · ') || '—'}</td>
                  <td className="tabular-nums">{r.asset?.serialNumber ?? '—'}</td>
                  <td>
                    {r.status === 'completed' ? (
                      <span className={cn('whitespace-nowrap', r.outcome === 'fail' ? 'font-semibold text-red-700' : 'text-green-700')}>
                        {r.outcome === 'fail' ? 'Fail' : 'Pass'} · {fmtDate(r.completedAt)}
                      </span>
                    ) : r.status === 'cancelled' ? (
                      <span className="text-muted-foreground">Carried forward</span>
                    ) : (
                      <span className="text-amber-700">{r.status === 'overdue' ? 'Overdue' : 'Pending'}</span>
                    )}
                    {r.readingsMissing ? <span className="block text-xs text-amber-700">Readings missing</span> : null}
                  </td>
                  <td className="whitespace-nowrap text-center tabular-nums">
                    {r.passed} / {r.failed} / {r.na}
                  </td>
                  <td className="whitespace-nowrap text-muted-foreground">{r.technician ?? '—'}</td>
                  <td className="text-right">
                    {editable && (r.status === 'pending' || r.status === 'overdue') ? (
                      <Button type="button" variant="ghost" size="sm" onClick={() => setCarry({ id: r.occurrenceId, label: r.label })}>
                        Carry forward
                      </Button>
                    ) : null}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </Card>

      {model.exceptions.some((e) => e.kind === 'fail' || e.kind === 'out_of_limit') ? (
        <Card className="space-y-3">
          <h2 className="font-display text-base font-semibold text-foreground">Defects</h2>
          <ul className="divide-y divide-border">
            {model.exceptions
              .filter((e) => e.kind === 'fail' || e.kind === 'out_of_limit')
              .map((e, i) => (
                <li key={`${e.occurrenceId}-${e.itemCode}-${i}`} className="flex flex-wrap items-start justify-between gap-2 py-2 text-sm">
                  <span>
                    <span className="font-semibold text-foreground">{e.charger}</span>{' '}
                    <span className="text-muted-foreground">{e.itemCode}</span> {e.prompt}
                    {e.safetyCritical ? <span className="ml-1 text-xs font-semibold uppercase text-red-700">Safety</span> : null}
                    <span className="block text-muted-foreground">{e.detail}</span>
                  </span>
                  {e.workOrderId ? (
                    <Link href={`/work-orders/${e.workOrderId}`} className="text-sm font-medium text-primary hover:underline">
                      View work order
                    </Link>
                  ) : e.kind === 'fail' ? (
                    <Button
                      type="button"
                      variant="outline"
                      size="sm"
                      className="gap-1.5"
                      onClick={() => {
                        setWoFor(e);
                        setWoText(`${e.charger}: ${e.prompt} — ${e.detail}`);
                      }}
                    >
                      <Wrench className="h-3.5 w-3.5" aria-hidden />
                      Create work order
                    </Button>
                  ) : null}
                </li>
              ))}
          </ul>
        </Card>
      ) : null}

      <Card className="space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h2 className="font-display text-base font-semibold text-foreground">Report summary</h2>
          {editable ? (
            <Button type="button" variant="outline" size="sm" onClick={() => save.mutate()} disabled={save.isPending}>
              {save.isPending ? 'Saving…' : save.isSuccess ? 'Saved' : 'Save draft'}
            </Button>
          ) : null}
        </div>
        <p className="text-sm text-muted-foreground">Leave a field empty to print “NIL”.</p>
        <div className="grid gap-3 md:grid-cols-2">
          {PPM_SUMMARY_FIELDS.map((f) => (
            <label key={f.key} className="space-y-1">
              <span className="text-sm font-medium text-foreground">{f.label}</span>
              <textarea
                className={inputClass}
                rows={2}
                disabled={!editable}
                value={summary[f.key] ?? ''}
                onChange={(e) => setSummary((s) => ({ ...s, [f.key]: e.target.value }))}
              />
            </label>
          ))}
          <label className="space-y-1 md:col-span-2">
            <span className="text-sm font-medium text-foreground">
              Data notes <span className="font-normal text-muted-foreground">(one per line — gaps or corrections the reviewers should know)</span>
            </span>
            <textarea className={inputClass} rows={3} disabled={!editable} value={gapsText} onChange={(e) => setGapsText(e.target.value)} />
          </label>
        </div>
        {save.error ? (
          <p className="text-sm text-destructive">{save.error instanceof Error ? save.error.message : 'Save failed'}</p>
        ) : null}
      </Card>

      {editable ? (
        <Card className="space-y-3">
          <h2 className="font-display text-base font-semibold text-foreground">Submit for review</h2>
          {allDone ? (
            <PpmSignForm
              defaultName={user?.name ?? ''}
              approveLabel="Sign and submit"
              allowReturn={false}
              busy={submit.isPending}
              error={submit.error instanceof Error ? submit.error.message : null}
              statement={`Signing as the service provider sends this report to ${
                contractNeedsFmReview(contract) ? contract.clientCompanyName : contract.endClientCompanyName
              } for review. Their portal users are notified.`}
              onSubmit={(_d, payload) => submit.mutate(payload)}
            />
          ) : (
            <p className="text-sm text-muted-foreground">
              {model.kpis.open} charger{model.kpis.open === 1 ? ' is' : 's are'} still open. Every charger must be inspected or carried
              forward before the visit can be submitted.
            </p>
          )}
        </Card>
      ) : null}

      <Modal open={!!carry} onClose={() => setCarry(null)} title={`Carry forward ${carry?.label ?? ''}`}>
        <div className="space-y-3">
          <p className="text-sm text-muted-foreground">
            The charger is marked as not inspected on this visit and listed under exceptions in the report.
          </p>
          <textarea
            className={inputClass}
            rows={3}
            placeholder="Reason, e.g. bay occupied, charger isolated by client"
            value={carryReason}
            onChange={(e) => setCarryReason(e.target.value)}
          />
          {carryForward.error ? (
            <p className="text-sm text-destructive">{carryForward.error instanceof Error ? carryForward.error.message : 'Failed'}</p>
          ) : null}
        </div>
        <ModalActions>
          <Button type="button" variant="ghost" onClick={() => setCarry(null)}>
            Cancel
          </Button>
          <Button type="button" onClick={() => carryForward.mutate()} disabled={!carryReason.trim() || carryForward.isPending}>
            Carry forward
          </Button>
        </ModalActions>
      </Modal>

      <Modal open={!!woFor} onClose={() => setWoFor(null)} title="Create corrective work order">
        <div className="space-y-3">
          <p className="text-sm text-muted-foreground">
            A high-priority work order is opened for {woFor?.charger} and linked to the failed check.
          </p>
          <textarea className={inputClass} rows={4} value={woText} onChange={(e) => setWoText(e.target.value)} />
          {workOrder.error ? (
            <p className="text-sm text-destructive">{workOrder.error instanceof Error ? workOrder.error.message : 'Failed'}</p>
          ) : null}
        </div>
        <ModalActions>
          <Button type="button" variant="ghost" onClick={() => setWoFor(null)}>
            Cancel
          </Button>
          <Button type="button" onClick={() => workOrder.mutate()} disabled={!woText.trim() || workOrder.isPending || !user}>
            {workOrder.isPending ? 'Creating…' : 'Create work order'}
          </Button>
        </ModalActions>
      </Modal>
    </div>
  );
}

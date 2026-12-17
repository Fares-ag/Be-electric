'use client';

import { useMemo } from 'react';
import { useParams } from 'next/navigation';
import { useQuery } from '@tanstack/react-query';
import {
  PPM_SIGNOFF_ROLE_LABELS,
  PPM_STATUS_LABELS,
  PPM_SUMMARY_FIELDS,
  buildPpmReport,
  fetchPpmVisitBundle,
  signPpmEvidenceUrls,
  type Rag,
} from '@beelectric/supabase';
import { Figure, FigureGrid, ReportSection, ReportShell, ReportTable } from '@/components/reports/ReportShell';
import { ErrorState, LoadingSpinner } from '@/components/ui/PageStates';
import { formatDate, formatNumber, formatPercent, formatWhen } from '@/lib/format';
import { supabase } from '@/lib/supabase';

const RAG_TEXT: Record<Rag, { label: string; className: string }> = {
  green: { label: '● Green', className: 'text-green-800' },
  amber: { label: '▲ Amber', className: 'text-amber-800' },
  red: { label: '■ Red', className: 'text-red-700' },
};

function RagText({ status }: { status: Rag }) {
  const r = RAG_TEXT[status];
  return <span className={`font-semibold ${r.className}`}>{r.label}</span>;
}

export default function PpmVisitReportPage() {
  const params = useParams();
  const id = String(params.id ?? '');
  const bundleQuery = useQuery({
    queryKey: ['super-admin-ppm-visit', id],
    queryFn: () => fetchPpmVisitBundle(supabase, id),
    enabled: !!id,
  });
  const model = useMemo(() => (bundleQuery.data ? buildPpmReport(bundleQuery.data) : null), [bundleQuery.data]);
  const docPaths = useMemo(
    () =>
      [
        ...(bundleQuery.data?.evidence ?? []).map((e) => e.storagePath),
        ...(bundleQuery.data?.instruments ?? []).map((i) => i.certificatePath ?? ''),
      ].filter(Boolean),
    [bundleQuery.data]
  );
  const urlsQuery = useQuery({
    queryKey: ['super-admin-ppm-urls', id, docPaths.join('|')],
    queryFn: () => signPpmEvidenceUrls(supabase, docPaths),
    enabled: docPaths.length > 0,
    staleTime: 30 * 60_000,
  });

  if (bundleQuery.isLoading) return <LoadingSpinner label="Loading PPM visit" />;
  if (bundleQuery.error || !model) return <ErrorState message={(bundleQuery.error as Error)?.message ?? 'Visit not found'} />;

  const { visit, contract, signoffs } = model.bundle;
  const urls = urlsQuery.data;
  const cols = model.readingColumns;

  return (
    <ReportShell
      title="PPM visit report"
      scopeLabel={`${contract.reference} · ${visit.title} · ${contract.endClientCompanyName ?? ''}`}
      generatedAt={new Date()}
      filters={null}
      csv={[
        {
          label: 'Register CSV',
          filename: `ppm-${contract.reference}-visit-${visit.visitNumber}-register`,
          headers: ['Charger', 'Cluster', 'Level', 'Zone', 'Serial', 'Tag', 'Inspected', 'Outcome', 'Pass', 'Fail', 'N/A', ...cols.map((c) => `${c.label} (V)`)],
          rows: model.register.map((r) => [
            r.label,
            r.asset?.cluster ?? '',
            r.asset?.level ?? '',
            r.asset?.zone ?? '',
            r.asset?.serialNumber ?? '',
            r.asset?.clientAssetTag ?? '',
            r.completedAt ?? '',
            r.status === 'cancelled' ? 'carried forward' : r.outcome ?? 'open',
            r.passed,
            r.failed,
            r.na,
            ...cols.map((c) => r.readings[c.itemCode]?.value ?? ''),
          ]),
        },
        {
          label: 'All results CSV',
          filename: `ppm-${contract.reference}-visit-${visit.visitNumber}-results`,
          headers: ['Charger', 'Item', 'Check', 'Result', 'Value', 'Comment'],
          rows: model.bundle.occurrences.flatMap((o) => {
            const label = model.register.find((r) => r.occurrenceId === o.id)?.label ?? o.assetId;
            return o.results.map((res) => {
              const item = model.itemById.get(res.itemId);
              return [label, item?.itemCode ?? '', item?.prompt ?? '', res.result ?? '', res.numericValue ?? '', res.comment ?? ''];
            });
          }),
        },
      ]}
    >
      <ReportSection title="Summary" avoidBreak>
        <p className="mb-4 text-sm text-foreground">
          {contract.title}. {PPM_STATUS_LABELS[visit.status]} — {model.nextStep.label}. Overall <RagText status={model.rag.overall} />.
        </p>
        <FigureGrid>
          <Figure label="Inspected" value={`${model.kpis.completed}/${model.kpis.scheduled}`} hint={formatPercent(model.kpis.completionRate)} />
          <Figure label="Checks" value={formatNumber(model.kpis.checks)} hint={`${model.kpis.checksFailed} failed · ${model.kpis.checksNa} N/A`} />
          <Figure label="Readings" value={formatNumber(model.kpis.readings)} hint={`${model.kpis.readingsOutOfLimit} out of limit`} />
          <Figure label="Next visit due" value={formatDate(model.nextVisitDue)} hint={`${formatDate(model.actualStart)} – ${formatDate(model.actualEnd)}`} />
        </FigureGrid>
        <div className="mt-4">
          <ReportTable
            columns={['Area', 'RAG', { label: 'Detail', wrap: true }]}
            empty="—"
            rows={model.rag.lines.map((l) => [l.label, <RagText key="r" status={l.status} />, l.detail])}
          />
        </div>
      </ReportSection>

      <ReportSection title="Asset register" description="Every charger on the visit with its result.">
        <ReportTable
          columns={['Charger', 'Area', 'Serial', 'Inspected', 'Result', { label: 'P/F/NA', align: 'right' }]}
          empty="No chargers on this visit."
          rows={model.register.map((r) => [
            r.label,
            [r.asset?.cluster, r.asset?.level, r.asset?.zone].filter(Boolean).join(' · ') || '—',
            r.asset?.serialNumber ?? '—',
            r.status === 'cancelled' ? 'Carried forward' : formatDate(r.completedAt),
            r.outcome === 'fail' ? <span key="o" className="font-semibold text-red-700">Fail</span> : r.outcome === 'pass' ? 'Pass' : '—',
            `${r.passed}/${r.failed}/${r.na}`,
          ])}
        />
      </ReportSection>

      {cols.length ? (
        <ReportSection title="Electrical readings" description="Supply voltages recorded at each charger, in volts. Out-of-limit values are in red.">
          <ReportTable
            columns={['Charger', ...cols.map((c) => ({ label: c.label, align: 'right' as const })), 'Readings']}
            empty="No readings recorded."
            rows={model.register.map((r) => {
              const values = cols.map((c) => r.readings[c.itemCode]);
              const outOfLimit = values.some((v) => v?.outOfLimit);
              return [
                r.label,
                ...values.map((v, i) =>
                  v ? (
                    <span key={cols[i].itemCode} className={v.outOfLimit ? 'font-semibold text-red-700' : ''}>
                      {v.value.toFixed(1)}
                    </span>
                  ) : (
                    '—'
                  )
                ),
                r.status === 'cancelled' ? (
                  'Not inspected'
                ) : r.readingsMissing ? (
                  <span key="m" className="font-medium text-amber-800">Not recorded</span>
                ) : outOfLimit ? (
                  <span key="x" className="font-semibold text-red-700">Out of limit</span>
                ) : (
                  'Within limits'
                ),
              ];
            })}
          />
        </ReportSection>
      ) : null}

      <ReportSection title="Defects and exceptions">
        <ReportTable
          columns={['Charger', 'Type', { label: 'Item', wrap: true }, { label: 'Detail', wrap: true }]}
          empty="No defects, out-of-limit readings or carried-forward chargers."
          rows={model.exceptions.map((e) => [
            e.charger,
            e.kind === 'fail' ? (e.safetyCritical ? 'Safety-critical fail' : 'Failed check') : e.kind === 'out_of_limit' ? 'Out of limit' : e.kind === 'carried_forward' ? 'Carried forward' : 'Readings missing',
            `${e.itemCode ?? ''} ${e.prompt}`.trim(),
            e.detail,
          ])}
        />
        {model.naGroups.length ? (
          <div className="mt-4">
            <ReportTable
              columns={[{ label: 'Not applicable', wrap: true }, 'Checklist', { label: 'Chargers', align: 'right' }]}
              empty="—"
              rows={model.naGroups.map((g) => [`${g.itemCode} ${g.prompt}`, g.templateName.replace(/\s*—\s*preventive maintenance$/i, ''), formatNumber(g.count)])}
            />
          </div>
        ) : null}
      </ReportSection>

      <ReportSection title="Visit summary" avoidBreak>
        <ReportTable
          columns={['Section', { label: 'Entry', wrap: true }]}
          empty="—"
          rows={PPM_SUMMARY_FIELDS.map((f) => [f.label, visit.summary?.[f.key]?.trim() || 'NIL'])}
        />
      </ReportSection>

      <ReportSection title="Test instruments" avoidBreak>
        <ReportTable
          columns={['Instrument', 'Serial', 'Certificate', 'Calibrated', 'Due', 'Valid']}
          empty="No instruments recorded."
          rows={model.instruments.map((i) => [
            i.name,
            i.serialNumber,
            i.certificatePath && urls?.get(i.certificatePath) ? (
              <a key="c" href={urls.get(i.certificatePath)} target="_blank" rel="noreferrer" className="text-primary underline">
                {i.certificateNumber ?? 'Certificate'}
              </a>
            ) : (
              i.certificateNumber ?? '—'
            ),
            formatDate(i.calibratedOn),
            formatDate(i.calibrationDue),
            i.validOnVisit ? 'Yes' : <span key="v" className="font-semibold text-red-700">Expired</span>,
          ])}
        />
      </ReportSection>

      <ReportSection title="Sign-off" avoidBreak>
        <ReportTable
          columns={['Stage', 'Name', 'Company', 'Decision', 'When', { label: 'Comment', wrap: true }]}
          empty="Not submitted for review yet."
          rows={signoffs.map((s) => [
            PPM_SIGNOFF_ROLE_LABELS[s.role],
            `${s.signerName}${s.signerTitle ? `, ${s.signerTitle}` : ''}`,
            s.companyName ?? 'Be Electric',
            s.decision === 'approved' ? 'Approved' : 'Returned',
            formatWhen(s.signedAt),
            s.comment ?? '',
          ])}
        />
      </ReportSection>

      {model.dataGaps.length || model.bundle.evidence.some((e) => e.kind === 'document') ? (
        <ReportSection title="Data notes and attachments">
          <ul className="list-disc space-y-1 pl-5 text-sm text-foreground">
            {model.dataGaps.map((g) => (
              <li key={g}>{g}</li>
            ))}
          </ul>
          <ul className="mt-3 space-y-1 text-sm">
            {model.bundle.evidence
              .filter((e) => e.kind === 'document' || (e.mimeType ?? '').includes('pdf'))
              .map((e) => (
                <li key={e.id}>
                  {urls?.get(e.storagePath) ? (
                    <a href={urls.get(e.storagePath)} target="_blank" rel="noreferrer" className="text-primary underline">
                      {e.caption ?? e.fileName}
                    </a>
                  ) : (
                    e.caption ?? e.fileName
                  )}
                </li>
              ))}
          </ul>
        </ReportSection>
      ) : null}
    </ReportShell>
  );
}

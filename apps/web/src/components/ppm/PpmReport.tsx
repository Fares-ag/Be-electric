'use client';

import Image from 'next/image';
import { AlertTriangle, CheckCircle2, FileText, XCircle } from 'lucide-react';
import {
  PPM_SIGNOFF_ROLE_LABELS,
  PPM_STATUS_LABELS,
  PPM_SUMMARY_FIELDS,
  chargerLabel,
  contractNeedsFmReview,
  type PpmEvidence,
  type PpmReportModel,
  type PpmSignoff,
  type Rag,
} from '@beelectric/supabase';
import { cn } from '@/lib/utils';
import beElectricLogo from '@/app/(app)/assets/beElectricLogo.png';

export function fmtDate(value: string | null | undefined): string {
  if (!value) return '—';
  const d = new Date(value.length === 10 ? `${value}T00:00:00` : value);
  if (Number.isNaN(d.getTime())) return value;
  return d.toLocaleDateString('en-GB', { day: '2-digit', month: 'short', year: 'numeric' });
}

export function fmtDateTime(value: string | null | undefined): string {
  if (!value) return '—';
  const d = new Date(value);
  if (Number.isNaN(d.getTime())) return value;
  return d.toLocaleString('en-GB', {
    day: '2-digit',
    month: 'short',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  });
}

const RAG_STYLE: Record<Rag, { label: string; className: string; Icon: typeof CheckCircle2 }> = {
  green: { label: 'Green', className: 'bg-green-50 text-green-800 ring-green-600/30', Icon: CheckCircle2 },
  amber: { label: 'Amber', className: 'bg-amber-50 text-amber-900 ring-amber-600/30', Icon: AlertTriangle },
  red: { label: 'Red', className: 'bg-red-50 text-red-800 ring-red-600/30', Icon: XCircle },
};

export function RagPill({ status, className }: { status: Rag; className?: string }) {
  const { label, className: c, Icon } = RAG_STYLE[status];
  return (
    <span className={cn('inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-xs font-semibold ring-1 ring-inset', c, className)}>
      <Icon className="h-3.5 w-3.5" aria-hidden />
      {label}
    </span>
  );
}

function Section({
  title,
  children,
  breakBefore,
  avoidBreak,
  id,
}: {
  title: string;
  children: React.ReactNode;
  breakBefore?: boolean;
  /** Keep the heading and its content on one printed page. */
  avoidBreak?: boolean;
  id?: string;
}) {
  return (
    <section
      id={id}
      className={cn('space-y-3 py-6', breakBefore && 'print:break-before-page', avoidBreak && 'print:break-inside-avoid')}
    >
      <h2 className="border-b-2 border-primary pb-1.5 font-display text-lg font-semibold text-foreground print:break-after-avoid">{title}</h2>
      {children}
    </section>
  );
}

function Kpi({ label, value, hint }: { label: string; value: string | number; hint?: string }) {
  return (
    <div className="rounded-lg border border-border p-3 print:break-inside-avoid">
      <p className="text-xs font-medium uppercase tracking-wide text-muted-foreground">{label}</p>
      <p className="mt-1 font-display text-2xl font-semibold tabular-nums text-foreground">{value}</p>
      {hint ? <p className="text-xs text-muted-foreground">{hint}</p> : null}
    </div>
  );
}

const th = 'border border-border bg-muted px-2 py-1.5 text-left text-[11px] font-semibold uppercase tracking-wide text-muted-foreground';
const td = 'border border-border px-2 py-1 align-top text-xs';

function ResultMark({ value }: { value: 'pass' | 'fail' | 'na' | undefined }) {
  if (value === 'pass') return <span className="font-semibold text-green-700">Pass</span>;
  if (value === 'fail') return <span className="font-semibold text-red-700">Fail</span>;
  if (value === 'na') return <span className="text-muted-foreground">N/A</span>;
  return <span className="text-muted-foreground">—</span>;
}

function SignoffBlock({ signoff, role, pendingLabel }: { signoff?: PpmSignoff; role: string; pendingLabel: string }) {
  return (
    <div className="flex min-h-[11rem] flex-col rounded-lg border border-border p-3 print:break-inside-avoid">
      <p className="text-xs font-semibold uppercase tracking-wide text-muted-foreground">{role}</p>
      {signoff ? (
        <>
          <p className="mt-1 text-sm font-semibold text-foreground">
            {signoff.signerName}
            {signoff.signerTitle ? <span className="font-normal text-muted-foreground"> · {signoff.signerTitle}</span> : null}
          </p>
          {signoff.companyName ? <p className="text-xs text-muted-foreground">{signoff.companyName}</p> : null}
          <div className="mt-2 flex h-16 items-center">
            {signoff.signature ? (
              // eslint-disable-next-line @next/next/no-img-element
              <img src={signoff.signature} alt={`Signature of ${signoff.signerName}`} className="h-16 w-auto object-contain" />
            ) : null}
          </div>
          <p className="mt-auto text-xs text-muted-foreground">
            {signoff.decision === 'approved' ? 'Approved' : 'Returned'} · {fmtDateTime(signoff.signedAt)}
          </p>
          {signoff.comment ? <p className="mt-1 text-xs italic text-foreground">“{signoff.comment}”</p> : null}
        </>
      ) : (
        <p className="mt-auto text-sm text-muted-foreground">{pendingLabel}</p>
      )}
    </div>
  );
}

export interface PpmReportProps {
  model: PpmReportModel;
  /** Signed URLs keyed by storage path. */
  urls?: Map<string, string>;
  showChecklists?: boolean;
  showPhotos?: boolean;
  providerName?: string;
}

export function PpmReport({
  model,
  urls,
  showChecklists = true,
  showPhotos = true,
  providerName = 'Be Electric',
}: PpmReportProps) {
  const { bundle, kpis, rag } = model;
  const { visit, contract, site } = bundle;
  const fm = contractNeedsFmReview(contract);
  const instrumentsById = new Map(bundle.instruments.map((i) => [i.id, i]));
  const evidenceByOcc = new Map<string, PpmEvidence[]>();
  const documents: PpmEvidence[] = [];
  for (const e of bundle.evidence) {
    if (e.kind === 'document' || !e.occurrenceId) documents.push(e);
    else evidenceByOcc.set(e.occurrenceId, [...(evidenceByOcc.get(e.occurrenceId) ?? []), e]);
  }
  const latestSignoff = (role: PpmSignoff['role']) =>
    [...bundle.signoffs].reverse().find((s) => s.role === role && s.decision === 'approved');
  const returns = bundle.signoffs.filter((s) => s.decision === 'returned');
  const occById = new Map(bundle.occurrences.map((o) => [o.id, o]));
  const introduced = new Set<string>();
  const summary = visit.summary ?? {};
  const percent = Math.round(kpis.completionRate * 1000) / 10;

  return (
    <article className="ppm-report mx-auto max-w-[210mm] bg-white text-foreground print:max-w-none">
      {/* Cover */}
      <header className="space-y-6 border-b border-border pb-6">
        <div className="flex items-start justify-between gap-4">
          <Image src={beElectricLogo} alt="Be Electric" className="h-10 w-auto object-contain" />
          <div className="text-right text-xs text-muted-foreground">
            <p>Report generated {fmtDateTime(new Date().toISOString())}</p>
            <p>Status: {PPM_STATUS_LABELS[visit.status]}</p>
          </div>
        </div>
        <div>
          <p className="text-sm font-semibold uppercase tracking-wider text-primary">Planned preventive maintenance report</p>
          <h1 className="mt-1 font-display text-2xl font-semibold text-foreground sm:text-3xl">{contract.title}</h1>
          <p className="mt-1 text-base text-muted-foreground">
            {visit.title} · {fmtDate(model.actualStart ?? visit.plannedStart)} – {fmtDate(model.actualEnd ?? visit.plannedEnd)}
          </p>
        </div>
        <dl className="grid gap-x-6 gap-y-2 text-sm sm:grid-cols-2">
          {[
            ['Contract reference', contract.reference],
            ['Site', site?.name ?? '—'],
            ['Service provider', providerName],
            ...(fm ? [['FM contractor', contract.clientCompanyName ?? '—']] : []),
            ['Client', contract.endClientCompanyName ?? '—'],
            ['Visit frequency', `${contract.visitFrequency === 'semiAnnually' ? 'Semi-annual' : contract.visitFrequency[0].toUpperCase() + contract.visitFrequency.slice(1)} (${contract.visitsPerYear} per year)`],
            ['Planned window', `${fmtDate(visit.plannedStart)} – ${fmtDate(visit.plannedEnd)}`],
            ['Next visit due', fmtDate(model.nextVisitDue)],
          ].map(([k, v]) => (
            <div key={k} className="flex gap-2 border-b border-dashed border-border py-1">
              <dt className="w-40 shrink-0 text-muted-foreground">{k}</dt>
              <dd className="font-medium text-foreground">{v}</dd>
            </div>
          ))}
        </dl>
      </header>

      {/* Executive summary */}
      <Section title="1. Executive summary">
        <div className="flex flex-wrap items-center gap-3">
          <span className="text-sm font-medium text-foreground">Overall status</span>
          <RagPill status={rag.overall} />
          <span className="text-sm text-muted-foreground">{model.nextStep.label}</span>
        </div>
        <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
          <Kpi label="Chargers scheduled" value={kpis.scheduled} />
          <Kpi label="Inspected" value={kpis.completed} hint={`${percent}% complete`} />
          <Kpi label="Carried forward" value={kpis.carriedForward} />
          <Kpi label="With findings" value={kpis.chargersWithFindings} />
          <Kpi label="Checks recorded" value={kpis.checks} hint={`${kpis.checksPassed} pass · ${kpis.checksFailed} fail · ${kpis.checksNa} N/A`} />
          <Kpi label="Failed checks" value={kpis.checksFailed} />
          <Kpi label="Voltage readings" value={kpis.readings} hint={`${kpis.chargersWithReadings} chargers`} />
          <Kpi label="Readings out of limit" value={kpis.readingsOutOfLimit} />
        </div>
        <table className="w-full border-collapse">
          <thead>
            <tr>
              <th className={th}>Area</th>
              <th className={cn(th, 'w-24')}>RAG</th>
              <th className={th}>Detail</th>
            </tr>
          </thead>
          <tbody>
            {rag.lines.map((l) => (
              <tr key={l.key}>
                <td className={cn(td, 'font-medium')}>{l.label}</td>
                <td className={td}>
                  <RagPill status={l.status} />
                </td>
                <td className={td}>{l.detail}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </Section>

      {/* Narrative sections */}
      <Section title="2. Visit summary" avoidBreak>
        <table className="w-full border-collapse">
          <tbody>
            {PPM_SUMMARY_FIELDS.map((f) => (
              <tr key={f.key}>
                <td className={cn(td, 'w-48 bg-muted/50 font-medium')}>{f.label}</td>
                <td className={cn(td, 'whitespace-pre-wrap')}>{summary[f.key]?.trim() || 'NIL'}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </Section>

      {/* Asset register */}
      <Section title="3. Asset register and results">
        <div className="overflow-x-auto print:overflow-visible">
          <table className="w-full min-w-[40rem] border-collapse print:min-w-0">
            <thead>
              <tr>
                <th className={th}>Charger</th>
                <th className={th}>Location</th>
                <th className={th}>Serial no. / client tag</th>
                <th className={th}>Inspected</th>
                <th className={th}>Result</th>
                <th className={cn(th, 'text-center')}>Pass / fail / N/A</th>
              </tr>
            </thead>
            <tbody>
              {model.register.map((r) => (
                <tr key={r.occurrenceId} className="print:break-inside-avoid">
                  <td className={cn(td, 'font-semibold whitespace-nowrap')}>{r.label}</td>
                  <td className={td}>
                    <span className="block whitespace-nowrap">
                      {[r.asset?.cluster, r.asset?.level].filter(Boolean).join(' · ') || '—'}
                    </span>
                    {r.asset?.zone ? <span className="block text-muted-foreground">{r.asset.zone}</span> : null}
                  </td>
                  <td className={td}>
                    <span className="block tabular-nums">{r.asset?.serialNumber ?? '—'}</span>
                    {r.asset?.clientAssetTag ? (
                      <span className="block whitespace-nowrap text-muted-foreground">{r.asset.clientAssetTag}</span>
                    ) : null}
                  </td>
                  <td className={cn(td, 'whitespace-nowrap')}>
                    {r.status === 'cancelled' ? 'Carried forward' : fmtDate(r.completedAt)}
                  </td>
                  <td className={td}>
                    {r.outcome === 'pass' ? (
                      <span className="font-semibold text-green-700">Pass</span>
                    ) : r.outcome === 'fail' ? (
                      <span className="font-semibold text-red-700">Fail</span>
                    ) : (
                      <span className="text-muted-foreground">{r.status === 'cancelled' ? '—' : 'Open'}</span>
                    )}
                  </td>
                  <td className={cn(td, 'text-center tabular-nums whitespace-nowrap')}>
                    {r.passed} / {r.failed} / {r.na}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        {model.readingColumns.length ? (
          <div className="space-y-2 pt-3">
            <h3 className="text-sm font-semibold text-foreground print:break-after-avoid">Electrical readings</h3>
            <div className="overflow-x-auto print:overflow-visible">
              <table className="w-full min-w-[40rem] border-collapse print:min-w-0">
                <thead>
                  <tr>
                    <th className={th}>Charger</th>
                    {model.readingColumns.map((c) => (
                      <th key={c.itemCode} className={cn(th, 'text-right normal-case')} title={c.label}>
                        {c.label.replace(/\s*\(.*\)$/, '')}
                      </th>
                    ))}
                    <th className={th}>Readings</th>
                  </tr>
                </thead>
                <tbody>
                  {model.register.map((r) => {
                    const values = model.readingColumns.map((c) => r.readings[c.itemCode]);
                    const outOfLimit = values.some((v) => v?.outOfLimit);
                    return (
                      <tr key={r.occurrenceId} className="print:break-inside-avoid">
                        <td className={cn(td, 'font-semibold whitespace-nowrap')}>{r.label}</td>
                        {values.map((v, i) => (
                          <td
                            key={model.readingColumns[i].itemCode}
                            className={cn(td, 'text-right tabular-nums', v?.outOfLimit && 'bg-red-50 font-semibold text-red-700')}
                          >
                            {v ? v.value.toFixed(1) : '—'}
                          </td>
                        ))}
                        <td className={cn(td, 'whitespace-nowrap')}>
                          {r.status === 'cancelled' ? (
                            <span className="text-muted-foreground">Not inspected</span>
                          ) : r.readingsMissing ? (
                            <span className="font-medium text-amber-800">Not recorded</span>
                          ) : outOfLimit ? (
                            <span className="font-semibold text-red-700">Out of limit</span>
                          ) : (
                            <span className="text-green-700">Within limits</span>
                          )}
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
            <p className="text-xs text-muted-foreground">
              Voltages in volts. Limits:{' '}
              {model.readingColumns
                .map((c) => {
                  const item = [...model.itemById.values()].find((i) => i.itemCode === c.itemCode);
                  return item?.minValue != null || item?.maxValue != null
                    ? `${c.label} ${item?.minValue ?? '—'}–${item?.maxValue ?? '—'}`
                    : null;
                })
                .filter(Boolean)
                .join('; ')}
              .
            </p>
          </div>
        ) : null}
      </Section>

      {/* Exceptions */}
      <Section title="4. Defects and exceptions">
        {model.exceptions.length === 0 ? (
          <p className="text-sm text-muted-foreground">No defects, out-of-limit readings or carried-forward chargers.</p>
        ) : (
          <table className="w-full border-collapse">
            <thead>
              <tr>
                <th className={th}>Charger</th>
                <th className={th}>Type</th>
                <th className={th}>Item</th>
                <th className={th}>Detail</th>
                <th className={th}>Follow-up</th>
              </tr>
            </thead>
            <tbody>
              {model.exceptions.map((e, i) => (
                <tr key={`${e.occurrenceId}-${e.itemCode}-${i}`} className="print:break-inside-avoid">
                  <td className={cn(td, 'font-semibold whitespace-nowrap')}>{e.charger}</td>
                  <td className={cn(td, 'whitespace-nowrap')}>
                    {e.kind === 'fail'
                      ? e.safetyCritical
                        ? 'Safety-critical fail'
                        : 'Failed check'
                      : e.kind === 'out_of_limit'
                        ? 'Reading out of limit'
                        : e.kind === 'carried_forward'
                          ? 'Carried forward'
                          : 'Readings missing'}
                  </td>
                  <td className={td}>
                    {e.itemCode ? <span className="font-medium">{e.itemCode} </span> : null}
                    {e.prompt}
                  </td>
                  <td className={td}>{e.detail}</td>
                  <td className={td}>{e.workOrderId ? `Work order ${e.workOrderId.slice(0, 8)}` : '—'}</td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
        {model.naGroups.length ? (
          <div className="space-y-2">
            <h3 className="text-sm font-semibold text-foreground">Items marked not applicable</h3>
            <table className="w-full border-collapse">
              <thead>
                <tr>
                  <th className={th}>Checklist</th>
                  <th className={th}>Item</th>
                  <th className={cn(th, 'text-right')}>Chargers</th>
                  <th className={th}>Reason given</th>
                </tr>
              </thead>
              <tbody>
                {model.naGroups.map((g) => (
                  <tr key={`${g.templateName}-${g.itemCode}`}>
                    <td className={td}>{g.templateName.replace(/\s*—\s*preventive maintenance$/i, '')}</td>
                    <td className={td}>
                      <span className="font-medium">{g.itemCode}</span> {g.prompt}
                    </td>
                    <td className={cn(td, 'text-right tabular-nums')}>{g.count}</td>
                    <td className={td}>{g.reasons.join('; ') || '—'}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        ) : null}
      </Section>

      {/* Parts + instruments */}
      <Section title="5. Parts and test instruments">
        {model.partsUsed.length ? (
          <table className="w-full border-collapse">
            <thead>
              <tr>
                <th className={th}>Part</th>
                <th className={cn(th, 'text-right')}>Quantity</th>
                <th className={cn(th, 'text-right')}>Chargers</th>
              </tr>
            </thead>
            <tbody>
              {model.partsUsed.map((p) => (
                <tr key={p.name}>
                  <td className={td}>{p.name}</td>
                  <td className={cn(td, 'text-right tabular-nums')}>
                    {p.quantity} {p.unit ?? ''}
                  </td>
                  <td className={cn(td, 'text-right tabular-nums')}>{p.chargers}</td>
                </tr>
              ))}
            </tbody>
          </table>
        ) : (
          <p className="text-sm text-muted-foreground">No parts were replaced during this visit.</p>
        )}
        <table className="w-full border-collapse">
          <thead>
            <tr>
              <th className={th}>Instrument</th>
              <th className={th}>Serial no.</th>
              <th className={th}>Range</th>
              <th className={th}>Certificate</th>
              <th className={th}>Calibrated</th>
              <th className={th}>Due</th>
              <th className={th}>Valid</th>
            </tr>
          </thead>
          <tbody>
            {model.instruments.length === 0 ? (
              <tr>
                <td className={td} colSpan={7}>
                  No instruments recorded.
                </td>
              </tr>
            ) : (
              model.instruments.map((i) => (
                <tr key={i.id}>
                  <td className={td}>
                    <span className="font-medium">{i.name}</span>
                    {i.manufacturer || i.model ? (
                      <span className="text-muted-foreground"> · {[i.manufacturer, i.model].filter(Boolean).join(' ')}</span>
                    ) : null}
                  </td>
                  <td className={cn(td, 'tabular-nums')}>{i.serialNumber}</td>
                  <td className={td}>{i.rangeText ?? '—'}</td>
                  <td className={td}>
                    {i.certificatePath && urls?.get(i.certificatePath) ? (
                      <a href={urls.get(i.certificatePath)} target="_blank" rel="noreferrer" className="text-primary underline underline-offset-2">
                        {i.certificateNumber ?? 'Certificate'}
                      </a>
                    ) : (
                      i.certificateNumber ?? '—'
                    )}
                    {i.calibrationLab ? <span className="block text-muted-foreground">{i.calibrationLab}</span> : null}
                  </td>
                  <td className={cn(td, 'whitespace-nowrap')}>{fmtDate(i.calibratedOn)}</td>
                  <td className={cn(td, 'whitespace-nowrap')}>{fmtDate(i.calibrationDue)}</td>
                  <td className={td}>
                    {i.validOnVisit ? (
                      <span className="font-semibold text-green-700">Yes</span>
                    ) : (
                      <span className="font-semibold text-red-700">Expired</span>
                    )}
                  </td>
                </tr>
              ))
            )}
          </tbody>
        </table>
      </Section>

      {/* Sign-offs */}
      <Section title="6. Sign-off" avoidBreak>
        <div className={cn('grid gap-3', fm ? 'sm:grid-cols-3' : 'sm:grid-cols-2')}>
          <SignoffBlock
            role={`${PPM_SIGNOFF_ROLE_LABELS.provider} — ${providerName}`}
            signoff={latestSignoff('provider')}
            pendingLabel="Not yet submitted"
          />
          {fm ? (
            <SignoffBlock
              role={`${PPM_SIGNOFF_ROLE_LABELS.fm_contractor} — ${contract.clientCompanyName ?? ''}`}
              signoff={latestSignoff('fm_contractor')}
              pendingLabel="Awaiting review"
            />
          ) : null}
          <SignoffBlock
            role={`${PPM_SIGNOFF_ROLE_LABELS.client} — ${contract.endClientCompanyName ?? ''}`}
            signoff={latestSignoff('client')}
            pendingLabel="Awaiting acceptance"
          />
        </div>
        {returns.length ? (
          <div className="space-y-1 rounded-lg border border-amber-300 bg-amber-50 p-3 text-sm">
            <p className="font-semibold text-amber-900">Return history</p>
            {returns.map((r) => (
              <p key={r.id} className="text-amber-900">
                {fmtDateTime(r.signedAt)} — {r.signerName}
                {r.companyName ? ` (${r.companyName})` : ''}: {r.comment}
              </p>
            ))}
          </div>
        ) : null}
      </Section>

      {model.dataGaps.length ? (
        <Section title="7. Data notes" avoidBreak>
          <ul className="list-disc space-y-1 pl-5 text-sm text-foreground">
            {model.dataGaps.map((g) => (
              <li key={g}>{g}</li>
            ))}
          </ul>
        </Section>
      ) : null}

      {documents.length ? (
        <Section title="Attachments" avoidBreak>
          <ul className="space-y-1 text-sm">
            {documents.map((d) => {
              const href = urls?.get(d.storagePath);
              return (
                <li key={d.id} className="flex items-center gap-2">
                  <FileText className="h-4 w-4 text-muted-foreground" aria-hidden />
                  {href ? (
                    <a href={href} target="_blank" rel="noreferrer" className="text-primary underline underline-offset-2">
                      {d.caption ?? d.fileName ?? d.storagePath}
                    </a>
                  ) : (
                    <span>{d.caption ?? d.fileName ?? d.storagePath}</span>
                  )}
                </li>
              );
            })}
          </ul>
        </Section>
      ) : null}

      {/* Per-charger checklists */}
      {showChecklists ? (
        <>
          {model.register.map((r) => {
            const occ = occById.get(r.occurrenceId);
            if (!occ) return null;
            const template = occ.checklistTemplateId ? model.templateById.get(occ.checklistTemplateId) : undefined;
            // Print each checklist's scope once, at the top of the first charger that uses it.
            const intro = template?.introduction && !introduced.has(template.id) ? template : null;
            if (intro) introduced.add(intro.id);
            const resultByItem = new Map(occ.results.map((x) => [x.itemId, x]));
            const photos = evidenceByOcc.get(occ.id) ?? [];
            return (
              <section key={`chk-${occ.id}`} className="space-y-3 py-6 print:break-before-page">
                {intro ? (
                  <div className="mb-6 space-y-2 rounded-lg border border-border bg-muted/40 p-4 print:bg-transparent">
                    <h2 className="font-display text-base font-semibold text-foreground">
                      {intro.name} — scope of inspection
                    </h2>
                    <p className="whitespace-pre-wrap text-sm text-foreground">{intro.introduction}</p>
                    <p className="text-xs text-muted-foreground">
                      {intro.manufacturer} {intro.model} {intro.partNumber ? `· Part no. ${intro.partNumber}` : ''} ·
                      Checklist {intro.code} v{intro.version}
                    </p>
                  </div>
                ) : null}
                <div className="flex flex-wrap items-baseline justify-between gap-2 border-b-2 border-primary pb-1.5">
                  <h2 className="font-display text-lg font-semibold text-foreground">
                    {chargerLabel(occ.asset)} · {occ.asset?.name}
                  </h2>
                  <span className="text-sm text-muted-foreground">
                    {occ.status === 'cancelled' ? 'Carried forward' : `Inspected ${fmtDateTime(occ.completedAt)}`}
                  </span>
                </div>
                <dl className="grid grid-cols-2 gap-x-6 gap-y-1 text-xs sm:grid-cols-4">
                  {[
                    ['Serial no.', occ.asset?.serialNumber],
                    ['Client tag', occ.asset?.clientAssetTag],
                    ['Model', [occ.asset?.manufacturer, occ.asset?.model].filter(Boolean).join(' ')],
                    ['Location', [occ.asset?.cluster, occ.asset?.level, occ.asset?.zone].filter(Boolean).join(' · ') || occ.asset?.location],
                    ['Technician', r.technician],
                    ['Checklist', template ? `${template.code} v${template.version}` : null],
                    ['Instruments', occ.instrumentIds.map((id) => instrumentsById.get(id)?.name).filter(Boolean).join(', ')],
                    ['Source', occ.inspectionSource === 'import' ? 'Imported from paper report' : occ.inspectionSource === 'app' ? 'Technician app' : occ.inspectionSource ?? null],
                  ].map(([k, v]) => (
                    <div key={k as string}>
                      <dt className="text-muted-foreground">{k}</dt>
                      <dd className="font-medium text-foreground">{v || '—'}</dd>
                    </div>
                  ))}
                </dl>
                {template ? (
                  <table className="w-full border-collapse">
                    <thead>
                      <tr>
                        <th className={cn(th, 'w-14')}>No.</th>
                        <th className={th}>Check</th>
                        <th className={cn(th, 'w-20')}>Result</th>
                        <th className={cn(th, 'w-48')}>Notes</th>
                      </tr>
                    </thead>
                    <tbody>
                      {template.items.map((item) => {
                        const res = resultByItem.get(item.id);
                        const isReading = item.kind === 'reading';
                        const out =
                          isReading &&
                          typeof res?.numericValue === 'number' &&
                          ((item.minValue != null && res.numericValue < (res.minValue ?? item.minValue)) ||
                            (item.maxValue != null && res.numericValue > (res.maxValue ?? item.maxValue)));
                        return (
                          <tr key={item.id} className="print:break-inside-avoid">
                            <td className={cn(td, 'tabular-nums text-muted-foreground')}>{item.itemCode}</td>
                            <td className={td}>
                              {item.prompt}
                              {item.isSafetyCritical ? (
                                <span className="ml-1 text-[10px] font-semibold uppercase text-red-700">Safety</span>
                              ) : null}
                            </td>
                            <td className={cn(td, out && 'bg-red-50')}>
                              {isReading ? (
                                typeof res?.numericValue === 'number' ? (
                                  <span className={cn('tabular-nums font-semibold', out ? 'text-red-700' : 'text-foreground')}>
                                    {res.numericValue.toFixed(1)} {item.unit}
                                  </span>
                                ) : (
                                  <span className="text-muted-foreground">—</span>
                                )
                              ) : (
                                <ResultMark value={res?.result} />
                              )}
                            </td>
                            <td className={td}>
                              {[res?.textValue, res?.comment, res?.partQuantity ? `Qty ${res.partQuantity}` : null]
                                .filter(Boolean)
                                .join(' · ') || ''}
                            </td>
                          </tr>
                        );
                      })}
                    </tbody>
                  </table>
                ) : null}
                {occ.completionNotes ? (
                  <p className="whitespace-pre-wrap rounded-lg bg-muted/50 p-3 text-xs text-foreground">
                    <span className="font-semibold">Technician comments: </span>
                    {occ.completionNotes}
                  </p>
                ) : null}
                {occ.technicianSignature ? (
                  <div className="flex items-end gap-3 print:break-inside-avoid">
                    {/* eslint-disable-next-line @next/next/no-img-element */}
                    <img src={occ.technicianSignature} alt="Technician signature" className="h-12 w-auto object-contain" />
                    <span className="text-xs text-muted-foreground">
                      {occ.technicianSignedName ?? r.technician} · {fmtDateTime(occ.completedAt)}
                    </span>
                  </div>
                ) : null}
                {showPhotos && photos.length ? (
                  <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
                    {photos.map((p) => {
                      const href = urls?.get(p.storagePath);
                      const isImage = (p.mimeType ?? '').startsWith('image/');
                      return (
                        <figure key={p.id} className="space-y-1 print:break-inside-avoid">
                          {href && isImage ? (
                            // eslint-disable-next-line @next/next/no-img-element
                            <img src={href} alt={p.caption ?? p.kind} className="aspect-[4/3] w-full rounded-md border border-border object-cover" />
                          ) : (
                            <a
                              href={href}
                              target="_blank"
                              rel="noreferrer"
                              className="flex aspect-[4/3] w-full items-center justify-center rounded-md border border-border bg-muted text-xs text-muted-foreground"
                            >
                              {p.fileName ?? 'File'}
                            </a>
                          )}
                          <figcaption className="text-[10px] capitalize text-muted-foreground">
                            {p.kind.replace('_', ' ')}
                            {p.caption ? ` · ${p.caption}` : ''}
                          </figcaption>
                        </figure>
                      );
                    })}
                  </div>
                ) : null}
              </section>
            );
          })}
        </>
      ) : null}
    </article>
  );
}

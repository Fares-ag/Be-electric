'use client';

import { useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Gauge, Plus } from 'lucide-react';
import { PPM_EVIDENCE_BUCKET } from '@beelectric/supabase';
import { Button } from '@/components/ui/Button';
import { Card } from '@/components/ui/Card';
import { Modal, ModalActions } from '@/components/ui/Modal';
import { DataTableShell, PageHeader } from '@/components/ui/PageStates';
import { PpmTabs } from '@/components/ppm/PpmTabs';
import { fmtDate } from '@/components/ppm/PpmReport';
import { supabase } from '@/lib/supabase';
import { PPM_INSTRUMENTS_QUERY_KEY, fetchInstruments, type TestInstrumentRow } from '@/lib/queries/ppm';

const inputClass =
  'w-full rounded-lg border border-input bg-background px-3 py-2 text-sm text-foreground focus:outline-none focus:ring-2 focus:ring-primary';

const KINDS = [
  ['multimeter', 'Multimeter'],
  ['insulation_tester', 'Insulation tester'],
  ['torque_wrench', 'Torque wrench'],
  ['earth_tester', 'Earth tester'],
  ['rcd_tester', 'RCD tester'],
  ['ev_tester', 'EV charger tester'],
  ['other', 'Other'],
] as const;

type Draft = {
  id?: string;
  name: string;
  kind: string;
  manufacturer: string;
  model: string;
  serialNumber: string;
  rangeText: string;
  certificateNumber: string;
  calibrationLab: string;
  calibratedOn: string;
  calibrationDue: string;
  certificatePath: string | null;
  isActive: boolean;
  notes: string;
  file: File | null;
};

const EMPTY: Draft = {
  name: '',
  kind: 'multimeter',
  manufacturer: '',
  model: '',
  serialNumber: '',
  rangeText: '',
  certificateNumber: '',
  calibrationLab: '',
  calibratedOn: '',
  calibrationDue: '',
  certificatePath: null,
  isActive: true,
  notes: '',
  file: null,
};

function daysUntil(date: string | null): number | null {
  if (!date) return null;
  const ms = new Date(`${date}T00:00:00`).getTime() - new Date().setHours(0, 0, 0, 0);
  return Math.round(ms / 86_400_000);
}

function CalibrationState({ due }: { due: string | null }) {
  const d = daysUntil(due);
  if (d == null) return <span className="text-muted-foreground">No date</span>;
  if (d < 0) return <span className="font-semibold text-red-700">Expired {fmtDate(due)}</span>;
  if (d <= 30) return <span className="font-semibold text-amber-700">Due in {d} days</span>;
  return <span className="text-green-700">Valid to {fmtDate(due)}</span>;
}

export default function PpmInstrumentsPage() {
  const queryClient = useQueryClient();
  const query = useQuery({ queryKey: PPM_INSTRUMENTS_QUERY_KEY, queryFn: fetchInstruments });
  const [draft, setDraft] = useState<Draft | null>(null);

  const openCertificate = async (path: string) => {
    const { data, error } = await supabase.storage.from(PPM_EVIDENCE_BUCKET).createSignedUrl(path, 600);
    if (!error && data?.signedUrl) window.open(data.signedUrl, '_blank', 'noopener,noreferrer');
  };

  const save = useMutation({
    mutationFn: async (d: Draft) => {
      const row = {
        name: d.name.trim(),
        kind: d.kind,
        manufacturer: d.manufacturer.trim() || null,
        model: d.model.trim() || null,
        serialNumber: d.serialNumber.trim(),
        rangeText: d.rangeText.trim() || null,
        certificateNumber: d.certificateNumber.trim() || null,
        calibrationLab: d.calibrationLab.trim() || null,
        calibratedOn: d.calibratedOn || null,
        calibrationDue: d.calibrationDue || null,
        isActive: d.isActive,
        notes: d.notes.trim() || null,
      };
      let id = d.id;
      if (id) {
        const { error } = await supabase.from('test_instruments').update(row).eq('id', id);
        if (error) throw error;
      } else {
        const { data, error } = await supabase.from('test_instruments').insert(row).select('id').single();
        if (error) throw error;
        id = data.id;
      }
      if (d.file && id) {
        const safe = d.file.name.replace(/[^A-Za-z0-9._-]+/g, '_');
        const path = `instruments/${id}/${Date.now()}-${safe}`;
        const up = await supabase.storage.from(PPM_EVIDENCE_BUCKET).upload(path, d.file, { contentType: d.file.type });
        if (up.error) throw up.error;
        const { error } = await supabase.from('test_instruments').update({ certificatePath: path }).eq('id', id);
        if (error) throw error;
      }
    },
    onSuccess: () => {
      setDraft(null);
      queryClient.invalidateQueries({ queryKey: PPM_INSTRUMENTS_QUERY_KEY });
    },
  });

  const rows = query.data ?? [];
  const expiring = rows.filter((r) => r.isActive && (daysUntil(r.calibrationDue) ?? 999) <= 30);
  const edit = (r: TestInstrumentRow): Draft => ({
    id: r.id,
    name: r.name,
    kind: r.kind,
    manufacturer: r.manufacturer ?? '',
    model: r.model ?? '',
    serialNumber: r.serialNumber,
    rangeText: r.rangeText ?? '',
    certificateNumber: r.certificateNumber ?? '',
    calibrationLab: r.calibrationLab ?? '',
    calibratedOn: r.calibratedOn ?? '',
    calibrationDue: r.calibrationDue ?? '',
    certificatePath: r.certificatePath,
    isActive: r.isActive,
    notes: r.notes ?? '',
    file: null,
  });

  const field = (key: keyof Draft, label: string, type = 'text', span = false) =>
    draft ? (
      <label className={`space-y-1 ${span ? 'sm:col-span-2' : ''}`}>
        <span className="text-sm font-medium">{label}</span>
        <input
          type={type}
          className={inputClass}
          value={(draft[key] as string) ?? ''}
          onChange={(e) => setDraft({ ...draft, [key]: e.target.value })}
        />
      </label>
    ) : null;

  return (
    <div className="space-y-6">
      <PageHeader
        title="Test instruments"
        description="Calibrated instruments technicians select when recording readings. Expired instruments are refused by the server."
        actions={
          <Button type="button" className="gap-1.5" onClick={() => setDraft({ ...EMPTY })}>
            <Plus className="h-4 w-4" aria-hidden />
            Add instrument
          </Button>
        }
      />
      <PpmTabs />
      {expiring.length ? (
        <Card className="border-amber-300 bg-amber-50">
          <p className="text-sm font-medium text-amber-900">
            {expiring.length} instrument{expiring.length === 1 ? '' : 's'} expired or due for calibration within 30 days:{' '}
            {expiring.map((r) => r.name).join(', ')}.
          </p>
        </Card>
      ) : null}
      <Card className="p-0 sm:p-0">
        <DataTableShell
          isLoading={query.isLoading}
          error={query.error}
          isEmpty={rows.length === 0}
          emptyTitle="No instruments yet"
          emptyIcon={Gauge}
          onRetry={() => query.refetch()}
        >
          <div className="overflow-x-auto">
            <table className="table-modern w-full text-sm">
              <thead>
                <tr>
                  <th>Instrument</th>
                  <th>Type</th>
                  <th>Serial no.</th>
                  <th>Range</th>
                  <th>Certificate</th>
                  <th>Calibration</th>
                  <th />
                </tr>
              </thead>
              <tbody>
                {rows.map((r) => (
                  <tr key={r.id} className={r.isActive ? '' : 'opacity-60'}>
                    <td>
                      <span className="font-medium text-foreground">{r.name}</span>
                      <span className="block text-xs text-muted-foreground">
                        {[r.manufacturer, r.model].filter(Boolean).join(' ')}
                        {r.isActive ? '' : ' · inactive'}
                      </span>
                    </td>
                    <td>{KINDS.find(([k]) => k === r.kind)?.[1] ?? r.kind}</td>
                    <td className="tabular-nums">{r.serialNumber}</td>
                    <td>{r.rangeText ?? '—'}</td>
                    <td>
                      {r.certificatePath ? (
                        <button
                          type="button"
                          onClick={() => openCertificate(r.certificatePath!)}
                          className="text-primary underline-offset-2 hover:underline"
                        >
                          {r.certificateNumber ?? 'View'}
                        </button>
                      ) : (
                        r.certificateNumber ?? '—'
                      )}
                      {r.calibrationLab ? <span className="block text-xs text-muted-foreground">{r.calibrationLab}</span> : null}
                    </td>
                    <td>
                      <CalibrationState due={r.calibrationDue} />
                    </td>
                    <td className="text-right">
                      <Button type="button" variant="ghost" size="sm" onClick={() => setDraft(edit(r))}>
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

      <Modal open={!!draft} onClose={() => setDraft(null)} title={draft?.id ? 'Edit instrument' : 'Add instrument'} className="max-w-2xl">
        {draft ? (
          <div className="grid gap-3 sm:grid-cols-2">
            {field('name', 'Name', 'text', true)}
            <label className="space-y-1">
              <span className="text-sm font-medium">Type</span>
              <select className={inputClass} value={draft.kind} onChange={(e) => setDraft({ ...draft, kind: e.target.value })}>
                {KINDS.map(([k, l]) => (
                  <option key={k} value={k}>
                    {l}
                  </option>
                ))}
              </select>
            </label>
            {field('serialNumber', 'Serial number')}
            {field('manufacturer', 'Manufacturer')}
            {field('model', 'Model')}
            {field('rangeText', 'Range', 'text', true)}
            {field('certificateNumber', 'Certificate number')}
            {field('calibrationLab', 'Calibration laboratory')}
            {field('calibratedOn', 'Calibrated on', 'date')}
            {field('calibrationDue', 'Calibration due', 'date')}
            <label className="space-y-1 sm:col-span-2">
              <span className="text-sm font-medium">
                Certificate file (PDF or image){draft.certificatePath ? ' — replaces the current file' : ''}
              </span>
              <input
                type="file"
                accept="application/pdf,image/*"
                className="block w-full text-sm"
                onChange={(e) => setDraft({ ...draft, file: e.target.files?.[0] ?? null })}
              />
            </label>
            <label className="flex items-center gap-2 text-sm sm:col-span-2">
              <input type="checkbox" className="h-4 w-4" checked={draft.isActive} onChange={(e) => setDraft({ ...draft, isActive: e.target.checked })} />
              In service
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
          <Button
            type="button"
            disabled={!draft?.name.trim() || !draft?.serialNumber.trim() || save.isPending}
            onClick={() => draft && save.mutate(draft)}
          >
            {save.isPending ? 'Saving…' : 'Save'}
          </Button>
        </ModalActions>
      </Modal>
    </div>
  );
}

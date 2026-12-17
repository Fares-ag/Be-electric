'use client';

import { useEffect, useState } from 'react';
import { useParams, useRouter } from 'next/navigation';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Copy, Power } from 'lucide-react';
import { Button } from '@/components/ui/Button';
import { Card } from '@/components/ui/Card';
import { StatusBadge } from '@/components/ui/Badge';
import { LoadingSpinner, PageHeader, QueryErrorState } from '@/components/ui/PageStates';
import { PpmTabs } from '@/components/ppm/PpmTabs';
import { supabase } from '@/lib/supabase';
import {
  PPM_TEMPLATES_QUERY_KEY,
  fetchTemplate,
  ppmTemplateQueryKey,
  type ChecklistItemRow,
} from '@/lib/queries/ppm';

const inputClass =
  'w-full rounded-md border border-input bg-background px-2 py-1 text-xs text-foreground focus:outline-none focus:ring-2 focus:ring-primary';

type ItemEdit = Pick<
  ChecklistItemRow,
  'minValue' | 'maxValue' | 'isRequired' | 'isSafetyCritical' | 'photoRequired' | 'photoOnFail' | 'noteRequired' | 'guidance'
>;

export default function PpmTemplateDetailPage() {
  const params = useParams();
  const id = String(params.id ?? '');
  const router = useRouter();
  const queryClient = useQueryClient();
  const query = useQuery({ queryKey: ppmTemplateQueryKey(id), queryFn: () => fetchTemplate(id), enabled: !!id });
  const [edits, setEdits] = useState<Record<string, Partial<ItemEdit>>>({});
  const [types, setTypes] = useState('');

  useEffect(() => {
    if (query.data) setTypes(query.data.template.appliesToAssetTypes.join(', '));
  }, [query.data]);

  const refresh = () => {
    queryClient.invalidateQueries({ queryKey: ppmTemplateQueryKey(id) });
    queryClient.invalidateQueries({ queryKey: PPM_TEMPLATES_QUERY_KEY });
  };

  const save = useMutation({
    mutationFn: async () => {
      const applies = types
        .split(',')
        .map((t) => t.trim())
        .filter(Boolean);
      const t = await supabase.from('pm_checklist_templates').update({ appliesToAssetTypes: applies }).eq('id', id);
      if (t.error) throw t.error;
      for (const [itemId, patch] of Object.entries(edits)) {
        const { error } = await supabase.from('pm_checklist_items').update(patch).eq('id', itemId);
        if (error) throw error;
      }
    },
    onSuccess: () => {
      setEdits({});
      refresh();
    },
  });
  const clone = useMutation({
    mutationFn: async () => {
      const { data, error } = await supabase.rpc('pm_clone_checklist_template', { p_template_id: id });
      if (error) throw error;
      return data as string;
    },
    onSuccess: (newId) => {
      refresh();
      router.push(`/ppm/templates/${newId}`);
    },
  });
  const activate = useMutation({
    mutationFn: async () => {
      const { error } = await supabase.rpc('pm_activate_checklist_template', { p_template_id: id });
      if (error) throw error;
    },
    onSuccess: refresh,
  });

  if (query.isLoading) return <LoadingSpinner />;
  if (query.error || !query.data) {
    return <QueryErrorState message={query.error instanceof Error ? query.error.message : 'Not found'} onRetry={() => query.refetch()} />;
  }
  const { template, items, usedCount } = query.data;
  const val = <K extends keyof ItemEdit>(item: ChecklistItemRow, key: K): ItemEdit[K] =>
    (edits[item.id]?.[key] ?? item[key]) as ItemEdit[K];
  const set = (itemId: string, patch: Partial<ItemEdit>) =>
    setEdits((prev) => ({ ...prev, [itemId]: { ...prev[itemId], ...patch } }));
  const dirty = Object.keys(edits).length > 0 || types !== template.appliesToAssetTypes.join(', ');
  const error = save.error ?? clone.error ?? activate.error;

  return (
    <div className="space-y-6">
      <PageHeader
        title={template.name}
        description={`${template.code} · version ${template.version}${template.partNumber ? ` · part no. ${template.partNumber}` : ''}`}
        breadcrumbs={[{ label: 'Checklists', href: '/ppm/templates' }, { label: `${template.code} v${template.version}` }]}
        actions={
          <>
            <Button type="button" variant="outline" className="gap-1.5" onClick={() => clone.mutate()} disabled={clone.isPending}>
              <Copy className="h-4 w-4" aria-hidden />
              New version
            </Button>
            {template.status === 'draft' ? (
              <Button type="button" className="gap-1.5" onClick={() => activate.mutate()} disabled={activate.isPending}>
                <Power className="h-4 w-4" aria-hidden />
                Activate
              </Button>
            ) : null}
          </>
        }
      />
      <PpmTabs />
      <Card className="space-y-3">
        <div className="flex flex-wrap items-center gap-3 text-sm">
          <StatusBadge status={template.status} />
          <span className="text-muted-foreground">
            Used by {usedCount} inspection{usedCount === 1 ? '' : 's'}
            {usedCount ? ' — wording is frozen; limits, guidance and photo rules can still change.' : ''}
          </span>
        </div>
        <label className="block max-w-xl space-y-1">
          <span className="text-sm font-medium text-foreground">Charger types (asset type values, comma separated)</span>
          <input
            className="w-full rounded-lg border border-input bg-background px-3 py-2 text-sm"
            value={types}
            onChange={(e) => setTypes(e.target.value)}
          />
        </label>
        {template.introduction ? (
          <details className="text-sm">
            <summary className="cursor-pointer font-medium text-foreground">Introduction printed in the report</summary>
            <p className="mt-2 whitespace-pre-wrap text-muted-foreground">{template.introduction}</p>
          </details>
        ) : null}
      </Card>

      <Card className="p-0 sm:p-0">
        <div className="overflow-x-auto">
          <table className="table-modern w-full text-xs">
            <thead>
              <tr>
                <th>No.</th>
                <th>Check</th>
                <th>Min</th>
                <th>Max</th>
                <th title="Required">Req.</th>
                <th title="Safety critical">Safety</th>
                <th title="Photo always required">Photo</th>
                <th title="Defect photo when failed">Photo on fail</th>
                <th title="Note required">Note</th>
                <th>Guidance for technicians</th>
              </tr>
            </thead>
            <tbody>
              {items.map((item) => (
                <tr key={item.id}>
                  <td className="tabular-nums text-muted-foreground">{item.itemCode}</td>
                  <td className="min-w-[18rem]">
                    {item.prompt}
                    {item.unit ? <span className="text-muted-foreground"> ({item.unit})</span> : null}
                    {item.noteLabel ? <span className="block text-muted-foreground">Note: {item.noteLabel}</span> : null}
                  </td>
                  {(['minValue', 'maxValue'] as const).map((k) => (
                    <td key={k} className="w-20">
                      {item.kind === 'reading' ? (
                        <input
                          type="number"
                          step="any"
                          className={inputClass}
                          value={val(item, k) ?? ''}
                          onChange={(e) => set(item.id, { [k]: e.target.value === '' ? null : Number(e.target.value) })}
                        />
                      ) : (
                        <span className="text-muted-foreground">—</span>
                      )}
                    </td>
                  ))}
                  {(['isRequired', 'isSafetyCritical', 'photoRequired', 'photoOnFail', 'noteRequired'] as const).map((k) => (
                    <td key={k} className="text-center">
                      <input
                        type="checkbox"
                        className="h-4 w-4"
                        checked={!!val(item, k)}
                        onChange={(e) => set(item.id, { [k]: e.target.checked })}
                        aria-label={`${k} for ${item.itemCode}`}
                      />
                    </td>
                  ))}
                  <td className="min-w-[14rem]">
                    <input
                      className={inputClass}
                      value={val(item, 'guidance') ?? ''}
                      onChange={(e) => set(item.id, { guidance: e.target.value || null })}
                    />
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </Card>

      {error ? (
        <p className="text-sm text-destructive" role="alert">
          {error instanceof Error ? error.message : 'Action failed'}
        </p>
      ) : null}
      <div className="flex gap-2">
        <Button type="button" onClick={() => save.mutate()} disabled={!dirty || save.isPending}>
          {save.isPending ? 'Saving…' : 'Save changes'}
        </Button>
        {dirty ? (
          <Button type="button" variant="ghost" onClick={() => { setEdits({}); setTypes(template.appliesToAssetTypes.join(', ')); }}>
            Discard
          </Button>
        ) : null}
      </div>
    </div>
  );
}

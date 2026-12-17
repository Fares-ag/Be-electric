'use client';

import { useCallback, useMemo } from 'react';
import { usePathname, useRouter, useSearchParams } from 'next/navigation';
import { useQuery } from '@tanstack/react-query';
import { EXECUTIVE_DATASET_KEY, fetchExecutiveDataset } from './executive-data';
import { scopeDataset } from './analytics';
import { PERIOD_PRESETS, resolvePeriod, type PeriodPreset } from './period';

const PRESET_IDS = new Set<string>(PERIOD_PRESETS.map((preset) => preset.id));

/**
 * The reporting scope (period + client company), kept in the URL so a filtered
 * dashboard or report can be bookmarked and shared.
 */
export function useScope(defaultPreset: PeriodPreset = '30d') {
  const params = useSearchParams();
  const router = useRouter();
  const pathname = usePathname();

  const rawPreset = params.get('period');
  const preset: PeriodPreset = rawPreset && PRESET_IDS.has(rawPreset) ? (rawPreset as PeriodPreset) : defaultPreset;
  const from = params.get('from');
  const to = params.get('to');
  const companyId = params.get('company') || null;

  const period = useMemo(() => resolvePeriod(preset, new Date(), { from, to }), [preset, from, to]);

  const update = useCallback(
    (patch: Record<string, string | null | undefined>) => {
      const next = new URLSearchParams(params.toString());
      for (const [key, value] of Object.entries(patch)) {
        if (value) next.set(key, value);
        else next.delete(key);
      }
      const query = next.toString();
      router.replace(query ? `${pathname}?${query}` : pathname, { scroll: false });
    },
    [params, pathname, router]
  );

  /** The scope params only, to carry the same filters into another page. */
  const scopeQuery = useMemo(() => {
    const next = new URLSearchParams();
    for (const key of ['period', 'from', 'to', 'company']) {
      const value = params.get(key);
      if (value) next.set(key, value);
    }
    const query = next.toString();
    return query ? `?${query}` : '';
  }, [params]);

  return { preset, from, to, companyId, period, update, scopeQuery, params };
}

/** Every table, loaded once and shared by the dashboard, reports and tracking pages. */
export function useExecutiveDataset() {
  return useQuery({
    queryKey: EXECUTIVE_DATASET_KEY,
    queryFn: fetchExecutiveDataset,
    staleTime: 5 * 60_000,
  });
}

export function useScopedDataset(companyId: string | null) {
  const query = useExecutiveDataset();
  const scoped = useMemo(
    () => (query.data ? scopeDataset(query.data, companyId) : undefined),
    [query.data, companyId]
  );
  return { ...query, full: query.data, data: scoped };
}

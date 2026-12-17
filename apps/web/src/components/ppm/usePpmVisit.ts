'use client';

import { useMemo } from 'react';
import { useQuery } from '@tanstack/react-query';
import { buildPpmReport } from '@beelectric/supabase';
import { fetchVisit, ppmVisitQueryKey, signEvidence } from '@/lib/queries/ppm';

/** Loads a visit bundle, its report model and signed URLs for its evidence files. */
export function usePpmVisit(id: string) {
  const bundleQuery = useQuery({
    queryKey: ppmVisitQueryKey(id),
    queryFn: () => fetchVisit(id),
    enabled: !!id,
    staleTime: 30 * 1000,
  });

  const paths = useMemo(
    () =>
      [
        ...(bundleQuery.data?.evidence ?? []).map((e) => e.storagePath),
        ...(bundleQuery.data?.instruments ?? []).map((i) => i.certificatePath ?? ''),
      ]
        .filter(Boolean)
        .sort(),
    [bundleQuery.data]
  );

  const urlsQuery = useQuery({
    queryKey: ['ppm-evidence-urls', id, paths.join('|')],
    queryFn: () => signEvidence(paths),
    enabled: paths.length > 0,
    staleTime: 30 * 60 * 1000,
  });

  const model = useMemo(
    () => (bundleQuery.data ? buildPpmReport(bundleQuery.data) : null),
    [bundleQuery.data]
  );

  return { bundleQuery, model, urls: urlsQuery.data, urlsError: urlsQuery.error };
}

'use client';

import { useState } from 'react';
import Link from 'next/link';
import { useParams } from 'next/navigation';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import { Printer } from 'lucide-react';
import { PPM_SIGNOFF_ROLE_LABELS, type PpmSignaturePayload } from '@beelectric/supabase';
import { Button } from '@/components/ui/Button';
import { Card } from '@/components/ui/Card';
import { LoadingSpinner, PageHeader, QueryErrorState } from '@/components/ui/PageStates';
import { PpmReport, RagPill } from '@/components/ppm/PpmReport';
import { PpmSignForm } from '@/components/ppm/PpmSignForm';
import { PpmStatusBadge } from '@/components/ppm/PpmStatusBadge';
import { usePpmVisit } from '@/components/ppm/usePpmVisit';
import { PPM_VISITS_QUERY_KEY, ppmVisitQueryKey, reviewVisit } from '@/lib/queries/ppm';
import { isAdminRole, isRequestorRole } from '@/lib/roles';
import { useAuthStore } from '@/stores/auth-store';

export default function PpmReportDetailPage() {
  const params = useParams();
  const id = String(params.id ?? '');
  const user = useAuthStore((s) => s.user);
  const queryClient = useQueryClient();
  const { bundleQuery, model, urls } = usePpmVisit(id);
  const [showChecklists, setShowChecklists] = useState(true);
  const [done, setDone] = useState<string | null>(null);

  const review = useMutation({
    mutationFn: (args: { decision: 'approved' | 'returned'; payload: PpmSignaturePayload }) =>
      reviewVisit(id, args.decision, args.payload),
    onSuccess: (_data, args) => {
      setDone(
        args.decision === 'approved'
          ? 'Thank you — your approval and signature have been recorded.'
          : 'The report has been returned to the service provider with your comments.'
      );
      queryClient.invalidateQueries({ queryKey: ppmVisitQueryKey(id) });
      queryClient.invalidateQueries({ queryKey: PPM_VISITS_QUERY_KEY });
    },
  });

  if (bundleQuery.isLoading) return <LoadingSpinner />;
  if (bundleQuery.error || !model) {
    return (
      <QueryErrorState
        message={bundleQuery.error instanceof Error ? bundleQuery.error.message : 'Report not found'}
        onRetry={() => bundleQuery.refetch()}
      />
    );
  }

  const { visit, contract } = model.bundle;
  const step = model.nextStep;
  const myTurn =
    isRequestorRole(user?.role) &&
    !!user?.companyId &&
    (step.role === 'fm_contractor' || step.role === 'client') &&
    step.companyId === user.companyId;

  return (
    <div className="space-y-6">
      <div className="print:hidden">
        <PageHeader
          title={visit.title}
          description={`${contract.title} · ${contract.reference}`}
          breadcrumbs={[{ label: 'PPM reports', href: '/ppm-reports' }, { label: visit.title }]}
          actions={
            <>
              {isAdminRole(user?.role) ? (
                <Link href={`/ppm/${id}`} className="text-sm font-medium text-primary underline-offset-2 hover:underline">
                  Manage visit
                </Link>
              ) : null}
              <Button type="button" variant="outline" onClick={() => window.print()} className="gap-1.5">
                <Printer className="h-4 w-4" aria-hidden />
                Print / save PDF
              </Button>
            </>
          }
        />
      </div>

      <Card className="space-y-4 print:hidden">
        <div className="flex flex-wrap items-center gap-3">
          <PpmStatusBadge status={visit.status} />
          <RagPill status={model.rag.overall} />
          <span className="text-sm text-muted-foreground">{step.label}</span>
        </div>
        {done ? (
          <p className="rounded-lg bg-green-50 p-3 text-sm font-medium text-green-800" role="status">
            {done}
          </p>
        ) : myTurn && step.role !== 'technician' && step.role ? (
          <div className="space-y-2 border-t border-border pt-4">
            <h2 className="font-display text-base font-semibold text-foreground">
              {PPM_SIGNOFF_ROLE_LABELS[step.role]} — {step.companyName}
            </h2>
            <PpmSignForm
              defaultName={user?.name ?? ''}
              approveLabel={step.role === 'client' ? 'Accept and sign' : 'Approve and sign'}
              allowReturn
              busy={review.isPending}
              error={review.error instanceof Error ? review.error.message : null}
              statement={
                step.role === 'client'
                  ? 'By signing you accept this PPM visit report as a true record of the work carried out.'
                  : 'By signing you confirm you have reviewed this PPM visit report and pass it to the client for acceptance.'
              }
              onSubmit={(decision, payload) => review.mutate({ decision, payload })}
            />
          </div>
        ) : null}
        <label className="flex items-center gap-2 text-sm text-muted-foreground">
          <input
            type="checkbox"
            checked={showChecklists}
            onChange={(e) => setShowChecklists(e.target.checked)}
            className="h-4 w-4 rounded border-border"
          />
          Include the full checklist for every charger
        </label>
      </Card>

      <Card className="p-4 sm:p-8 print:border-0 print:p-0 print:shadow-none">
        <PpmReport model={model} urls={urls} showChecklists={showChecklists} />
      </Card>
    </div>
  );
}

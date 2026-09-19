'use client';

import { useEffect, useMemo, useState } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useQuery } from '@tanstack/react-query';
import { supabase } from '@/lib/supabase';
import { useAuthStore } from '@/stores/auth-store';
import { useFormSubmitLock } from '@/hooks/useFormSubmitLock';
import { useUsersMap } from '@/hooks/useUsersMap';
import { isAdminRole } from '@/lib/roles';
import { uploadRequestPhotos } from '@/lib/storage';
import { upsertWorkOrderViaRpc } from '@/lib/work-order-create';
import { updateWorkOrderAssignees } from '@/lib/work-order-assignees';
import { notifyWorkOrderAssigned } from '@/lib/work-order-assign-notify';
import {
  ADMIN_WORK_ORDER_PRIORITIES,
  validateAdminWorkOrderCreateInput,
} from '@/lib/admin-work-order-create';
import { Card, CardContent } from '@/components/ui/Card';
import { Button } from '@/components/ui/Button';
import { PhotoUploader } from '@/components/PhotoUploader';
import { PageHeader } from '@/components/ui/PageStates';
import { cn } from '@/lib/utils';

const inputClass = cn(
  'w-full rounded-lg border border-input bg-background px-4 py-3 text-sm min-h-[44px]',
  'placeholder:text-muted-foreground',
  'focus:outline-none focus:ring-2 focus:ring-primary/20 focus:border-primary',
  'transition-colors touch-manipulation'
);

export default function CreateWorkOrderForClientPage() {
  const router = useRouter();
  const user = useAuthStore((s) => s.user);
  const { submitting, runSubmit } = useFormSubmitLock();

  const [requestorId, setRequestorId] = useState('');
  const [companyId, setCompanyId] = useState('');
  const [assetId, setAssetId] = useState('');
  const [description, setDescription] = useState('');
  const [priority, setPriority] = useState<(typeof ADMIN_WORK_ORDER_PRIORITIES)[number]>('medium');
  const [location, setLocation] = useState('');
  const [notes, setNotes] = useState('');
  const [photos, setPhotos] = useState<File[]>([]);
  const [assignedTechnicianIds, setAssignedTechnicianIds] = useState<string[]>([]);
  const [error, setError] = useState('');
  const [createdWorkOrderId, setCreatedWorkOrderId] = useState('');

  const isAdmin = isAdminRole(user?.role);

  useEffect(() => {
    if (user && !isAdmin) {
      router.replace('/dashboard');
    }
  }, [user, isAdmin, router]);

  const { users: allUsers } = useUsersMap(isAdmin);
  const requestors = useMemo(
    () => allUsers.filter((u) => u.role === 'requestor'),
    [allUsers]
  );
  const selectedRequestor = requestors.find((r) => r.id === requestorId);
  const technicians = useMemo(
    () =>
      allUsers.filter(
        (u) => u.role === 'technician' || u.role === 'manager' || u.role === 'admin'
      ),
    [allUsers]
  );

  function toggleTechnician(technicianId: string) {
    setAssignedTechnicianIds((current) =>
      current.includes(technicianId)
        ? current.filter((id) => id !== technicianId)
        : [...current, technicianId]
    );
  }

  const { data: companies } = useQuery({
    queryKey: ['companies'],
    staleTime: 60 * 1000,
    enabled: isAdmin,
    queryFn: async () => {
      const { data, error: err } = await supabase
        .from('companies')
        .select('id, name')
        .order('name');
      if (err) throw err;
      return (data ?? []) as { id: string; name: string }[];
    },
  });

  const { data: companyAssets } = useQuery({
    queryKey: ['assets', companyId],
    enabled: !!companyId,
    staleTime: 60 * 1000,
    queryFn: async () => {
      const { data, error: err } = await supabase
        .from('assets')
        .select('id, name, location')
        .eq('companyId', companyId)
        .order('name');
      if (err) throw err;
      return (data ?? []) as { id: string; name: string; location: string | null }[];
    },
  });

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    setError('');
    setCreatedWorkOrderId('');
    if (!user) return;

    const validationError = validateAdminWorkOrderCreateInput({
      problemDescription: description,
      requestorId,
      requestorName: selectedRequestor?.name ?? '',
      companyId,
      priority,
    });
    if (validationError) {
      setError(validationError);
      return;
    }
    if (!selectedRequestor) {
      setError('Requestor is required');
      return;
    }

    await runSubmit(async () => {
      const workOrderId = crypto.randomUUID();
      const ticketNumber = `WO-${Date.now()}`;

      try {
        const photoUrls = photos.length ? await uploadRequestPhotos(photos, workOrderId) : [];
        await upsertWorkOrderViaRpc({
          id: workOrderId,
          ticketNumber,
          problemDescription: description.trim(),
          priority,
          requestorId,
          requestorName: selectedRequestor.name,
          companyId,
          assetId: assetId || null,
          location: location.trim() || null,
          notes: notes.trim() || null,
          photoUrls,
          onBehalfSubmittedBy: user.id,
        });
      } catch (err) {
        setError(err instanceof Error ? err.message : 'Failed to create work order');
        return;
      }

      if (assignedTechnicianIds.length > 0) {
        try {
          await updateWorkOrderAssignees(workOrderId, assignedTechnicianIds);
          const now = new Date().toISOString();
          const { error: statusError } = await supabase
            .from('work_orders')
            .update({ status: 'assigned', updatedAt: now })
            .eq('id', workOrderId);
          if (statusError) throw statusError;

          const {
            data: { session },
          } = await supabase.auth.getSession();
          const pushResult = await notifyWorkOrderAssigned({
            workOrderId,
            ticketNumber,
            technicianIds: assignedTechnicianIds,
            accessToken: session?.access_token,
          });
          if (!pushResult.ok) {
            router.push(
              `/work-orders/${workOrderId}?pushWarning=${encodeURIComponent(pushResult.warning)}`
            );
            return;
          }
        } catch {
          setCreatedWorkOrderId(workOrderId);
          setError('Created, but assignment failed. Open the work order to assign.');
          return;
        }
      }

      router.push(`/work-orders/${workOrderId}`);
    });
  }

  if (!user || !isAdmin) {
    return null;
  }

  return (
    <div className="space-y-6 sm:space-y-8">
      <PageHeader
        title="Create work order for client"
        description="Opens a live ticket attributed to the selected requestor. Optionally assign technicians on this form."
        breadcrumbs={[
          { label: 'Work Orders', href: '/work-orders' },
          { label: 'Create for client' },
        ]}
        actions={
          <Link href="/work-orders">
            <Button variant="outline">Back to list</Button>
          </Link>
        }
      />

      <Card>
        <CardContent className="pt-6 px-4 sm:px-6 pb-6">
          <form onSubmit={handleSubmit} className="space-y-6 max-w-2xl">
            <div>
              <label className="mb-1.5 block text-sm font-medium text-foreground">
                Requestor *
              </label>
              <select
                value={requestorId}
                onChange={(e) => {
                  const nextId = e.target.value;
                  setRequestorId(nextId);
                  const next = requestors.find((r) => r.id === nextId);
                  setAssetId('');
                  if (next?.companyId) {
                    setCompanyId(next.companyId);
                  }
                }}
                required
                className={inputClass}
              >
                <option value="">— Select requestor —</option>
                {requestors.map((r) => (
                  <option key={r.id} value={r.id}>
                    {r.name} ({r.email})
                  </option>
                ))}
              </select>
              {selectedRequestor && !selectedRequestor.companyId && (
                <p className="mt-1.5 text-xs text-muted-foreground">
                  This requestor has no company. Select one before creating the ticket.
                </p>
              )}
            </div>

            <div className="grid gap-4 sm:grid-cols-2">
              <div>
                <label className="mb-1.5 block text-sm font-medium text-foreground">
                  Company *
                </label>
                <select
                  value={companyId}
                  onChange={(e) => {
                    setCompanyId(e.target.value);
                    setAssetId('');
                  }}
                  required
                  className={inputClass}
                >
                  <option value="">— Select company —</option>
                  {companies?.map((c) => (
                    <option key={c.id} value={c.id}>
                      {c.name}
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <label className="mb-1.5 block text-sm font-medium text-foreground">
                  Charger
                </label>
                <select
                  value={assetId}
                  onChange={(e) => setAssetId(e.target.value)}
                  disabled={!companyId}
                  className={inputClass}
                >
                  <option value="">— None —</option>
                  {companyAssets?.map((a) => (
                    <option key={a.id} value={a.id}>
                      {a.name}
                    </option>
                  ))}
                </select>
                {companyId && companyAssets?.length === 0 && (
                  <p className="mt-1.5 text-xs text-muted-foreground">
                    No chargers in this company.
                  </p>
                )}
              </div>
            </div>

            <div>
              <label className="mb-1.5 block text-sm font-medium text-foreground">
                Problem description *
              </label>
              <textarea
                value={description}
                onChange={(e) => setDescription(e.target.value)}
                required
                rows={4}
                className={cn(inputClass, 'min-h-[100px] py-3')}
              />
            </div>

            <div>
              <label className="mb-1.5 block text-sm font-medium text-foreground">
                Priority *
              </label>
              <select
                value={priority}
                onChange={(e) =>
                  setPriority(e.target.value as (typeof ADMIN_WORK_ORDER_PRIORITIES)[number])
                }
                className={inputClass}
              >
                {ADMIN_WORK_ORDER_PRIORITIES.map((p) => (
                  <option key={p} value={p}>
                    {p}
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label className="mb-1.5 block text-sm font-medium text-foreground">
                Assigned technicians (optional)
              </label>
              <div className="flex flex-wrap gap-2">
                {technicians.map((t) => {
                  const selected = assignedTechnicianIds.includes(t.id);
                  return (
                    <button
                      key={t.id}
                      type="button"
                      onClick={() => toggleTechnician(t.id)}
                      className={cn(
                        'rounded-full border px-3 py-1.5 text-sm transition-colors',
                        selected
                          ? 'border-primary bg-primary/10 text-primary'
                          : 'border-border text-muted-foreground hover:border-primary/40'
                      )}
                    >
                      {t.name}
                    </button>
                  );
                })}
              </div>
            </div>

            <div>
              <label className="mb-1.5 block text-sm font-medium text-foreground">
                Location
              </label>
              <input
                type="text"
                value={location}
                onChange={(e) => setLocation(e.target.value)}
                placeholder="Location if not linked to charger"
                className={inputClass}
              />
            </div>

            <div>
              <label className="mb-1.5 block text-sm font-medium text-foreground">Notes</label>
              <textarea
                value={notes}
                onChange={(e) => setNotes(e.target.value)}
                rows={2}
                className={cn(inputClass, 'min-h-[80px] py-3')}
              />
            </div>

            <div>
              <label className="mb-1.5 block text-sm font-medium text-foreground">
                Photos (optional)
              </label>
              <PhotoUploader files={photos} onChange={setPhotos} showLabel={false} />
            </div>

            {error && (
              <p className="text-sm text-destructive" role="alert">
                {error}
                {createdWorkOrderId ? (
                  <>
                    {' '}
                    <Link
                      href={`/work-orders/${createdWorkOrderId}`}
                      className="underline underline-offset-2"
                    >
                      Open the work order
                    </Link>
                  </>
                ) : null}
              </p>
            )}

            <Button type="submit" disabled={submitting} className="min-h-[48px]">
              {submitting ? 'Creating…' : 'Create work order'}
            </Button>
          </form>
        </CardContent>
      </Card>
    </div>
  );
}

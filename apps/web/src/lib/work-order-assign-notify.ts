export type WorkOrderAssignedPushBody = {
  type: 'work_order_assigned';
  external_user_ids: string[];
  title: string;
  message: string;
  data: { work_order_id: string; ticket_number: string };
};

export type WorkOrderAssignPushInput = {
  workOrderId: string;
  ticketNumber: string;
  technicianIds: string[];
  accessToken: string | null | undefined;
};

export type WorkOrderAssignPushResult = { ok: true } | { ok: false; warning: string };

export function buildWorkOrderAssignedPushBody(input: {
  workOrderId: string;
  ticketNumber: string;
  technicianIds: string[];
}): WorkOrderAssignedPushBody {
  return {
    type: 'work_order_assigned',
    external_user_ids: input.technicianIds,
    title: 'New Work Order Assigned',
    message: `Work order #${input.ticketNumber} has been assigned to you.`,
    data: { work_order_id: input.workOrderId, ticket_number: String(input.ticketNumber) },
  };
}

export function workOrderAssignPushWarningNoSession(): string {
  return 'Assignment saved. Push notification was not sent (session unavailable). Sign in again and retry if needed.';
}

export function workOrderAssignPushWarningNetwork(): string {
  return 'Assignment saved. Push notification request failed. Check network and try again.';
}

export function workOrderAssignPushWarningFromResponse(
  status: number,
  data: { error?: string; code?: string; hint?: string }
): string {
  if (data.code === 'MISSING_SERVICE_ROLE_KEY') {
    return 'Assignment saved. Push not sent: add SUPABASE_SERVICE_ROLE_KEY in Vercel → Project → Settings → Environment Variables, then redeploy.';
  }
  if (data.code === 'SERVICE_ROLE_MISMATCH') {
    return 'Assignment saved. Push not sent: Vercel SUPABASE_SERVICE_ROLE_KEY does not match this Supabase project (and Edge Function secret). Update both, redeploy.';
  }
  if (data.hint) {
    return `Assignment saved. Push failed: ${data.hint}`;
  }
  return data.error ?? `Push failed (${status}).`;
}

export async function notifyWorkOrderAssigned(
  input: WorkOrderAssignPushInput
): Promise<WorkOrderAssignPushResult> {
  if (input.technicianIds.length === 0) return { ok: true };
  if (!input.accessToken) {
    return { ok: false, warning: workOrderAssignPushWarningNoSession() };
  }

  try {
    const pushRes = await fetch('/api/notifications/push', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${input.accessToken}`,
      },
      body: JSON.stringify(
        buildWorkOrderAssignedPushBody({
          workOrderId: input.workOrderId,
          ticketNumber: input.ticketNumber,
          technicianIds: input.technicianIds,
        })
      ),
    });
    if (!pushRes.ok) {
      const data = (await pushRes.json().catch(() => ({}))) as {
        error?: string;
        code?: string;
        hint?: string;
      };
      return { ok: false, warning: workOrderAssignPushWarningFromResponse(pushRes.status, data) };
    }
    return { ok: true };
  } catch {
    return { ok: false, warning: workOrderAssignPushWarningNetwork() };
  }
}

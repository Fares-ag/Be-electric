import { describe, expect, it } from 'vitest';
import {
  buildWorkOrderAssignedPushBody,
  workOrderAssignPushWarningFromResponse,
  workOrderAssignPushWarningNoSession,
} from '@/lib/work-order-assign-notify';

describe('work-order-assign-notify', () => {
  it('builds the work_order_assigned push payload', () => {
    expect(
      buildWorkOrderAssignedPushBody({
        workOrderId: 'wo-1',
        ticketNumber: 'WO-99',
        technicianIds: ['tech-1', 'tech-2'],
      })
    ).toEqual({
      type: 'work_order_assigned',
      external_user_ids: ['tech-1', 'tech-2'],
      title: 'New Work Order Assigned',
      message: 'Work order #WO-99 has been assigned to you.',
      data: { work_order_id: 'wo-1', ticket_number: 'WO-99' },
    });
  });

  it('maps known push failure codes to existing warning copy', () => {
    expect(workOrderAssignPushWarningFromResponse(500, { code: 'MISSING_SERVICE_ROLE_KEY' })).toMatch(
      /SUPABASE_SERVICE_ROLE_KEY/
    );
    expect(workOrderAssignPushWarningFromResponse(500, { code: 'SERVICE_ROLE_MISMATCH' })).toMatch(
      /does not match/
    );
    expect(workOrderAssignPushWarningFromResponse(502, { hint: 'onesignal down' })).toBe(
      'Assignment saved. Push failed: onesignal down'
    );
    expect(workOrderAssignPushWarningFromResponse(503, {})).toBe('Push failed (503).');
    expect(workOrderAssignPushWarningNoSession()).toMatch(/session unavailable/);
  });
});

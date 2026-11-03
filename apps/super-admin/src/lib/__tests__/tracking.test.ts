import { describe, expect, it } from 'vitest';
import { currentJob, fieldStatusFor, lastSeenAt, laborMinutesFor } from '../tracking';
import type { SuperAdminUser } from '../queries';

const tech: SuperAdminUser = {
  id: 'tech-1',
  name: 'Ada',
  email: 'ada@be-electric.test',
  role: 'technician',
  isActive: true,
  companyId: 'co-1',
  department: 'Field',
};

describe('technician tracking', () => {
  it('marks a started unfinished job as working', () => {
    const status = fieldStatusFor(tech, [
      {
        id: 'wo-1',
        status: 'inProgress',
        startedAt: '2026-10-26T10:00:00.000Z',
        assignedTechnicianIds: ['tech-1'],
      },
    ]);
    expect(status).toBe('working');
  });

  it('marks a paused job as paused', () => {
    const status = fieldStatusFor(tech, [
      {
        id: 'wo-1',
        status: 'inProgress',
        startedAt: '2026-10-26T10:00:00.000Z',
        isPaused: true,
        assignedTechnicianIds: ['tech-1'],
      },
    ]);
    expect(status).toBe('paused');
    expect(currentJob([{ id: 'wo-1', status: 'inProgress', startedAt: '2026-10-26T10:00:00.000Z', isPaused: true, assignedTechnicianIds: ['tech-1'] }], 'tech-1')?.id).toBe(
      'wo-1'
    );
  });

  it('uses the latest operational timestamp as last seen', () => {
    expect(
      lastSeenAt({
        lastLoginAt: '2026-10-26T08:00:00.000Z',
        workOrders: [{ id: 'wo-1', completedAt: '2026-10-26T12:00:00.000Z', assignedTechnicianIds: ['tech-1'] }],
        events: [
          {
            id: 'e1',
            occurred_at: '2026-10-26T11:00:00.000Z',
            client_occurred_at: null,
            actor_user_id: 'tech-1',
            company_id: null,
            work_order_id: 'wo-1',
            event_type: 'wo.work_started',
            entity_type: 'work_order',
            entity_id: 'wo-1',
            payload: {},
            client: {},
          },
        ],
      })
    ).toBe('2026-10-26T12:00:00.000Z');
  });

  it('reads per-technician effort minutes when present', () => {
    expect(
      laborMinutesFor(
        { id: 'wo-1', technicianEffortMinutes: { 'tech-1': 95 }, assignedTechnicianIds: ['tech-1'] },
        'tech-1'
      )
    ).toBe(95);
  });
});

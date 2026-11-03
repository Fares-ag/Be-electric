import { describe, expect, it } from 'vitest';
import { buildTechnicianTimeline } from '../technician-timeline';
import type { TechnicianActivityEvent } from '../activity-events';

describe('buildTechnicianTimeline', () => {
  it('reconstructs start/complete/parts/pm and prefers live events', () => {
    const live: TechnicianActivityEvent[] = [
      {
        id: 'evt-1',
        occurred_at: '2026-10-26T10:00:00.000Z',
        client_occurred_at: null,
        actor_user_id: 'tech-1',
        company_id: 'co-1',
        work_order_id: 'wo-1',
        event_type: 'wo.work_started',
        entity_type: 'work_order',
        entity_id: 'wo-1',
        payload: { note: 'live start' },
        client: {},
      },
    ];

    const timeline = buildTechnicianTimeline({
      technicianId: 'tech-1',
      events: live,
      workOrders: [
        {
          id: 'wo-1',
          ticketNumber: 'WO-100',
          startedAt: '2026-10-26T10:00:12.000Z',
          completedAt: '2026-10-26T12:00:00.000Z',
          assignedTechnicianIds: ['tech-1'],
          activityHistory: [{ at: '2026-10-26T11:00:00.000Z', type: 'paused', note: 'break' }],
        },
      ],
      parts: [
        {
          id: 'pr-1',
          requestedBy: 'tech-1',
          requestedAt: '2026-10-26T11:30:00.000Z',
          workOrderId: 'wo-1',
          status: 'pending',
        },
      ],
      occurrences: [
        {
          id: 'occ-1',
          completedById: 'tech-1',
          completedAt: '2026-10-26T13:00:00.000Z',
          completionNotes: 'filters changed',
        },
      ],
    });

    expect(timeline.some((item) => item.source === 'live' && item.eventType === 'wo.work_started')).toBe(
      true
    );
    expect(timeline.some((item) => item.eventType === 'wo.work_completed')).toBe(true);
    expect(timeline.some((item) => item.eventType === 'wo.work_paused' && item.detail === 'break')).toBe(
      true
    );
    expect(timeline.some((item) => item.eventType === 'parts.request_created')).toBe(true);
    expect(timeline.some((item) => item.eventType === 'pm.occurrence_completed')).toBe(true);
    expect(timeline[0]?.at >= timeline[timeline.length - 1]?.at).toBe(true);
  });

  it('ignores work orders not assigned to the technician', () => {
    const timeline = buildTechnicianTimeline({
      technicianId: 'tech-1',
      events: [],
      workOrders: [
        {
          id: 'wo-2',
          startedAt: '2026-10-26T10:00:00.000Z',
          assignedTechnicianIds: ['tech-2'],
        },
      ],
      parts: [],
      occurrences: [],
    });
    expect(timeline).toHaveLength(0);
  });
});

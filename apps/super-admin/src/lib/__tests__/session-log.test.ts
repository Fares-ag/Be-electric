import { describe, expect, it } from 'vitest';
import { buildAppSessions } from '../session-log';
import type { TechnicianActivityEvent, TimelineItem } from '../activity-events';

function event(partial: Partial<TechnicianActivityEvent>): TechnicianActivityEvent {
  return {
    id: partial.id ?? 'e1',
    occurred_at: partial.occurred_at ?? '2026-10-26T08:00:00.000Z',
    client_occurred_at: null,
    actor_user_id: 'tech-1',
    company_id: null,
    work_order_id: null,
    event_type: partial.event_type ?? 'app.opened',
    entity_type: 'session',
    entity_id: 'tech-1',
    payload: {},
    client: {},
  };
}

describe('buildAppSessions', () => {
  it('pairs live open and close', () => {
    const sessions = buildAppSessions({
      technicianId: 'tech-1',
      events: [
        event({ id: 'o', occurred_at: '2026-10-26T08:00:00.000Z', event_type: 'app.opened' }),
        event({ id: 'c', occurred_at: '2026-10-26T10:00:00.000Z', event_type: 'app.closed' }),
      ],
      timeline: [],
    });
    expect(sessions).toHaveLength(1);
    expect(sessions[0]?.status).toBe('closed');
    expect(sessions[0]?.openedAt).toBe('2026-10-26T08:00:00.000Z');
    expect(sessions[0]?.closedAt).toBe('2026-10-26T10:00:00.000Z');
    expect(sessions[0]?.durationLabel).toBe('2h');
  });

  it('reconstructs an open from lastLoginAt and infers close from later work', () => {
    const timeline: TimelineItem[] = [
      {
        id: 'wo',
        at: '2026-10-26T12:00:00.000Z',
        eventType: 'wo.work_completed',
        title: 'Completed work',
        actorUserId: 'tech-1',
        source: 'reconstructed',
        payload: {},
      },
    ];
    const sessions = buildAppSessions({
      technicianId: 'tech-1',
      events: [],
      timeline,
      lastLoginAt: '2026-10-26T08:00:00.000Z',
    });
    expect(sessions[0]?.status).toBe('inferred');
    expect(sessions[0]?.openedAt).toBe('2026-10-26T08:00:00.000Z');
    expect(sessions[0]?.closedAt).toBe('2026-10-26T12:00:00.000Z');
  });
});

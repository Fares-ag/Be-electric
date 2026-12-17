import { describe, expect, it } from 'vitest';
import {
  ABANDONED_AFTER_MS,
  applyLocation,
  escapeHtml,
  formatSpeed,
  initialsFor,
  locationState,
  locationsById,
  mapLocationRow,
  markerTone,
  STALE_AFTER_MS,
  type TechnicianLocation,
} from '../locations';

const NOW = Date.parse('2026-12-17T10:00:00.000Z');

function row(overrides: Record<string, unknown> = {}): Record<string, unknown> {
  return {
    technician_id: 'tech-1',
    company_id: 'co-1',
    latitude: 25.2854,
    longitude: 51.531,
    accuracy_m: 12.5,
    heading_deg: null,
    speed_mps: 0,
    is_mocked: false,
    on_duty: true,
    shift_started_at: '2026-12-17T07:00:00+00:00',
    shift_ended_at: null,
    recorded_at: '2026-12-17T09:59:30+00:00',
    received_at: '2026-12-17T09:59:31+00:00',
    client: {},
    ...overrides,
  };
}

function location(overrides: Record<string, unknown> = {}): TechnicianLocation {
  const mapped = mapLocationRow(row(overrides));
  if (!mapped) throw new Error('fixture did not map');
  return mapped;
}

describe('mapLocationRow', () => {
  it('maps a REST row', () => {
    const mapped = mapLocationRow(row());
    expect(mapped).toMatchObject({
      technicianId: 'tech-1',
      latitude: 25.2854,
      longitude: 51.531,
      accuracyM: 12.5,
      headingDeg: null,
      onDuty: true,
    });
  });

  it('accepts numeric strings and short Realtime offsets', () => {
    const mapped = mapLocationRow(
      row({ latitude: '25.3', longitude: '51.5', recorded_at: '2026-12-17T09:59:30.123456+00' })
    );
    expect(mapped?.latitude).toBe(25.3);
    expect(locationState(mapped, NOW)).toBe('live');
  });

  it('rejects rows without an id or timestamp', () => {
    expect(mapLocationRow(row({ technician_id: null }))).toBeNull();
    expect(mapLocationRow(row({ recorded_at: null }))).toBeNull();
    expect(mapLocationRow(null)).toBeNull();
  });
});

describe('locationState', () => {
  it('is live when on shift and recent', () => {
    expect(locationState(location(), NOW)).toBe('live');
  });

  it('is stale when on shift but silent for too long', () => {
    const old = new Date(NOW - STALE_AFTER_MS - 1000).toISOString();
    expect(locationState(location({ recorded_at: old }), NOW)).toBe('stale');
  });

  it('treats a shift silent for over 12 hours as over', () => {
    const old = new Date(NOW - ABANDONED_AFTER_MS - 1000).toISOString();
    expect(locationState(location({ recorded_at: old }), NOW)).toBe('off_duty');
  });

  it('is off duty once the shift ended, even with no coordinates', () => {
    expect(
      locationState(location({ on_duty: false, latitude: null, longitude: null }), NOW)
    ).toBe('off_duty');
  });

  it('is none when the technician never shared', () => {
    expect(locationState(undefined, NOW)).toBe('none');
  });
});

describe('applyLocation', () => {
  it('ignores an update older than the one shown', () => {
    const newer = location({ received_at: '2026-12-17T09:59:40+00:00', latitude: 25.4 });
    const older = location({ received_at: '2026-12-17T09:59:20+00:00', latitude: 25.1 });
    const state = applyLocation(locationsById([newer]), older);
    expect(state['tech-1'].latitude).toBe(25.4);
  });

  it('replaces the shown location with a newer one', () => {
    const first = location({ received_at: '2026-12-17T09:59:20+00:00' });
    const ended = location({
      received_at: '2026-12-17T09:59:50+00:00',
      on_duty: false,
      latitude: null,
      longitude: null,
    });
    const state = applyLocation(locationsById([first]), ended);
    expect(state['tech-1'].onDuty).toBe(false);
  });
});

describe('display helpers', () => {
  it('colours by work status only while live', () => {
    expect(markerTone('live', 'working')).toBe('working');
    expect(markerTone('live', 'inactive')).toBe('idle');
    expect(markerTone('stale', 'working')).toBe('stale');
  });

  it('builds initials from names and emails', () => {
    expect(initialsFor('Ada Lovelace')).toBe('AL');
    expect(initialsFor('ada.lovelace@be-electric.test')).toBe('AL');
    expect(initialsFor('Ada')).toBe('A');
    expect(initialsFor('')).toBe('?');
  });

  it('escapes HTML from user-entered names', () => {
    expect(escapeHtml('<img src=x onerror="alert(1)">')).toBe(
      '&lt;img src=x onerror=&quot;alert(1)&quot;&gt;'
    );
  });

  it('formats speed in km/h', () => {
    expect(formatSpeed(0.1)).toBe('Stopped');
    expect(formatSpeed(10)).toBe('36 km/h');
    expect(formatSpeed(null)).toBe('—');
  });
});

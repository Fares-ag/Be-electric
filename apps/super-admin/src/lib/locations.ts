import { parseWhen } from './format';
import type { FieldStatus } from './tracking';

/** Latest position reported by a technician's app (table `technician_locations`). */
export type TechnicianLocation = {
  technicianId: string;
  companyId: string | null;
  latitude: number | null;
  longitude: number | null;
  accuracyM: number | null;
  headingDeg: number | null;
  speedMps: number | null;
  isMocked: boolean;
  onDuty: boolean;
  shiftStartedAt: string | null;
  shiftEndedAt: string | null;
  recordedAt: string;
  receivedAt: string;
};

export type LocationsById = Record<string, TechnicianLocation>;

/**
 * - `live`: on shift and reported within [STALE_AFTER_MS]
 * - `stale`: on shift but silent (app killed, no signal, location turned off)
 * - `off_duty`: ended their shift
 * - `none`: has never shared a location
 */
export type LocationState = 'live' | 'stale' | 'off_duty' | 'none';

/** The app reports about once a minute while on shift. */
export const STALE_AFTER_MS = 5 * 60_000;

/**
 * A shift silent this long was never ended (phone died, app removed).
 * Treat it as over so it doesn't sit on the map as "signal lost" forever.
 */
export const ABANDONED_AFTER_MS = 12 * 60 * 60_000;

export const LOCATION_STATE_LABEL: Record<LocationState, string> = {
  live: 'Live',
  stale: 'Signal lost',
  off_duty: 'Off shift',
  none: 'Not sharing',
};

/** Doha — used until the first technician position arrives. */
export const DEFAULT_MAP_CENTER: [number, number] = [25.2854, 51.531];
export const DEFAULT_MAP_ZOOM = 10;

function toNumber(value: unknown): number | null {
  if (value === null || value === undefined || value === '') return null;
  const n = typeof value === 'number' ? value : Number(value);
  return Number.isFinite(n) ? n : null;
}

function toText(value: unknown): string | null {
  return value === null || value === undefined ? null : String(value);
}

/** Maps a `technician_locations` row (REST or Realtime payload). Returns null for unusable rows. */
export function mapLocationRow(row: Record<string, unknown> | null | undefined): TechnicianLocation | null {
  if (!row) return null;
  const technicianId = toText(row.technician_id);
  const recordedAt = toText(row.recorded_at);
  if (!technicianId || !recordedAt) return null;
  return {
    technicianId,
    companyId: toText(row.company_id),
    latitude: toNumber(row.latitude),
    longitude: toNumber(row.longitude),
    accuracyM: toNumber(row.accuracy_m),
    headingDeg: toNumber(row.heading_deg),
    speedMps: toNumber(row.speed_mps),
    isMocked: row.is_mocked === true,
    onDuty: row.on_duty === true,
    shiftStartedAt: toText(row.shift_started_at),
    shiftEndedAt: toText(row.shift_ended_at),
    recordedAt,
    receivedAt: toText(row.received_at) ?? recordedAt,
  };
}

export function hasPosition(
  location: TechnicianLocation | null | undefined
): location is TechnicianLocation & { latitude: number; longitude: number } {
  return (
    !!location &&
    typeof location.latitude === 'number' &&
    typeof location.longitude === 'number'
  );
}

export function locationState(
  location: TechnicianLocation | null | undefined,
  now: number = Date.now()
): LocationState {
  if (!location) return 'none';
  if (!location.onDuty) return 'off_duty';
  const at = parseWhen(location.recordedAt);
  if (!at || !hasPosition(location)) return 'stale';
  const silentFor = now - at.getTime();
  if (silentFor > ABANDONED_AFTER_MS) return 'off_duty';
  return silentFor > STALE_AFTER_MS ? 'stale' : 'live';
}

/** Applies one row to the map state, ignoring updates older than what is already shown. */
export function applyLocation(current: LocationsById, next: TechnicianLocation): LocationsById {
  const existing = current[next.technicianId];
  if (existing) {
    const existingAt = parseWhen(existing.receivedAt)?.getTime() ?? 0;
    const nextAt = parseWhen(next.receivedAt)?.getTime() ?? 0;
    if (nextAt < existingAt) return current;
  }
  return { ...current, [next.technicianId]: next };
}

export function locationsById(rows: TechnicianLocation[]): LocationsById {
  return rows.reduce<LocationsById>((acc, row) => applyLocation(acc, row), {});
}

export type MarkerTone = 'working' | 'paused' | 'assigned' | 'idle' | 'stale';

/** Marker colour: the technician's work status while live, grey once the signal is lost. */
export function markerTone(state: LocationState, fieldStatus: FieldStatus): MarkerTone {
  if (state !== 'live') return 'stale';
  if (fieldStatus === 'inactive') return 'idle';
  return fieldStatus;
}

export function initialsFor(name: string | null | undefined): string {
  const parts = String(name ?? '')
    .split('@')[0]
    .trim()
    .split(/[\s._-]+/)
    .filter(Boolean);
  if (parts.length === 0) return '?';
  const first = parts[0][0] ?? '';
  const last = parts.length > 1 ? parts[parts.length - 1][0] ?? '' : '';
  return (first + last).toUpperCase();
}

/** Leaflet tooltips and icons take HTML strings; names come from user data. */
export function escapeHtml(value: string): string {
  return value
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

export function formatAccuracy(meters: number | null | undefined): string {
  if (meters === null || meters === undefined) return '—';
  return `±${Math.round(meters)} m`;
}

export function formatSpeed(mps: number | null | undefined): string {
  if (mps === null || mps === undefined) return '—';
  const kmh = mps * 3.6;
  return kmh < 1 ? 'Stopped' : `${Math.round(kmh)} km/h`;
}

const STATE_ORDER: Record<LocationState, number> = { live: 0, stale: 1, off_duty: 2, none: 3 };

export function compareByState(a: LocationState, b: LocationState): number {
  return STATE_ORDER[a] - STATE_ORDER[b];
}

/**
 * Reporting periods: presets, the matching previous period (for "vs previous"
 * deltas), and the time buckets a trend chart groups by.
 */

export type PeriodPreset = '7d' | '30d' | '90d' | 'mtd' | 'last_month' | 'qtd' | 'ytd' | 'custom';

export const PERIOD_PRESETS: Array<{ id: PeriodPreset; label: string }> = [
  { id: '7d', label: 'Last 7 days' },
  { id: '30d', label: 'Last 30 days' },
  { id: '90d', label: 'Last 90 days' },
  { id: 'mtd', label: 'Month to date' },
  { id: 'last_month', label: 'Last month' },
  { id: 'qtd', label: 'Quarter to date' },
  { id: 'ytd', label: 'Year to date' },
  { id: 'custom', label: 'Custom range' },
];

export type Bucket = 'day' | 'week' | 'month';

export type Period = {
  preset: PeriodPreset;
  /** Inclusive start (local midnight). */
  from: Date;
  /** Exclusive end. */
  to: Date;
  label: string;
  previous: { from: Date; to: Date };
  bucket: Bucket;
};

const DAY_MS = 86_400_000;

function startOfDay(date: Date): Date {
  return new Date(date.getFullYear(), date.getMonth(), date.getDate());
}

function addDays(date: Date, days: number): Date {
  return new Date(date.getFullYear(), date.getMonth(), date.getDate() + days);
}

/** Parses `YYYY-MM-DD` as a local date; null when invalid. */
export function parseDateInput(value: string | null | undefined): Date | null {
  if (!value || !/^\d{4}-\d{2}-\d{2}$/.test(value)) return null;
  const [y, m, d] = value.split('-').map(Number);
  const date = new Date(y, m - 1, d);
  return date.getFullYear() === y && date.getMonth() === m - 1 && date.getDate() === d ? date : null;
}

export function toDateInput(date: Date): string {
  const y = date.getFullYear();
  const m = String(date.getMonth() + 1).padStart(2, '0');
  const d = String(date.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

function bucketFor(from: Date, to: Date): Bucket {
  const days = Math.round((to.getTime() - from.getTime()) / DAY_MS);
  if (days <= 31) return 'day';
  if (days <= 120) return 'week';
  return 'month';
}

const DATE_FMT: Intl.DateTimeFormatOptions = { day: 'numeric', month: 'short', year: 'numeric' };

export function formatRange(from: Date, toExclusive: Date): string {
  const last = addDays(toExclusive, -1);
  const a = from.toLocaleDateString('en-GB', DATE_FMT);
  const b = last.toLocaleDateString('en-GB', DATE_FMT);
  return a === b ? a : `${a} – ${b}`;
}

export function resolvePeriod(
  preset: PeriodPreset,
  now: Date = new Date(),
  custom?: { from?: string | null; to?: string | null }
): Period {
  const today = startOfDay(now);
  const tomorrow = addDays(today, 1);
  let from: Date;
  let to: Date = tomorrow;

  switch (preset) {
    case '7d':
      from = addDays(tomorrow, -7);
      break;
    case '90d':
      from = addDays(tomorrow, -90);
      break;
    case 'mtd':
      from = new Date(today.getFullYear(), today.getMonth(), 1);
      break;
    case 'last_month':
      from = new Date(today.getFullYear(), today.getMonth() - 1, 1);
      to = new Date(today.getFullYear(), today.getMonth(), 1);
      break;
    case 'qtd':
      from = new Date(today.getFullYear(), Math.floor(today.getMonth() / 3) * 3, 1);
      break;
    case 'ytd':
      from = new Date(today.getFullYear(), 0, 1);
      break;
    case 'custom': {
      const a = parseDateInput(custom?.from);
      const b = parseDateInput(custom?.to);
      if (a && b && a.getTime() <= b.getTime()) {
        from = a;
        to = addDays(b, 1);
        break;
      }
      // Invalid custom input falls back to the default window.
      return resolvePeriod('30d', now);
    }
    case '30d':
    default:
      from = addDays(tomorrow, -30);
      break;
  }

  const length = to.getTime() - from.getTime();
  const previous =
    preset === 'last_month'
      ? { from: new Date(from.getFullYear(), from.getMonth() - 1, 1), to: from }
      : { from: new Date(from.getTime() - length), to: from };

  const presetLabel = PERIOD_PRESETS.find((item) => item.id === preset)?.label ?? 'Custom range';
  return {
    preset,
    from,
    to,
    label: preset === 'custom' ? formatRange(from, to) : `${presetLabel} (${formatRange(from, to)})`,
    previous,
    bucket: bucketFor(from, to),
  };
}

export function inRange(iso: string | null | undefined, from: Date, to: Date): boolean {
  if (!iso) return false;
  const t = new Date(iso).getTime();
  return !Number.isNaN(t) && t >= from.getTime() && t < to.getTime();
}

function startOfWeek(date: Date): Date {
  // Weeks start on Sunday (Qatar working week).
  const day = startOfDay(date);
  return addDays(day, -day.getDay());
}

export function bucketStart(date: Date, bucket: Bucket): Date {
  if (bucket === 'month') return new Date(date.getFullYear(), date.getMonth(), 1);
  if (bucket === 'week') return startOfWeek(date);
  return startOfDay(date);
}

export function bucketKey(date: Date, bucket: Bucket): string {
  return toDateInput(bucketStart(date, bucket));
}

export function bucketLabel(start: Date, bucket: Bucket): string {
  if (bucket === 'month') return start.toLocaleDateString('en-GB', { month: 'short', year: '2-digit' });
  return start.toLocaleDateString('en-GB', { day: 'numeric', month: 'short' });
}

/** Every bucket from the period start to its end, in order. */
export function bucketsFor(period: Pick<Period, 'from' | 'to' | 'bucket'>): Array<{ key: string; label: string; start: Date }> {
  const out: Array<{ key: string; label: string; start: Date }> = [];
  let cursor = bucketStart(period.from, period.bucket);
  let guard = 0;
  while (cursor.getTime() < period.to.getTime() && guard < 400) {
    out.push({ key: toDateInput(cursor), label: bucketLabel(cursor, period.bucket), start: cursor });
    cursor =
      period.bucket === 'month'
        ? new Date(cursor.getFullYear(), cursor.getMonth() + 1, 1)
        : addDays(cursor, period.bucket === 'week' ? 7 : 1);
    guard += 1;
  }
  return out;
}

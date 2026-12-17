import { format, formatDistanceToNow, parseISO } from 'date-fns';

export function parseWhen(value?: string | null): Date | null {
  if (!value) return null;
  const date = parseISO(value);
  return Number.isNaN(date.getTime()) ? null : date;
}

/** Short, table-friendly timestamp: "17 Dec, 2:39 PM" (year added when it isn't this year). */
export function formatWhen(value?: string | null): string {
  const date = parseWhen(value);
  if (!date) return value || '—';
  const sameYear = date.getFullYear() === new Date().getFullYear();
  return format(date, sameYear ? 'd MMM, h:mm a' : 'd MMM yyyy, h:mm a');
}

export function formatAgo(value?: string | null): string {
  const date = parseWhen(value);
  return date ? formatDistanceToNow(date, { addSuffix: true }) : value || '—';
}

export function formatDuration(start?: string | null, end?: string | null): string {
  const from = parseWhen(start);
  if (!from) return '—';
  const to = parseWhen(end) ?? new Date();
  const minutes = Math.max(0, Math.round((to.getTime() - from.getTime()) / 60_000));
  return formatMinutes(minutes);
}

export function formatMinutes(minutes?: number | null): string {
  if (minutes == null || Number.isNaN(minutes)) return '—';
  const abs = Math.max(0, Math.round(minutes));
  if (abs < 60) return `${abs}m`;
  const hours = Math.floor(abs / 60);
  const rest = abs % 60;
  return rest ? `${hours}h ${rest}m` : `${hours}h`;
}

export function latestTimestamp(values: Array<string | null | undefined>): string | null {
  return (
    values
      .filter((value): value is string => !!value && !!parseWhen(value))
      .sort((a, b) => b.localeCompare(a))[0] ?? null
  );
}

export function displayName(user?: { name?: string | null; email?: string | null } | null): string {
  return user?.name || user?.email || '—';
}

export function summarizeParts(value: unknown): string {
  if (!value) return '—';
  if (Array.isArray(value)) {
    const parts = value.map((item) => {
      if (typeof item === 'string') return item;
      if (item && typeof item === 'object') {
        const row = item as { name?: string; quantity?: number; sku?: string; unit?: string };
        const qty = row.quantity != null ? `×${row.quantity}` : '';
        return [row.name || row.sku || 'Part', qty].filter(Boolean).join(' ');
      }
      return String(item);
    });
    return parts.filter(Boolean).join(', ') || '—';
  }
  if (typeof value === 'object') return JSON.stringify(value);
  return String(value);
}

const QAR = new Intl.NumberFormat('en-QA', { style: 'currency', currency: 'QAR', maximumFractionDigits: 0 });
const NUMBER = new Intl.NumberFormat('en-GB');

export function formatNumber(value?: number | null): string {
  return value == null || Number.isNaN(value) ? '—' : NUMBER.format(value);
}

export function formatCurrency(value?: number | null): string {
  return value == null || Number.isNaN(value) ? '—' : QAR.format(value);
}

export function formatPercent(ratio?: number | null): string {
  return ratio == null || Number.isNaN(ratio) ? '—' : `${Math.round(ratio * 100)}%`;
}

/** 0.4 → "24m", 5.5 → "5.5h", 50 → "2.1d". */
export function formatHours(hours?: number | null): string {
  if (hours == null || Number.isNaN(hours)) return '—';
  if (hours < 1) return `${Math.max(1, Math.round(hours * 60))}m`;
  if (hours < 48) return `${hours < 10 ? hours.toFixed(1).replace(/\.0$/, '') : Math.round(hours)}h`;
  const days = hours / 24;
  return `${days < 10 ? days.toFixed(1).replace(/\.0$/, '') : Math.round(days)}d`;
}

export function formatDate(value?: string | null): string {
  const date = parseWhen(value);
  return date ? format(date, 'd MMM yyyy') : '—';
}

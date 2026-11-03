import { formatDistanceToNow, parseISO } from 'date-fns';

export function parseWhen(value?: string | null): Date | null {
  if (!value) return null;
  const date = parseISO(value);
  return Number.isNaN(date.getTime()) ? null : date;
}

export function formatWhen(value?: string | null): string {
  const date = parseWhen(value);
  return date ? date.toLocaleString() : value || '—';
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

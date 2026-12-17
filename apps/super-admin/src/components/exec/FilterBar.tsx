'use client';

import { RefreshCw } from 'lucide-react';
import { cn } from '@/lib/utils';
import { formatAgo } from '@/lib/format';
import { PERIOD_PRESETS, toDateInput, type Period, type PeriodPreset } from '@/lib/period';

const FIELD =
  'h-9 rounded-lg border border-border bg-card px-3 text-sm text-foreground shadow-sm transition-colors hover:border-stone-300 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary/40';

export function FilterBar({
  preset,
  period,
  companyId,
  companies,
  onChange,
  fetchedAt,
  onRefresh,
  refreshing,
  showCompany = true,
  className,
}: {
  preset: PeriodPreset;
  period: Period;
  companyId: string | null;
  companies: Array<{ id: string; name: string }>;
  onChange: (patch: Record<string, string | null>) => void;
  fetchedAt?: string;
  onRefresh?: () => void;
  refreshing?: boolean;
  showCompany?: boolean;
  className?: string;
}) {
  const lastDay = new Date(period.to.getFullYear(), period.to.getMonth(), period.to.getDate() - 1);
  return (
    <div
      className={cn(
        'mb-6 flex flex-wrap items-end gap-x-3 gap-y-3 rounded-xl border border-border bg-card p-3 shadow-card print:hidden sm:p-4',
        className
      )}
    >
      <label className="flex min-w-[10rem] flex-1 flex-col gap-1 sm:flex-none">
        <span className="text-xs font-medium text-muted-foreground">Period</span>
        <select
          className={FIELD}
          value={preset}
          onChange={(event) => {
            const next = event.target.value as PeriodPreset;
            onChange(
              next === 'custom'
                ? { period: next, from: toDateInput(period.from), to: toDateInput(lastDay) }
                : { period: next === '30d' ? null : next, from: null, to: null }
            );
          }}
        >
          {PERIOD_PRESETS.map((item) => (
            <option key={item.id} value={item.id}>
              {item.label}
            </option>
          ))}
        </select>
      </label>

      {preset === 'custom' ? (
        <>
          <label className="flex flex-col gap-1">
            <span className="text-xs font-medium text-muted-foreground">From</span>
            <input
              type="date"
              className={FIELD}
              value={toDateInput(period.from)}
              max={toDateInput(lastDay)}
              onChange={(event) => event.target.value && onChange({ from: event.target.value })}
            />
          </label>
          <label className="flex flex-col gap-1">
            <span className="text-xs font-medium text-muted-foreground">To</span>
            <input
              type="date"
              className={FIELD}
              value={toDateInput(lastDay)}
              min={toDateInput(period.from)}
              onChange={(event) => event.target.value && onChange({ to: event.target.value })}
            />
          </label>
        </>
      ) : null}

      {showCompany ? (
        <label className="flex min-w-[12rem] flex-1 flex-col gap-1 sm:max-w-xs">
          <span className="text-xs font-medium text-muted-foreground">Client</span>
          <select
            className={FIELD}
            value={companyId ?? ''}
            onChange={(event) => onChange({ company: event.target.value || null })}
          >
            <option value="">All clients</option>
            {companies.map((company) => (
              <option key={company.id} value={company.id}>
                {company.name}
              </option>
            ))}
          </select>
        </label>
      ) : null}

      <div className="flex w-full items-center justify-between gap-3 sm:ml-auto sm:w-auto sm:justify-end">
        {fetchedAt ? (
          <span className="text-xs text-muted-foreground">Data from {formatAgo(fetchedAt)}</span>
        ) : null}
        {onRefresh ? (
          <button
            type="button"
            onClick={onRefresh}
            disabled={refreshing}
            className="inline-flex h-9 items-center gap-2 rounded-lg border border-border bg-card px-3 text-sm font-medium text-foreground transition-colors hover:bg-muted disabled:opacity-60"
          >
            <RefreshCw className={cn('h-4 w-4', refreshing && 'animate-spin motion-reduce:animate-none')} aria-hidden />
            Refresh
          </button>
        ) : null}
      </div>
    </div>
  );
}

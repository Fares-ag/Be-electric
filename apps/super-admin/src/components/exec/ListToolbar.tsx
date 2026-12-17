'use client';

import { Download, Search } from 'lucide-react';
import { cn } from '@/lib/utils';

export const FIELD_CLASS =
  'h-9 rounded-lg border border-border bg-card px-3 text-sm text-foreground shadow-sm transition-colors hover:border-stone-300 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary/40';

export type ToolbarSelect = {
  id: string;
  label: string;
  value: string;
  options: Array<{ value: string; label: string }>;
  onChange: (value: string) => void;
};

/** Search + filters in one row above a list, a result count, and a CSV export. */
export function ListToolbar({
  search,
  onSearch,
  searchPlaceholder = 'Search',
  selects = [],
  count,
  total,
  onExport,
  className,
}: {
  search: string;
  onSearch: (value: string) => void;
  searchPlaceholder?: string;
  selects?: ToolbarSelect[];
  count: number;
  total: number;
  onExport?: () => void;
  className?: string;
}) {
  return (
    <div className={cn('mb-4 space-y-3', className)}>
      <div className="flex flex-wrap items-end gap-3">
        <label className="flex min-w-[12rem] flex-[2_1_14rem] flex-col gap-1">
          <span className="text-xs font-medium text-muted-foreground">Search</span>
          <span className="relative">
            <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" aria-hidden />
            <input
              type="search"
              value={search}
              onChange={(event) => onSearch(event.target.value)}
              placeholder={searchPlaceholder}
              className={cn(FIELD_CLASS, 'w-full pl-9')}
            />
          </span>
        </label>
        {selects.map((select) => (
          <label key={select.id} className="flex min-w-[9rem] flex-[1_1_9rem] flex-col gap-1 sm:flex-none">
            <span className="text-xs font-medium text-muted-foreground">{select.label}</span>
            <select className={FIELD_CLASS} value={select.value} onChange={(event) => select.onChange(event.target.value)}>
              {select.options.map((option) => (
                <option key={option.value} value={option.value}>
                  {option.label}
                </option>
              ))}
            </select>
          </label>
        ))}
      </div>
      <div className="flex items-center justify-between gap-3">
        <p className="text-xs text-muted-foreground" aria-live="polite">
          {count === total ? `${total.toLocaleString()} total` : `${count.toLocaleString()} of ${total.toLocaleString()}`}
        </p>
        {onExport ? (
          <button
            type="button"
            onClick={onExport}
            disabled={count === 0}
            className="inline-flex h-8 items-center gap-2 rounded-lg border border-border bg-card px-3 text-xs font-medium text-foreground transition-colors hover:bg-muted disabled:opacity-50"
          >
            <Download className="h-3.5 w-3.5" aria-hidden />
            Export CSV
          </button>
        ) : null}
      </div>
    </div>
  );
}

export function matchesSearch(query: string, values: Array<string | null | undefined>): boolean {
  const needle = query.trim().toLowerCase();
  if (!needle) return true;
  return values.some((value) => value && value.toLowerCase().includes(needle));
}

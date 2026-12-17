import Link from 'next/link';
import { cn } from '@/lib/utils';
import type { Ranked } from '@/lib/analytics';

/**
 * Ranked horizontal bars in one hue: the length is the value, the label and the
 * number sit beside the bar in text colours. Used instead of pie charts.
 */
export function BarList({
  items,
  formatValue = (value) => String(value),
  hrefFor,
  emptyLabel = 'Nothing in this period.',
  max: maxOverride,
  limit,
  className,
}: {
  items: Ranked[];
  formatValue?: (value: number) => string;
  hrefFor?: (item: Ranked) => string | undefined;
  emptyLabel?: string;
  max?: number;
  limit?: number;
  className?: string;
}) {
  const shown = limit ? items.slice(0, limit) : items;
  const max = maxOverride ?? Math.max(0, ...shown.map((item) => item.value));
  if (!shown.length || max === 0) {
    return <p className={cn('py-6 text-center text-sm text-muted-foreground', className)}>{emptyLabel}</p>;
  }
  return (
    <ul className={cn('space-y-3', className)}>
      {shown.map((item) => {
        const width = max > 0 ? Math.max(item.value > 0 ? 2 : 0, (item.value / max) * 100) : 0;
        const href = hrefFor?.(item);
        const row = (
          <>
            <div className="flex items-baseline justify-between gap-3 text-sm">
              <span className="min-w-0 truncate text-foreground" title={item.label}>
                {item.label}
              </span>
              <span className="shrink-0 font-medium tabular-nums text-foreground">{formatValue(item.value)}</span>
            </div>
            <div className="mt-1.5 h-2.5 w-full overflow-hidden rounded-[4px] bg-stone-100 print:border print:border-stone-200">
              <div
                className="h-full rounded-[4px] bg-primary print:[-webkit-print-color-adjust:exact] print:[print-color-adjust:exact]"
                style={{ width: `${width}%` }}
              />
            </div>
          </>
        );
        return (
          <li key={item.key || item.label}>
            {href ? (
              <Link
                href={href}
                className="-mx-2 block rounded-lg px-2 py-1 transition-colors hover:bg-accent/40 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary/40"
              >
                {row}
              </Link>
            ) : (
              row
            )}
          </li>
        );
      })}
    </ul>
  );
}

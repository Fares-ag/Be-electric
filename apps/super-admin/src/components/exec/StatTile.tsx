import { ArrowDownRight, ArrowUpRight, Minus } from 'lucide-react';
import Link from 'next/link';
import { cn } from '@/lib/utils';
import type { Delta } from '@/lib/analytics';

/**
 * One headline number. The change against the previous period reads as an
 * arrow plus words, so direction never depends on colour alone. `goodWhen`
 * says which direction is good news for this metric.
 */
export function StatTile({
  label,
  value,
  hint,
  delta,
  goodWhen = 'up',
  formatChange,
  href,
  className,
}: {
  label: string;
  value: string;
  hint?: string;
  delta?: Delta | null;
  goodWhen?: 'up' | 'down' | 'neither';
  formatChange?: (change: number) => string;
  href?: string;
  className?: string;
}) {
  const content = (
    <>
      <p className="text-[11px] font-semibold uppercase leading-4 tracking-wider text-muted-foreground">{label}</p>
      <p className="mt-auto pt-2 font-display text-2xl font-semibold tracking-tight text-foreground sm:text-[1.75rem]">
        {value}
      </p>
      {delta ? <DeltaLine delta={delta} goodWhen={goodWhen} formatChange={formatChange} /> : null}
      {hint ? <p className="mt-0.5 truncate text-xs text-muted-foreground">{hint}</p> : null}
    </>
  );
  const classes = cn(
    'flex min-w-0 flex-col rounded-xl border border-border bg-card p-4 text-card-foreground shadow-card break-inside-avoid sm:p-5',
    href && 'transition-colors hover:border-primary/30 hover:bg-accent/30 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary/40',
    className
  );
  return href ? (
    <Link href={href} className={classes}>
      {content}
    </Link>
  ) : (
    <div className={classes}>{content}</div>
  );
}

export function DeltaLine({
  delta,
  goodWhen = 'up',
  formatChange,
}: {
  delta: Delta;
  goodWhen?: 'up' | 'down' | 'neither';
  formatChange?: (change: number) => string;
}) {
  const direction = delta.change > 0 ? 'up' : delta.change < 0 ? 'down' : 'flat';
  const tone =
    direction === 'flat' || goodWhen === 'neither'
      ? 'text-muted-foreground'
      : direction === goodWhen
        ? 'text-[#006c10]'
        : 'text-[#b42318]';
  const Icon = direction === 'up' ? ArrowUpRight : direction === 'down' ? ArrowDownRight : Minus;
  const amount =
    direction === 'flat'
      ? 'No change'
      : formatChange
        ? `${delta.change > 0 ? '+' : '−'}${formatChange(Math.abs(delta.change))}`
        : delta.pct != null
          ? `${delta.change > 0 ? '+' : '−'}${Math.abs(Math.round(delta.pct * 100))}%`
          : `${delta.change > 0 ? '+' : '−'}${Math.abs(delta.change)}`;
  return (
    <p className={cn('mt-1 flex items-center gap-1 text-xs font-medium', tone)}>
      <Icon className="h-3.5 w-3.5 shrink-0" aria-hidden />
      <span>
        {amount}
        <span className="font-normal text-muted-foreground"> vs previous period</span>
      </span>
    </p>
  );
}

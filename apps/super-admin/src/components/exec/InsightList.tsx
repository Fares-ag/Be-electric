import Link from 'next/link';
import { AlertOctagon, AlertTriangle, ChevronRight, Info, CheckCircle2 } from 'lucide-react';
import type { Insight } from '@/lib/analytics';
import { cn } from '@/lib/utils';

const TONE = {
  critical: { icon: AlertOctagon, color: 'text-[#dc3c3d]', label: 'Critical' },
  warning: { icon: AlertTriangle, color: 'text-[#d99a06]', label: 'Warning' },
  info: { icon: Info, color: 'text-sky-700', label: 'Note' },
} as const;

/** "Needs attention" list: status icon + written severity, never colour alone. */
export function InsightList({
  items,
  columns = false,
  className,
}: {
  items: Insight[];
  /** Two columns from the lg breakpoint, for a full-width card. */
  columns?: boolean;
  className?: string;
}) {
  if (!items.length) {
    return (
      <div className={cn('flex items-center gap-3 py-6 text-sm text-muted-foreground', className)}>
        <CheckCircle2 className="h-5 w-5 text-primary" aria-hidden />
        Nothing needs attention right now.
      </div>
    );
  }
  return (
    <ul
      className={cn(
        columns ? 'grid grid-cols-1 gap-x-8 lg:grid-cols-2 [&>li]:border-b [&>li]:border-border' : 'divide-y divide-border',
        className
      )}
    >
      {items.map((item) => {
        const tone = TONE[item.tone];
        const Icon = tone.icon;
        const body = (
          <div className="flex items-start gap-3 py-3">
            <Icon className={cn('mt-0.5 h-[1.125rem] w-[1.125rem] shrink-0', tone.color)} aria-hidden />
            <div className="min-w-0 flex-1">
              <p className="text-sm font-medium text-foreground">
                <span className="sr-only">{tone.label}: </span>
                {item.title}
              </p>
              <p className="mt-0.5 text-sm text-muted-foreground">{item.detail}</p>
            </div>
            {item.href ? <ChevronRight className="mt-0.5 h-4 w-4 shrink-0 text-muted-foreground print:hidden" aria-hidden /> : null}
          </div>
        );
        return (
          <li key={item.title} className="break-inside-avoid">
            {item.href ? (
              <Link
                href={item.href}
                className="-mx-2 block rounded-lg px-2 transition-colors hover:bg-accent/40 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary/40"
              >
                {body}
              </Link>
            ) : (
              body
            )}
          </li>
        );
      })}
    </ul>
  );
}

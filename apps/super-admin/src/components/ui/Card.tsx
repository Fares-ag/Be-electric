import { cn } from '@/lib/utils';

export function Card({ className, ...props }: React.HTMLAttributes<HTMLDivElement>) {
  return (
    <div
      className={cn(
        'rounded-xl border border-border bg-card p-4 text-card-foreground shadow-card sm:p-6',
        className
      )}
      {...props}
    />
  );
}

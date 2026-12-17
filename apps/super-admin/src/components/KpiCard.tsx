import { Card } from '@/components/ui/Card';

export function KpiCard({
  label,
  value,
  hint,
}: {
  label: string;
  value: string | number;
  hint?: string;
}) {
  return (
    <Card className="flex min-w-0 flex-col p-4 sm:p-5">
      <p className="text-[11px] font-semibold uppercase leading-4 tracking-wider text-muted-foreground">
        {label}
      </p>
      <p className="mt-auto pt-2 font-display text-2xl font-semibold tracking-tight text-foreground sm:text-[1.75rem]">
        {value}
      </p>
      {hint ? <p className="mt-0.5 truncate text-xs text-muted-foreground">{hint}</p> : null}
    </Card>
  );
}

'use client';

import Image from 'next/image';
import Link from 'next/link';
import { format } from 'date-fns';
import { ArrowLeft, Download, Printer } from 'lucide-react';
import beElectricLogo from '@/app/assets/beElectricLogo.png';
import { downloadCsv, slugify, type CsvCell } from '@/lib/csv';
import { cn } from '@/lib/utils';

export type CsvSpec = { label: string; filename: string; headers: string[]; rows: CsvCell[][] };

/**
 * The printable frame every report shares: toolbar (screen only), branded
 * header with scope and generation time, body, and a confidentiality footer.
 * "Save as PDF" is the browser's print dialog, styled by the print CSS.
 */
export function ReportShell({
  title,
  scopeLabel,
  generatedAt,
  filters,
  csv,
  children,
}: {
  title: string;
  scopeLabel: string;
  generatedAt: Date;
  filters: React.ReactNode;
  csv: CsvSpec[];
  children: React.ReactNode;
}) {
  const stamp = format(generatedAt, 'yyyy-MM-dd');
  return (
    <div>
      <div className="mb-4 flex flex-wrap items-center justify-between gap-3 print:hidden">
        <Link
          href="/reports"
          className="inline-flex items-center gap-1.5 text-sm font-medium text-muted-foreground transition-colors hover:text-foreground"
        >
          <ArrowLeft className="h-4 w-4" aria-hidden />
          All reports
        </Link>
        <div className="flex flex-wrap items-center gap-2">
          {csv.map((spec) => (
            <button
              key={spec.label}
              type="button"
              onClick={() => downloadCsv(`${slugify(spec.filename)}-${stamp}`, spec.headers, spec.rows)}
              className="inline-flex h-9 items-center gap-2 rounded-lg border border-border bg-card px-3 text-sm font-medium text-foreground transition-colors hover:bg-muted"
            >
              <Download className="h-4 w-4" aria-hidden />
              {spec.label}
            </button>
          ))}
          <button
            type="button"
            onClick={() => window.print()}
            className="inline-flex h-9 items-center gap-2 rounded-lg bg-primary px-4 text-sm font-medium text-primary-foreground shadow-button-primary transition-colors hover:bg-primary-hover"
          >
            <Printer className="h-4 w-4" aria-hidden />
            Print / Save PDF
          </button>
        </div>
      </div>

      {filters}

      <article className="report rounded-xl border border-border bg-card p-5 shadow-card sm:p-8 lg:p-10 print:rounded-none print:border-0 print:p-0 print:shadow-none">
        <header className="mb-8 flex flex-col gap-4 border-b border-border pb-6 sm:flex-row sm:items-start sm:justify-between">
          <div className="flex items-center gap-3">
            <Image src={beElectricLogo} alt="Be Electric" className="h-9 w-auto object-contain" priority />
          </div>
          <div className="sm:text-right">
            <h1 className="font-display text-xl font-semibold tracking-tight text-foreground sm:text-2xl">{title}</h1>
            <p className="mt-1 text-sm text-foreground">{scopeLabel}</p>
            <p className="mt-0.5 text-xs text-muted-foreground">Generated {format(generatedAt, 'd MMM yyyy, h:mm a')}</p>
          </div>
        </header>
        <div className="space-y-10">{children}</div>
        <footer className="mt-10 border-t border-border pt-4 text-xs text-muted-foreground">
          Be Electric · Generated from the super admin portal · Confidential, for internal use
        </footer>
      </article>
    </div>
  );
}

export function ReportSection({
  title,
  description,
  children,
  avoidBreak = false,
  className,
}: {
  title: string;
  description?: string;
  children: React.ReactNode;
  avoidBreak?: boolean;
  className?: string;
}) {
  return (
    <section className={cn(avoidBreak && 'break-inside-avoid', className)}>
      <h2 className="font-display text-base font-semibold tracking-tight text-foreground sm:text-lg">{title}</h2>
      {description ? <p className="mt-0.5 max-w-3xl text-sm text-muted-foreground">{description}</p> : null}
      <div className="mt-4">{children}</div>
    </section>
  );
}

/** Plain report table: no card chrome, prints cleanly, numbers right-aligned. */
export function ReportTable({
  columns,
  rows,
  empty,
  limit = 500,
}: {
  columns: Array<string | { label: string; align?: 'right'; wrap?: boolean }>;
  rows: React.ReactNode[][];
  empty: string;
  limit?: number;
}) {
  if (!rows.length) {
    return <p className="rounded-lg bg-stone-50 px-4 py-6 text-center text-sm text-muted-foreground">{empty}</p>;
  }
  const specs = columns.map((column) => (typeof column === 'string' ? { label: column } : column));
  const shown = rows.slice(0, limit);
  return (
    <div>
      <div className="table-scroll-x overflow-x-auto rounded-lg border border-border print:overflow-visible">
        <table className="table-modern report-table">
          <thead>
            <tr>
              {specs.map((column) => (
                <th key={column.label} scope="col" className={cn('align' in column && column.align === 'right' && 'text-right')}>
                  {column.label}
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {shown.map((row, index) => (
              <tr key={index}>
                {row.map((cell, cellIndex) => {
                  const column = specs[cellIndex] as { align?: string; wrap?: boolean } | undefined;
                  return (
                    <td
                      key={cellIndex}
                      className={cn(
                        column?.align === 'right' && 'text-right tabular-nums',
                        column?.wrap && 'min-w-[14rem] whitespace-normal'
                      )}
                    >
                      {cell}
                    </td>
                  );
                })}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      {rows.length > shown.length ? (
        <p className="mt-2 text-xs text-muted-foreground">
          Showing the first {shown.length.toLocaleString()} of {rows.length.toLocaleString()} rows. The CSV download has all of them.
        </p>
      ) : null}
    </div>
  );
}

/** Two- to four-up grid of headline figures that keeps together on paper. */
export function FigureGrid({ children, className }: { children: React.ReactNode; className?: string }) {
  return (
    <div className={cn('grid grid-cols-2 gap-3 break-inside-avoid sm:gap-4 lg:grid-cols-4 print:grid-cols-4', className)}>
      {children}
    </div>
  );
}

export function Figure({ label, value, hint }: { label: string; value: string; hint?: string }) {
  return (
    <div className="min-w-0 rounded-lg border border-border px-4 py-3">
      <p className="text-[11px] font-semibold uppercase leading-4 tracking-wider text-muted-foreground">{label}</p>
      <p className="mt-1 font-display text-xl font-semibold tracking-tight text-foreground">{value}</p>
      {hint ? <p className="mt-0.5 text-xs text-muted-foreground">{hint}</p> : null}
    </div>
  );
}

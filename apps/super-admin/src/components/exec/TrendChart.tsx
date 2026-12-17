'use client';

import { useEffect, useMemo, useRef, useState } from 'react';
import { cn } from '@/lib/utils';

export type TrendSeries = { key: string; label: string; color: string; values: number[] };

/** Validated pair (CVD ΔE 24, normal-vision ΔE 25, ≥3:1 on white): created blue, completed green. */
export const SERIES_COLORS = { created: '#257de0', completed: '#15803d' } as const;

const HEIGHT = 240;
const PAD = { top: 12, right: 84, bottom: 28, left: 36 };
const GRID = '#e7e7e7';
const BASELINE = '#c2c2c2';
const INK = '#191919';
const INK_SECONDARY = '#666666';

function niceMax(value: number): { max: number; step: number } {
  if (value <= 0) return { max: 4, step: 1 };
  const rough = value / 4;
  const magnitude = 10 ** Math.floor(Math.log10(rough));
  const step = [1, 2, 2.5, 5, 10].map((m) => m * magnitude).find((s) => s >= rough) ?? rough;
  const wholeStep = Math.max(1, Math.ceil(step));
  return { max: Math.ceil(value / wholeStep) * wholeStep, step: wholeStep };
}

/**
 * Lines over time on one axis, with a legend, end labels, a crosshair tooltip
 * (mouse, touch and arrow keys) and a table view of the same numbers.
 */
export function TrendChart({
  labels,
  series,
  ariaLabel,
  className,
}: {
  labels: string[];
  series: TrendSeries[];
  ariaLabel: string;
  className?: string;
}) {
  const wrapRef = useRef<HTMLDivElement>(null);
  const [width, setWidth] = useState(640);
  const [active, setActive] = useState<number | null>(null);
  const [view, setView] = useState<'chart' | 'table'>('chart');

  useEffect(() => {
    const node = wrapRef.current;
    if (!node) return;
    const observer = new ResizeObserver(([entry]) => setWidth(Math.max(280, Math.round(entry.contentRect.width))));
    observer.observe(node);
    return () => observer.disconnect();
  }, []);

  const total = series.reduce((sum, s) => sum + s.values.reduce((a, b) => a + b, 0), 0);
  const { max, step } = niceMax(Math.max(0, ...series.flatMap((s) => s.values)));
  const plotW = width - PAD.left - PAD.right;
  const plotH = HEIGHT - PAD.top - PAD.bottom;
  const n = labels.length;
  const x = (i: number) => PAD.left + (n <= 1 ? plotW / 2 : (i / (n - 1)) * plotW);
  const y = (v: number) => PAD.top + plotH - (v / max) * plotH;

  const ticks = useMemo(() => {
    const out: number[] = [];
    for (let v = 0; v <= max; v += step) out.push(v);
    return out;
  }, [max, step]);

  const labelEvery = Math.max(1, Math.ceil(n / Math.max(2, Math.floor(plotW / 72))));

  // End labels, nudged apart when the lines finish close together.
  const endLabels = useMemo(() => {
    const items = series.map((s) => ({ key: s.key, label: s.label, y: y(s.values[n - 1] ?? 0) }));
    items.sort((a, b) => a.y - b.y);
    for (let i = 1; i < items.length; i += 1) {
      if (items[i].y - items[i - 1].y < 14) items[i].y = items[i - 1].y + 14;
    }
    return items;
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [series, n, max, plotH]);

  function indexFromClientX(clientX: number, rect: DOMRect): number {
    const px = clientX - rect.left - PAD.left;
    return Math.max(0, Math.min(n - 1, Math.round(n <= 1 ? 0 : (px / plotW) * (n - 1))));
  }

  const tooltipLeft = active != null ? x(active) : 0;
  const flip = active != null && tooltipLeft > width - 180;

  return (
    <div className={cn('min-w-0', className)}>
      <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
        <ul className="flex flex-wrap items-center gap-x-4 gap-y-1 text-xs text-muted-foreground" aria-label="Legend">
          {series.map((s) => (
            <li key={s.key} className="flex items-center gap-1.5">
              <span className="inline-block h-0.5 w-4 rounded-full" style={{ backgroundColor: s.color }} aria-hidden />
              <span className="text-foreground">{s.label}</span>
            </li>
          ))}
        </ul>
        <div className="inline-flex rounded-lg border border-border p-0.5 text-xs print:hidden" role="group" aria-label="View">
          {(['chart', 'table'] as const).map((option) => (
            <button
              key={option}
              type="button"
              aria-pressed={view === option}
              onClick={() => setView(option)}
              className={cn(
                'rounded-md px-2.5 py-1 font-medium capitalize transition-colors',
                view === option ? 'bg-muted text-foreground' : 'text-muted-foreground hover:text-foreground'
              )}
            >
              {option}
            </button>
          ))}
        </div>
      </div>

      <div ref={wrapRef} className={cn('relative', view === 'table' && 'hidden print:block')}>
        {total === 0 ? (
          <div className="flex h-[240px] items-center justify-center rounded-lg bg-stone-50 text-sm text-muted-foreground">
            No work orders in this period.
          </div>
        ) : (
          <svg
            viewBox={`0 0 ${width} ${HEIGHT}`}
            role="img"
            aria-label={ariaLabel}
            tabIndex={0}
            className="block h-auto w-full touch-pan-y overflow-visible focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary/40"
            onPointerMove={(event) => setActive(indexFromClientX(event.clientX, event.currentTarget.getBoundingClientRect()))}
            onPointerDown={(event) => setActive(indexFromClientX(event.clientX, event.currentTarget.getBoundingClientRect()))}
            onPointerLeave={() => setActive(null)}
            onBlur={() => setActive(null)}
            onKeyDown={(event) => {
              if (event.key === 'ArrowRight') setActive((i) => Math.min(n - 1, (i ?? -1) + 1));
              else if (event.key === 'ArrowLeft') setActive((i) => Math.max(0, (i ?? n) - 1));
              else if (event.key === 'Escape') setActive(null);
              else return;
              event.preventDefault();
            }}
          >
            {ticks.map((tick) => (
              <g key={tick}>
                <line
                  x1={PAD.left}
                  x2={PAD.left + plotW}
                  y1={y(tick)}
                  y2={y(tick)}
                  stroke={tick === 0 ? BASELINE : GRID}
                  strokeWidth={1}
                  shapeRendering="crispEdges"
                />
                <text x={PAD.left - 8} y={y(tick)} dy="0.32em" textAnchor="end" fontSize={11} fill={INK_SECONDARY}>
                  {tick}
                </text>
              </g>
            ))}
            {labels.map((label, i) =>
              i % labelEvery === 0 || i === n - 1 ? (
                i !== n - 1 && n - 1 - i < labelEvery / 2 ? null : (
                  <text key={label + i} x={x(i)} y={HEIGHT - 8} textAnchor="middle" fontSize={11} fill={INK_SECONDARY}>
                    {label}
                  </text>
                )
              ) : null
            )}
            {active != null ? (
              <line x1={x(active)} x2={x(active)} y1={PAD.top} y2={PAD.top + plotH} stroke={BASELINE} strokeWidth={1} />
            ) : null}
            {series.map((s) => (
              <polyline
                key={s.key}
                fill="none"
                stroke={s.color}
                strokeWidth={2}
                strokeLinejoin="round"
                strokeLinecap="round"
                points={s.values.map((v, i) => `${x(i)},${y(v)}`).join(' ')}
              />
            ))}
            {n === 1
              ? series.map((s) => <circle key={s.key} cx={x(0)} cy={y(s.values[0] ?? 0)} r={4} fill={s.color} />)
              : null}
            {active != null
              ? series.map((s) => (
                  <circle key={s.key} cx={x(active)} cy={y(s.values[active] ?? 0)} r={4.5} fill={s.color} stroke="#fff" strokeWidth={2} />
                ))
              : null}
            {endLabels.map((item) => (
              <text key={item.key} x={PAD.left + plotW + 8} y={item.y} dy="0.32em" fontSize={11} fill={INK}>
                {item.label}
              </text>
            ))}
          </svg>
        )}
        {active != null && total > 0 ? (
          <div
            className="pointer-events-none absolute top-2 z-10 min-w-[9rem] rounded-lg border border-border bg-card px-3 py-2 text-xs shadow-lg"
            style={flip ? { right: width - tooltipLeft + 12 } : { left: tooltipLeft + 12 }}
            role="status"
          >
            <p className="mb-1 font-medium text-foreground">{labels[active]}</p>
            {series.map((s) => (
              <p key={s.key} className="flex items-center justify-between gap-4">
                <span className="flex items-center gap-1.5 text-muted-foreground">
                  <span className="inline-block h-2 w-2 rounded-full" style={{ backgroundColor: s.color }} aria-hidden />
                  {s.label}
                </span>
                <span className="font-medium tabular-nums text-foreground">{s.values[active] ?? 0}</span>
              </p>
            ))}
          </div>
        ) : null}
      </div>

      {view === 'table' ? (
        <div className="table-scroll-x max-h-[240px] overflow-auto rounded-lg border border-border print:hidden">
          <table className="table-modern">
            <thead>
              <tr>
                <th scope="col">Period</th>
                {series.map((s) => (
                  <th key={s.key} scope="col" className="text-right">
                    {s.label}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {labels.map((label, i) => (
                <tr key={label + i}>
                  <td>{label}</td>
                  {series.map((s) => (
                    <td key={s.key} className="text-right tabular-nums">
                      {s.values[i] ?? 0}
                    </td>
                  ))}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      ) : null}
    </div>
  );
}

import type { ExecutiveChartDatum, ExecutiveReportData } from '@/lib/executive-report/types';

const BRAND = {
  primary: '#052e16',
  primaryMid: '#064e24',
  primaryLight: '#166534',
  accent: '#f0fdf4',
  accentSoft: '#ecfdf5',
  accentBorder: '#bbf7d0',
  gold: '#ca8a04',
  text: '#1c1917',
  muted: '#78716c',
  border: '#e7e5e4',
  white: '#ffffff',
  blue: '#0369a1',
  blueSoft: '#e0f2fe',
};

const STATUS_COLORS = ['#052e16', '#166534', '#22c55e', '#ca8a04', '#dc2626', '#64748b'];

function escapeHtml(value: string): string {
  return value
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

function formatDate(iso: string): string {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return iso;
  return d.toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: 'numeric' });
}

function formatDateTime(iso: string): string {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return iso;
  return d.toLocaleString('en-GB', {
    day: 'numeric',
    month: 'short',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  });
}

function percentChange(current: number, previous: number): string {
  if (previous === 0) return current > 0 ? '+100%' : '0%';
  const delta = Math.round(((current - previous) / previous) * 100);
  if (delta > 0) return `+${delta}%`;
  return `${delta}%`;
}

function renderTrendInsight(data: ExecutiveReportData): string {
  const { trendSummary } = data;
  const createdChange = percentChange(trendSummary.createdLatest, trendSummary.createdPrevious);
  const completedChange = percentChange(trendSummary.completedLatest, trendSummary.completedPrevious);

  return `
    <div class="insight-row">
      <div class="insight-card">
        <span class="insight-label">New work orders (latest month)</span>
        <strong>${trendSummary.createdLatest}</strong>
        <span class="insight-delta ${trendSummary.createdLatest >= trendSummary.createdPrevious ? 'up' : 'down'}">${createdChange} vs prior month</span>
      </div>
      <div class="insight-card">
        <span class="insight-label">Completed (latest month)</span>
        <strong>${trendSummary.completedLatest}</strong>
        <span class="insight-delta ${trendSummary.completedLatest >= trendSummary.completedPrevious ? 'up' : 'down'}">${completedChange} vs prior month</span>
      </div>
      <div class="insight-card">
        <span class="insight-label">Completion rate</span>
        <strong>${data.kpis.completionRate}%</strong>
        <span class="insight-delta neutral">Avg resolution ${data.kpis.mttrDays} days</span>
      </div>
    </div>`;
}

function renderLineTrendGraph(
  created: ExecutiveChartDatum[],
  completed: ExecutiveChartDatum[]
): string {
  if (created.length === 0) {
    return '<p class="empty">No trend data available</p>';
  }

  const width = 640;
  const height = 220;
  const pad = { top: 24, right: 20, bottom: 36, left: 44 };
  const chartW = width - pad.left - pad.right;
  const chartH = height - pad.top - pad.bottom;

  const maxValue = Math.max(
    ...created.map((d) => d.value),
    ...completed.map((d) => d.value),
    1
  );
  const yMax = Math.ceil(maxValue * 1.15);

  const xStep = created.length > 1 ? chartW / (created.length - 1) : 0;

  const toPoint = (series: ExecutiveChartDatum[], index: number) => {
    const x = pad.left + index * xStep;
    const y = pad.top + chartH - (series[index].value / yMax) * chartH;
    return { x, y, value: series[index].value };
  };

  const gridLines = [0, 0.25, 0.5, 0.75, 1]
    .map((ratio) => {
      const y = pad.top + chartH - ratio * chartH;
      const label = Math.round(ratio * yMax);
      return `
        <line x1="${pad.left}" y1="${y}" x2="${width - pad.right}" y2="${y}" class="grid-line" />
        <text x="${pad.left - 8}" y="${y + 4}" class="axis-label" text-anchor="end">${label}</text>`;
    })
    .join('');

  const buildPath = (series: ExecutiveChartDatum[]) => {
    const points = series.map((_, i) => toPoint(series, i));
    const line = points.map((p, i) => `${i === 0 ? 'M' : 'L'} ${p.x.toFixed(1)} ${p.y.toFixed(1)}`).join(' ');
    const area = `${line} L ${points[points.length - 1].x.toFixed(1)} ${(pad.top + chartH).toFixed(1)} L ${points[0].x.toFixed(1)} ${(pad.top + chartH).toFixed(1)} Z`;
    return { points, line, area };
  };

  const createdPath = buildPath(created);
  const completedPath = buildPath(completed);

  const dotsCreated = createdPath.points
    .map(
      (p) =>
        `<circle cx="${p.x.toFixed(1)}" cy="${p.y.toFixed(1)}" r="4.5" class="dot-created" /><text x="${p.x.toFixed(1)}" y="${(p.y - 10).toFixed(1)}" class="dot-value" text-anchor="middle">${p.value}</text>`
    )
    .join('');

  const dotsCompleted = completedPath.points
    .map((p) => `<circle cx="${p.x.toFixed(1)}" cy="${p.y.toFixed(1)}" r="4" class="dot-completed" />`)
    .join('');

  const xLabels = created
    .map((item, i) => {
      const x = pad.left + i * xStep;
      return `<text x="${x.toFixed(1)}" y="${height - 10}" class="axis-label" text-anchor="middle">${escapeHtml(item.name)}</text>`;
    })
    .join('');

  return `
    <div class="trend-wrap">
      <div class="legend">
        <span class="legend-item"><i class="swatch created"></i> Created</span>
        <span class="legend-item"><i class="swatch completed"></i> Completed</span>
      </div>
      <svg viewBox="0 0 ${width} ${height}" class="trend-svg" role="img" aria-label="Work order trend graph">
        ${gridLines}
        <path d="${createdPath.area}" class="area-created" />
        <path d="${createdPath.line}" class="line-created" />
        <path d="${completedPath.line}" class="line-completed" />
        ${dotsCreated}
        ${dotsCompleted}
        ${xLabels}
      </svg>
    </div>`;
}

function renderDonut(title: string, subtitle: string, data: ExecutiveChartDatum[]): string {
  if (data.length === 0) {
    return `<div class="chart-card compact"><h3>${escapeHtml(title)}</h3><p class="empty">No data</p></div>`;
  }

  const total = data.reduce((sum, d) => sum + d.value, 0) || 1;
  const size = 120;
  const stroke = 22;
  const radius = (size - stroke) / 2;
  const circumference = 2 * Math.PI * radius;
  let offset = 0;

  const segments = data
    .map((item, index) => {
      const fraction = item.value / total;
      const length = fraction * circumference;
      const dash = `${length} ${circumference - length}`;
      const rotation = (offset / circumference) * 360 - 90;
      offset += length;
      const color = STATUS_COLORS[index % STATUS_COLORS.length];
      return `
        <circle
          cx="${size / 2}" cy="${size / 2}" r="${radius}"
          fill="none" stroke="${color}" stroke-width="${stroke}"
          stroke-dasharray="${dash}"
          transform="rotate(${rotation} ${size / 2} ${size / 2})"
        />`;
    })
    .join('');

  const legend = data
    .slice(0, 5)
    .map((item, index) => {
      const pct = Math.round((item.value / total) * 100);
      return `
        <div class="donut-legend-row">
          <span class="dot" style="background:${STATUS_COLORS[index % STATUS_COLORS.length]}"></span>
          <span class="donut-legend-label">${escapeHtml(item.name)}</span>
          <span class="donut-legend-value">${item.value} · ${pct}%</span>
        </div>`;
    })
    .join('');

  return `
    <div class="chart-card compact">
      <div class="chart-head">
        <h3>${escapeHtml(title)}</h3>
        <p>${escapeHtml(subtitle)}</p>
      </div>
      <div class="donut-layout">
        <svg width="${size}" height="${size}" viewBox="0 0 ${size} ${size}">${segments}</svg>
        <div class="donut-legend">${legend}</div>
      </div>
    </div>`;
}

function renderHorizontalBars(title: string, subtitle: string, data: ExecutiveChartDatum[]): string {
  if (data.length === 0) {
    return `<div class="chart-card compact"><h3>${escapeHtml(title)}</h3><p class="empty">No data</p></div>`;
  }

  const max = Math.max(...data.map((d) => d.value), 1);
  const rows = data
    .map((item) => {
      const width = Math.max(6, Math.round((item.value / max) * 100));
      return `
        <div class="hbar-row">
          <div class="hbar-label">${escapeHtml(item.name)}</div>
          <div class="hbar-track"><div class="hbar-fill" style="width:${width}%"></div></div>
          <div class="hbar-value">${item.value}</div>
        </div>`;
    })
    .join('');

  return `
    <div class="chart-card compact">
      <div class="chart-head">
        <h3>${escapeHtml(title)}</h3>
        <p>${escapeHtml(subtitle)}</p>
      </div>
      <div class="hbar-chart">${rows}</div>
    </div>`;
}

function renderKpi(label: string, value: string, hint?: string, accent = false): string {
  return `
    <div class="kpi ${accent ? 'kpi-accent' : ''}">
      <div class="kpi-label">${escapeHtml(label)}</div>
      <div class="kpi-value">${escapeHtml(value)}</div>
      ${hint ? `<div class="kpi-hint">${escapeHtml(hint)}</div>` : ''}
    </div>`;
}

function renderSection(title: string, subtitle: string, body: string): string {
  return `
    <section class="section">
      <div class="section-head">
        <h2>${escapeHtml(title)}</h2>
        <p>${escapeHtml(subtitle)}</p>
      </div>
      ${body}
    </section>`;
}

export function buildExecutiveReportHtml(data: ExecutiveReportData): string {
  const logo = data.logoDataUri
    ? `<img src="${data.logoDataUri}" alt="Be Electric" class="logo" />`
    : `<div class="logo-text">Be Electric</div>`;

  const companyRows = data.companySummary
    .map(
      (row, index) => `
      <tr class="${index % 2 === 0 ? 'even' : 'odd'}">
        <td>${escapeHtml(row.name)}</td>
        <td class="num">${row.chargerCount}</td>
        <td class="num">${row.workOrderCount}</td>
        <td class="num ${row.openWorkOrders > 0 ? 'warn' : ''}">${row.openWorkOrders}</td>
      </tr>`
    )
    .join('');

  const recentRows = data.recentCompletedWorkOrders
    .map(
      (row, index) => `
      <tr class="${index % 2 === 0 ? 'even' : 'odd'}">
        <td><span class="ticket">${escapeHtml(row.ticketNumber)}</span></td>
        <td>${escapeHtml(row.companyName)}</td>
        <td>${escapeHtml(row.problemDescription.slice(0, 72))}${row.problemDescription.length > 72 ? '…' : ''}</td>
        <td>${escapeHtml(formatDate(row.completedAt))}</td>
      </tr>`
    )
    .join('');

  const summarySection = renderSection(
    'At a glance',
    'Key operational metrics across work orders, assets, and maintenance.',
    `
      <div class="kpi-grid">
        ${renderKpi('Total work orders', String(data.kpis.totalWorkOrders), 'All time', true)}
        ${renderKpi('Open', String(data.kpis.openWorkOrders), 'Awaiting action')}
        ${renderKpi('In progress', String(data.kpis.activeWorkOrders), 'Assigned / active')}
        ${renderKpi('Completed', String(data.kpis.completedWorkOrders), `${data.kpis.completionRate}% completion rate`)}
        ${renderKpi('Chargers', String(data.kpis.totalChargers), 'Registered assets')}
        ${renderKpi('Companies', String(data.kpis.totalCompanies), 'Active sites')}
        ${renderKpi('Overdue PM', String(data.kpis.overduePm), 'Requires attention', data.kpis.overduePm > 0)}
        ${renderKpi('Open support', String(data.kpis.openSupportRequests), 'Know-how / commissioning')}
      </div>`
  );

  const trendSection = renderSection(
    'Work order trend',
    'Six-month view of new requests vs completions — spot volume spikes and closure pace.',
    `
      <div class="trend-card">
        ${renderTrendInsight(data)}
        ${renderLineTrendGraph(data.workOrdersByMonth, data.workOrdersCompletedByMonth)}
      </div>
      <div class="charts-grid three-col">
        ${renderDonut('Status mix', 'Current work order distribution', data.workOrderStatus)}
        ${renderHorizontalBars('Priority', 'Breakdown by urgency', data.workOrderPriority)}
        ${renderHorizontalBars('Top sites', 'Most work orders by company', data.topCompanies)}
      </div>`
  );

  const fleetSection = renderSection(
    'Chargers & companies',
    'Fleet composition and site-level workload.',
    `
      <div class="charts-grid two-col">
        ${renderHorizontalBars('Manufacturer split', 'Charger count by OEM', data.chargersByManufacturer)}
        ${renderHorizontalBars('Chargers by company', 'Largest deployed fleets', data.chargersByCompany)}
      </div>
      ${renderDonut('PM occurrences', 'Preventive maintenance status', data.pmOccurrenceStatus)}
      <div class="table-card">
        <div class="table-title">Company portfolio</div>
        <table>
          <thead>
            <tr>
              <th>Company</th>
              <th>Chargers</th>
              <th>Work orders</th>
              <th>Open</th>
            </tr>
          </thead>
          <tbody>${companyRows || '<tr><td colspan="4">No company data</td></tr>'}</tbody>
        </table>
      </div>`
  );

  const activitySection = renderSection(
    'Recent completions',
    'Latest closed work orders for executive review.',
    `
      <div class="table-card">
        <table>
          <thead>
            <tr>
              <th>Ticket</th>
              <th>Company</th>
              <th>Issue</th>
              <th>Completed</th>
            </tr>
          </thead>
          <tbody>${recentRows || '<tr><td colspan="4">No completed work orders</td></tr>'}</tbody>
        </table>
      </div>`
  );

  return `<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="utf-8" />
  <title>Be Electric Executive Report</title>
  <style>
    @page { size: A4; margin: 12mm; }
    * { box-sizing: border-box; }
    body {
      margin: 0;
      font-family: "Segoe UI", "Helvetica Neue", Arial, sans-serif;
      color: ${BRAND.text};
      background: ${BRAND.white};
      font-size: 10.5px;
      line-height: 1.5;
    }
    .page { padding: 0; }

    .hero {
      background: linear-gradient(135deg, ${BRAND.primary} 0%, ${BRAND.primaryMid} 55%, ${BRAND.primaryLight} 100%);
      color: ${BRAND.white};
      border-radius: 18px;
      padding: 28px 30px 24px;
      margin-bottom: 22px;
      position: relative;
      overflow: hidden;
    }
    .hero::after {
      content: "";
      position: absolute;
      top: -40px;
      right: -40px;
      width: 180px;
      height: 180px;
      border-radius: 50%;
      background: rgba(255,255,255,0.06);
    }
    .hero-top {
      display: flex;
      justify-content: space-between;
      align-items: flex-start;
      gap: 20px;
      position: relative;
      z-index: 1;
    }
    .logo { height: 52px; width: auto; object-fit: contain; filter: brightness(0) invert(1); }
    .logo-text { font-size: 22px; font-weight: 800; letter-spacing: -0.03em; }
    .hero-badge {
      background: rgba(255,255,255,0.14);
      border: 1px solid rgba(255,255,255,0.22);
      border-radius: 999px;
      padding: 6px 12px;
      font-size: 9px;
      text-transform: uppercase;
      letter-spacing: 0.08em;
    }
    .hero h1 {
      margin: 14px 0 6px;
      font-size: 30px;
      font-weight: 800;
      letter-spacing: -0.03em;
      line-height: 1.1;
    }
    .hero-sub { margin: 0; opacity: 0.92; font-size: 12px; max-width: 520px; }
    .hero-meta {
      margin-top: 16px;
      padding-top: 14px;
      border-top: 1px solid rgba(255,255,255,0.18);
      display: flex;
      gap: 24px;
      font-size: 9px;
      opacity: 0.88;
      position: relative;
      z-index: 1;
    }

    .section { margin-bottom: 24px; break-inside: avoid-page; }
    .section-head { margin-bottom: 12px; }
    .section-head h2 {
      margin: 0 0 4px;
      font-size: 16px;
      font-weight: 800;
      color: ${BRAND.primary};
      letter-spacing: -0.02em;
    }
    .section-head p { margin: 0; color: ${BRAND.muted}; font-size: 10px; }

    .kpi-grid {
      display: grid;
      grid-template-columns: repeat(4, 1fr);
      gap: 10px;
    }
    .kpi {
      background: ${BRAND.accentSoft};
      border: 1px solid ${BRAND.accentBorder};
      border-radius: 14px;
      padding: 14px 14px 12px;
    }
    .kpi-accent {
      background: linear-gradient(180deg, ${BRAND.accent} 0%, ${BRAND.white} 100%);
      border-color: ${BRAND.primaryLight};
    }
    .kpi-label {
      font-size: 9px;
      text-transform: uppercase;
      letter-spacing: 0.07em;
      color: ${BRAND.muted};
      margin-bottom: 6px;
      font-weight: 600;
    }
    .kpi-value {
      font-size: 24px;
      font-weight: 800;
      color: ${BRAND.primary};
      line-height: 1;
      letter-spacing: -0.03em;
    }
    .kpi-hint { font-size: 9px; color: ${BRAND.muted}; margin-top: 6px; }

    .trend-card {
      border: 1px solid ${BRAND.border};
      border-radius: 16px;
      padding: 18px;
      background: ${BRAND.white};
      margin-bottom: 14px;
    }
    .insight-row {
      display: grid;
      grid-template-columns: repeat(3, 1fr);
      gap: 10px;
      margin-bottom: 16px;
    }
    .insight-card {
      background: ${BRAND.accentSoft};
      border: 1px solid ${BRAND.accentBorder};
      border-radius: 12px;
      padding: 12px 14px;
      display: grid;
      gap: 4px;
    }
    .insight-label { font-size: 9px; color: ${BRAND.muted}; text-transform: uppercase; letter-spacing: 0.06em; }
    .insight-card strong { font-size: 20px; color: ${BRAND.primary}; letter-spacing: -0.02em; }
    .insight-delta { font-size: 9px; font-weight: 600; }
    .insight-delta.up { color: ${BRAND.primaryLight}; }
    .insight-delta.down { color: #dc2626; }
    .insight-delta.neutral { color: ${BRAND.muted}; }

    .trend-wrap { width: 100%; }
    .legend { display: flex; gap: 16px; margin-bottom: 8px; }
    .legend-item { display: inline-flex; align-items: center; gap: 6px; font-size: 9px; color: ${BRAND.muted}; font-weight: 600; }
    .swatch { width: 10px; height: 10px; border-radius: 999px; display: inline-block; }
    .swatch.created { background: ${BRAND.primary}; }
    .swatch.completed { background: ${BRAND.blue}; }
    .trend-svg { width: 100%; height: auto; display: block; }
    .grid-line { stroke: ${BRAND.border}; stroke-width: 1; stroke-dasharray: 4 4; }
    .axis-label { fill: ${BRAND.muted}; font-size: 9px; }
    .area-created { fill: rgba(5, 46, 22, 0.08); stroke: none; }
    .line-created { fill: none; stroke: ${BRAND.primary}; stroke-width: 3; stroke-linecap: round; stroke-linejoin: round; }
    .line-completed { fill: none; stroke: ${BRAND.blue}; stroke-width: 2.5; stroke-linecap: round; stroke-linejoin: round; stroke-dasharray: 6 4; }
    .dot-created { fill: ${BRAND.primary}; stroke: ${BRAND.white}; stroke-width: 2; }
    .dot-completed { fill: ${BRAND.blue}; stroke: ${BRAND.white}; stroke-width: 2; }
    .dot-value { fill: ${BRAND.primary}; font-size: 8px; font-weight: 700; }

    .charts-grid { display: grid; gap: 12px; margin-bottom: 12px; }
    .charts-grid.two-col { grid-template-columns: 1fr 1fr; }
    .charts-grid.three-col { grid-template-columns: 1.1fr 1fr 1fr; }

    .chart-card {
      border: 1px solid ${BRAND.border};
      border-radius: 14px;
      padding: 14px 16px;
      background: ${BRAND.white};
      break-inside: avoid;
    }
    .chart-card.compact { min-height: 180px; }
    .chart-head h3 { margin: 0 0 2px; font-size: 11px; font-weight: 800; color: ${BRAND.text}; }
    .chart-head p { margin: 0 0 12px; font-size: 9px; color: ${BRAND.muted}; }
    .empty { color: ${BRAND.muted}; margin: 0; font-size: 10px; }

    .donut-layout { display: flex; gap: 14px; align-items: center; }
    .donut-legend { flex: 1; display: grid; gap: 6px; }
    .donut-legend-row {
      display: grid;
      grid-template-columns: 10px 1fr auto;
      gap: 8px;
      align-items: center;
      font-size: 9px;
    }
    .donut-legend-row .dot { width: 8px; height: 8px; border-radius: 999px; }
    .donut-legend-label { color: ${BRAND.text}; }
    .donut-legend-value { color: ${BRAND.muted}; font-weight: 700; }

    .hbar-chart { display: grid; gap: 9px; }
    .hbar-row {
      display: grid;
      grid-template-columns: minmax(80px, 34%) 1fr 28px;
      gap: 8px;
      align-items: center;
    }
    .hbar-label { font-size: 9px; color: ${BRAND.text}; line-height: 1.2; }
    .hbar-track {
      height: 9px;
      background: ${BRAND.accentSoft};
      border-radius: 999px;
      overflow: hidden;
    }
    .hbar-fill {
      height: 100%;
      background: linear-gradient(90deg, ${BRAND.primary}, ${BRAND.primaryLight});
      border-radius: 999px;
    }
    .hbar-value { font-size: 9px; font-weight: 800; text-align: right; color: ${BRAND.primary}; }

    .table-card {
      border: 1px solid ${BRAND.border};
      border-radius: 14px;
      overflow: hidden;
      break-inside: avoid;
    }
    .table-title {
      padding: 12px 16px;
      font-size: 11px;
      font-weight: 800;
      color: ${BRAND.primary};
      background: ${BRAND.accentSoft};
      border-bottom: 1px solid ${BRAND.border};
    }
    table { width: 100%; border-collapse: collapse; font-size: 9.5px; }
    th, td { padding: 10px 14px; text-align: left; vertical-align: top; }
    th {
      background: ${BRAND.accent};
      color: ${BRAND.primary};
      font-size: 8px;
      text-transform: uppercase;
      letter-spacing: 0.06em;
      font-weight: 700;
    }
    tr.even td { background: ${BRAND.white}; }
    tr.odd td { background: #fafaf9; }
    td.num { text-align: right; font-variant-numeric: tabular-nums; font-weight: 700; }
    td.num.warn { color: #b45309; }
    .ticket { font-family: Consolas, monospace; font-size: 9px; color: ${BRAND.primary}; font-weight: 700; }

    .footer {
      margin-top: 20px;
      padding-top: 14px;
      border-top: 2px solid ${BRAND.accentBorder};
      display: flex;
      justify-content: space-between;
      align-items: center;
      color: ${BRAND.muted};
      font-size: 8.5px;
    }
    .footer-brand { font-weight: 800; color: ${BRAND.primary}; letter-spacing: 0.04em; text-transform: uppercase; }
    .page-break { page-break-before: always; padding-top: 8px; }
  </style>
</head>
<body>
  <div class="page">
    <header class="hero">
      <div class="hero-top">
        <div>${logo}</div>
        <div class="hero-badge">Executive Report</div>
      </div>
      <h1>Operations Performance</h1>
      <p class="hero-sub">${escapeHtml(data.periodLabel)} — work orders, charger fleet, companies, and maintenance trends for leadership review.</p>
      <div class="hero-meta">
        <span>Generated ${escapeHtml(formatDateTime(data.generatedAt))}</span>
        <span>Be Electric CMMS</span>
        <span>Confidential</span>
      </div>
    </header>

    ${summarySection}
    ${trendSection}

    <div class="page-break">
      ${fleetSection}
      ${activitySection}
    </div>

    <footer class="footer">
      <span class="footer-brand">Be Electric</span>
      <span>Executive operations report · ${escapeHtml(formatDate(data.generatedAt))}</span>
    </footer>
  </div>
</body>
</html>`;
}

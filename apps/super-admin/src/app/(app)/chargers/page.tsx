'use client';

import { Suspense, useMemo, useState } from 'react';
import Link from 'next/link';
import { PageHeader } from '@/components/PageHeader';
import { SimpleTable } from '@/components/SimpleTable';
import { StatusBadge } from '@/components/StatusBadge';
import { ErrorState, LoadingSpinner } from '@/components/ui/PageStates';
import { DataNotice } from '@/components/exec/DataNotice';
import { ListToolbar, matchesSearch } from '@/components/exec/ListToolbar';
import { chargerRows, humanize } from '@/lib/analytics';
import { downloadCsv } from '@/lib/csv';
import { formatDate, formatNumber } from '@/lib/format';
import { resolvePeriod } from '@/lib/period';
import { useExecutiveDataset } from '@/lib/use-executive';
import { useUrlState } from '@/lib/use-url-state';

export default function ChargersPage() {
  return (
    <Suspense fallback={<LoadingSpinner label="Loading chargers" />}>
      <Chargers />
    </Suspense>
  );
}

function Chargers() {
  const { data, isLoading, error } = useExecutiveDataset();
  const url = useUrlState();
  const [search, setSearch] = useState(url.get('q'));
  const company = url.get('company');
  const type = url.get('type');
  const work = url.get('open') === '1' ? 'open' : url.get('work', 'all');
  const pm = url.get('pm', 'all');

  const rows = useMemo(() => {
    if (!data) return [];
    const period = resolvePeriod('30d');
    const scheduled = new Set(
      data.occurrences.filter((o) => o.assetId && !o.completedAt && o.status !== 'completed').map((o) => o.assetId)
    );
    return chargerRows(data, period.from, period.to)
      .map((row) => ({ ...row, hasPm: !!row.asset.nextMaintenanceDate || scheduled.has(row.asset.id) }))
      .sort((a, b) => b.open - a.open || (a.asset.name ?? '').localeCompare(b.asset.name ?? ''));
  }, [data]);

  const types = useMemo(() => [...new Set(rows.map((row) => row.asset.assetType).filter(Boolean))].sort() as string[], [rows]);

  const filtered = rows.filter(
    (row) =>
      (!company || row.asset.companyId === company) &&
      (!type || row.asset.assetType === type) &&
      (work === 'all' || (work === 'open' ? row.open > 0 : row.open === 0)) &&
      (pm === 'all' || (pm === 'none' ? !row.hasPm : row.hasPm)) &&
      matchesSearch(search, [row.asset.name, row.asset.location, row.asset.serialNumber, row.companyName, row.asset.model])
  );

  if (isLoading) return <LoadingSpinner label="Loading chargers" />;
  if (error) return <ErrorState message={(error as Error).message} />;
  if (!data) return null;

  return (
    <div>
      <PageHeader
        title="Chargers"
        description="Every charger across all clients, with open work and maintenance dates."
        actions={
          <Link href="/reports/chargers" className="text-sm font-medium text-primary underline-offset-2 hover:underline">
            Charger report
          </Link>
        }
      />
      <DataNotice warnings={data.warnings.filter((w) => w.startsWith('Chargers'))} />
      <ListToolbar
        search={search}
        onSearch={setSearch}
        searchPlaceholder="Name, location, serial, client"
        count={filtered.length}
        total={rows.length}
        selects={[
          {
            id: 'company',
            label: 'Client',
            value: company,
            onChange: (value) => url.set('company', value),
            options: [{ value: '', label: 'All clients' }, ...data.companies.map((c) => ({ value: c.id, label: c.name }))],
          },
          {
            id: 'type',
            label: 'Type',
            value: type,
            onChange: (value) => url.set('type', value),
            options: [{ value: '', label: 'All types' }, ...types.map((value) => ({ value, label: humanize(value) }))],
          },
          {
            id: 'work',
            label: 'Open work',
            value: work,
            onChange: (value) => url.setMany({ open: null, work: value === 'all' ? null : value }),
            options: [
              { value: 'all', label: 'Any' },
              { value: 'open', label: 'Has open work' },
              { value: 'none', label: 'No open work' },
            ],
          },
          {
            id: 'pm',
            label: 'Maintenance',
            value: pm,
            onChange: (value) => url.set('pm', value, 'all'),
            options: [
              { value: 'all', label: 'Any' },
              { value: 'scheduled', label: 'Scheduled' },
              { value: 'none', label: 'Nothing scheduled' },
            ],
          },
        ]}
        onExport={() =>
          downloadCsv(
            'chargers',
            ['Charger', 'Type', 'Client', 'Location', 'Manufacturer', 'Model', 'Serial number', 'Status', 'Open work orders', 'Work orders (30 days)', 'Last work order', 'Last maintenance', 'Next maintenance'],
            filtered.map((row) => [row.asset.name, row.asset.assetType, row.companyName, row.asset.location, row.asset.manufacturer, row.asset.model, row.asset.serialNumber, row.asset.status, row.open, row.workOrders, row.lastWorkOrderAt, row.asset.lastMaintenanceDate, row.asset.nextMaintenanceDate])
          )
        }
      />
      <SimpleTable
        columns={[{ label: 'Charger', truncate: true }, 'Type', { label: 'Client', truncate: true }, { label: 'Location', truncate: true }, 'Status', { label: 'Open', align: 'right' }, { label: '30 days', align: 'right' }, 'Last work order', 'Next maintenance']}
        empty="No chargers match these filters."
        rows={filtered.map((row) => [
          <span key="n" className="font-medium">{row.asset.name || row.asset.id.slice(0, 8)}</span>,
          humanize(row.asset.assetType),
          row.companyName,
          row.asset.location || '—',
          <StatusBadge key="s" value={row.asset.status} />,
          row.open ? (
            <Link key="o" href={`/work-orders?state=open&charger=${row.asset.id}`} className="font-medium text-primary hover:underline">
              {formatNumber(row.open)}
            </Link>
          ) : (
            '0'
          ),
          formatNumber(row.workOrders),
          formatDate(row.lastWorkOrderAt),
          row.hasPm ? formatDate(row.asset.nextMaintenanceDate) : <span key="p" className="text-muted-foreground">Not scheduled</span>,
        ])}
      />
    </div>
  );
}

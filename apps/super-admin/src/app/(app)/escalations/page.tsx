'use client';

import { Suspense, useMemo, useState } from 'react';
import Link from 'next/link';
import { PageHeader } from '@/components/PageHeader';
import { SimpleTable } from '@/components/SimpleTable';
import { StatusBadge } from '@/components/StatusBadge';
import { ErrorState, LoadingSpinner } from '@/components/ui/PageStates';
import { DataNotice } from '@/components/exec/DataNotice';
import { ListToolbar, matchesSearch } from '@/components/exec/ListToolbar';
import { StatTile } from '@/components/exec/StatTile';
import { ESCALATION_LEVELS, escalationRows, humanize } from '@/lib/analytics';
import { downloadCsv } from '@/lib/csv';
import { formatNumber, formatWhen } from '@/lib/format';
import { useExecutiveDataset } from '@/lib/use-executive';
import { useUrlState } from '@/lib/use-url-state';

export default function EscalationsPage() {
  return (
    <Suspense fallback={<LoadingSpinner label="Loading escalations" />}>
      <Escalations />
    </Suspense>
  );
}

function Escalations() {
  const { data, isLoading, error } = useExecutiveDataset();
  const url = useUrlState();
  const [search, setSearch] = useState(url.get('q'));
  const state = url.get('state', 'open');
  const level = url.get('level');

  const rows = useMemo(() => (data ? escalationRows(data, new Date()) : []), [data]);
  const open = rows.filter((row) => !row.escalation.resolvedAt);
  const filtered = rows.filter(
    (row) =>
      (state === 'all' || (state === 'open' ? !row.escalation.resolvedAt : !!row.escalation.resolvedAt)) &&
      (!level || row.escalation.currentLevel === level) &&
      matchesSearch(search, [row.ticket, row.companyName, row.escalation.type, row.escalation.notes])
  );

  if (isLoading) return <LoadingSpinner label="Loading escalations" />;
  if (error) return <ErrorState message={(error as Error).message} />;
  if (!data) return null;

  return (
    <div>
      <PageHeader
        title="Escalations"
        description="Work that has gone past its expected time and been escalated, highest level and longest waiting first."
        actions={
          <Link href="/reports/escalations" className="text-sm font-medium text-primary underline-offset-2 hover:underline">
            Escalation report
          </Link>
        }
      />
      <DataNotice warnings={data.warnings.filter((w) => w.startsWith('Escalations'))} />
      <div className="mb-6 grid grid-cols-2 gap-3 sm:gap-4 lg:grid-cols-4">
        <StatTile label="Open" value={formatNumber(open.length)} />
        {ESCALATION_LEVELS.map((value) => (
          <StatTile
            key={value}
            label={`Open at ${humanize(value).toLowerCase()}`}
            value={formatNumber(open.filter((row) => row.escalation.currentLevel === value).length)}
          />
        ))}
      </div>
      <ListToolbar
        search={search}
        onSearch={setSearch}
        searchPlaceholder="Ticket, client, reason"
        count={filtered.length}
        total={rows.length}
        selects={[
          {
            id: 'state',
            label: 'State',
            value: state,
            onChange: (value) => url.set('state', value, 'open'),
            options: [
              { value: 'open', label: 'Open' },
              { value: 'resolved', label: 'Resolved' },
              { value: 'all', label: 'All' },
            ],
          },
          {
            id: 'level',
            label: 'Level',
            value: level,
            onChange: (value) => url.set('level', value),
            options: [{ value: '', label: 'All levels' }, ...ESCALATION_LEVELS.map((value) => ({ value, label: humanize(value) }))],
          },
        ]}
        onExport={() =>
          downloadCsv(
            'escalations',
            ['Ticket', 'Client', 'Level', 'Reason', 'Raised', 'Waiting (days)', 'Work order status', 'Resolved', 'Notes'],
            filtered.map((row) => [row.ticket, row.companyName, row.escalation.currentLevel, row.escalation.type, row.escalation.createdAt, row.ageDays != null ? Math.floor(row.ageDays) : null, row.workOrderStatus, row.escalation.resolvedAt, row.escalation.notes])
          )
        }
      />
      <SimpleTable
        columns={['Ticket', { label: 'Client', truncate: true }, 'Level', 'Reason', 'Raised', { label: 'Waiting', align: 'right' }, 'Work order', 'Resolved']}
        empty="No escalations match these filters."
        rows={filtered.map((row) => [
          <span key="t" className="font-medium">{row.ticket}</span>,
          row.companyName,
          <StatusBadge key="l" value={row.escalation.currentLevel} />,
          humanize(row.escalation.type),
          formatWhen(row.escalation.createdAt),
          row.ageDays != null ? `${Math.floor(row.ageDays)}d` : '—',
          <StatusBadge key="w" value={row.workOrderStatus} />,
          formatWhen(row.escalation.resolvedAt),
        ])}
      />
    </div>
  );
}

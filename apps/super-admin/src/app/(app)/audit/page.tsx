'use client';

import { Suspense, useMemo, useState } from 'react';
import { PageHeader } from '@/components/PageHeader';
import { SimpleTable } from '@/components/SimpleTable';
import { StatusBadge } from '@/components/StatusBadge';
import { ErrorState, LoadingSpinner } from '@/components/ui/PageStates';
import { DataNotice } from '@/components/exec/DataNotice';
import { ListToolbar, matchesSearch } from '@/components/exec/ListToolbar';
import { humanize } from '@/lib/analytics';
import { downloadCsv } from '@/lib/csv';
import { formatWhen } from '@/lib/format';
import { nameLookup } from '@/lib/tracking';
import { useExecutiveDataset } from '@/lib/use-executive';
import { useUrlState } from '@/lib/use-url-state';

export default function AuditPage() {
  return (
    <Suspense fallback={<LoadingSpinner label="Loading audit log" />}>
      <Audit />
    </Suspense>
  );
}

function Audit() {
  const { data, isLoading, error } = useExecutiveDataset();
  const url = useUrlState();
  const [search, setSearch] = useState(url.get('q'));
  const severity = url.get('severity');
  const type = url.get('type');

  const names = useMemo(() => (data ? nameLookup(data.users) : {}), [data]);
  const rows = useMemo(() => data?.audit ?? [], [data]);
  const severities = useMemo(() => [...new Set(rows.map((row) => row.severity).filter(Boolean))].sort() as string[], [rows]);
  const types = useMemo(() => [...new Set(rows.map((row) => row.type).filter(Boolean))].sort() as string[], [rows]);
  const userOf = (row: (typeof rows)[number]) => row.userName || (row.userId ? names[row.userId] || row.userId.slice(0, 8) : '—');

  const filtered = rows.filter(
    (row) =>
      (!severity || row.severity === severity) &&
      (!type || row.type === type) &&
      matchesSearch(search, [row.description, userOf(row), row.type, row.resourceType, row.resourceId])
  );

  if (isLoading) return <LoadingSpinner label="Loading audit log" />;
  if (error) return <ErrorState message={(error as Error).message} />;
  if (!data) return null;

  return (
    <div>
      <PageHeader
        title="Audit log"
        description="Who changed what in the system, newest first. Technician app activity is on the Activity page."
      />
      <DataNotice warnings={data.warnings.filter((w) => w.startsWith('Audit'))} />
      <ListToolbar
        search={search}
        onSearch={setSearch}
        searchPlaceholder="Description, user, resource"
        count={filtered.length}
        total={rows.length}
        selects={[
          {
            id: 'type',
            label: 'Type',
            value: type,
            onChange: (value) => url.set('type', value),
            options: [{ value: '', label: 'All types' }, ...types.map((value) => ({ value, label: humanize(value) }))],
          },
          {
            id: 'severity',
            label: 'Severity',
            value: severity,
            onChange: (value) => url.set('severity', value),
            options: [{ value: '', label: 'Any severity' }, ...severities.map((value) => ({ value, label: humanize(value) }))],
          },
        ]}
        onExport={() =>
          downloadCsv(
            'audit-log',
            ['When', 'User', 'Type', 'Severity', 'Description', 'Resource type', 'Resource id'],
            filtered.map((row) => [row.timestamp, userOf(row), row.type, row.severity, row.description, row.resourceType, row.resourceId])
          )
        }
      />
      <SimpleTable
        columns={['When', { label: 'User', truncate: true }, 'Type', 'Severity', { label: 'Description', wrap: true }, 'Resource']}
        empty={rows.length ? 'No audit entries match these filters.' : 'No audit entries have been recorded yet.'}
        rows={filtered.map((row) => [
          formatWhen(row.timestamp),
          userOf(row),
          humanize(row.type),
          <StatusBadge key="s" value={row.severity} />,
          row.description || '—',
          row.resourceType ? humanize(row.resourceType) : '—',
        ])}
      />
    </div>
  );
}

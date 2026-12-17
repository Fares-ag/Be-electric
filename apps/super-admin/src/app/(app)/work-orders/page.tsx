'use client';

import { Suspense, useMemo, useState } from 'react';
import Link from 'next/link';
import { PageHeader } from '@/components/PageHeader';
import { SimpleTable } from '@/components/SimpleTable';
import { StatusBadge } from '@/components/StatusBadge';
import { ErrorState, LoadingSpinner } from '@/components/ui/PageStates';
import { DataNotice } from '@/components/exec/DataNotice';
import { ListToolbar, matchesSearch } from '@/components/exec/ListToolbar';
import { ageDays, humanize, isCompletedStatus, resolutionHours, technicianIdsFor, workOrderCost } from '@/lib/analytics';
import { downloadCsv } from '@/lib/csv';
import { formatAgo, formatWhen } from '@/lib/format';
import { isActiveWorkOrderStatus, nameLookup } from '@/lib/tracking';
import { useExecutiveDataset } from '@/lib/use-executive';
import { useUrlState } from '@/lib/use-url-state';

const PAGE = 200;

export default function WorkOrdersPage() {
  return (
    <Suspense fallback={<LoadingSpinner label="Loading work orders" />}>
      <WorkOrders />
    </Suspense>
  );
}

function WorkOrders() {
  const { data, isLoading, error } = useExecutiveDataset();
  const url = useUrlState();
  const [search, setSearch] = useState(url.get('q'));
  const [shown, setShown] = useState(PAGE);
  const state = url.get('state', 'all');
  const status = url.get('status');
  const priority = url.get('priority');
  const company = url.get('company');
  const age = url.get('age');
  const assignee = url.get('assignee');
  const charger = url.get('charger');

  const lookups = useMemo(() => {
    if (!data) return null;
    const assets = new Map(data.assets.map((asset) => [asset.id, asset]));
    return {
      names: nameLookup(data.users),
      companies: new Map(data.companies.map((c) => [c.id, c.name])),
      assets,
      companyOf: (wo: (typeof data.workOrders)[number]) =>
        wo.companyId ?? (wo.assetId ? assets.get(wo.assetId)?.companyId ?? null : null),
    };
  }, [data]);

  const all = data?.workOrders ?? [];
  const now = new Date();
  const statuses = [...new Set(all.map((wo) => wo.status).filter(Boolean))].sort() as string[];
  const priorities = [...new Set(all.map((wo) => wo.priority).filter(Boolean))].sort() as string[];

  const filtered = lookups
    ? all.filter((wo) => {
        const techs = technicianIdsFor(wo);
        const companyId = lookups.companyOf(wo);
        return (
          (state === 'all' ||
            (state === 'open' && isActiveWorkOrderStatus(wo.status)) ||
            (state === 'closed' && !isActiveWorkOrderStatus(wo.status))) &&
          (!status || wo.status === status) &&
          (!priority || wo.priority === priority) &&
          (!company || companyId === company) &&
          (!charger || wo.assetId === charger) &&
          (!age || (ageDays(wo.createdAt, now) ?? 0) > Number(age)) &&
          (assignee !== 'none' || techs.length === 0) &&
          matchesSearch(search, [
            wo.ticketNumber,
            wo.problemDescription,
            wo.location,
            wo.requestorName,
            wo.customerName,
            companyId ? lookups.companies.get(companyId) : null,
            wo.assetId ? lookups.assets.get(wo.assetId)?.name : null,
            ...techs.map((id) => lookups.names[id]),
          ])
        );
      })
    : [];

  if (isLoading) return <LoadingSpinner label="Loading work orders" />;
  if (error) return <ErrorState message={(error as Error).message} />;
  if (!data || !lookups) return null;

  const clientName = (wo: (typeof all)[number]) => {
    const id = lookups.companyOf(wo);
    return id ? lookups.companies.get(id) ?? '—' : '—';
  };
  const techNames = (wo: (typeof all)[number]) => technicianIdsFor(wo).map((id) => lookups.names[id] || id.slice(0, 8));
  const chargerName = charger ? lookups.assets.get(charger)?.name : null;

  return (
    <div>
      <PageHeader
        title="Work orders"
        description="Every work order across all clients. Filter, search and export what you see."
        actions={
          <Link href="/reports/work-orders" className="text-sm font-medium text-primary underline-offset-2 hover:underline">
            Work order report
          </Link>
        }
      />
      <DataNotice warnings={data.warnings} />
      {age || assignee || charger ? (
        <div className="mb-3 flex flex-wrap items-center gap-2 text-sm">
          <span className="text-muted-foreground">Also filtered by:</span>
          {age ? <FilterChip label={`Open over ${age} days`} onClear={() => url.set('age', '')} /> : null}
          {assignee === 'none' ? <FilterChip label="No technician" onClear={() => url.set('assignee', '')} /> : null}
          {charger ? <FilterChip label={`Charger ${chargerName || charger.slice(0, 8)}`} onClear={() => url.set('charger', '')} /> : null}
        </div>
      ) : null}
      <ListToolbar
        search={search}
        onSearch={(value) => {
          setSearch(value);
          setShown(PAGE);
        }}
        searchPlaceholder="Ticket, problem, client, charger, technician"
        count={filtered.length}
        total={all.length}
        selects={[
          {
            id: 'state',
            label: 'State',
            value: state,
            onChange: (value) => url.set('state', value, 'all'),
            options: [
              { value: 'all', label: 'All' },
              { value: 'open', label: 'Open' },
              { value: 'closed', label: 'Closed' },
            ],
          },
          {
            id: 'status',
            label: 'Status',
            value: status,
            onChange: (value) => url.set('status', value),
            options: [{ value: '', label: 'Any status' }, ...statuses.map((value) => ({ value, label: humanize(value) }))],
          },
          {
            id: 'priority',
            label: 'Priority',
            value: priority,
            onChange: (value) => url.set('priority', value),
            options: [{ value: '', label: 'Any priority' }, ...priorities.map((value) => ({ value, label: humanize(value) }))],
          },
          {
            id: 'company',
            label: 'Client',
            value: company,
            onChange: (value) => url.set('company', value),
            options: [{ value: '', label: 'All clients' }, ...data.companies.map((c) => ({ value: c.id, label: c.name }))],
          },
        ]}
        onExport={() =>
          downloadCsv(
            'work-orders',
            ['Ticket', 'Created', 'Status', 'Priority', 'Category', 'Client', 'Charger', 'Location', 'Technicians', 'Requestor', 'Started', 'Completed', 'Time to resolve (hours)', 'Cost (QAR)', 'Problem'],
            filtered.map((wo) => {
              const hours = resolutionHours(wo);
              return [
                wo.ticketNumber || wo.id, wo.createdAt, wo.status, wo.priority, wo.category, clientName(wo),
                wo.assetId ? lookups.assets.get(wo.assetId)?.name : null, wo.location, techNames(wo).join(', '), wo.requestorName,
                wo.startedAt, wo.completedAt, hours != null ? Math.round(hours * 10) / 10 : null, workOrderCost(wo), wo.problemDescription,
              ];
            })
          )
        }
      />
      <SimpleTable
        columns={['Ticket', 'Status', 'Priority', { label: 'Client', truncate: true }, { label: 'Charger', truncate: true }, 'Technicians', 'Opened', 'Completed', 'Updated']}
        empty="No work orders match these filters."
        rows={filtered.slice(0, shown).map((wo) => [
          <span key="t" className="font-medium">{wo.ticketNumber || wo.id.slice(0, 8)}</span>,
          <StatusBadge key="s" value={wo.status} />,
          humanize(wo.priority),
          clientName(wo),
          wo.assetId ? lookups.assets.get(wo.assetId)?.name || '—' : '—',
          <span key="techs">
            {technicianIdsFor(wo).map((id, index) => (
              <span key={id}>
                {index > 0 ? ', ' : ''}
                <Link href={`/technicians/${id}`} className="text-primary underline-offset-2 hover:underline">
                  {lookups.names[id] || id.slice(0, 8)}
                </Link>
              </span>
            ))}
            {technicianIdsFor(wo).length === 0 ? <span className="text-muted-foreground">Unassigned</span> : null}
          </span>,
          <span key="o" title={wo.createdAt ?? undefined}>
            {formatWhen(wo.createdAt)}
            {isActiveWorkOrderStatus(wo.status) ? (
              <span className="ml-1.5 text-xs text-muted-foreground">{Math.floor(ageDays(wo.createdAt, now) ?? 0)}d</span>
            ) : null}
          </span>,
          isCompletedStatus(wo.status) || wo.completedAt ? formatWhen(wo.completedAt) : '—',
          formatAgo(wo.updatedAt),
        ])}
      />
      {filtered.length > shown ? (
        <div className="mt-4 flex justify-center">
          <button
            type="button"
            onClick={() => setShown((value) => value + PAGE)}
            className="inline-flex h-9 items-center rounded-lg border border-border bg-card px-4 text-sm font-medium transition-colors hover:bg-muted"
          >
            Show {Math.min(PAGE, filtered.length - shown)} more
          </button>
        </div>
      ) : null}
    </div>
  );
}

function FilterChip({ label, onClear }: { label: string; onClear: () => void }) {
  return (
    <button
      type="button"
      onClick={onClear}
      className="inline-flex items-center gap-1.5 rounded-full border border-border bg-card px-3 py-1 text-xs font-medium text-foreground transition-colors hover:bg-muted"
      aria-label={`Remove filter: ${label}`}
    >
      {label}
      <span aria-hidden>×</span>
    </button>
  );
}

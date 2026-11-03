import Link from 'next/link';
import { formatAgo, formatWhen } from '@/lib/format';
import type { TimelineItem } from '@/lib/activity-events';
import { Card } from '@/components/ui/Card';
import { EmptyState } from '@/components/ui/PageStates';
import { StatusBadge } from '@/components/StatusBadge';

function clientLabel(client?: Record<string, unknown>): string {
  if (!client) return '';
  return [
    typeof client.app === 'string' ? client.app : null,
    typeof client.platform === 'string' ? client.platform : null,
    typeof client.version === 'string' ? `v${client.version}` : null,
    client.offline === true ? 'offline' : null,
  ]
    .filter(Boolean)
    .join(' · ');
}

export function TimelineList({
  items,
  emptyTitle = 'No technician activity yet',
  emptyDescription = 'Historical work still reconstructs from work orders, PM, and parts.',
  showActor = false,
}: {
  items: TimelineItem[];
  emptyTitle?: string;
  emptyDescription?: string;
  showActor?: boolean;
}) {
  if (items.length === 0) {
    return (
      <Card>
        <EmptyState title={emptyTitle} description={emptyDescription} />
      </Card>
    );
  }

  return (
    <ol className="space-y-3">
      {items.map((item) => (
        <li key={item.id}>
          <Card className="hover:shadow-card">
            <div className="flex flex-wrap items-start justify-between gap-2">
              <div className="min-w-0">
                <p className="font-medium text-foreground">{item.title}</p>
                {showActor && item.actorName ? (
                  <p className="mt-0.5 text-sm text-muted-foreground">
                    {item.actorUserId ? (
                      <Link
                        href={`/technicians/${item.actorUserId}`}
                        className="font-medium text-primary underline-offset-2 hover:underline"
                      >
                        {item.actorName}
                      </Link>
                    ) : (
                      item.actorName
                    )}
                    {item.companyName ? ` · ${item.companyName}` : ''}
                  </p>
                ) : null}
              </div>
              <StatusBadge
                value={item.source}
                label={item.source === 'live' ? 'Live event' : 'Reconstructed'}
              />
            </div>
            {item.detail ? <p className="mt-1 text-sm text-muted-foreground">{item.detail}</p> : null}
            <p className="mt-2 text-xs text-muted-foreground">
              {formatWhen(item.at)} · {formatAgo(item.at)}
            </p>
            <p className="mt-0.5 text-xs text-muted-foreground">
              {item.eventType}
              {item.ticketNumber ? ` · ${item.ticketNumber}` : item.workOrderId ? ` · WO ${item.workOrderId}` : ''}
              {clientLabel(item.client) ? ` · ${clientLabel(item.client)}` : ''}
            </p>
          </Card>
        </li>
      ))}
    </ol>
  );
}

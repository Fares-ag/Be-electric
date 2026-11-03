import Link from 'next/link';
import { ChevronRight } from 'lucide-react';
import { Button } from '@/components/ui/Button';
import { cn } from '@/lib/utils';

export function ListTableRow({
  href,
  children,
  className,
  onDelete,
  deletePending,
}: {
  href: string;
  children: React.ReactNode;
  className?: string;
  onDelete?: () => void;
  deletePending?: boolean;
}) {
  return (
    <tr className={cn('group transition-colors hover:bg-muted/40', className)}>
      {children}
      <td className={onDelete ? 'w-44 text-right' : 'w-12 text-right'}>
        <div className="flex flex-wrap items-center justify-end gap-2">
          {onDelete ? (
            <Button
              type="button"
              variant="destructive"
              size="sm"
              disabled={deletePending}
              onClick={(e) => {
                e.stopPropagation();
                onDelete();
              }}
            >
              {deletePending ? 'Deleting…' : 'Delete'}
            </Button>
          ) : null}
          <Link href={href} className="inline-flex">
            <Button
              variant="outline"
              size="sm"
              className="gap-1 opacity-100 transition-opacity sm:opacity-0 sm:group-hover:opacity-100 sm:group-focus-within:opacity-100"
            >
              View
              <ChevronRight className="h-4 w-4" aria-hidden />
            </Button>
          </Link>
        </div>
      </td>
    </tr>
  );
}

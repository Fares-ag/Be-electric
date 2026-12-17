import { cn } from '@/lib/utils';
import { Card } from '@/components/ui/Card';
import { EmptyState } from '@/components/ui/PageStates';

/**
 * A column is a plain label, or a label with layout hints:
 * - `wrap`: long free text (descriptions, notes) wraps inside a readable width.
 * - `truncate`: medium text (locations, companies) stays on one line and is cut with "…".
 * - `align: 'right'`: numbers.
 * Every other cell stays on one line, so dates and badges never break.
 */
export type TableColumn =
  | string
  | { label: string; wrap?: boolean; truncate?: boolean; align?: 'left' | 'right' };

function columnLabel(column: TableColumn): string {
  return typeof column === 'string' ? column : column.label;
}

export function SimpleTable({
  columns,
  rows,
  empty,
}: {
  columns: TableColumn[];
  rows: Array<Array<React.ReactNode>>;
  empty: string;
}) {
  if (rows.length === 0) {
    return (
      <Card className="p-0 sm:p-0">
        <EmptyState title={empty} className="py-10" />
      </Card>
    );
  }

  const specs = columns.map((column) => (typeof column === 'string' ? { label: column } : column));

  return (
    <Card className="overflow-hidden p-0 sm:p-0">
      <div className="table-scroll-x overflow-x-auto overscroll-x-contain">
        <table className="table-modern">
          <thead>
            <tr>
              {specs.map((column) => (
                <th
                  key={columnLabel(column)}
                  scope="col"
                  className={cn(column.align === 'right' && 'text-right')}
                >
                  {column.label}
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {rows.map((row, index) => (
              <tr key={index}>
                {row.map((cell, cellIndex) => {
                  const column = specs[cellIndex] ?? { label: '' };
                  return (
                    <td
                      key={cellIndex}
                      className={cn(
                        column.align === 'right' && 'text-right tabular-nums',
                        column.wrap && 'whitespace-normal'
                      )}
                    >
                      {column.wrap ? (
                        <div className="min-w-[14rem] max-w-md">{cell}</div>
                      ) : column.truncate ? (
                        <div
                          className="max-w-[14rem] truncate"
                          title={typeof cell === 'string' ? cell : undefined}
                        >
                          {cell}
                        </div>
                      ) : (
                        cell
                      )}
                    </td>
                  );
                })}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </Card>
  );
}

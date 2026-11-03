import { Card } from '@/components/ui/Card';
import { EmptyState } from '@/components/ui/PageStates';

export function SimpleTable({
  columns,
  rows,
  empty,
}: {
  columns: string[];
  rows: Array<Array<React.ReactNode>>;
  empty: string;
}) {
  if (rows.length === 0) {
    return (
      <Card className="p-0">
        <EmptyState title={empty} className="py-10" />
      </Card>
    );
  }

  return (
    <Card className="overflow-hidden p-0 sm:p-0">
      <div className="table-scroll overflow-x-auto">
        <table className="table-modern">
          <thead>
            <tr>
              {columns.map((column) => (
                <th key={column}>{column}</th>
              ))}
            </tr>
          </thead>
          <tbody>
            {rows.map((row, index) => (
              <tr key={index}>
                {row.map((cell, cellIndex) => (
                  <td key={cellIndex} className="align-top">
                    {cell}
                  </td>
                ))}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </Card>
  );
}

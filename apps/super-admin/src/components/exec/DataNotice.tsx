import { AlertTriangle } from 'lucide-react';

/** Names the tables that could not be read, so a gap in a report is never silent. */
export function DataNotice({ warnings }: { warnings: string[] }) {
  if (!warnings.length) return null;
  return (
    <div
      role="status"
      className="mb-6 flex items-start gap-3 rounded-xl border border-amber-200 bg-amber-50 px-4 py-3 text-sm text-amber-950"
    >
      <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-[#d99a06]" aria-hidden />
      <div className="min-w-0">
        <p className="font-medium">Some data couldn&apos;t be loaded, so those figures show as empty</p>
        <ul className="mt-1 list-disc space-y-0.5 pl-4 text-amber-900">
          {warnings.map((warning) => (
            <li key={warning} className="break-words">
              {warning}
            </li>
          ))}
        </ul>
      </div>
    </div>
  );
}

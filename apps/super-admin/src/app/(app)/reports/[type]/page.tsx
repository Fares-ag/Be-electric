import { notFound } from 'next/navigation';
import { REPORTS, findReport, type ReportId } from '@/lib/reports';
import { ReportView } from './ReportView';

export const dynamicParams = false;

export function generateStaticParams() {
  return REPORTS.map((report) => ({ type: report.id }));
}

export default function ReportPage({ params }: { params: { type: string } }) {
  if (!findReport(params.type)) notFound();
  return <ReportView type={params.type as ReportId} />;
}

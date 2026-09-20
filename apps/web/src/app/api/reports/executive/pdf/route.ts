import { NextResponse } from 'next/server';
import { requireAdmin } from '@/lib/api/require-admin';
import { fetchExecutiveReportData } from '@/lib/executive-report/data';
import { buildExecutiveReportHtml } from '@/lib/executive-report/html';
import { htmlToPdfBuffer, loadLogoDataUri } from '@/lib/executive-report/pdf';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

export async function GET(request: Request) {
  const auth = await requireAdmin(request);
  if (!auth.ok) return auth.response;

  try {
    const data = await fetchExecutiveReportData(auth.supabaseAuth);
    data.logoDataUri = loadLogoDataUri();
    const html = buildExecutiveReportHtml(data);
    const pdf = await htmlToPdfBuffer(html);
    const filename = `be-electric-executive-report-${new Date().toISOString().slice(0, 10)}.pdf`;

    return new NextResponse(new Uint8Array(pdf), {
      status: 200,
      headers: {
        'Content-Type': 'application/pdf',
        'Content-Disposition': `attachment; filename="${filename}"`,
        'Cache-Control': 'no-store',
      },
    });
  } catch (error) {
    const message = error instanceof Error ? error.message : 'Failed to generate PDF';
    return NextResponse.json({ error: message }, { status: 500 });
  }
}

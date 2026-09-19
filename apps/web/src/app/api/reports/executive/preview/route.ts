import { NextResponse } from 'next/server';
import { requireAdmin } from '@/lib/api/require-admin';
import { fetchExecutiveReportData } from '@/lib/executive-report/data';
import { buildExecutiveReportHtml } from '@/lib/executive-report/html';
import { loadLogoDataUri } from '@/lib/executive-report/pdf';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

export async function GET(request: Request) {
  const auth = await requireAdmin(request);
  if (!auth.ok) return auth.response;

  try {
    const data = await fetchExecutiveReportData(auth.supabaseAuth);
    data.logoDataUri = loadLogoDataUri();
    const html = buildExecutiveReportHtml(data);

    return new NextResponse(html, {
      status: 200,
      headers: {
        'Content-Type': 'text/html; charset=utf-8',
        'Cache-Control': 'no-store',
      },
    });
  } catch (error) {
    const message = error instanceof Error ? error.message : 'Failed to build preview';
    return NextResponse.json({ error: message }, { status: 500 });
  }
}

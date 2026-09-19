'use client';

import { useState } from 'react';
import Link from 'next/link';
import { FileText, Download, ExternalLink } from 'lucide-react';
import { Card } from '@/components/ui/Card';
import { Button } from '@/components/ui/Button';
import { PageHeader } from '@/components/ui/PageStates';
import { supabase } from '@/lib/supabase';

export default function ExecutiveReportPage() {
  const [downloading, setDownloading] = useState(false);
  const [previewing, setPreviewing] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function getAccessToken(): Promise<string> {
    const { data, error: sessionError } = await supabase.auth.getSession();
    if (sessionError) throw sessionError;
    const token = data.session?.access_token;
    if (!token) throw new Error('You must be signed in to generate the report.');
    return token;
  }

  async function handleDownload() {
    if (downloading) return;
    setDownloading(true);
    setError(null);
    try {
      const token = await getAccessToken();
      const res = await fetch('/api/reports/executive/pdf', {
        headers: { Authorization: `Bearer ${token}` },
      });
      if (!res.ok) {
        const body = (await res.json().catch(() => null)) as { error?: string } | null;
        throw new Error(body?.error ?? `Download failed (${res.status})`);
      }
      const blob = await res.blob();
      const url = URL.createObjectURL(blob);
      const anchor = document.createElement('a');
      anchor.href = url;
      anchor.download = `be-electric-executive-report-${new Date().toISOString().slice(0, 10)}.pdf`;
      anchor.click();
      URL.revokeObjectURL(url);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Download failed');
    } finally {
      setDownloading(false);
    }
  }

  async function handlePreview() {
    if (previewing) return;
    setPreviewing(true);
    setError(null);
    try {
      const token = await getAccessToken();
      const res = await fetch('/api/reports/executive/preview', {
        headers: { Authorization: `Bearer ${token}` },
      });
      if (!res.ok) {
        const body = (await res.json().catch(() => null)) as { error?: string } | null;
        throw new Error(body?.error ?? `Preview failed (${res.status})`);
      }
      const html = await res.text();
      const blob = new Blob([html], { type: 'text/html;charset=utf-8' });
      const url = URL.createObjectURL(blob);
      window.open(url, '_blank', 'noopener,noreferrer');
      window.setTimeout(() => URL.revokeObjectURL(url), 60_000);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Preview failed');
    } finally {
      setPreviewing(false);
    }
  }

  return (
    <div className="space-y-6">
      <PageHeader
        title="Executive PDF Report"
        description="Branded operations summary with work orders, chargers, companies, trends, and KPIs."
        actions={
          <Link href="/reports" className="text-sm font-medium text-primary underline underline-offset-2">
            Back to reports
          </Link>
        }
      />

      <Card className="space-y-5 p-6">
        <div className="flex items-start gap-4">
          <div className="flex h-12 w-12 items-center justify-center rounded-xl bg-[rgb(var(--accent))] text-[rgb(var(--primary))]">
            <FileText className="h-6 w-6" aria-hidden />
          </div>
          <div className="space-y-2">
            <h2 className="text-base font-semibold text-foreground">Be Electric executive report</h2>
            <p className="text-sm text-muted-foreground max-w-2xl">
              Generates a print-ready A4 PDF with Be Electric branding, executive KPIs, a six-month
              work order trend graph (created vs completed), status and priority breakdowns, charger
              and company summaries, PM status, and recently completed work orders.
            </p>
          </div>
        </div>

        <ul className="grid gap-2 text-sm text-muted-foreground sm:grid-cols-2">
          <li>Six-month trend graph: created vs completed work orders</li>
          <li>Month-over-month change highlights</li>
          <li>Status donut, priority bars, and top sites</li>
          <li>Company portfolio with open work orders</li>
          <li>PM occurrence status and overdue count</li>
          <li>Open support request count</li>
        </ul>

        <div className="flex flex-wrap gap-3">
          <Button type="button" onClick={handleDownload} disabled={downloading} className="gap-2">
            <Download className="h-4 w-4" aria-hidden />
            {downloading ? 'Generating PDF…' : 'Download PDF'}
          </Button>
          <Button
            type="button"
            variant="outline"
            onClick={handlePreview}
            disabled={previewing}
            className="gap-2"
          >
            <ExternalLink className="h-4 w-4" aria-hidden />
            {previewing ? 'Opening preview…' : 'Preview in browser'}
          </Button>
        </div>

        {error ? (
          <p className="text-sm text-destructive" role="alert">
            {error}
          </p>
        ) : null}
      </Card>
    </div>
  );
}

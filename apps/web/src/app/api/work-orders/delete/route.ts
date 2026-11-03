import { createClient } from '@supabase/supabase-js';
import { NextResponse } from 'next/server';
import { requireAdmin } from '@/lib/api/require-admin';

/**
 * Permanently removes a work order and linked parts_requests (service role).
 */
export async function POST(request: Request) {
  const auth = await requireAdmin(request);
  if (!auth.ok) return auth.response;

  const serviceRoleKey = process.env.SUPABASE_SERVICE_ROLE_KEY;
  if (!serviceRoleKey) {
    return NextResponse.json(
      { error: 'SUPABASE_SERVICE_ROLE_KEY is not set.' },
      { status: 500 }
    );
  }

  const body = await request.json().catch(() => ({}));
  const { id } = body as { id?: string };

  if (!id?.trim()) {
    return NextResponse.json({ error: 'Work order id is required' }, { status: 400 });
  }

  const workOrderId = id.trim();

  const supabaseService = createClient(
    process.env.NEXT_PUBLIC_SUPABASE_URL!,
    serviceRoleKey,
    { auth: { autoRefreshToken: false, persistSession: false } }
  );

  const { data: wo, error: fetchError } = await supabaseService
    .from('work_orders')
    .select('id, ticketNumber')
    .eq('id', workOrderId)
    .maybeSingle();

  if (fetchError) {
    return NextResponse.json({ error: fetchError.message }, { status: 500 });
  }
  if (!wo) {
    return NextResponse.json({ error: 'Work order not found' }, { status: 404 });
  }

  const { error: partsError } = await supabaseService
    .from('parts_requests')
    .delete()
    .eq('workOrderId', workOrderId);

  if (partsError) {
    return NextResponse.json(
      { error: `Could not remove linked parts requests: ${partsError.message}` },
      { status: 500 }
    );
  }

  const { error: deleteError } = await supabaseService
    .from('work_orders')
    .delete()
    .eq('id', workOrderId);

  if (deleteError) {
    return NextResponse.json({ error: deleteError.message }, { status: 500 });
  }

  return NextResponse.json({ ok: true, ticketNumber: wo.ticketNumber });
}

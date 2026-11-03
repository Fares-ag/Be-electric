import { NextResponse } from 'next/server';
import { requireSuperAdmin } from '@/lib/api/require-super-admin';

export async function POST(request: Request) {
  const auth = await requireSuperAdmin(request);
  if (!auth.ok) return auth.response;

  const body = await request.json().catch(() => ({}));
  const email = typeof body.email === 'string' ? body.email.trim().toLowerCase() : '';
  const enabled = body.enabled !== false;
  if (!email) {
    return NextResponse.json({ error: 'Email is required' }, { status: 400 });
  }

  const { error } = await auth.supabaseAuth.rpc('set_super_admin', {
    p_email: email,
    p_enabled: enabled,
  });
  if (error) {
    return NextResponse.json({ error: error.message }, { status: 403 });
  }

  return NextResponse.json({ ok: true });
}

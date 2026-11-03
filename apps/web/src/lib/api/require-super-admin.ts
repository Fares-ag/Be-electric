import { NextResponse } from 'next/server';
import { requireAdmin, type RequireAdminResult } from '@/lib/api/require-admin';

export type RequireSuperAdminResult = RequireAdminResult;

type AdminCheckRow = { is_admin: boolean; is_manager: boolean; is_super_admin?: boolean };

/**
 * Super Admin API gate. Does not change get_my_role() / requireAdmin.
 * Callers must already be an active portal admin with admin_users.is_super_admin.
 */
export async function requireSuperAdmin(request: Request): Promise<RequireSuperAdminResult> {
  const admin = await requireAdmin(request);
  if (!admin.ok) return admin;

  const { data, error } = await admin.supabaseAuth.rpc('get_admin_by_email', {
    p_email: admin.email,
  });
  if (error) {
    return {
      ok: false,
      response: NextResponse.json({ error: 'Unable to verify Super Admin access' }, { status: 403 }),
    };
  }

  const row = (data as AdminCheckRow[] | null)?.[0];
  if (!row?.is_super_admin) {
    return {
      ok: false,
      response: NextResponse.json({ error: 'Forbidden: Super Admin required' }, { status: 403 }),
    };
  }

  return admin;
}

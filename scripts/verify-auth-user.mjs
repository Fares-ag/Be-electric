import fs from 'node:fs';
import path from 'node:path';
import { createClient } from '@supabase/supabase-js';

const repoRoot = path.resolve(import.meta.dirname, '..');

function loadEnvFile(filePath) {
  if (!fs.existsSync(filePath)) return {};
  const out = {};
  for (const line of fs.readFileSync(filePath, 'utf8').split(/\r?\n/)) {
    const trimmed = line.trim();
    if (!trimmed || trimmed.startsWith('#')) continue;
    const eq = trimmed.indexOf('=');
    if (eq <= 0) continue;
    const key = trimmed.slice(0, eq).trim();
    let val = trimmed.slice(eq + 1).trim();
    if (
      (val.startsWith('"') && val.endsWith('"')) ||
      (val.startsWith("'") && val.endsWith("'"))
    ) {
      val = val.slice(1, -1);
    }
    out[key] = val;
  }
  return out;
}

const email = (process.argv[2] || '').trim().toLowerCase();
if (!email) {
  console.error('Usage: node scripts/verify-auth-user.mjs user@example.com');
  process.exit(1);
}

const env = {
  ...loadEnvFile(path.join(repoRoot, 'apps/web/.env.local')),
  ...loadEnvFile(path.join(repoRoot, 'apps/super-admin/.env.local')),
};

const url = env.NEXT_PUBLIC_SUPABASE_URL?.trim();
const serviceKey = env.SUPABASE_SERVICE_ROLE_KEY?.trim();
const admin = createClient(url, serviceKey, {
  auth: { autoRefreshToken: false, persistSession: false },
});

console.log('Supabase project:', url);

let authUser = null;
for (let page = 1; page <= 20; page++) {
  const { data, error } = await admin.auth.admin.listUsers({ page, perPage: 200 });
  if (error) throw error;
  authUser = data.users.find((u) => u.email?.toLowerCase() === email) ?? null;
  if (authUser || data.users.length < 200) break;
}

console.log('Auth user:', authUser ? { id: authUser.id, email: authUser.email, confirmed: !!authUser.email_confirmed_at } : null);

const { data: profile, error: profileErr } = await admin
  .from('users')
  .select('id, email, name, role, isActive')
  .ilike('email', email)
  .maybeSingle();
console.log('public.users:', profileErr?.message ?? profile);

const { data: adminRow, error: adminErr } = await admin
  .from('admin_users')
  .select('email, is_admin, is_manager, is_super_admin')
  .ilike('email', email)
  .maybeSingle();
console.log('admin_users:', adminErr?.message ?? adminRow);

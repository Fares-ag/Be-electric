/**
 * Ensures a Supabase Auth user exists and is flagged Super Admin in admin_users.
 * Uses SUPABASE_SERVICE_ROLE_KEY from apps/super-admin/.env.local (or apps/web/.env.local).
 *
 * Usage:
 *   node scripts/ensure-super-admin-access.mjs
 *   node scripts/ensure-super-admin-access.mjs --email you@company.com --password 'YourPass123!'
 */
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

function parseArgs(argv) {
  const args = { email: 'beelectric@q-auto.com', password: 'SuperAdmin-Test-2026!' };
  for (let i = 2; i < argv.length; i++) {
    if (argv[i] === '--email' && argv[i + 1]) args.email = argv[++i];
    else if (argv[i] === '--password' && argv[i + 1]) args.password = argv[++i];
  }
  return args;
}

const env = {
  ...loadEnvFile(path.join(repoRoot, 'apps/web/.env.local')),
  ...loadEnvFile(path.join(repoRoot, 'apps/super-admin/.env.local')),
};

const url = env.NEXT_PUBLIC_SUPABASE_URL?.trim();
const serviceKey = env.SUPABASE_SERVICE_ROLE_KEY?.trim();
const { email, password } = parseArgs(process.argv);

if (!url || !serviceKey) {
  console.error(
    'Missing NEXT_PUBLIC_SUPABASE_URL or SUPABASE_SERVICE_ROLE_KEY in apps/super-admin/.env.local'
  );
  process.exit(1);
}

const admin = createClient(url, serviceKey, {
  auth: { autoRefreshToken: false, persistSession: false },
});

async function findAuthUserByEmail(targetEmail) {
  let page = 1;
  const perPage = 200;
  while (page <= 20) {
    const { data, error } = await admin.auth.admin.listUsers({ page, perPage });
    if (error) throw error;
    const match = data.users.find(
      (u) => u.email?.toLowerCase() === targetEmail.toLowerCase()
    );
    if (match) return match;
    if (data.users.length < perPage) break;
    page += 1;
  }
  return null;
}

async function main() {
  console.log(`Project: ${url}`);
  console.log(`Email: ${email}`);

  let authUser = await findAuthUserByEmail(email);
  if (!authUser) {
    const { data, error } = await admin.auth.admin.createUser({
      email,
      password,
      email_confirm: true,
      user_metadata: { name: 'Be Electric Super Admin' },
    });
    if (error) throw error;
    authUser = data.user;
    console.log('Created Auth user:', authUser.id);
  } else {
    const { data, error } = await admin.auth.admin.updateUserById(authUser.id, {
      password,
      email_confirm: true,
    });
    if (error) throw error;
    console.log('Updated password for Auth user:', authUser.id);
  }

  const { error: adminRowError } = await admin.from('admin_users').upsert(
    {
      email,
      is_admin: true,
      is_manager: true,
      is_super_admin: true,
      updated_at: new Date().toISOString(),
    },
    { onConflict: 'email' }
  );

  if (adminRowError) {
    if (/is_super_admin|column/.test(adminRowError.message)) {
      console.error(
        '\nadmin_users.is_super_admin is missing. Apply migration:\n' +
          '  supabase db push --linked\n' +
          'Or run supabase/migrations/20261026120000_super_admin_and_technician_activity.sql in the SQL editor.\n'
      );
    }
    throw adminRowError;
  }

  const { data: profile } = await admin
    .from('users')
    .select('id')
    .ilike('email', email)
    .maybeSingle();

  if (!profile) {
    const { error: profileError } = await admin.from('users').insert({
      id: authUser.id,
      email,
      name: 'Be Electric Super Admin',
      role: 'admin',
      isActive: true,
      createdAt: new Date().toISOString(),
      updatedAt: new Date().toISOString(),
    });
    if (profileError && !/duplicate|unique/i.test(profileError.message)) {
      console.warn('Could not create public.users row:', profileError.message);
    } else {
      console.log('Ensured public.users profile.');
    }
  }

  const { data: rpcData, error: rpcError } = await admin.rpc('is_super_admin');
  if (rpcError && /is_super_admin|function/.test(rpcError.message)) {
    console.warn(
      'RPC is_super_admin() not available yet — apply migration 20261026120000 on this project.'
    );
  } else if (!rpcError) {
    console.log('is_super_admin() callable (returns', rpcData, 'when called with service role — expected false).');
  }

  console.log('\n--- Super Admin login (localhost:3001/login) ---');
  console.log('Email:   ', email);
  console.log('Password:', password);
  console.log('-----------------------------------------------\n');
}

main().catch((err) => {
  console.error(err.message || err);
  process.exit(1);
});

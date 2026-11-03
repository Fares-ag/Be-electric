/**
 * Set Supabase Auth password for an existing user (password only; no admin_users changes).
 *
 * Usage:
 *   node scripts/set-auth-password.mjs --email user@example.com --password 'secret'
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
  const args = { email: '', password: '', createIfMissing: false, role: 'admin', name: '' };
  for (let i = 2; i < argv.length; i++) {
    if (argv[i] === '--email' && argv[i + 1]) args.email = argv[++i];
    else if (argv[i] === '--password' && argv[i + 1]) args.password = argv[++i];
    else if (argv[i] === '--create-if-missing') args.createIfMissing = true;
    else if (argv[i] === '--role' && argv[i + 1]) args.role = argv[++i];
    else if (argv[i] === '--name' && argv[i + 1]) args.name = argv[++i];
  }
  if (!args.email || !args.password) {
    console.error(
      'Usage: node scripts/set-auth-password.mjs --email USER --password PASS [--create-if-missing] [--role admin] [--name "Display Name"]'
    );
    process.exit(1);
  }
  return args;
}

const env = {
  ...loadEnvFile(path.join(repoRoot, 'apps/web/.env.local')),
  ...loadEnvFile(path.join(repoRoot, 'apps/super-admin/.env.local')),
};

const url = env.NEXT_PUBLIC_SUPABASE_URL?.trim();
const serviceKey = env.SUPABASE_SERVICE_ROLE_KEY?.trim();
const { email, password, createIfMissing, role, name } = parseArgs(process.argv);
const normalizedEmail = email.trim().toLowerCase();
const displayName = name.trim() || normalizedEmail.split('@')[0] || normalizedEmail;

if (!url || !serviceKey) {
  console.error(
    'Missing NEXT_PUBLIC_SUPABASE_URL or SUPABASE_SERVICE_ROLE_KEY in apps/web/.env.local'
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
  let authUser = await findAuthUserByEmail(normalizedEmail);
  if (!authUser) {
    if (!createIfMissing) {
      console.error('No Auth user found for:', normalizedEmail);
      console.error('Re-run with --create-if-missing to create the account.');
      process.exit(1);
    }
    const { data, error } = await admin.auth.admin.createUser({
      email: normalizedEmail,
      password,
      email_confirm: true,
      user_metadata: { name: displayName, role },
    });
    if (error) throw error;
    authUser = data.user;
    console.log('Created Auth user:', authUser.id);

    const now = new Date().toISOString();
    const { error: profileError } = await admin.from('users').insert({
      id: authUser.id,
      email: normalizedEmail,
      name: displayName,
      role,
      isActive: true,
      createdAt: now,
      updatedAt: now,
    });
    if (profileError && !/duplicate|unique/i.test(profileError.message)) {
      throw profileError;
    }

    if (role === 'admin' || role === 'manager') {
      const { error: adminErr } = await admin.from('admin_users').upsert(
        {
          email: normalizedEmail,
          is_admin: role === 'admin',
          is_manager: role === 'manager' || role === 'admin',
          updated_at: now,
        },
        { onConflict: 'email' }
      );
      if (adminErr) throw adminErr;
      console.log('Ensured admin_users row for portal access.');
    }
  } else {
    const { error } = await admin.auth.admin.updateUserById(authUser.id, {
      password,
      email_confirm: true,
    });
    if (error) throw error;
    console.log('Password updated for', normalizedEmail, `(id: ${authUser.id})`);
  }
}

main().catch((err) => {
  console.error(err.message || err);
  process.exit(1);
});

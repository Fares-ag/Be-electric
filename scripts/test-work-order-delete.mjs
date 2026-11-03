/**
 * Smoke test: create a throwaway work order, delete it (parts_requests + work_orders).
 */
import fs from 'node:fs';
import path from 'node:path';
import { createClient } from '@supabase/supabase-js';
import { randomUUID } from 'node:crypto';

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

const env = loadEnvFile(path.join(repoRoot, 'apps/web/.env.local'));
const url = env.NEXT_PUBLIC_SUPABASE_URL?.trim();
const serviceKey = env.SUPABASE_SERVICE_ROLE_KEY?.trim();
if (!url || !serviceKey) {
  console.error('Missing Supabase env in apps/web/.env.local');
  process.exit(1);
}

const admin = createClient(url, serviceKey, {
  auth: { autoRefreshToken: false, persistSession: false },
});

const { data: requestor, error: userErr } = await admin
  .from('users')
  .select('id')
  .eq('role', 'admin')
  .limit(1)
  .maybeSingle();
if (userErr) throw userErr;
if (!requestor?.id) throw new Error('No admin user found for smoke test insert');

const id = randomUUID();
const ticket = `WO-DELETE-TEST-${Date.now()}`;
const now = new Date().toISOString();

const { error: insertError } = await admin.from('work_orders').insert({
  id,
  requestorId: requestor.id,
  id,
  ticketNumber: ticket,
  problemDescription: 'Automated delete smoke test',
  status: 'open',
  priority: 'medium',
  createdAt: now,
  updatedAt: now,
});
if (insertError) throw insertError;
console.log('Created', ticket, id);

const { error: prError } = await admin.from('parts_requests').delete().eq('workOrderId', id);
if (prError) throw prError;

const { error: delError } = await admin.from('work_orders').delete().eq('id', id);
if (delError) throw delError;

const { data: check } = await admin.from('work_orders').select('id').eq('id', id).maybeSingle();
if (check) throw new Error('Work order still exists after delete');
console.log('Delete smoke test OK');

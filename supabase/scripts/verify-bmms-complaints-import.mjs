#!/usr/bin/env node
/**
 * Verify BMMS complaints import results.
 *
 * Usage (from repo root):
 *   node supabase/scripts/verify-bmms-complaints-import.mjs
 */

import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { createClient } from '@supabase/supabase-js';

const repoRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
const IMPORT_SOURCE = 'bmms_complaints_import';

function loadEnv() {
  const envPath = path.join(repoRoot, 'apps/web/.env.local');
  if (!fs.existsSync(envPath)) throw new Error('Missing apps/web/.env.local');
  const raw = fs.readFileSync(envPath, 'utf8');
  const url = raw.match(/NEXT_PUBLIC_SUPABASE_URL=(.+)/)?.[1]?.trim();
  const serviceKey = raw.match(/SUPABASE_SERVICE_ROLE_KEY=(.+)/)?.[1]?.trim();
  if (!url || !serviceKey) throw new Error('Missing SUPABASE_URL or SUPABASE_SERVICE_ROLE_KEY');
  return { url: url.replace(/\/$/, ''), serviceKey };
}

const { url, serviceKey } = loadEnv();
const supabase = createClient(url, serviceKey, {
  auth: { autoRefreshToken: false, persistSession: false },
});

const { count, error: countError } = await supabase
  .from('work_orders')
  .select('id', { count: 'exact', head: true })
  .contains('metadata', { source: IMPORT_SOURCE });

if (countError) throw new Error(countError.message);

console.log(`Rows with metadata.source=${IMPORT_SOURCE}: ${count ?? 0}\n`);

const { data, error } = await supabase
  .from('work_orders')
  .select(
    'ticketNumber, status, category, problemDescription, createdAt, completedAt, metadata, company:companies(name), asset:assets(serialNumber, model)'
  )
  .contains('metadata', { source: IMPORT_SOURCE })
  .order('createdAt', { ascending: true })
  .limit(12);

if (error) throw new Error(error.message);

for (const row of data ?? []) {
  const serial = row.asset?.serialNumber ?? row.metadata?.serial ?? '—';
  const company = row.company?.name ?? '—';
  console.log(
    `${row.ticketNumber} | ${row.status} | ${row.category ?? '—'} | ${company} | ${serial} | created=${row.createdAt} | completed=${row.completedAt ?? 'null'}`
  );
}

const { data: categoryRows, error: categoryError } = await supabase
  .from('work_orders')
  .select('category')
  .contains('metadata', { source: IMPORT_SOURCE });

if (categoryError) throw new Error(categoryError.message);

const categoryCounts = (categoryRows ?? []).reduce((acc, row) => {
  const key = row.category ?? 'unknown';
  acc[key] = (acc[key] ?? 0) + 1;
  return acc;
}, {});

console.log('\nCategory counts:');
for (const [category, total] of Object.entries(categoryCounts)) {
  console.log(`  ${category}: ${total}`);
}

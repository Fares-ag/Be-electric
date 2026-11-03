#!/usr/bin/env node
/**
 * Clear all PPM / PM data (schedules, occurrences, legacy pm_tasks).
 * KEEPS: companies, assets, users, work orders, etc.
 *
 *   node supabase/scripts/clear-ppm-all.mjs --dry-run
 *   node supabase/scripts/clear-ppm-all.mjs --execute
 */
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const repoRoot = path.resolve(__dirname, '../..');

function loadEnv() {
  const envPath = path.join(repoRoot, 'apps/web/.env.local');
  if (!fs.existsSync(envPath)) throw new Error('Missing apps/web/.env.local');
  const raw = fs.readFileSync(envPath, 'utf8');
  const url = raw.match(/NEXT_PUBLIC_SUPABASE_URL=(.+)/)?.[1]?.trim();
  const serviceKey = raw.match(/SUPABASE_SERVICE_ROLE_KEY=(.+)/)?.[1]?.trim();
  if (!url || !serviceKey) throw new Error('Missing SUPABASE_URL or SUPABASE_SERVICE_ROLE_KEY');
  return { url: url.replace(/\/$/, ''), serviceKey };
}

const PM_TABLES = ['pm_task_occurrences', 'pm_schedules', 'pm_tasks'];
const STORAGE_PREFIXES = ['pm_occurrences', 'pm_tasks'];

const args = new Set(process.argv.slice(2));
const dryRun = !args.has('--execute');

const { url, serviceKey } = loadEnv();

function restHeaders(extra = {}) {
  return { apikey: serviceKey, Authorization: `Bearer ${serviceKey}`, ...extra };
}

async function countTable(table) {
  const res = await fetch(`${url}/rest/v1/${table}?select=id&limit=1`, {
    headers: { ...restHeaders(), Prefer: 'count=exact' },
  });
  if (!res.ok) throw new Error(`count ${table}: ${res.status} ${await res.text()}`);
  const match = (res.headers.get('content-range') ?? '').match(/\/(\d+)$/);
  return match ? Number(match[1]) : 0;
}

async function deleteAllRows(table) {
  const res = await fetch(`${url}/rest/v1/${table}?id=not.is.null`, {
    method: 'DELETE',
    headers: restHeaders({ Prefer: 'return=minimal' }),
  });
  if (res.status === 204 || res.status === 200) return;
  throw new Error(`delete ${table}: ${res.status} ${await res.text()}`);
}

async function resetAssetMaintenanceDates() {
  const res = await fetch(`${url}/rest/v1/assets?id=not.is.null`, {
    method: 'PATCH',
    headers: restHeaders({ 'Content-Type': 'application/json', Prefer: 'return=minimal' }),
    body: JSON.stringify({
      lastMaintenanceDate: null,
      nextMaintenanceDate: null,
      updatedAt: new Date().toISOString(),
    }),
  });
  if (!res.ok) throw new Error(`reset assets: ${res.status} ${await res.text()}`);
}

async function listStorageObjects(bucket, prefix = '') {
  const res = await fetch(`${url}/storage/v1/object/list/${bucket}`, {
    method: 'POST',
    headers: restHeaders({ 'Content-Type': 'application/json' }),
    body: JSON.stringify({ prefix, limit: 1000, offset: 0 }),
  });
  if (!res.ok) throw new Error(`list storage: ${res.status} ${await res.text()}`);
  return res.json();
}

async function collectFilesRecursive(bucket, prefix) {
  const entries = await listStorageObjects(bucket, prefix);
  const files = [];
  for (const entry of entries) {
    const fullPath = prefix ? `${prefix}/${entry.name}` : entry.name;
    if (entry.id) files.push(fullPath);
    else files.push(...(await collectFilesRecursive(bucket, fullPath)));
  }
  return files;
}

async function deleteStorageObject(bucket, objectPath) {
  const encoded = objectPath.split('/').map(encodeURIComponent).join('/');
  const res = await fetch(`${url}/storage/v1/object/${bucket}/${encoded}`, {
    method: 'DELETE',
    headers: restHeaders(),
  });
  if (res.status === 200 || res.status === 204) return;
  throw new Error(`delete storage: ${res.status} ${await res.text()}`);
}

async function report(label) {
  console.log(`\n=== ${label} ===`);
  for (const table of PM_TABLES) {
    console.log(`${table.padEnd(24)} ${String(await countTable(table)).padStart(6)}`);
  }
}

console.log(`Target: ${url}`);
console.log(`Mode: ${dryRun ? 'DRY RUN' : 'EXECUTE'}`);
await report('BEFORE');

if (dryRun) {
  console.log('\nRe-run with --execute to clear all PPM data.');
  process.exit(0);
}

for (const table of PM_TABLES) {
  await deleteAllRows(table);
  console.log(`cleared ${table}`);
}

await resetAssetMaintenanceDates();
console.log('reset asset lastMaintenanceDate / nextMaintenanceDate');

let storageDeleted = 0;
for (const prefix of STORAGE_PREFIXES) {
  for (const filePath of await collectFilesRecursive('files', prefix)) {
    await deleteStorageObject('files', filePath);
    storageDeleted += 1;
  }
}
console.log(`deleted ${storageDeleted} PM file(s) from storage`);

await report('AFTER');
console.log('\nDone.');

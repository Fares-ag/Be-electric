#!/usr/bin/env node
/**
 * Bulk import BMMS complaints spreadsheet rows as completed work orders.
 *
 * Usage (from repo root):
 *   node supabase/scripts/import-bmms-complaints.mjs --dry-run
 *   node supabase/scripts/import-bmms-complaints.mjs --execute
 *   npm run import:bmms-complaints -- --dry-run
 */

import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { randomUUID } from 'node:crypto';
import { createClient } from '@supabase/supabase-js';
import XLSX from 'xlsx';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const repoRoot = path.resolve(__dirname, '../..');
const DEFAULT_XLSX = path.join(repoRoot, 'supabase/data/complains-for-bmms.xlsx');
const IMPORT_SOURCE = 'bmms_complaints_import';

const COMPANY_DEFS = [
  {
    label: 'Doha Festival City',
    match: ['doha festival', 'dfc'],
    name: 'Doha Festival City',
    id: 'company-doha-festival-city',
    requestorHint: 'Sivasubramaniyan',
  },
  {
    label: 'Al Hazm Mall',
    match: ['al hazm', 'al-hazm', 'hazm mall'],
    name: 'Al Hazm Mall',
    id: 'company-al-hazm-mall',
    requestorHint: 'Rasmiya',
  },
  {
    label: 'Doha Oasis',
    match: ['doha oasis'],
    name: 'Doha Oasis',
    id: 'company-doha-oasis',
    requestorHint: 'Binu',
  },
  {
    label: 'Ezdan Palace',
    match: ['ezdan palace', 'ezdan'],
    name: 'Ezdan Palace',
    id: 'company-ezdan-palace',
    requestorHint: 'Security Ezdan',
  },
  {
    label: 'W-Hotel',
    match: ['w hotel', 'w-hotel'],
    name: 'W Hotel',
    id: 'company-w-hotel',
    requestorHint: 'Sofia',
  },
  {
    label: 'The Pearl Qatar (UDC & AUDI)',
    match: ['pearl qatar', 'udc', 'audi'],
    name: 'The Pearl Qatar (UDC & AUDI)',
    id: 'company-pearl-qatar',
    requestorHint: null,
  },
  {
    label: 'Dukhan Bank',
    match: ['dukhan bank', 'dukhan'],
    name: 'Dukhan Bank',
    id: 'company-dukhan-bank',
    requestorHint: null,
  },
  {
    label: 'Military Medical City Hospital',
    match: ['military medical', 'medical city hospital'],
    name: 'Military Medical City Hospital',
    id: 'company-military-medical-city',
    requestorHint: null,
  },
  {
    label: 'HIA',
    match: ['hia', 'hamad international'],
    name: 'HIA',
    id: 'company-hia',
    requestorHint: null,
  },
];

function loadEnv() {
  const envPath = path.join(repoRoot, 'apps/web/.env.local');
  if (!fs.existsSync(envPath)) throw new Error('Missing apps/web/.env.local');
  const raw = fs.readFileSync(envPath, 'utf8');
  const url = raw.match(/NEXT_PUBLIC_SUPABASE_URL=(.+)/)?.[1]?.trim();
  const serviceKey = raw.match(/SUPABASE_SERVICE_ROLE_KEY=(.+)/)?.[1]?.trim();
  if (!url || !serviceKey) throw new Error('Missing SUPABASE_URL or SUPABASE_SERVICE_ROLE_KEY');
  return { url: url.replace(/\/$/, ''), serviceKey };
}

function normalize(value) {
  return String(value ?? '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, ' ')
    .trim();
}

function findCompanyDef(location) {
  const n = normalize(location);
  return COMPANY_DEFS.find(
    (def) => normalize(def.label) === n || def.match.some((m) => n.includes(normalize(m)))
  );
}

function findCompanyRecord(companies, def) {
  const patterns = [normalize(def.name), ...def.match.map(normalize)];
  return companies.find((company) => {
    const name = normalize(company.name);
    return patterns.some((pattern) => name.includes(pattern) || pattern.includes(name));
  });
}

function toDate(value) {
  if (!value) return null;
  if (value instanceof Date && !Number.isNaN(value.getTime())) return value;
  if (typeof value === 'number') {
    const parsed = XLSX.SSF.parse_date_code(value);
    if (!parsed) return null;
    return new Date(parsed.y, parsed.m - 1, parsed.d);
  }
  const parsed = new Date(value);
  return Number.isNaN(parsed.getTime()) ? null : parsed;
}

function dateOnly(value) {
  const date = toDate(value);
  if (!date) return null;
  return new Date(Date.UTC(date.getFullYear(), date.getMonth(), date.getDate()));
}

function addDays(date, days) {
  const next = new Date(date.getTime());
  next.setUTCDate(next.getUTCDate() + days);
  return next;
}

function toIsoDate(date) {
  return date.toISOString().slice(0, 10);
}

function toIsoMidday(date) {
  const copy = new Date(date.getTime());
  copy.setUTCHours(12, 0, 0, 0);
  return copy.toISOString();
}

function manufacturerFromChargerName(name, serialNumber) {
  const trimmedName = String(name ?? '').trim();
  if (!trimmedName) return null;
  if (trimmedName.toUpperCase().startsWith('KOS')) return 'Kostad';
  const trimmedSerial = String(serialNumber ?? '').trim();
  if (trimmedSerial.toUpperCase().startsWith('KOS')) return 'Siemens';
  return null;
}

function randomCompletionDate(startDate, now = new Date()) {
  const start = dateOnly(startDate);
  if (!start) throw new Error('Cannot randomize completion without a valid start date');

  const minEnd = addDays(start, 1);
  const maxEnd = addDays(start, 14);
  const yesterday = addDays(dateOnly(now), -1);

  let effectiveMax = maxEnd.getTime() <= yesterday.getTime() ? maxEnd : yesterday;
  if (effectiveMax.getTime() < minEnd.getTime()) {
    effectiveMax = effectiveMax.getTime() >= start.getTime() ? effectiveMax : start;
    return effectiveMax;
  }

  const spanMs = effectiveMax.getTime() - minEnd.getTime();
  const offsetMs = Math.floor(Math.random() * (spanMs + 1));
  return new Date(minEnd.getTime() + offsetMs);
}

function resolveCompletionDate(row, createdAt, now = new Date()) {
  const resolution = dateOnly(row.resolutionDate);
  if (resolution) return resolution;
  return randomCompletionDate(createdAt, now);
}

function isHeaderRow(row) {
  const joined = row.map((cell) => String(cell ?? '')).join(' ').toLowerCase();
  return joined.includes('corrective complains') || joined.includes('resolution date');
}

function isSerial(value) {
  const serial = String(value ?? '').trim();
  return /^KOS/i.test(serial);
}

function parseSpreadsheetRows(xlsxPath) {
  if (!fs.existsSync(xlsxPath)) throw new Error(`Missing spreadsheet: ${xlsxPath}`);

  const workbook = XLSX.readFile(xlsxPath, { cellDates: true });
  const sheet = workbook.Sheets[workbook.SheetNames[0]];
  const rows = XLSX.utils.sheet_to_json(sheet, { header: 1, defval: null, raw: true });

  const parsed = [];
  let currentLocation = null;

  for (let index = 0; index < rows.length; index += 1) {
    const row = rows[index];
    if (!Array.isArray(row)) continue;

    const spreadsheetRow = index + 1;
    if (isHeaderRow(row)) continue;

    const hasData = row.some((cell) => cell != null && String(cell).trim() !== '');
    if (!hasData) continue;

    const serial = row[2] != null ? String(row[2]).trim() : '';
    if (!isSerial(serial)) continue;

    if (row[0]) currentLocation = String(row[0]).trim();

    parsed.push({
      spreadsheetRow,
      location: currentLocation,
      model: row[1] != null ? String(row[1]).trim() : null,
      serial,
      ppmType: row[3] != null ? String(row[3]).trim() : null,
      ppmDate: row[4] ?? null,
      complaint: row[5] != null ? String(row[5]).trim() : null,
      startDate: row[6] ?? null,
      action: row[7] != null ? String(row[7]).trim() : null,
      resolutionDate: row[8] ?? null,
    });
  }

  return parsed;
}

function buildWorkOrderRow(row, now = new Date()) {
  const hasComplaint = Boolean(row.complaint);
  const category = hasComplaint ? 'corrective' : 'preventive';
  const createdAtDate =
    dateOnly(hasComplaint ? row.startDate ?? row.ppmDate : row.ppmDate) ??
    dateOnly(row.startDate) ??
    addDays(dateOnly(now), -60);

  if (!createdAtDate) {
    throw new Error(`Row ${row.spreadsheetRow}: missing created date (serial ${row.serial})`);
  }

  const usedSyntheticCreatedDate =
    !dateOnly(hasComplaint ? row.startDate ?? row.ppmDate : row.ppmDate) &&
    !dateOnly(row.startDate);

  const problemDescription = hasComplaint
    ? row.complaint
    : row.ppmType || 'Quarterly PPM Services';

  const completedAtDate = resolveCompletionDate(row, createdAtDate, now);
  if (completedAtDate.getTime() < createdAtDate.getTime()) {
    throw new Error(
      `Row ${row.spreadsheetRow}: completion before created date (${row.serial})`
    );
  }

  const importKey = `${row.spreadsheetRow}:${row.serial}:${category}`;

  return {
    ...row,
    category,
    problemDescription,
    createdAt: toIsoMidday(createdAtDate),
    completedAt: toIsoMidday(completedAtDate),
    importKey,
    usedSyntheticCreatedDate,
    ticketBase: `WO-BMMS-${row.serial}-${toIsoDate(createdAtDate).replace(/-/g, '')}`,
  };
}

function resolveRequestor(users, company, companyDef) {
  const requestors = users.filter((user) => user.role === 'requestor' && user.isActive !== false);

  if (companyDef.requestorHint) {
    const hint = normalize(companyDef.requestorHint);
    const hinted = requestors.find((user) => {
      const name = normalize(user.name);
      return name.includes(hint) || hint.includes(name);
    });
    if (hinted) return hinted;
  }

  const companyRequestor = requestors.find((user) => user.companyId === company.id);
  if (companyRequestor) return companyRequestor;

  return requestors[0] ?? null;
}

async function ensureCompany(supabase, companies, def, dryRun) {
  let company = findCompanyRecord(companies, def);
  if (company) return company;

  const payload = {
    id: def.id,
    name: def.name,
    isActive: true,
    updatedAt: new Date().toISOString(),
  };

  if (dryRun) {
    console.log(`  Would create company: ${def.name} (${def.id})`);
    return { id: def.id, name: def.name };
  }

  const { data, error } = await supabase.from('companies').insert(payload).select('id, name').single();
  if (error) throw new Error(`Create company ${def.name}: ${error.message}`);
  companies.push(data);
  console.log(`  Created company: ${data.name} (${data.id})`);
  return data;
}

async function ensureAsset(supabase, row, company, assetCache, dryRun) {
  const serial = row.serial;
  if (assetCache.has(serial)) return assetCache.get(serial);

  const { data: existing } = await supabase
    .from('assets')
    .select('id, name, serialNumber')
    .eq('serialNumber', serial)
    .maybeSingle();

  if (existing) {
    assetCache.set(serial, existing.id);
    return existing.id;
  }

  const id = randomUUID();
  const now = new Date().toISOString();
  const name = serial;
  const payload = {
    id,
    name,
    serialNumber: serial,
    model: row.model,
    companyId: company.id,
    location: row.location,
    status: 'active',
    assetType: 'charger',
    manufacturer: manufacturerFromChargerName(name, serial),
    createdAt: now,
    updatedAt: now,
    metadata: { source: IMPORT_SOURCE, serial },
  };

  if (dryRun) {
    console.log(`  Would create asset: ${serial} (${company.name})`);
    assetCache.set(serial, id);
    return id;
  }

  const { data, error } = await supabase.from('assets').insert(payload).select('id').single();
  if (error) throw new Error(`Create asset ${serial}: ${error.message}`);
  assetCache.set(serial, data.id);
  console.log(`  Created asset: ${serial} (${data.id})`);
  return data.id;
}

function allocateTicketNumber(base, ticketSet) {
  let candidate = base;
  let suffix = 2;
  while (ticketSet.has(candidate)) {
    candidate = `${base}-${suffix}`;
    suffix += 1;
  }
  return candidate;
}

function buildInsertPayload(row, ctx) {
  const ticketNumber = allocateTicketNumber(row.ticketBase, ctx.ticketSet);

  return {
    id: randomUUID(),
    ticketNumber,
    problemDescription: row.problemDescription,
    status: 'completed',
    priority: 'medium',
    requestorId: ctx.requestor.id,
    requestorName: ctx.requestor.name,
    companyId: ctx.company.id,
    assetId: ctx.assetId,
    location: row.location,
    category: row.category,
    correctiveActions: row.action || null,
    createdAt: row.createdAt,
    completedAt: row.completedAt,
    updatedAt: row.completedAt,
    metadata: {
      source: IMPORT_SOURCE,
      importKey: row.importKey,
      serial: row.serial,
      model: row.model,
      ppmDate: row.ppmDate ? toIsoDate(dateOnly(row.ppmDate)) : null,
      spreadsheetRow: row.spreadsheetRow,
      syntheticCreatedDate: row.usedSyntheticCreatedDate ?? false,
      importedAt: new Date().toISOString(),
    },
  };
}

const args = new Set(process.argv.slice(2));
const dryRun = args.has('--dry-run') || !args.has('--execute');
const xlsxPath = args.has('--file')
  ? process.argv[process.argv.indexOf('--file') + 1]
  : DEFAULT_XLSX;

if (!dryRun && !args.has('--execute')) {
  console.error('Pass --dry-run (default) or --execute');
  process.exit(1);
}

const spreadsheetRows = parseSpreadsheetRows(xlsxPath);
const workOrderRows = spreadsheetRows.map((row) => buildWorkOrderRow(row));

const { url, serviceKey } = loadEnv();
const supabase = createClient(url, serviceKey, {
  auth: { autoRefreshToken: false, persistSession: false },
});

console.log(dryRun ? '=== DRY RUN ===' : '=== EXECUTE ===');
console.log(`Spreadsheet: ${xlsxPath}`);
console.log(`Rows to process: ${workOrderRows.length}\n`);

const { data: companies, error: companiesError } = await supabase
  .from('companies')
  .select('id, name')
  .order('name');
if (companiesError) throw new Error(companiesError.message);

const { data: users, error: usersError } = await supabase
  .from('users')
  .select('id, name, email, role, companyId, isActive')
  .order('name');
if (usersError) throw new Error(usersError.message);

const { data: existingTickets } = await supabase.from('work_orders').select('ticketNumber');
const ticketSet = new Set((existingTickets ?? []).map((row) => row.ticketNumber));

const { data: existingImports } = await supabase
  .from('work_orders')
  .select('metadata')
  .contains('metadata', { source: IMPORT_SOURCE });
const importKeySet = new Set(
  (existingImports ?? [])
    .map((row) => row.metadata?.importKey)
    .filter(Boolean)
);

const assetCache = new Map();
const results = [];

for (const row of workOrderRows) {
  console.log(`--- Row ${row.spreadsheetRow}: ${row.serial} (${row.category}) ---`);

  if (!row.location) throw new Error(`Row ${row.spreadsheetRow}: missing location`);

  const companyDef = findCompanyDef(row.location);
  if (!companyDef) throw new Error(`Row ${row.spreadsheetRow}: unknown location "${row.location}"`);

  const company = await ensureCompany(supabase, companies ?? [], companyDef, dryRun);
  const requestor = resolveRequestor(users ?? [], company, companyDef);
  if (!requestor) throw new Error(`Row ${row.spreadsheetRow}: no requestor available`);

  const assetId = await ensureAsset(supabase, row, company, assetCache, dryRun);

  if (importKeySet.has(row.importKey)) {
    console.log(`  SKIP (importKey exists): ${row.importKey}`);
    results.push({ row: row.spreadsheetRow, status: 'skipped', importKey: row.importKey });
    continue;
  }

  const payload = buildInsertPayload(row, { company, requestor, assetId, ticketSet });

  console.log(`  Company: ${company.name}`);
  console.log(`  Requestor: ${requestor.name}`);
  console.log(`  Ticket: ${payload.ticketNumber}`);
  console.log(`  Created: ${payload.createdAt} | Completed: ${payload.completedAt}`);

  if (!dryRun) {
    const { error: insertError } = await supabase.from('work_orders').insert(payload);
    if (insertError) throw new Error(`Insert ${payload.ticketNumber}: ${insertError.message}`);
    ticketSet.add(payload.ticketNumber);
    importKeySet.add(row.importKey);
    console.log(`  INSERTED ${payload.ticketNumber}`);
  }

  results.push({
    row: row.spreadsheetRow,
    status: dryRun ? 'would_insert' : 'inserted',
    ticketNumber: payload.ticketNumber,
    importKey: row.importKey,
  });
}

console.log('\n=== Summary ===');
for (const result of results) {
  console.log(
    `Row ${String(result.row).padStart(2)}  ${result.status.padEnd(12)}  ${result.ticketNumber ?? result.importKey ?? ''}`
  );
}

const inserted = results.filter((result) => result.status === 'inserted' || result.status === 'would_insert').length;
const skipped = results.filter((result) => result.status === 'skipped').length;
console.log(`\nTotal: ${inserted} inserted/would insert, ${skipped} skipped`);

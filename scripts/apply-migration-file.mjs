#!/usr/bin/env node
import fs from 'node:fs';
import path from 'node:path';
import { Client } from 'pg';

const repoRoot = path.resolve(import.meta.dirname, '..');
const fileArg = process.argv[2];
const versionArg = process.argv[3];

if (!fileArg || !versionArg) {
  console.error('Usage: node scripts/apply-migration-file.mjs <sql-file> <version>');
  process.exit(1);
}

const sqlPath = path.isAbsolute(fileArg) ? fileArg : path.join(repoRoot, fileArg);
const password = process.env.SUPABASE_DB_PASSWORD;
const poolerUrlPath = path.join(repoRoot, 'supabase/.temp/pooler-url');
const poolerBase = fs.existsSync(poolerUrlPath)
  ? fs.readFileSync(poolerUrlPath, 'utf8').trim()
  : '';

if (!password || !poolerBase) {
  console.error('Missing SUPABASE_DB_PASSWORD or supabase/.temp/pooler-url');
  process.exit(1);
}

const sql = fs.readFileSync(sqlPath, 'utf8');
const client = new Client({
  connectionString: poolerBase,
  password,
  ssl: { rejectUnauthorized: false },
});

async function main() {
  await client.connect();
  await client.query(sql);
  await client.query(
    `INSERT INTO supabase_migrations.schema_migrations(version, name)
     VALUES ($1, $2)
     ON CONFLICT (version) DO NOTHING`,
    [versionArg, path.basename(sqlPath, '.sql')]
  );
  await client.end();
  console.log(`Applied ${fileArg} and recorded migration ${versionArg}.`);
}

main().catch((err) => {
  console.error(err.message || err);
  process.exit(1);
});

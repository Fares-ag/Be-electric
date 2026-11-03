import fs from 'node:fs';
import path from 'node:path';
import { Client } from 'pg';

const repoRoot = path.resolve(import.meta.dirname, '..');
const poolerBase = fs.readFileSync(path.join(repoRoot, 'supabase/.temp/pooler-url'), 'utf8').trim();
const password = process.env.SUPABASE_DB_PASSWORD;

const client = new Client({
  connectionString: poolerBase,
  password,
  ssl: { rejectUnauthorized: false },
});

await client.connect();
const col = await client.query(
  `SELECT 1 FROM information_schema.columns
   WHERE table_schema='public' AND table_name='admin_users' AND column_name='is_super_admin'`
);
const admin = await client.query(
  `SELECT email, is_super_admin FROM public.admin_users WHERE lower(email)=lower($1)`,
  ['beelectric@q-auto.com']
);
const mig = await client.query(
  `SELECT version FROM supabase_migrations.schema_migrations WHERE version='20261026120000'`
);
console.log('is_super_admin column:', col.rowCount > 0 ? 'yes' : 'no');
console.log('beelectric admin row:', admin.rows[0] ?? 'missing');
console.log('migration recorded:', mig.rowCount > 0 ? 'yes' : 'no');
await client.end();

import { createSupabaseClient } from '@beelectric/supabase';

const url = process.env.NEXT_PUBLIC_SUPABASE_URL?.trim() ?? '';
const key = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY?.trim() ?? '';

if (!url || !key) {
  throw new Error(
    'Missing Supabase config. Copy apps/web/.env.local to apps/super-admin/.env.local and restart the dev server.'
  );
}

export const supabase = createSupabaseClient(url, key);

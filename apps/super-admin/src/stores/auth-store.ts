import { create } from 'zustand';
import { supabase } from '@/lib/supabase';

export type SuperAdminSession = {
  id: string;
  email: string;
  name: string;
};

interface AuthState {
  user: SuperAdminSession | null;
  loading: boolean;
  signIn: (email: string, password: string) => Promise<{ error: Error | null }>;
  signOut: () => Promise<void>;
  init: () => Promise<void>;
}

async function safeSignOut(): Promise<void> {
  try {
    await supabase.auth.signOut();
  } catch {
    // Ignore sign-out failures (e.g. offline); local session is cleared either way.
  }
}

function networkErrorMessage(err: unknown): string {
  const message = err instanceof Error ? err.message : String(err);
  if (/network error|failed to fetch|load failed/i.test(message)) {
    return 'Cannot reach Be Electric servers. Check your internet connection and try again.';
  }
  if (/is_super_admin|get_admin_by_email|function.*does not exist/i.test(message)) {
    return 'Super Admin database setup is incomplete. Apply Supabase migration 20261026120000_super_admin_and_technician_activity.sql, then try again.';
  }
  return message || 'Something went wrong. Please try again.';
}

function authSignInErrorMessage(err: Error): Error {
  const msg = err.message.toLowerCase();
  if (msg.includes('invalid login credentials') || msg.includes('invalid_credentials')) {
    return new Error('Invalid email or password.');
  }
  return err;
}

async function assertSuperAdmin(email: string): Promise<SuperAdminSession | null> {
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user?.id) return null;

  const { data: isSuper, error } = await supabase.rpc('is_super_admin');
  if (error) throw new Error(error.message);
  if (!isSuper) {
    throw new Error(
      'This account is not a Super Admin. Ask platform ops to flag your email in admin_users.is_super_admin.'
    );
  }

  const { data: profile } = await supabase.rpc('get_user_by_email', { p_email: email });
  const profileRow = (profile as Array<{ name?: string; isActive?: boolean }> | null)?.[0];
  if (profileRow && profileRow.isActive === false) {
    throw new Error('Account deactivated.');
  }

  return {
    id: user.id,
    email,
    name: profileRow?.name || user.user_metadata?.name || email.split('@')[0],
  };
}

export const useAuthStore = create<AuthState>((set) => ({
  user: null,
  loading: true,

  signIn: async (email, password) => {
    let authError: Error | null = null;
    try {
      const { error } = await supabase.auth.signInWithPassword({ email, password });
      if (error) authError = error;
    } catch (err) {
      return { error: new Error(networkErrorMessage(err)) };
    }
    if (authError) return { error: authSignInErrorMessage(authError) };
    try {
      const session = await assertSuperAdmin(email);
      if (!session) {
        await safeSignOut();
        return { error: new Error('This portal is for Super Admins only.') };
      }
      set({ user: session });
      return { error: null };
    } catch (err) {
      await safeSignOut();
      return { error: new Error(networkErrorMessage(err)) };
    }
  },

  signOut: async () => {
    await safeSignOut();
    set({ user: null });
  },

  init: async () => {
    try {
      const {
        data: { session },
      } = await supabase.auth.getSession();
      if (!session?.user?.email) {
        set({ user: null });
        return;
      }
      const user = await assertSuperAdmin(session.user.email);
      set({ user });
    } catch (err) {
      if (process.env.NODE_ENV === 'development') {
        console.warn('[super-admin auth] init failed:', err);
      }
      await safeSignOut();
      set({ user: null });
    } finally {
      set({ loading: false });
    }
  },
}));

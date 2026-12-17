'use client';

import { useEffect } from 'react';
import { usePathname, useRouter } from 'next/navigation';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { useAuthStore } from '@/stores/auth-store';
import { LoadingSpinner } from '@/components/ui/PageStates';

const queryClient = new QueryClient({
  defaultOptions: {
    queries: { staleTime: 30_000, refetchOnWindowFocus: false },
  },
});

function AuthGate({ children }: { children: React.ReactNode }) {
  const { user, loading, init } = useAuthStore();
  const pathname = usePathname();
  const router = useRouter();
  const isLogin = pathname === '/login';

  useEffect(() => {
    void init();
  }, [init]);

  useEffect(() => {
    if (loading) return;
    if (!user && !isLogin) router.replace('/login');
    if (user && isLogin) router.replace('/executive');
  }, [user, loading, isLogin, router]);

  if (loading && !isLogin) {
    return (
      <div className="flex min-h-screen items-center justify-center bg-background">
        <LoadingSpinner label="Loading Super Admin" />
      </div>
    );
  }
  if (!user && !isLogin) return null;
  if (user && isLogin) return null;
  return <>{children}</>;
}

export function Providers({ children }: { children: React.ReactNode }) {
  return (
    <QueryClientProvider client={queryClient}>
      <AuthGate>{children}</AuthGate>
    </QueryClientProvider>
  );
}

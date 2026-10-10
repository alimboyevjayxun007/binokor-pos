import { useEffect, useState } from 'react';
import type { ReactNode } from 'react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { useAuth } from '@/features/auth/auth.store';
import { Toaster } from '@/shared/ui';

/**
 * So'rovlar keshi. `staleTime` ni 30 soniya qilamiz — ERP da ma'lumot tez-tez
 * o'zgaradi, lekin har bir fokusda qayta so'rash ortiqcha yuk beradi.
 */
export const queryClient = new QueryClient({
  defaultOptions: {
    queries: {
      staleTime: 30_000,
      retry: 1,
      refetchOnWindowFocus: false,
    },
  },
});

export function Providers({ children }: { children: ReactNode }) {
  const restore = useAuth((s) => s.restore);
  const [ready, setReady] = useState(false);

  useEffect(() => {
    void restore().finally(() => setReady(true));
  }, [restore]);

  return (
    <QueryClientProvider client={queryClient}>
      {ready ? children : null}
      <Toaster />
    </QueryClientProvider>
  );
}

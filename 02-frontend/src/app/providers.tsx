import { useEffect, useState } from 'react';
import type { ReactNode } from 'react';
import { QueryClientProvider } from '@tanstack/react-query';
import { queryClient } from './queryClient';
import { useAuth } from '@/features/auth/auth.store';
import { Toaster } from '@/shared/ui';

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

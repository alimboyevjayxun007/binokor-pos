/**
 * TanStack Query mijozi — butun ilova uchun bitta nusxa (singleton).
 *
 * Alohida faylda turadi, chunki uni komponentlardan tashqari joylarda ham
 * (masalan testlarda) import qilish kerak bo'ladi.
 *
 * `staleTime` 30 soniya: ERP da ma'lumot tez-tez o'zgaradi, lekin har bir
 * oyna fokusida qayta so'rash ortiqcha yuk beradi.
 */
import { QueryClient } from '@tanstack/react-query';

export const queryClient = new QueryClient({
  defaultOptions: {
    queries: {
      staleTime: 30_000,
      retry: 1,
      refetchOnWindowFocus: false,
    },
  },
});

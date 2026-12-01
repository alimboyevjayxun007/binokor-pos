/**
 * POS-03 (ACCEPTANCE.md, E-bo'lim) — kassa smenasi (X/Z hisobot).
 *
 * ATAYLAB alohida modulda (`src/features/cash-shifts/`), `src/features/orders/**`
 * EMAS — `fiscal/fiscal.api.ts` bilan BIR XIL izolyatsiya sababi
 * (`docs/ishlar/HOLAT.md`): boshqa agentlar ayni paytda `orders` kesimini
 * kengaytirgan/kengaytirmoqda.
 */
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { apiErrorMessage, getItem, getList, patchItem, postItem } from '@/shared/lib/api';
import type { ListParams } from '@/shared/lib/api';
import { qk } from '@/shared/lib/queryKeys';
import { toast } from '@/shared/ui';
import type { CashShift } from '@/shared/types/domain';

/** `GET /cash-shifts/current?warehouseId=` — X-hisobot (smenani yopmaydi). */
export function useCurrentCashShift(warehouseId: number | '') {
  return useQuery({
    queryKey: qk.cashShifts.current(typeof warehouseId === 'number' ? warehouseId : -1),
    queryFn: () => getItem<CashShift>('/cash-shifts/current', { warehouseId }),
    enabled: typeof warehouseId === 'number' && warehouseId > 0,
    // 404 ("bu omborda ochiq smena yo'q") kutilgan holat — qayta urinish shart emas.
    retry: false,
  });
}

/**
 * `GET /cash-shifts` — tarix (ADMIN/MENEJER).
 *
 * UX-2-FIX (🔵 5-band) — backend `@Roles(ADMIN, MENEJER)` bilan
 * himoyalangan (OMBORCHI/SOTUVCHI uchun 403). Ilgari `enabled` yo'q edi —
 * `CashShiftPage.tsx` sahifasini SOTUVCHI ochganda ham bu so'rov yuborilib,
 * har safar "jim" 403 (foydasiz so'rov, konsol shovqini) qaytardi.
 * `CashShiftPage.tsx` endi `canSeeHistory` (`cash_shifts.read`) bilan o'chiradi.
 */
export function useCashShifts(params?: ListParams, enabled = true) {
  return useQuery({
    queryKey: qk.cashShifts.list(params),
    queryFn: () => getList<CashShift>('/cash-shifts', params),
    enabled,
  });
}

export function useOpenCashShift() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (body: { warehouse_id: number; starting_cash?: number }) =>
      postItem<CashShift>('/cash-shifts', body),
    onSuccess: () => {
      void qc.invalidateQueries({ queryKey: qk.cashShifts.all() });
      toast.success('Kassa smenasi ochildi');
    },
    onError: (err: unknown) => toast.error(apiErrorMessage(err)),
  });
}

export function useCloseCashShift() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: ({ id, actual_cash }: { id: number; actual_cash: number }) =>
      patchItem<CashShift>(`/cash-shifts/${id}/close`, { actual_cash }),
    onSuccess: () => {
      void qc.invalidateQueries({ queryKey: qk.cashShifts.all() });
      toast.success('Kassa smenasi yopildi (Z-hisobot)');
    },
    onError: (err: unknown) => toast.error(apiErrorMessage(err)),
  });
}

/** ACCEPTANCE.md POS-03 "chekka holatlar" — ADMIN ochiq qolgan smenani majburan yopadi. */
export function useForceCloseCashShift() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (id: number) => postItem<CashShift>(`/cash-shifts/${id}/force-close`),
    onSuccess: () => {
      void qc.invalidateQueries({ queryKey: qk.cashShifts.all() });
      toast.success("Smena majburan yopildi — natija 'tasdiqlanmagan'");
    },
    onError: (err: unknown) => toast.error(apiErrorMessage(err)),
  });
}

/**
 * POS-05 (ACCEPTANCE.md, E-bo'lim) — fiskal (onlayn-NKM) holati.
 *
 * ATAYLAB alohida modulda (`src/features/fiscal/`), `src/features/orders/**`
 * EMAS — D3 agenti ayni paytda shu kesimni kengaytirmoqda
 * (`docs/ishlar/HOLAT.md`). Buyurtma tafsiloti sahifasiga integratsiya
 * (`<FiscalStatusBadge>`ni qayerga qo'yish) D3 tugagandan keyin bog'lanadi.
 */
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { apiErrorMessage, getItem, postItem } from '@/shared/lib/api';
import { qk } from '@/shared/lib/queryKeys';
import { toast } from '@/shared/ui';
import type { FiscalStatus } from '@/shared/types/domain';

export type FiscalReceiptType = 'SALE' | 'REFUND';

export const FISCAL_RECEIPT_TYPE_LABEL: Record<FiscalReceiptType, string> = {
  SALE: 'Sotuv cheki',
  REFUND: 'Qaytarish cheki',
};

export interface FiscalReceipt {
  id: number;
  order_id: number;
  status: FiscalStatus;
  receipt_type: FiscalReceiptType;
  /** For `REFUND`: the sale receipt it reverses; `null` for `SALE`. */
  refund_of_receipt_id: number | null;
  fiscal_sign: string | null;
  qr_url: string | null;
  receipt_number: string | null;
  error_message: string | null;
  attempt_count: number;
  created_at: string;
}

export interface FiscalStatusResponse {
  order_id: number;
  fiscal_status: FiscalStatus;
  receipts: FiscalReceipt[];
}

/**
 * The receipt whose QR/fiscal sign goes on the printed receipt: the latest
 * successful SALE receipt, never a refund one. `receipts` are newest first.
 */
export function latestSaleReceipt(receipts: readonly FiscalReceipt[]): FiscalReceipt | undefined {
  return receipts.find((r) => r.receipt_type === 'SALE' && r.status === 'MUVAFFAQIYATLI');
}

/** The newest REFUND receipt (any status), or `undefined` when none was issued. */
export function latestRefundReceipt(receipts: readonly FiscalReceipt[]): FiscalReceipt | undefined {
  return receipts.find((r) => r.receipt_type === 'REFUND');
}

/**
 * `GET /fiscal/orders/:id` — joriy holat + urinishlar tarixi.
 *
 * UX-2-FIX (🔵 5-band) — backend `@Roles(ADMIN, MENEJER, SOTUVCHI)` bilan
 * himoyalangan (OMBORCHI uchun 403). Ilgari bu so'rov ORDER SAHIFASI
 * ochilganda rolga qaramay HAR DOIM yuborilardi — OMBORCHI uchun har safar
 * "jim" 403 (konsolda shovqin, foydasiz so'rov). `enabled` ikkinchi
 * parametr orqali chaqiruvchi (`OrderDetailPage.tsx`) rolni hisobga olib
 * o'chiradi — standart `true` (regress yo'q, eski chaqiruvchilar
 * o'zgarishsiz ishlaydi).
 */
export function useFiscalStatus(orderId: number, enabled = true) {
  return useQuery({
    queryKey: qk.fiscal.status(orderId),
    queryFn: () => getItem<FiscalStatusResponse>(`/fiscal/orders/${orderId}`),
    enabled: enabled && Number.isFinite(orderId) && orderId > 0,
  });
}

export interface FiscalOfflineWarning {
  id: number;
  order_number: string;
  fiscal_status: FiscalStatus;
  fiscal_retry_count: number;
  total_amount: number;
  created_at: string;
}

/**
 * `GET /fiscal/offline-warnings` (ADMIN/MENEJER) — E1, ACCEPTANCE.md POS-05
 * "chekka holatlar" (943-son Qaror, 48 soatlik offlayn-urinish oynasi).
 */
export function useFiscalOfflineWarnings(enabled: boolean) {
  return useQuery({
    queryKey: qk.fiscal.offlineWarnings(),
    queryFn: () => getItem<{ offline_window_hours: number; orders: FiscalOfflineWarning[] }>('/fiscal/offline-warnings'),
    enabled,
    staleTime: 60_000,
  });
}

/** `POST /fiscal/orders/:id/retry` — qo'lda qayta urinish (ADMIN/MENEJER/SOTUVCHI). */
export function useRetryFiscal() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (orderId: number) =>
      postItem<{ fiscal_status: FiscalStatus }>(`/fiscal/orders/${orderId}/retry`),
    onSuccess: (_result, orderId) => {
      queryClient.invalidateQueries({ queryKey: qk.fiscal.status(orderId) });
      toast.success('Fiskal holat yangilandi');
    },
    onError: (error) => toast.error(apiErrorMessage(error)),
  });
}

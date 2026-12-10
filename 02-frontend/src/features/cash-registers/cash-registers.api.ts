/**
 * ADR-13 — cash registers (`/cash-registers`) and the store requisites
 * (`/store/requisites`).
 */
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { apiErrorMessage, getItem, getList, patchItem, postItem } from '@/shared/lib/api';
import { qk } from '@/shared/lib/queryKeys';
import { toast } from '@/shared/ui';
import type { CashRegister, PaperWidth, PrinterConnection, StoreRequisites } from '@/shared/types/domain';

export interface CashRegisterFilter {
  warehouseId?: number;
  includeInactive?: boolean;
}

export interface CashRegisterPayload {
  name: string;
  printer_connection: PrinterConnection;
  printer_host: string | null;
  printer_port: number | null;
  printer_name: string | null;
  paper_width: PaperWidth;
  serial_number: string | null;
  fiscal_module_number: string | null;
}

export type CreateCashRegisterPayload = CashRegisterPayload & { warehouse_id: number };
export type UpdateCashRegisterPayload = Partial<CashRegisterPayload> & { is_active?: boolean };

function filterParams({ warehouseId, includeInactive }: CashRegisterFilter) {
  return {
    limit: 200,
    ...(warehouseId ? { warehouseId } : {}),
    ...(includeInactive ? { includeInactive: true } : {}),
  };
}

/**
 * `GET /cash-registers` — SOTUVCHI only ever gets active registers. Only `data`
 * is read, so a plain `{ data: [] }` answer works as well as a paginated one.
 */
export function useCashRegisters(filter: CashRegisterFilter, enabled = true) {
  const params = filterParams(filter);
  return useQuery({
    queryKey: qk.cashRegisters.list(params),
    queryFn: async () => (await getList<CashRegister>('/cash-registers', params)).data,
    enabled,
  });
}

export function useCreateCashRegister() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (body: CreateCashRegisterPayload) => postItem<CashRegister>('/cash-registers', body),
    onSuccess: () => {
      void qc.invalidateQueries({ queryKey: qk.cashRegisters.all() });
      toast.success("Kassa qo'shildi");
    },
    onError: (err: unknown) => toast.error(apiErrorMessage(err)),
  });
}

export function useUpdateCashRegister() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: ({ id, body }: { id: number; body: UpdateCashRegisterPayload }) =>
      patchItem<CashRegister>(`/cash-registers/${id}`, body),
    onSuccess: () => {
      void qc.invalidateQueries({ queryKey: qk.cashRegisters.all() });
      void qc.invalidateQueries({ queryKey: qk.config.all() });
      toast.success("O'zgarishlar saqlandi");
    },
    onError: (err: unknown) => toast.error(apiErrorMessage(err)),
  });
}

/** `POST /cash-registers/:id/test-print` — NETWORK registers only. */
export function useTestPrint() {
  return useMutation({
    mutationFn: (id: number) => postItem<unknown>(`/cash-registers/${id}/test-print`),
    onSuccess: () => toast.success('Sinov cheki yuborildi'),
    onError: (err: unknown) => toast.error(apiErrorMessage(err)),
  });
}

/** `GET /store/requisites` — open to every store user. */
export function useStoreRequisites() {
  return useQuery({
    queryKey: qk.storeRequisites(),
    queryFn: () => getItem<StoreRequisites>('/store/requisites'),
  });
}

export function useUpdateStoreRequisites() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (body: StoreRequisites) => patchItem<StoreRequisites>('/store/requisites', body),
    onSuccess: () => {
      void qc.invalidateQueries({ queryKey: qk.storeRequisites() });
      void qc.invalidateQueries({ queryKey: qk.config.all() });
      toast.success("Rekvizitlar saqlandi");
    },
    onError: (err: unknown) => toast.error(apiErrorMessage(err)),
  });
}

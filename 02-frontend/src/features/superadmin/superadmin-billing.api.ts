/** ADR-15/16 — superadmin: tariffs, store subscriptions and Payme payments. */
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { getItem, getList, patchItem, postItem } from '@/shared/lib/api';
import type { ListParams } from '@/shared/lib/api';
import { qk } from '@/shared/lib/queryKeys';
import type {
  PaymentRow, RestrictResult, SubscriptionListItem, SubscriptionStatus, SuperadminStoreSubscription,
  SuperadminTariff,
} from '@/shared/types/subscription';

/* ===== tariffs ===== */

export function useSuperadminTariffs(params: ListParams) {
  return useQuery({
    queryKey: qk.superadminTariffs.list(params),
    queryFn: () => getList<SuperadminTariff>('/superadmin/tariffs', params),
    placeholderData: (previous) => previous,
  });
}

/** `null` limit = unlimited. `code` is set only on create (the backend does not change it). */
export interface TariffPayload {
  code?: string;
  name: string;
  description?: string | null;
  price: number;
  period_days: number;
  trial_days?: number;
  max_users?: number | null;
  max_warehouses?: number | null;
  max_products?: number | null;
  is_active?: boolean;
  sort_order?: number;
}

export function useSaveTariff() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: ({ id, payload }: { id?: number; payload: TariffPayload }) =>
      id === undefined
        ? postItem<SuperadminTariff>('/superadmin/tariffs', payload)
        : patchItem<SuperadminTariff>(`/superadmin/tariffs/${id}`, payload),
    onSuccess: () => qc.invalidateQueries({ queryKey: qk.superadminTariffs.all() }),
  });
}

export function useSetTariffActive() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: ({ id, isActive }: { id: number; isActive: boolean }) =>
      patchItem<SuperadminTariff>(`/superadmin/tariffs/${id}/active`, { is_active: isActive }),
    onSuccess: () => qc.invalidateQueries({ queryKey: qk.superadminTariffs.all() }),
  });
}

/* ===== subscriptions ===== */

export function useSuperadminSubscriptions(params: ListParams) {
  return useQuery({
    queryKey: qk.superadminSubscriptions.list(params),
    queryFn: () => getList<SubscriptionListItem>('/superadmin/subscriptions', params),
    placeholderData: (previous) => previous,
  });
}

export function useStoreSubscription(storeId: number, enabled = true) {
  return useQuery({
    queryKey: qk.superadminSubscriptions.store(storeId),
    queryFn: () => getItem<SuperadminStoreSubscription>(`/superadmin/stores/${storeId}/subscription`),
    enabled: enabled && Number.isFinite(storeId),
  });
}

export interface AssignSubscriptionPayload {
  tariff_id?: number;
  /** ISO date-time. */
  period_end?: string;
  status?: SubscriptionStatus;
}

export function useAssignSubscription(storeId: number) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (payload: AssignSubscriptionPayload) =>
      patchItem<SuperadminStoreSubscription>(`/superadmin/stores/${storeId}/subscription`, payload),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: qk.superadminSubscriptions.all() });
      qc.invalidateQueries({ queryKey: qk.superadminStores.all() });
    },
  });
}

/** `POST /superadmin/stores/:id/restrict|unrestrict`; the store id is passed per call. */
export function useSetStoreRestricted() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: ({ storeId, restrict }: { storeId: number; restrict: boolean }) =>
      postItem<RestrictResult>(`/superadmin/stores/${storeId}/${restrict ? 'restrict' : 'unrestrict'}`),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: qk.superadminSubscriptions.all() });
      qc.invalidateQueries({ queryKey: qk.superadminStores.all() });
    },
  });
}

/* ===== payments ===== */

export function useSuperadminPayments(params: ListParams) {
  return useQuery({
    queryKey: qk.superadminPayments.list(params),
    queryFn: () => getList<PaymentRow>('/superadmin/payments', params),
    placeholderData: (previous) => previous,
  });
}

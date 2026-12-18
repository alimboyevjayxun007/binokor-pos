/**
 * ADR-15/16 — store-side subscription requests. Card steps are plain functions,
 * not mutations: TanStack Query keeps mutation variables in memory (and devtools
 * show them), and card data must not live anywhere longer than the call.
 */
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { getItem, getList, postItem } from '@/shared/lib/api';
import type { ListParams } from '@/shared/lib/api';
import { qk } from '@/shared/lib/queryKeys';
import type {
  CardVerifyCodeResult, InvoiceView, PayByCardResult, PaymeCard, StoreSubscription, TariffView,
} from '@/shared/types/subscription';

export function useSubscription(enabled = true) {
  return useQuery({
    queryKey: qk.subscription.current(),
    queryFn: () => getItem<StoreSubscription>('/subscription'),
    enabled,
    staleTime: 60_000,
  });
}

export function useSubscriptionTariffs(enabled = true) {
  return useQuery({
    queryKey: qk.subscription.tariffs(),
    queryFn: () => getItem<TariffView[]>('/subscription/tariffs'),
    enabled,
  });
}

export function useInvoices(params: ListParams, enabled = true) {
  return useQuery({
    queryKey: qk.subscription.invoices(params),
    queryFn: () => getList<InvoiceView>('/subscription/invoices', params),
    placeholderData: (previous) => previous,
    enabled,
  });
}

export function useCreateInvoice() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (tariffId: number) => postItem<InvoiceView>('/subscription/invoices', { tariff_id: tariffId }),
    onSuccess: () => qc.invalidateQueries({ queryKey: ['subscription', 'invoices'] }),
  });
}

export function createInvoice(tariffId: number) {
  return postItem<InvoiceView>('/subscription/invoices', { tariff_id: tariffId });
}

export function createCard(number: string, expire: string) {
  return postItem<PaymeCard>('/subscription/cards', { number, expire });
}

export function requestCardCode(token: string) {
  return postItem<CardVerifyCodeResult>('/subscription/cards/verify-code', { token });
}

export function verifyCard(token: string, code: string) {
  return postItem<PaymeCard>('/subscription/cards/verify', { token, code });
}

export function payByCard(invoiceId: number, token: string) {
  return postItem<PayByCardResult>(`/subscription/invoices/${invoiceId}/pay-by-card`, { token });
}

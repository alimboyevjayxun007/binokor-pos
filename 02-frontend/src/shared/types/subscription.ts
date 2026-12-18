/** ADR-15/16 — subscription, tariffs and Payme payments (contract: API-CONTRACT-SUBSCRIPTION). */

export type SubscriptionStatus = 'TRIAL' | 'ACTIVE' | 'PAST_DUE' | 'EXPIRED';
export type RestrictedReason = 'SUBSCRIPTION_EXPIRED' | 'MANUAL';
export type InvoiceStatus = 'PENDING' | 'PAID' | 'CANCELLED';
/** Payme transaction state: 1 created, 2 performed, -1 cancelled, -2 refunded. */
export type PaymeState = 1 | 2 | -1 | -2;

export const SUBSCRIPTION_STATUS_LABEL: Record<SubscriptionStatus, string> = {
  TRIAL: 'Sinov davri',
  ACTIVE: 'Faol',
  PAST_DUE: "To'lov kutilmoqda",
  EXPIRED: 'Muddati tugagan',
};

export const SUBSCRIPTION_STATUS_BADGE: Record<SubscriptionStatus, string> = {
  TRIAL: 'badge--yangi',
  ACTIVE: 'badge--yetkazilgan',
  PAST_DUE: 'badge--qisman',
  EXPIRED: 'badge--bekor',
};

export const RESTRICTED_REASON_LABEL: Record<RestrictedReason, string> = {
  SUBSCRIPTION_EXPIRED: 'Obuna muddati tugagan',
  MANUAL: "Qo'lda cheklangan",
};

export const INVOICE_STATUS_LABEL: Record<InvoiceStatus, string> = {
  PENDING: 'Kutilmoqda',
  PAID: "To'langan",
  CANCELLED: 'Bekor qilingan',
};

export const INVOICE_STATUS_BADGE: Record<InvoiceStatus, string> = {
  PENDING: 'badge--qisman',
  PAID: 'badge--tolangan',
  CANCELLED: 'badge--bekor',
};

export const PAYME_STATE_LABEL: Record<PaymeState, string> = {
  1: 'Yaratilgan',
  2: "To'langan",
  [-1]: 'Bekor qilingan',
  [-2]: 'Qaytarilgan',
};

export interface TariffView {
  id: number;
  code: string;
  name: string;
  description: string | null;
  price: number;
  period_days: number;
  trial_days: number;
  /** `null` means unlimited. */
  max_users: number | null;
  max_warehouses: number | null;
  max_products: number | null;
  features: Record<string, unknown>;
  is_active: boolean;
  sort_order: number;
}

export interface SuperadminTariff extends TariffView {
  subscriptions_count: number;
}

export interface TariffLimits {
  max_users: number | null;
  max_warehouses: number | null;
  max_products: number | null;
}

export interface TariffUsage {
  users: number;
  warehouses: number;
  products: number;
}

export interface StoreSubscription {
  store_id: number;
  status: SubscriptionStatus | null;
  tariff: TariffView | null;
  trial_ends_at: string | null;
  period_start: string | null;
  period_end: string | null;
  days_left: number | null;
  access_restricted: boolean;
  restricted_reason: RestrictedReason | null;
  restricted_at: string | null;
  limits: TariffLimits;
  usage: TariffUsage;
}

export interface InvoiceView {
  id: number;
  tariff_id: number;
  tariff_name: string;
  amount: number;
  period_days: number;
  status: InvoiceStatus;
  paid_at: string | null;
  created_at: string;
  checkout_url: string | null;
}

/** Card as Payme returns it: masked number, token for the next steps. Never stored. */
export interface PaymeCard {
  number: string;
  expire: string;
  token: string;
  recurrent: boolean;
  verify: boolean;
}

export interface CardVerifyCodeResult {
  sent: boolean;
  phone: string;
  wait: number;
}

export interface PayByCardResult {
  paid: boolean;
  invoice: InvoiceView;
}

export interface SuperadminStoreSubscription {
  id: number;
  store_id: number;
  store_name: string;
  store_is_active: boolean;
  access_restricted: boolean;
  restricted_reason: RestrictedReason | null;
  tariff_id: number | null;
  status: SubscriptionStatus | null;
  trial_ends_at: string | null;
  period_start: string | null;
  period_end: string | null;
  days_left: number | null;
  tariff: TariffView | null;
  limits: TariffLimits;
  usage: TariffUsage;
}

export interface SubscriptionListItem {
  id: number;
  store_id: number;
  store_name: string;
  store_is_active: boolean;
  access_restricted: boolean;
  restricted_reason: RestrictedReason | null;
  tariff_id: number | null;
  tariff_code: string | null;
  tariff_name: string | null;
  status: SubscriptionStatus | null;
  trial_ends_at: string | null;
  period_start: string | null;
  period_end: string | null;
  days_left: number | null;
}

export interface RestrictResult {
  id: number;
  store_id: number;
  access_restricted: boolean;
  restricted_reason: RestrictedReason | null;
  restricted_at: string | null;
}

export interface PaymentRow {
  id: number;
  store_id: number;
  store_name: string;
  invoice_id: number;
  tariff_name: string | null;
  payme_id: string;
  amount: number;
  amount_tiyin: number;
  state: PaymeState;
  reason: number | null;
  create_time: number;
  perform_time: number;
  cancel_time: number;
  created_at: string;
}

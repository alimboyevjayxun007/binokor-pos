import type { Store } from '../../database/entities/index.js';
import type { AppConfig } from '../../config/configuration.js';

/** The `.env` shop section (`SHOP_*`, `FISCAL_MODULE_NUMBER`) — ADR-13 single-store fallback. */
export type ShopEnvFallback = AppConfig['shop'];

export interface ResolvedSellerRequisites {
  legal_name: string;
  inn: string | null;
  address: string | null;
  phone: string | null;
  /** `.env` fiscal module number, only when it may be used (single store). */
  env_fiscal_module_number: string | null;
}

/**
 * ADR-13 — the store row wins; the `.env` values are a fallback only while the
 * platform has exactly one store (with several stores they belong to none of
 * them). `legal_name` falls back to the store name. Shared by the receipt
 * config and the fiscal payload (ADR-14) so the two cannot drift.
 */
export function resolveSellerRequisites(
  store: Pick<Store, 'name' | 'legal_name' | 'inn' | 'address' | 'phone'> | null,
  singleStore: boolean,
  env: ShopEnvFallback,
): ResolvedSellerRequisites {
  const fallback = (value: string): string | null => (singleStore && value ? value : null);
  return {
    legal_name: store?.legal_name || fallback(env.legalName) || store?.name || 'BINOKOR',
    inn: store?.inn || fallback(env.inn),
    address: store?.address || fallback(env.address),
    phone: store?.phone || fallback(env.phone),
    env_fiscal_module_number: fallback(env.fiscalModuleNumber),
  };
}

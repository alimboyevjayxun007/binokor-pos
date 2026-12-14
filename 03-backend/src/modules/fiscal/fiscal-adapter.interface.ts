import type { FiscalStatus } from '../../database/entities/enums.js';

/** ADR-14 — operator-neutral payment method of a fiscal receipt. */
/** `CREDIT` — the part of the sale left unpaid at the sale (nasiya). */
export type FiscalPaymentMethod = 'CASH' | 'CARD' | 'TRANSFER' | 'CREDIT';

export interface FiscalItemInput {
  name: string;
  /** 17-digit MXIK (IKPU) code; `null` when not filled in (pre-flight rejects it). */
  mxikCode: string | null;
  /** Package (o'ram) code; `null` when not filled in (pre-flight rejects it). */
  packageCode: string | null;
  unitName: string | null;
  quantity: number;
  /**
   * VAT-inclusive price of one unit as sold (`order_items.unit_price`; with VAT
   * on top that price plus its VAT). `unitPrice × quantity − discount = total`
   * holds on every line (to the tiyin).
   */
  unitPrice: number;
  /** This line's share of the order discount (and any tiyin rounding). */
  discount: number;
  /** VAT-inclusive amount after discount; the line totals add up to `totals.total`. */
  total: number;
  vatPercent: number;
  /** VAT inside `total`; the line amounts add up to `totals.vatTotal` (the remainder sits on the last line with VAT). */
  vatAmount: number;
}

/**
 * Operator-neutral fiscal receipt request passed to `FiscalAdapter.fiscalize()`
 * (ADR-14). Built in ONE place (`buildFiscalPayload`) for both `FiscalService`
 * and the `fiscal:retry` job. An operator adapter maps it to its own API.
 */
export interface FiscalizeOrderInput {
  orderId: number;
  orderNumber: string;
  receiptType: 'SALE' | 'REFUND';
  /**
   * Stable per logical receipt — `SALE-<orderId>` / `REFUND-<orderId>-<saleReceiptId>` —
   * so a retry after a timeout cannot make the operator issue a second receipt.
   */
  idempotencyKey: string;
  /** For `REFUND`: the sale receipt being reversed; `null` for `SALE`. */
  refundOf: { fiscalSign: string | null; receiptNumber: string | null } | null;
  /** ISO 8601 instant: the sale time, or for `REFUND` the refund time. */
  issuedAt: string;
  cashier: { id: number; fullName: string };
  seller: { legalName: string; inn: string | null; address: string | null };
  cashRegister: {
    id: number;
    name: string;
    serialNumber: string | null;
    fiscalModuleNumber: string | null;
  } | null;
  /**
   * The fiscal module to sign with: the register's; without a register the
   * single-store `.env` `FISCAL_MODULE_NUMBER` (ADR-13 fallback); `null` if none.
   */
  fiscalModuleNumber: string | null;
  items: FiscalItemInput[];
  /**
   * Non-zero amounts; they add up to `totals.total`. The TOLOV payments made
   * with the sale (same transaction) by method, plus `CREDIT` for the unpaid
   * rest. A `REFUND` mirrors the sale receipt's split.
   */
  payments: { method: FiscalPaymentMethod; amount: number }[];
  totals: { total: number; vatTotal: number };
  /** Only for a legal-entity customer (`YURIDIK`); `tin` is its INN when filled in. */
  customer: { tin: string | null; name: string } | null;
}

export interface FiscalizeResult {
  status: FiscalStatus;
  fiscalSign?: string | null;
  qrUrl?: string | null;
  receiptNumber?: string | null;
  errorMessage?: string | null;
}

/**
 * POS-05 (ACCEPTANCE.md, E-bo'lim) — onlayn-NKM/virtual kassa operatoriga
 * fiskal chek so'rovini yuboruvchi mavhum interfeys.
 *
 * `NullFiscalAdapter` (no key/contract, the default) and the operator adapters
 * of the registry (`fiscal-adapter.registry.ts`, chosen by `FISCAL_OPERATOR`;
 * `generic` = `RealFiscalAdapter`). `FiscalService` picks one — the calling code
 * (`OrdersService`) knows nothing about adapters.
 */
export interface FiscalAdapter {
  /** Diagnostika/audit uchun — `'null'` yoki `'real'`. */
  readonly name: 'null' | 'real';
  /**
   * `true` — talks to a real operator: `FiscalService` and `fiscal:retry` run
   * the ADR-14 pre-flight before it. `false` only for `NullFiscalAdapter`.
   */
  readonly isReal: boolean;
  fiscalize(input: FiscalizeOrderInput): Promise<FiscalizeResult>;
}

/**
 * ADR-14 — the ONE place that turns an order into the operator-neutral fiscal
 * payload, validates it before a real operator is called, and maps adapter
 * errors to a fiscal status. `FiscalService` (HTTP / fire-and-forget) and the
 * standalone `fiscal:retry` job (`src/database/fiscal-retry.ts`) both use it,
 * so the two cannot drift.
 */
import type { EntityManager } from 'typeorm';
import {
  CustomerType,
  FiscalReceipt,
  FiscalReceiptType,
  FiscalStatus,
  Order,
  PaymentMethod,
  PaymentType,
  Store,
} from '../../database/entities/index.js';
import {
  resolveSellerRequisites,
  type ShopEnvFallback,
} from '../shop-config/seller-requisites.util.js';
import type {
  FiscalAdapter,
  FiscalItemInput,
  FiscalizeOrderInput,
  FiscalizeResult,
  FiscalPaymentMethod,
} from './fiscal-adapter.interface.js';
import { FiscalTransientError } from './real-fiscal.adapter.js';

const round2 = (value: number): number => Math.round(value * 100) / 100;

interface PersonSource {
  id: number;
  full_name: string;
}

/** The order fields the payload needs (an `Order` loaded by `loadFiscalContext` fits). */
export interface FiscalOrderSource {
  id: number;
  order_number: string;
  created_at: Date;
  updated_at: Date;
  subtotal: number;
  discount: number;
  total_amount: number;
  vat_total: number;
  user_id: number;
  user?: PersonSource | null;
  customer?: {
    full_name: string;
    type: CustomerType;
    inn: string | null;
  } | null;
  cash_register?: {
    id: number;
    name: string;
    serial_number: string | null;
    fiscal_module_number: string | null;
  } | null;
  items: {
    quantity: number;
    unit_price: number;
    total_price: number;
    vat_percent: number;
    vat_amount: number;
    product?: {
      name: string;
      mxik_code: string | null;
      package_code: string | null;
    } | null;
    unit?: { name: string } | null;
  }[];
  payments: {
    amount: number;
    method: PaymentMethod;
    type: PaymentType;
    paid_at: Date;
    user_id: number;
    user?: PersonSource | null;
  }[];
}

export interface FiscalPayloadSource {
  order: FiscalOrderSource;
  receiptType: FiscalReceiptType;
  /** The successful sale receipt a `REFUND` reverses; `null` for `SALE`. */
  saleReceipt: Pick<FiscalReceipt, 'id' | 'fiscal_sign' | 'receipt_number'> | null;
  seller: {
    legal_name: string;
    inn: string | null;
    address: string | null;
    /** Single-store `.env` `FISCAL_MODULE_NUMBER` (ADR-13), used only without a register. */
    env_fiscal_module_number?: string | null;
  };
}

const PAYMENT_METHODS: readonly [PaymentMethod, FiscalPaymentMethod][] = [
  [PaymentMethod.NAQD, 'CASH'],
  [PaymentMethod.PLASTIK, 'CARD'],
  [PaymentMethod.OTKAZMA, 'TRANSFER'],
];

/** The last index whose line satisfies `predicate` (-1 when none). */
function lastIndexWhere<T>(items: readonly T[], predicate: (item: T) => boolean): number {
  for (let i = items.length - 1; i >= 0; i--) if (predicate(items[i]!)) return i;
  return -1;
}

/**
 * Item lines. `order_items.total_price` is the VAT-inclusive line amount
 * before the order discount; the discount and the VAT (like `orders.vat_total`)
 * are spread over the lines in proportion. The amount remainder goes to the
 * last non-zero line, the VAT remainder to the last line WITH VAT (none -> no
 * VAT remainder), so the lines add up exactly to `total_amount` / `vat_total`.
 *
 * `unitPrice` is the price the unit was sold at (`unit_price`); when VAT was
 * added on top (`total_price` differs from `round2(quantity × unit_price)`,
 * see `computeLineVat`) that price plus its VAT. `discount` is then whatever
 * makes `round2(unitPrice × quantity) − discount = total` exact on the line.
 */
function buildItems(order: FiscalOrderSource): FiscalItemInput[] {
  const ratio = order.subtotal > 0 ? order.total_amount / order.subtotal : 1;
  const lastAmountIndex = lastIndexWhere(order.items, (item) => item.total_price > 0);
  const lastVatIndex = lastIndexWhere(order.items, (item) => item.vat_percent > 0);

  let totalSoFar = 0;
  let vatSoFar = 0;
  return order.items.map((item, index) => {
    const total = index === lastAmountIndex
      ? round2(order.total_amount - totalSoFar)
      : round2(item.total_price * ratio);
    const vatAmount = index === lastVatIndex
      ? round2(order.vat_total - vatSoFar)
      : round2(item.vat_amount * ratio);
    totalSoFar = round2(totalSoFar + total);
    vatSoFar = round2(vatSoFar + vatAmount);

    const net = round2(item.quantity * item.unit_price);
    const vatOnTop = Math.abs(item.total_price - net) >= 0.005;
    const unitPrice = vatOnTop ? round2(item.unit_price * (1 + item.vat_percent / 100)) : item.unit_price;
    return {
      name: item.product?.name ?? "Noma'lum mahsulot",
      mxikCode: item.product?.mxik_code ?? null,
      packageCode: item.product?.package_code ?? null,
      unitName: item.unit?.name ?? null,
      quantity: item.quantity,
      unitPrice,
      discount: round2(round2(unitPrice * item.quantity) - total),
      total,
      vatPercent: item.vat_percent,
      vatAmount,
    };
  });
}

/**
 * The sale's payment split. Only TOLOV payments made WITH the sale count: they
 * are written in the same transaction as the order, and both `paid_at` and
 * `created_at` default to `now()` — the transaction start time — so they are
 * equal; any later payment (debt repayment) is strictly later. The unpaid
 * rest is `CREDIT`, so the lines add up to the receipt total. A refund mirrors
 * the same split (it reverses that receipt).
 */
function salePayments(order: FiscalOrderSource): FiscalizeOrderInput['payments'] {
  const atSale = order.payments.filter(
    (p) => p.type === PaymentType.TOLOV && p.paid_at.getTime() <= order.created_at.getTime(),
  );
  const result: FiscalizeOrderInput['payments'] = [];
  let paid = 0;
  for (const [method, fiscalMethod] of PAYMENT_METHODS) {
    const amount = round2(atSale.filter((p) => p.method === method).reduce((sum, p) => sum + p.amount, 0));
    if (amount > 0) {
      result.push({ method: fiscalMethod, amount });
      paid = round2(paid + amount);
    }
  }
  const credit = round2(order.total_amount - paid);
  if (credit > 0) result.push({ method: 'CREDIT', amount: credit });
  return result;
}

function latestRefundPayment(
  order: FiscalOrderSource,
): FiscalOrderSource['payments'][number] | undefined {
  return order.payments
    .filter((p) => p.type === PaymentType.QAYTARISH)
    .sort((a, b) => b.paid_at.getTime() - a.paid_at.getTime())[0];
}

function person(
  source: PersonSource | null | undefined,
  fallbackId: number,
): { id: number; fullName: string } {
  return source
    ? { id: source.id, fullName: source.full_name }
    : { id: fallbackId, fullName: '' };
}

/**
 * Builds the payload. `SALE`: issued at the order time by the order's seller.
 * `REFUND`: issued at the latest `QAYTARISH` payment by whoever recorded it
 * (without one — an unpaid credit sale — at the order's last update by its
 * seller); items and payments mirror the sale receipt.
 */
export function buildFiscalPayload(
  source: FiscalPayloadSource,
): FiscalizeOrderInput {
  const { order, receiptType, saleReceipt, seller } = source;
  const isRefund = receiptType === FiscalReceiptType.REFUND;
  const refundPayment = isRefund ? latestRefundPayment(order) : undefined;
  const register = order.cash_register ?? null;
  const customer = order.customer ?? null;

  return {
    orderId: order.id,
    orderNumber: order.order_number,
    receiptType: isRefund ? 'REFUND' : 'SALE',
    idempotencyKey: isRefund ? `REFUND-${order.id}-${saleReceipt?.id ?? 0}` : `SALE-${order.id}`,
    refundOf: isRefund
      ? {
          fiscalSign: saleReceipt?.fiscal_sign ?? null,
          receiptNumber: saleReceipt?.receipt_number ?? null,
        }
      : null,
    issuedAt: (isRefund
      ? (refundPayment?.paid_at ?? order.updated_at)
      : order.created_at
    ).toISOString(),
    cashier: refundPayment
      ? person(refundPayment.user, refundPayment.user_id)
      : person(order.user, order.user_id),
    seller: {
      legalName: seller.legal_name,
      inn: seller.inn,
      address: seller.address,
    },
    cashRegister: register
      ? {
          id: register.id,
          name: register.name,
          serialNumber: register.serial_number,
          fiscalModuleNumber: register.fiscal_module_number,
        }
      : null,
    fiscalModuleNumber: register ? register.fiscal_module_number : (seller.env_fiscal_module_number ?? null),
    items: buildItems(order),
    payments: salePayments(order),
    totals: { total: order.total_amount, vatTotal: order.vat_total },
    customer:
      customer && customer.type === CustomerType.YURIDIK
        ? { tin: customer.inn || null, name: customer.full_name }
        : null,
  };
}

const MXIK_PATTERN = /^\d{17}$/;

/**
 * ADR-14 pre-flight — what a real operator would reject anyway. Returns the
 * problems in Uzbek (empty = ready to send). A product sold on several lines
 * is reported once.
 */
export function validateFiscalPayload(input: FiscalizeOrderInput): string[] {
  const problems: string[] = [];
  const seen = new Set<string>();
  const add = (problem: string): void => {
    if (!seen.has(problem)) {
      seen.add(problem);
      problems.push(problem);
    }
  };

  for (const item of input.items) {
    if (!item.mxikCode) add(`MXIK kodi yo'q: ${item.name}`);
    else if (!MXIK_PATTERN.test(item.mxikCode))
      add(`MXIK kodi 17 raqamli emas: ${item.name}`);
    if (!item.packageCode) add(`Qadoq kodi yo'q: ${item.name}`);
  }
  if (!input.seller.inn) add("Do'kon STIR (INN) kiritilmagan");
  if (!input.fiscalModuleNumber) {
    add(input.cashRegister
      ? `Kassaning fiskal modul raqami yo'q: ${input.cashRegister.name}`
      : "Fiskal modul raqami yo'q: kassa tanlanmagan va FISCAL_MODULE_NUMBER zaxirasi yo'q");
  }
  if (input.receiptType === 'REFUND' && !input.refundOf?.fiscalSign) {
    add("Asl sotuv chekining fiskal belgisi yo'q");
  }
  return problems;
}

/**
 * `XATOLIK` result when the payload is incomplete, otherwise `null`. Callers
 * use it before a REAL adapter only (the Null adapter never sends anything).
 * `XATOLIK` is non-transient: the `fiscal:retry` job does not pick it up; a
 * manual retry after the data is fixed runs the check again.
 */
export function preflightFailure(
  input: FiscalizeOrderInput,
): FiscalizeResult | null {
  const problems = validateFiscalPayload(input);
  if (problems.length === 0) return null;
  return {
    status: FiscalStatus.XATOLIK,
    errorMessage: `Fiskal operatorga yuborilmadi — ma'lumot to'liq emas: ${problems.join('; ')}`,
  };
}

/** One adapter call: a transient failure is `KUTILMOQDA`, any other error `XATOLIK`. */
export async function fiscalizeOnce(
  adapter: FiscalAdapter,
  input: FiscalizeOrderInput,
): Promise<FiscalizeResult> {
  try {
    return await adapter.fiscalize(input);
  } catch (err) {
    if (err instanceof FiscalTransientError) {
      return { status: FiscalStatus.KUTILMOQDA, errorMessage: err.message };
    }
    return {
      status: FiscalStatus.XATOLIK,
      errorMessage: err instanceof Error ? err.message : String(err),
    };
  }
}

/** The latest successful `SALE` receipt of an order (what a refund reverses). */
export async function findSuccessfulSaleReceipt(
  manager: EntityManager,
  orderId: number,
): Promise<FiscalReceipt | null> {
  return manager.findOne(FiscalReceipt, {
    where: {
      order_id: orderId,
      receipt_type: FiscalReceiptType.SALE,
      status: FiscalStatus.MUVAFFAQIYATLI,
    },
    order: { created_at: 'DESC', id: 'DESC' },
  });
}

export interface FiscalContext {
  order: Order;
  saleReceipt: FiscalReceipt | null;
  input: FiscalizeOrderInput;
}

/**
 * Loads everything the payload needs through `manager` (the caller's tenant
 * context or transaction). `null` when the order is gone, or for a `REFUND`
 * when the sale was never fiscalized successfully (nothing to reverse).
 */
export async function loadFiscalContext(
  manager: EntityManager,
  orderId: number,
  receiptType: FiscalReceiptType,
  env: ShopEnvFallback,
): Promise<FiscalContext | null> {
  const order = await manager.findOne(Order, {
    where: { id: orderId },
    relations: {
      items: { product: true, unit: true },
      payments: { user: true },
      customer: true,
      user: true,
      cash_register: true,
    },
  });
  if (!order) return null;

  const saleReceipt =
    receiptType === FiscalReceiptType.REFUND
      ? await findSuccessfulSaleReceipt(manager, order.id)
      : null;
  if (receiptType === FiscalReceiptType.REFUND && !saleReceipt) return null;

  const store = await manager.findOne(Store, { where: { id: order.store_id } });
  const singleStore = (await manager.count(Store)) === 1;
  const seller = resolveSellerRequisites(store, singleStore, env);

  return {
    order,
    saleReceipt,
    input: buildFiscalPayload({ order, receiptType, saleReceipt, seller }),
  };
}

/**
 * ADR-14 — the operator-neutral fiscal payload builder and the pre-flight
 * validation shared by `FiscalService` and the `fiscal:retry` job.
 */
import { describe, expect, it, vi } from 'vitest';
import {
  CustomerType, FiscalReceiptType, FiscalStatus, PaymentMethod, PaymentType,
} from '../../database/entities/index.js';
import {
  buildFiscalPayload, fiscalizeOnce, preflightFailure, validateFiscalPayload, type FiscalOrderSource,
  type FiscalPayloadSource,
} from './fiscal-payload.js';
import type { FiscalAdapter, FiscalizeOrderInput } from './fiscal-adapter.interface.js';
import { FiscalTransientError } from './real-fiscal.adapter.js';

const SELLER: FiscalPayloadSource['seller'] = {
  legal_name: 'BINOKOR MChJ', inn: '305123456', address: 'Toshkent, Chilonzor', env_fiscal_module_number: 'FM-ENV',
};
const CREATED = new Date('2026-12-10T05:00:00.000Z');
const LATER = new Date('2026-12-10T06:00:00.000Z');
const CANCELLED = new Date('2026-12-10T07:30:00.000Z');
const KASSIR = { id: 7, full_name: 'Kassir Ali' };
const MXIK = '12345678901234567';

type Line = FiscalOrderSource['items'][number];
type Pay = FiscalOrderSource['payments'][number];

function line(overrides: Partial<Line> = {}): Line {
  return {
    quantity: 1, unit_price: 100, total_price: 100, vat_percent: 12, vat_amount: 10.71,
    product: { name: 'P', mxik_code: MXIK, package_code: '1' }, unit: null,
    ...overrides,
  };
}

function pay(amount: number, method: PaymentMethod, paidAt: Date = CREATED, type = PaymentType.TOLOV): Pay {
  return { amount, method, type, paid_at: paidAt, user_id: 7, user: KASSIR };
}

/**
 * 2 lines, 10% order discount, VAT inside. Paid at the sale: 150 000 cash +
 * 70 000 card; 41 000 transfer paid LATER (a debt payment, not part of the sale).
 */
function order(overrides: Partial<FiscalOrderSource> = {}): FiscalOrderSource {
  return {
    id: 41,
    order_number: 'SOT-2026-000041',
    created_at: CREATED,
    updated_at: CANCELLED,
    subtotal: 290_000,
    discount: 29_000,
    total_amount: 261_000,
    vat_total: 27_964.29,
    user_id: 7,
    user: KASSIR,
    customer: { full_name: 'Qurilish MChJ', type: CustomerType.YURIDIK, inn: '301999888' },
    cash_register: { id: 3, name: 'Kassa 1', serial_number: 'SN-1', fiscal_module_number: 'FM-77' },
    items: [
      line({
        quantity: 2, unit_price: 100_000, total_price: 200_000, vat_amount: 21_428.57,
        product: { name: 'Sement M400', mxik_code: MXIK, package_code: '1501' }, unit: { name: 'qop' },
      }),
      line({
        quantity: 1.5, unit_price: 60_000, total_price: 90_000, vat_amount: 9_642.86,
        product: { name: 'Armatura', mxik_code: '76543210987654321', package_code: '1502' }, unit: { name: 'tonna' },
      }),
    ],
    payments: [
      pay(150_000, PaymentMethod.NAQD),
      pay(70_000, PaymentMethod.PLASTIK),
      pay(41_000, PaymentMethod.OTKAZMA, LATER),
    ],
    ...overrides,
  };
}

function saleInput(source: FiscalOrderSource = order(), seller = SELLER): FiscalizeOrderInput {
  return buildFiscalPayload({ order: source, receiptType: FiscalReceiptType.SALE, saleReceipt: null, seller });
}

const SALE_RECEIPT = { id: 50, fiscal_sign: 'FB-1', receipt_number: 'R-1' };

function refundInput(source: FiscalOrderSource): FiscalizeOrderInput {
  return buildFiscalPayload({ order: source, receiptType: FiscalReceiptType.REFUND, saleReceipt: SALE_RECEIPT, seller: SELLER });
}

const sum = (values: number[]) => Math.round(values.reduce((a, b) => a + b, 0) * 100) / 100;

describe('buildFiscalPayload — SALE', () => {
  it('fills every field of the operator-neutral payload', () => {
    const input = saleInput();

    expect(input.orderId).toBe(41);
    expect(input.orderNumber).toBe('SOT-2026-000041');
    expect(input.receiptType).toBe('SALE');
    expect(input.idempotencyKey).toBe('SALE-41');
    expect(input.refundOf).toBeNull();
    expect(input.issuedAt).toBe(CREATED.toISOString());
    expect(input.cashier).toEqual({ id: 7, fullName: 'Kassir Ali' });
    expect(input.seller).toEqual({ legalName: 'BINOKOR MChJ', inn: '305123456', address: 'Toshkent, Chilonzor' });
    expect(input.cashRegister).toEqual({ id: 3, name: 'Kassa 1', serialNumber: 'SN-1', fiscalModuleNumber: 'FM-77' });
    expect(input.fiscalModuleNumber).toBe('FM-77');
    expect(input.totals).toEqual({ total: 261_000, vatTotal: 27_964.29 });
    expect(input.customer).toEqual({ tin: '301999888', name: 'Qurilish MChJ' });
    expect(input.items[0]).toEqual({
      name: 'Sement M400',
      mxikCode: MXIK,
      packageCode: '1501',
      unitName: 'qop',
      quantity: 2,
      unitPrice: 100_000,
      discount: 20_000,
      total: 180_000,
      vatPercent: 12,
      vatAmount: 19_285.71,
    });
    expect(input.items[1]).toMatchObject({
      name: 'Armatura', unitName: 'tonna', quantity: 1.5, unitPrice: 60_000, discount: 9_000, total: 81_000, vatAmount: 8_678.58,
    });
  });

  it('100 discount over three 100-lines: unitPrice × quantity − discount = total on every line', () => {
    const input = saleInput(order({
      subtotal: 300, discount: 100, total_amount: 200, vat_total: 21.42,
      items: [line(), line(), line()],
      payments: [pay(200, PaymentMethod.NAQD)],
    }));
    expect(input.items.map((i) => i.total)).toEqual([66.67, 66.67, 66.66]);
    expect(input.items.map((i) => i.discount)).toEqual([33.33, 33.33, 33.34]);
    for (const item of input.items) {
      expect(item.unitPrice).toBe(100);
      expect(Math.round((item.unitPrice * item.quantity - item.discount) * 100) / 100).toBe(item.total);
    }
    expect(sum(input.items.map((i) => i.total))).toBe(200);
    expect(sum(input.items.map((i) => i.vatAmount))).toBe(21.42);
  });

  it('VAT on top (ULGURJI): unitPrice is the VAT-inclusive price of the sold unit, no fake discount', () => {
    const input = saleInput(order({
      subtotal: 336, discount: 0, total_amount: 336, vat_total: 36,
      items: [line({ quantity: 3, unit_price: 100, total_price: 336, vat_amount: 36 })],
      payments: [pay(336, PaymentMethod.NAQD)],
    }));
    expect(input.items[0]).toMatchObject({ unitPrice: 112, discount: 0, total: 336, vatAmount: 36 });
  });

  it('the VAT rounding remainder goes to the last line WITH VAT, never to a 0% line', () => {
    const input = saleInput(order({
      subtotal: 300, discount: 1.5, total_amount: 298.5, vat_total: 21.31,
      items: [line(), line(), line({ vat_percent: 0, vat_amount: 0 })],
      payments: [pay(298.5, PaymentMethod.NAQD)],
    }));
    expect(input.items.map((i) => i.vatAmount)).toEqual([10.66, 10.65, 0]);
    expect(sum(input.items.map((i) => i.total))).toBe(298.5);
  });

  it('no VAT anywhere: no remainder is placed', () => {
    const input = saleInput(order({
      subtotal: 300, discount: 1, total_amount: 299, vat_total: 0,
      items: [line({ vat_percent: 0, vat_amount: 0 }), line({ vat_percent: 0, vat_amount: 0 }), line({ vat_percent: 0, vat_amount: 0 })],
      payments: [],
    }));
    expect(input.items.map((i) => i.vatAmount)).toEqual([0, 0, 0]);
  });

  it('payments: only those made with the sale (same transaction time), the unpaid rest as CREDIT', () => {
    const input = saleInput();
    expect(input.payments).toEqual([
      { method: 'CASH', amount: 150_000 },
      { method: 'CARD', amount: 70_000 },
      { method: 'CREDIT', amount: 41_000 },
    ]);
    expect(sum(input.payments.map((p) => p.amount))).toBe(input.totals.total);
  });

  it('a fully paid sale has no CREDIT line; an unpaid one is all CREDIT', () => {
    const paid = saleInput(order({ payments: [pay(261_000, PaymentMethod.OTKAZMA)] }));
    expect(paid.payments).toEqual([{ method: 'TRANSFER', amount: 261_000 }]);

    const credit = saleInput(order({ payments: [] }));
    expect(credit.payments).toEqual([{ method: 'CREDIT', amount: 261_000 }]);
  });

  it('a private customer and an order without a register give null customer / cashRegister, env fiscal module number', () => {
    const input = saleInput(order({
      customer: { full_name: 'Ali Valiyev', type: CustomerType.JISMONIY, inn: null },
      cash_register: null,
    }));
    expect(input.customer).toBeNull();
    expect(input.cashRegister).toBeNull();
    expect(input.fiscalModuleNumber).toBe('FM-ENV');
  });

  it("a register without a fiscal module number does not borrow the .env one (ADR-13 rule)", () => {
    const input = saleInput(order({ cash_register: { id: 3, name: 'Kassa 1', serial_number: null, fiscal_module_number: null } }));
    expect(input.fiscalModuleNumber).toBeNull();
  });

  it('a legal entity without INN keeps its name with tin null', () => {
    const input = saleInput(order({ customer: { full_name: 'Yangi MChJ', type: CustomerType.YURIDIK, inn: null } }));
    expect(input.customer).toEqual({ tin: null, name: 'Yangi MChJ' });
  });
});

describe('buildFiscalPayload — REFUND', () => {
  it('references the sale receipt, mirrors the sale payment split, uses the refund time and cashier', () => {
    const base = order();
    const input = refundInput(order({
      payments: [
        ...base.payments,
        { amount: 261_000, method: PaymentMethod.PLASTIK, type: PaymentType.QAYTARISH, paid_at: CANCELLED, user_id: 9, user: { id: 9, full_name: 'Menejer Vali' } },
      ],
    }));

    expect(input.receiptType).toBe('REFUND');
    expect(input.idempotencyKey).toBe('REFUND-41-50');
    expect(input.refundOf).toEqual({ fiscalSign: 'FB-1', receiptNumber: 'R-1' });
    expect(input.payments).toEqual(saleInput().payments);
    expect(input.issuedAt).toBe(CANCELLED.toISOString());
    expect(input.cashier).toEqual({ id: 9, fullName: 'Menejer Vali' });
    expect(input.items).toEqual(saleInput().items);
    expect(input.totals).toEqual({ total: 261_000, vatTotal: 27_964.29 });
  });

  it('an unpaid (credit) sale refunds as CREDIT at the order update time by the seller', () => {
    const input = refundInput(order({ payments: [] }));
    expect(input.payments).toEqual([{ method: 'CREDIT', amount: 261_000 }]);
    expect(input.issuedAt).toBe(CANCELLED.toISOString());
    expect(input.cashier).toEqual({ id: 7, fullName: 'Kassir Ali' });
  });
});

describe('validateFiscalPayload / preflightFailure', () => {
  it('a complete payload has no problems', () => {
    expect(validateFiscalPayload(saleInput())).toEqual([]);
    expect(preflightFailure(saleInput())).toBeNull();
  });

  it('lists every missing piece in Uzbek', () => {
    const base = order();
    const input = saleInput(order({
      cash_register: { id: 3, name: 'Kassa 1', serial_number: null, fiscal_module_number: null },
      items: [
        { ...base.items[0]!, product: { name: 'Sement M400', mxik_code: null, package_code: null } },
        { ...base.items[1]!, product: { name: 'Armatura', mxik_code: '1234', package_code: '1502' } },
      ],
    }), { ...SELLER, inn: null });

    expect(validateFiscalPayload(input)).toEqual([
      "MXIK kodi yo'q: Sement M400",
      "Qadoq kodi yo'q: Sement M400",
      'MXIK kodi 17 raqamli emas: Armatura',
      "Do'kon STIR (INN) kiritilmagan",
      "Kassaning fiskal modul raqami yo'q: Kassa 1",
    ]);
    const failure = preflightFailure(input);
    expect(failure?.status).toBe(FiscalStatus.XATOLIK);
    expect(failure?.errorMessage).toContain("MXIK kodi yo'q: Sement M400");
  });

  it('without a register a fiscal module number is still required (.env fallback)', () => {
    expect(validateFiscalPayload(saleInput(order({ cash_register: null })))).toEqual([]);
    const missing = saleInput(order({ cash_register: null }), { ...SELLER, env_fiscal_module_number: null });
    expect(validateFiscalPayload(missing)).toEqual([
      "Fiskal modul raqami yo'q: kassa tanlanmagan va FISCAL_MODULE_NUMBER zaxirasi yo'q",
    ]);
  });

  it('a product sold on two lines is reported once', () => {
    const base = order();
    const noMxik = { ...base.items[0]!, product: { name: 'Sement M400', mxik_code: null, package_code: '1501' } };
    expect(validateFiscalPayload(saleInput(order({ items: [noMxik, { ...noMxik }] })))).toEqual(["MXIK kodi yo'q: Sement M400"]);
  });

  it('a refund needs the fiscal sign of the sale receipt', () => {
    const input = buildFiscalPayload({
      order: order(), receiptType: FiscalReceiptType.REFUND,
      saleReceipt: { id: 50, fiscal_sign: null, receipt_number: 'R-1' }, seller: SELLER,
    });
    expect(validateFiscalPayload(input)).toEqual(["Asl sotuv chekining fiskal belgisi yo'q"]);
  });
});

describe('fiscalizeOnce', () => {
  const adapter = (impl: FiscalAdapter['fiscalize']): FiscalAdapter => ({ name: 'real', isReal: true, fiscalize: impl });

  it('a transient error becomes KUTILMOQDA, any other error XATOLIK', async () => {
    const pending = await fiscalizeOnce(adapter(vi.fn().mockRejectedValue(new FiscalTransientError('timeout'))), saleInput());
    expect(pending).toEqual({ status: FiscalStatus.KUTILMOQDA, errorMessage: 'timeout' });

    const failed = await fiscalizeOnce(adapter(vi.fn().mockRejectedValue(new Error('bad'))), saleInput());
    expect(failed).toEqual({ status: FiscalStatus.XATOLIK, errorMessage: 'bad' });
  });

  it('passes the adapter result through', async () => {
    const ok = await fiscalizeOnce(adapter(vi.fn().mockResolvedValue({ status: FiscalStatus.MUVAFFAQIYATLI, fiscalSign: 'FB' })), saleInput());
    expect(ok.status).toBe(FiscalStatus.MUVAFFAQIYATLI);
  });
});

/**
 * POS-05 (ACCEPTANCE.md, E-bo'lim) — `FiscalService` holat-mashinasi.
 *
 * BRIEF.md 6-qoida: hech qachon tashqi tarmoqqa haqiqiy so'rov yubormaydi.
 * "Haqiqiy operator" stsenariylari uchun global `fetch` STUB qilinadi
 * (`vi.stubGlobal`) — `RealFiscalAdapter` chaqirilganda ham real tarmoqqa
 * chiqmaydi, bu yerda nazorat qilingan javob qaytariladi.
 */
import { ConflictException, ServiceUnavailableException } from '@nestjs/common';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { FindOperator, type Repository } from 'typeorm';
import {
  FiscalEnforcement, FiscalReceipt, FiscalReceiptType, FiscalStatus, Order, OrderStatus, PaymentMethod, PaymentType,
  Store, UserRole,
} from '../../database/entities/index.js';
import type { AuditLogsService } from '../audit-logs/audit-logs.service.js';
import { NullFiscalAdapter } from './null-fiscal.adapter.js';
import { FiscalService } from './fiscal.service.js';

const ACTOR = { id: 7, role: UserRole.SOTUVCHI, email: 'actor@binokor.uz', storeId: 1 };
const MXIK = '12345678901234567';
/** Single-store `.env` fallback: supplies the fiscal module number for orders without a register. */
const SHOP_ENV = { legalName: '', inn: '', address: '', phone: '', fiscalModuleNumber: 'FM-ENV' };

function fakeOrder(overrides: Partial<Order> = {}): Order {
  return {
    id: 1,
    store_id: 1,
    order_number: 'SOT-2026-000001',
    status: OrderStatus.YANGI,
    created_at: new Date('2026-12-10T05:00:00.000Z'),
    updated_at: new Date('2026-12-10T05:00:00.000Z'),
    subtotal: 112_000,
    discount: 0,
    total_amount: 112_000,
    vat_total: 12_000,
    user_id: 7,
    user: { id: 7, full_name: 'Kassir' },
    customer: null,
    cash_register: null,
    fiscal_status: FiscalStatus.SOZLANMAGAN,
    items: [
      {
        quantity: 1, unit_price: 112_000, total_price: 112_000, vat_percent: 12, vat_amount: 12_000,
        product: { name: 'Sement M400', mxik_code: MXIK, package_code: '1501' }, unit: { name: 'qop' },
      },
    ],
    payments: [
      // Paid with the sale: same transaction, so `paid_at` equals `created_at`.
      { amount: 112_000, method: PaymentMethod.NAQD, type: PaymentType.TOLOV, paid_at: new Date('2026-12-10T05:00:00.000Z'), user_id: 7, user: null },
    ],
    ...overrides,
  } as unknown as Order;
}

const STORE = { id: 1, name: "Asosiy do'kon", legal_name: 'BINOKOR MChJ', inn: '305123456', address: 'Toshkent', phone: null };

/** Minimal `where` matcher for the fakes: plain equality or a TypeORM `In(...)`. */
function matches(row: Partial<FiscalReceipt>, where: Record<string, unknown>): boolean {
  return Object.entries(where).every(([key, expected]) => {
    const actual = row[key as keyof FiscalReceipt];
    return expected instanceof FindOperator ? (expected.value as unknown[]).includes(actual) : actual === expected;
  });
}

function fakeReceiptsRepo(saved: Partial<FiscalReceipt>[] = []): {
  repo: Repository<FiscalReceipt>;
  saved: Partial<FiscalReceipt>[];
} {
  const repo = {
    create: vi.fn().mockImplementation((data: Partial<FiscalReceipt>) => data),
    save: vi.fn().mockImplementation(async (data: Partial<FiscalReceipt>) => {
      const row = { id: Math.max(99, ...saved.map((r) => r.id ?? 0)) + 1, ...data };
      saved.push(row);
      return row;
    }),
    find: vi.fn().mockResolvedValue(saved),
    findOne: vi.fn().mockImplementation(async (options: { where: Record<string, unknown> }) =>
      saved.filter((r) => matches(r, options.where)).at(-1) ?? null),
  } as unknown as Repository<FiscalReceipt>;
  return { repo, saved };
}

/**
 * `update()` haqiqiy DB yozuvini mutatsiya qiladi — shu yerda xuddi shunday,
 * keyingi `findOne` chaqiruvi YANGILANGAN holatni ko'radi (`retry()` oqimi
 * shunga tayanadi). `manager` — `loadFiscalContext` and the refund transaction
 * (ADR-14) read the order, the store and receipts through it; receipts live in
 * `saved`, shared with `fakeReceiptsRepo(saved)`.
 */
function fakeOrdersRepo(
  order: Order,
  saved: Partial<FiscalReceipt>[] = [],
  store: Partial<Store> = STORE,
): Repository<Order> {
  const receipts = fakeReceiptsRepo(saved).repo;
  const manager = {
    findOne: vi.fn().mockImplementation(async (entity: unknown, options: { where: Record<string, unknown> }) => {
      if (entity === Order) return order;
      if (entity === Store) return store;
      if (entity === FiscalReceipt) return saved.filter((r) => matches(r, options.where)).at(-1) ?? null;
      return null;
    }),
    count: vi.fn().mockResolvedValue(1),
    getRepository: vi.fn().mockImplementation(() => receipts),
    transaction: vi.fn(),
  };
  manager.transaction.mockImplementation(async (work: (m: typeof manager) => Promise<unknown>) => work(manager));
  return {
    manager,
    findOne: vi.fn().mockImplementation(async () => order),
    findOneOrFail: vi.fn().mockImplementation(async () => order),
    update: vi.fn().mockImplementation(async (_id: number, patch: Partial<Order>) => {
      Object.assign(order, patch);
    }),
  } as unknown as Repository<Order>;
}

function fakeConfig(values: Record<string, unknown>) {
  return { get: vi.fn((key: string) => values[key]) } as unknown as import('@nestjs/config').ConfigService;
}

function fakeAuditLogs() {
  return { record: vi.fn().mockResolvedValue(undefined) } as unknown as AuditLogsService;
}

afterEach(() => {
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

describe('FiscalService — kalitsiz holat (NullFiscalAdapter)', () => {
  it("kalit/manzil bo'sh bo'lsa isConfigured=false va hech qachon tashqi so'rov yubormaydi", async () => {
    const order = fakeOrder();
    const ordersRepo = fakeOrdersRepo(order);
    const { repo: receiptsRepo, saved } = fakeReceiptsRepo();
    const config = fakeConfig({ 'fiscal.operatorApiKey': '', 'fiscal.operatorBaseUrl': '', 'fiscal.enforcement': FiscalEnforcement.OFF });
    const auditLogs = fakeAuditLogs();
    const fetchSpy = vi.fn();
    vi.stubGlobal('fetch', fetchSpy);

    const service = new FiscalService(ordersRepo, receiptsRepo, config, auditLogs, new NullFiscalAdapter());
    expect(service.isConfigured).toBe(false);

    await service.handleNewOrder(order.id, ACTOR);

    expect(fetchSpy).not.toHaveBeenCalled();
    expect(saved).toHaveLength(1);
    expect(saved[0]!.status).toBe(FiscalStatus.SOZLANMAGAN);
    // Hech qachon soxta "muvaffaqiyatli" emas — BRIEF.md 6-qoida.
    expect(saved[0]!.status).not.toBe(FiscalStatus.MUVAFFAQIYATLI);
    expect((ordersRepo.update as ReturnType<typeof vi.fn>).mock.calls).toContainEqual([order.id, { fiscal_status: FiscalStatus.SOZLANMAGAN }]);
    expect((auditLogs.record as ReturnType<typeof vi.fn>).mock.calls).toHaveLength(1);
    const auditCall = (auditLogs.record as ReturnType<typeof vi.fn>).mock.calls[0][0];
    expect(auditCall.action).toBe('FISCAL_NULL_ADAPTER');
    expect(auditCall.action.length).toBeLessThan(30);
  });

  it('BLOCK rejimida kalitsiz holatda yangi sotuv 503 bilan rad etiladi', async () => {
    const order = fakeOrder();
    const config = fakeConfig({ 'fiscal.operatorApiKey': '', 'fiscal.operatorBaseUrl': '', 'fiscal.enforcement': FiscalEnforcement.BLOCK });
    const service = new FiscalService(
      fakeOrdersRepo(order), fakeReceiptsRepo().repo, config, fakeAuditLogs(), new NullFiscalAdapter(),
    );

    await expect(service.assertOrderCreationAllowed()).rejects.toThrow(ServiceUnavailableException);
  });

  it.each([FiscalEnforcement.OFF, FiscalEnforcement.WARN])(
    '%s rejimida kalitsiz holatda yangi sotuv bloklanmaydi',
    async (enforcement) => {
      const order = fakeOrder();
      const config = fakeConfig({ 'fiscal.operatorApiKey': '', 'fiscal.operatorBaseUrl': '', 'fiscal.enforcement': enforcement });
      const service = new FiscalService(
        fakeOrdersRepo(order), fakeReceiptsRepo().repo, config, fakeAuditLogs(), new NullFiscalAdapter(),
      );
      await expect(service.assertOrderCreationAllowed()).resolves.toBeUndefined();
    },
  );
});

describe('FiscalService — haqiqiy operator sozlangan (RealFiscalAdapter, fetch STUB)', () => {
  function configured(enforcement: FiscalEnforcement = FiscalEnforcement.OFF) {
    return fakeConfig({
      'fiscal.operatorApiKey': 'test-key',
      'fiscal.operatorBaseUrl': 'https://fiscal.example.test',
      shop: SHOP_ENV,
      'fiscal.enforcement': enforcement,
    });
  }

  it('muvaffaqiyatli javob -> MUVAFFAQIYATLI, fiscal_sign/qr_url saqlanadi, audit FISCAL_SENT', async () => {
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue({
      status: 200,
      ok: true,
      json: async () => ({ fiscal_sign: 'FB-123', qr_url: 'https://ofd.uz/r/1', receipt_number: 'R-1' }),
    }));

    const order = fakeOrder();
    const { repo: receiptsRepo, saved } = fakeReceiptsRepo();
    const auditLogs = fakeAuditLogs();
    const service = new FiscalService(fakeOrdersRepo(order), receiptsRepo, configured(), auditLogs, new NullFiscalAdapter());
    expect(service.isConfigured).toBe(true);

    await service.handleNewOrder(order.id, ACTOR);

    expect(saved).toHaveLength(1);
    expect(saved[0]!.status).toBe(FiscalStatus.MUVAFFAQIYATLI);
    expect(saved[0]!.fiscal_sign).toBe('FB-123');
    const auditCall = (auditLogs.record as ReturnType<typeof vi.fn>).mock.calls[0][0];
    expect(auditCall.action).toBe('FISCAL_SENT');
  });

  it("timeout/5xx vaqtinchalik xato -> 3 marta ichki qayta urinadi, hammasi muvaffaqiyatsiz bo'lsa KUTILMOQDA", async () => {
    const fetchSpy = vi.fn().mockResolvedValue({ status: 503, ok: false });
    vi.stubGlobal('fetch', fetchSpy);

    const order = fakeOrder();
    const { repo: receiptsRepo, saved } = fakeReceiptsRepo();
    const auditLogs = fakeAuditLogs();
    const service = new FiscalService(fakeOrdersRepo(order), receiptsRepo, configured(), auditLogs, new NullFiscalAdapter());

    await service.handleNewOrder(order.id, ACTOR);

    expect(fetchSpy).toHaveBeenCalledTimes(3);
    expect(saved).toHaveLength(1);
    expect(saved[0]!.status).toBe(FiscalStatus.KUTILMOQDA);
    expect(saved[0]!.attempt_count).toBe(3);
    const auditCall = (auditLogs.record as ReturnType<typeof vi.fn>).mock.calls[0][0];
    expect(auditCall.action).toBe('FISCAL_PENDING');
  });

  it("doimiy rad etish (4xx) -> darhol XATOLIK, qayta urinmaydi", async () => {
    const fetchSpy = vi.fn().mockResolvedValue({ status: 400, ok: false, text: async () => 'Noto\'g\'ri MXIK' });
    vi.stubGlobal('fetch', fetchSpy);

    const order = fakeOrder();
    const { repo: receiptsRepo, saved } = fakeReceiptsRepo();
    const auditLogs = fakeAuditLogs();
    const service = new FiscalService(fakeOrdersRepo(order), receiptsRepo, configured(), auditLogs, new NullFiscalAdapter());

    await service.handleNewOrder(order.id, ACTOR);

    expect(fetchSpy).toHaveBeenCalledTimes(1);
    expect(saved[0]!.status).toBe(FiscalStatus.XATOLIK);
    const auditCall = (auditLogs.record as ReturnType<typeof vi.fn>).mock.calls[0][0];
    expect(auditCall.action).toBe('FISCAL_FAILED');
  });

  it("qo'lda qayta urinish (retry) -> audit FISCAL_RETRIED", async () => {
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue({
      status: 200, ok: true, json: async () => ({ fiscal_sign: 'FB-9' }),
    }));

    const order = fakeOrder();
    const ordersRepo = fakeOrdersRepo(order);
    const { repo: receiptsRepo } = fakeReceiptsRepo();
    const auditLogs = fakeAuditLogs();
    const service = new FiscalService(ordersRepo, receiptsRepo, configured(), auditLogs, new NullFiscalAdapter());

    const result = await service.retry(order.id, ACTOR);

    expect(result.fiscal_status).toBe(FiscalStatus.MUVAFFAQIYATLI);
    const auditCall = (auditLogs.record as ReturnType<typeof vi.fn>).mock.calls[0][0];
    expect(auditCall.action).toBe('FISCAL_RETRIED');
  });

  it('getStatus — joriy holat va urinishlar tarixini qaytaradi', async () => {
    const order = fakeOrder({ fiscal_status: FiscalStatus.MUVAFFAQIYATLI });
    const ordersRepo = fakeOrdersRepo(order);
    const { repo: receiptsRepo } = fakeReceiptsRepo();
    const service = new FiscalService(ordersRepo, receiptsRepo, configured(), fakeAuditLogs(), new NullFiscalAdapter());

    const status = await service.getStatus(order.id, ACTOR);
    expect(status.fiscal_status).toBe(FiscalStatus.MUVAFFAQIYATLI);
    expect(status.receipts).toEqual([]);
  });
});

describe('FiscalService — ADR-14 payload, pre-flight and refund', () => {
  function configured() {
    return fakeConfig({
      'fiscal.operatorApiKey': 'test-key',
      'fiscal.operatorBaseUrl': 'https://fiscal.example.test',
      shop: SHOP_ENV,
      'fiscal.operator': 'generic',
      'fiscal.enforcement': FiscalEnforcement.OFF,
    });
  }

  function okFetch() {
    return vi.fn().mockResolvedValue({
      status: 200, ok: true, json: async () => ({ fiscal_sign: 'FB-R', receipt_number: 'R-9' }),
    });
  }

  it('sends the full operator-neutral payload to the generic operator', async () => {
    const fetchSpy = okFetch();
    vi.stubGlobal('fetch', fetchSpy);
    const order = fakeOrder();
    const { repo } = fakeReceiptsRepo();
    const service = new FiscalService(fakeOrdersRepo(order), repo, configured(), fakeAuditLogs(), new NullFiscalAdapter());

    await service.handleNewOrder(order.id, ACTOR);

    const body = JSON.parse((fetchSpy.mock.calls[0]![1] as { body: string }).body);
    expect(body).toMatchObject({
      orderId: 1,
      receiptType: 'SALE',
      refundOf: null,
      cashier: { id: 7, fullName: 'Kassir' },
      seller: { legalName: 'BINOKOR MChJ', inn: '305123456', address: 'Toshkent' },
      cashRegister: null,
      fiscalModuleNumber: 'FM-ENV',
      idempotencyKey: 'SALE-1',
      payments: [{ method: 'CASH', amount: 112_000 }],
      totals: { total: 112_000, vatTotal: 12_000 },
      customer: null,
    });
    expect(body.items[0]).toMatchObject({ name: 'Sement M400', mxikCode: MXIK, packageCode: '1501', unitName: 'qop' });
  });

  it('pre-flight: missing MXIK / INN / fiscal module -> XATOLIK without calling the operator', async () => {
    const fetchSpy = okFetch();
    vi.stubGlobal('fetch', fetchSpy);
    const order = fakeOrder({
      cash_register: { id: 3, name: 'Kassa 1', serial_number: null, fiscal_module_number: null },
      items: [{
        quantity: 1, unit_price: 112_000, total_price: 112_000, vat_percent: 12, vat_amount: 12_000,
        product: { name: 'Sement M400', mxik_code: null, package_code: '1501' }, unit: null,
      }],
    } as unknown as Partial<Order>);
    const { repo, saved } = fakeReceiptsRepo();
    const ordersRepo = fakeOrdersRepo(order, [], { ...STORE, inn: null });
    const auditLogs = fakeAuditLogs();
    const service = new FiscalService(ordersRepo, repo, configured(), auditLogs, new NullFiscalAdapter());

    await service.handleNewOrder(order.id, ACTOR);

    expect(fetchSpy).not.toHaveBeenCalled();
    expect(saved).toHaveLength(1);
    expect(saved[0]!.status).toBe(FiscalStatus.XATOLIK);
    expect(saved[0]!.attempt_count).toBe(0);
    expect(saved[0]!.error_message).toContain("MXIK kodi yo'q: Sement M400");
    expect(saved[0]!.error_message).toContain("Do'kon STIR (INN) kiritilmagan");
    expect(saved[0]!.error_message).toContain("Kassaning fiskal modul raqami yo'q: Kassa 1");
    expect(order.fiscal_status).toBe(FiscalStatus.XATOLIK);
    expect((auditLogs.record as ReturnType<typeof vi.fn>).mock.calls[0][0].action).toBe('FISCAL_FAILED');
  });

  it('the Null adapter skips the pre-flight (nothing is sent anyway)', async () => {
    const order = fakeOrder({
      items: [{
        quantity: 1, unit_price: 1, total_price: 1, vat_percent: 0, vat_amount: 0,
        product: { name: 'X', mxik_code: null, package_code: null }, unit: null,
      }],
    } as unknown as Partial<Order>);
    const { repo, saved } = fakeReceiptsRepo();
    const config = fakeConfig({ 'fiscal.operatorApiKey': '', 'fiscal.operatorBaseUrl': '', 'fiscal.enforcement': FiscalEnforcement.OFF });
    const service = new FiscalService(fakeOrdersRepo(order), repo, config, fakeAuditLogs(), new NullFiscalAdapter());

    await service.handleNewOrder(order.id, ACTOR);

    expect(saved[0]!.status).toBe(FiscalStatus.SOZLANMAGAN);
    expect(saved[0]!.receipt_type).toBe(FiscalReceiptType.SALE);
    expect(saved[0]!.refund_of_receipt_id).toBeNull();
  });

  it('cancel of a fiscalized sale -> REFUND row pointing at the sale receipt; orders.fiscal_status untouched', async () => {
    const fetchSpy = okFetch();
    vi.stubGlobal('fetch', fetchSpy);
    const order = fakeOrder({ status: OrderStatus.BEKOR_QILINGAN, fiscal_status: FiscalStatus.MUVAFFAQIYATLI });
    order.payments.push({
      amount: 112_000, method: PaymentMethod.NAQD, type: PaymentType.QAYTARISH,
      paid_at: new Date('2026-12-10T06:00:00.000Z'), user_id: 9, user: { id: 9, full_name: 'Menejer' },
    } as unknown as Order['payments'][number]);
    const sale = {
      id: 50, order_id: 1, receipt_type: FiscalReceiptType.SALE, status: FiscalStatus.MUVAFFAQIYATLI,
      fiscal_sign: 'FB-S', receipt_number: 'R-S',
    };
    const { repo, saved } = fakeReceiptsRepo([sale]);
    const ordersRepo = fakeOrdersRepo(order, saved);
    const auditLogs = fakeAuditLogs();
    const service = new FiscalService(ordersRepo, repo, configured(), auditLogs, new NullFiscalAdapter());

    await service.handleCancelledOrder(order.id, ACTOR);

    expect(saved).toHaveLength(2);
    expect(saved[1]).toMatchObject({
      receipt_type: FiscalReceiptType.REFUND,
      refund_of_receipt_id: 50,
      status: FiscalStatus.MUVAFFAQIYATLI,
      fiscal_sign: 'FB-R',
    });
    expect((ordersRepo.update as ReturnType<typeof vi.fn>).mock.calls).toHaveLength(0);
    const body = JSON.parse((fetchSpy.mock.calls[0]![1] as { body: string }).body);
    expect(body).toMatchObject({
      receiptType: 'REFUND',
      refundOf: { fiscalSign: 'FB-S', receiptNumber: 'R-S' },
      payments: [{ method: 'CASH', amount: 112_000 }],
      cashier: { id: 9, fullName: 'Menejer' },
      issuedAt: '2026-12-10T06:00:00.000Z',
    });
    expect((auditLogs.record as ReturnType<typeof vi.fn>).mock.calls[0][0].action).toBe('FISCAL_REFUND_SENT');

    // A second cancel signal after the refund succeeded does nothing.
    await service.handleCancelledOrder(order.id, ACTOR);
    expect(fetchSpy).toHaveBeenCalledTimes(1);
    expect(saved).toHaveLength(2);
  });

  it('cancel of a never-fiscalized sale writes no refund receipt', async () => {
    const fetchSpy = okFetch();
    vi.stubGlobal('fetch', fetchSpy);
    const order = fakeOrder({ status: OrderStatus.BEKOR_QILINGAN });
    const failedSale = { id: 51, order_id: 1, receipt_type: FiscalReceiptType.SALE, status: FiscalStatus.XATOLIK };
    const { repo, saved } = fakeReceiptsRepo([failedSale]);
    const service = new FiscalService(fakeOrdersRepo(order, saved), repo, configured(), fakeAuditLogs(), new NullFiscalAdapter());

    await service.handleCancelledOrder(order.id, ACTOR);

    expect(fetchSpy).not.toHaveBeenCalled();
    expect(saved).toHaveLength(1);
  });

  it('manual retry of a cancelled fiscalized order retries the refund, not the sale', async () => {
    const fetchSpy = okFetch();
    vi.stubGlobal('fetch', fetchSpy);
    const order = fakeOrder({ status: OrderStatus.BEKOR_QILINGAN, fiscal_status: FiscalStatus.MUVAFFAQIYATLI });
    const sale = {
      id: 52, order_id: 1, receipt_type: FiscalReceiptType.SALE, status: FiscalStatus.MUVAFFAQIYATLI, fiscal_sign: 'FB-S',
    };
    const pendingRefund = {
      id: 53, order_id: 1, receipt_type: FiscalReceiptType.REFUND, status: FiscalStatus.KUTILMOQDA, refund_of_receipt_id: 52,
    };
    const { repo, saved } = fakeReceiptsRepo([sale, pendingRefund]);
    const ordersRepo = fakeOrdersRepo(order, saved);
    const auditLogs = fakeAuditLogs();
    const service = new FiscalService(ordersRepo, repo, configured(), auditLogs, new NullFiscalAdapter());

    const result = await service.retry(order.id, ACTOR);

    expect(result.fiscal_status).toBe(FiscalStatus.MUVAFFAQIYATLI);
    expect(saved.at(-1)).toMatchObject({ receipt_type: FiscalReceiptType.REFUND, refund_of_receipt_id: 52, status: FiscalStatus.MUVAFFAQIYATLI });
    expect((ordersRepo.update as ReturnType<typeof vi.fn>).mock.calls).toHaveLength(0);
    expect((auditLogs.record as ReturnType<typeof vi.fn>).mock.calls[0][0].action).toBe('FISCAL_RETRIED');
  });
});

describe('FiscalService — ADR-14 review: cancelled sales, refund races, retry rules', () => {
  function configured() {
    return fakeConfig({
      'fiscal.operatorApiKey': 'test-key',
      'fiscal.operatorBaseUrl': 'https://fiscal.example.test',
      shop: SHOP_ENV,
      'fiscal.enforcement': FiscalEnforcement.OFF,
    });
  }
  const success = (sign: string) => ({ status: 200, ok: true, json: async () => ({ fiscal_sign: sign, receipt_number: sign }) });
  const bodyOf = (fetchSpy: ReturnType<typeof vi.fn>, call: number) =>
    JSON.parse((fetchSpy.mock.calls[call]![1] as { body: string }).body) as { receiptType: string; idempotencyKey: string };

  it('a cancelled order is never sent as a SALE (handleNewOrder after the cancel)', async () => {
    const fetchSpy = vi.fn().mockResolvedValue(success('FB'));
    vi.stubGlobal('fetch', fetchSpy);
    const order = fakeOrder({ status: OrderStatus.BEKOR_QILINGAN });
    const { repo, saved } = fakeReceiptsRepo();
    const service = new FiscalService(fakeOrdersRepo(order, saved), repo, configured(), fakeAuditLogs(), new NullFiscalAdapter());

    await service.handleNewOrder(order.id, ACTOR);

    expect(fetchSpy).not.toHaveBeenCalled();
    expect(saved).toHaveLength(0);
  });

  it('SALE in flight -> cancel (finds no successful sale) -> SALE succeeds -> REFUND is issued', async () => {
    const order = fakeOrder();
    const { repo, saved } = fakeReceiptsRepo();
    const ordersRepo = fakeOrdersRepo(order, saved);
    const auditLogs = fakeAuditLogs();
    const service = new FiscalService(ordersRepo, repo, configured(), auditLogs, new NullFiscalAdapter());
    const fetchSpy = vi.fn()
      .mockImplementationOnce(async () => {
        // The cancel commits while the operator is still answering the sale.
        order.status = OrderStatus.BEKOR_QILINGAN;
        await service.handleCancelledOrder(order.id, ACTOR);
        expect(saved).toHaveLength(0);
        return success('FB-SALE');
      })
      .mockResolvedValueOnce(success('FB-REFUND'));
    vi.stubGlobal('fetch', fetchSpy);

    await service.handleNewOrder(order.id, ACTOR);

    expect(fetchSpy).toHaveBeenCalledTimes(2);
    expect(bodyOf(fetchSpy, 0)).toMatchObject({ receiptType: 'SALE', idempotencyKey: 'SALE-1' });
    expect(bodyOf(fetchSpy, 1)).toMatchObject({ receiptType: 'REFUND', idempotencyKey: `REFUND-1-${saved[0]!.id}` });
    expect(saved[0]).toMatchObject({ receipt_type: FiscalReceiptType.SALE, status: FiscalStatus.MUVAFFAQIYATLI });
    expect(saved[1]).toMatchObject({
      receipt_type: FiscalReceiptType.REFUND, status: FiscalStatus.MUVAFFAQIYATLI, refund_of_receipt_id: saved[0]!.id,
    });
    const actions = (auditLogs.record as ReturnType<typeof vi.fn>).mock.calls.map((c) => c[0].action);
    expect(actions).toEqual(['FISCAL_SENT', 'FISCAL_REFUND_SENT']);
  });

  it('inline retries stop once the order is cancelled (no SALE resent)', async () => {
    const order = fakeOrder();
    const { repo, saved } = fakeReceiptsRepo();
    const service = new FiscalService(fakeOrdersRepo(order, saved), repo, configured(), fakeAuditLogs(), new NullFiscalAdapter());
    const fetchSpy = vi.fn().mockImplementation(async () => {
      order.status = OrderStatus.BEKOR_QILINGAN;
      return { status: 503, ok: false };
    });
    vi.stubGlobal('fetch', fetchSpy);

    await service.handleNewOrder(order.id, ACTOR);

    expect(fetchSpy).toHaveBeenCalledTimes(1);
    expect(saved).toEqual([expect.objectContaining({ receipt_type: FiscalReceiptType.SALE, status: FiscalStatus.KUTILMOQDA, attempt_count: 1 })]);
  });

  it('the refund runs under a row lock and an automatic trigger skips a pending (KUTILMOQDA) refund', async () => {
    const fetchSpy = vi.fn().mockResolvedValue(success('FB'));
    vi.stubGlobal('fetch', fetchSpy);
    const order = fakeOrder({ status: OrderStatus.BEKOR_QILINGAN });
    const { repo, saved } = fakeReceiptsRepo([
      { id: 60, order_id: 1, receipt_type: FiscalReceiptType.SALE, status: FiscalStatus.MUVAFFAQIYATLI, fiscal_sign: 'FB-S' },
      { id: 61, order_id: 1, receipt_type: FiscalReceiptType.REFUND, status: FiscalStatus.KUTILMOQDA, refund_of_receipt_id: 60 },
    ]);
    const ordersRepo = fakeOrdersRepo(order, saved);
    const service = new FiscalService(ordersRepo, repo, configured(), fakeAuditLogs(), new NullFiscalAdapter());

    await service.handleCancelledOrder(order.id, ACTOR);

    expect(fetchSpy).not.toHaveBeenCalled();
    expect(saved).toHaveLength(2);
    const managerFindOne = (ordersRepo.manager as unknown as { findOne: unknown }).findOne;
    expect(managerFindOne).toHaveBeenCalledWith(Order, { where: { id: 1 }, lock: { mode: 'pessimistic_write' } });
  });

  describe('POST /fiscal/orders/:id/retry rules', () => {
    it('a cancelled order without a successful sale -> 409, nothing sent', async () => {
      const fetchSpy = vi.fn();
      vi.stubGlobal('fetch', fetchSpy);
      const order = fakeOrder({ status: OrderStatus.BEKOR_QILINGAN, fiscal_status: FiscalStatus.KUTILMOQDA });
      const { repo, saved } = fakeReceiptsRepo([{ id: 70, order_id: 1, receipt_type: FiscalReceiptType.SALE, status: FiscalStatus.KUTILMOQDA }]);
      const service = new FiscalService(fakeOrdersRepo(order, saved), repo, configured(), fakeAuditLogs(), new NullFiscalAdapter());

      await expect(service.retry(order.id, ACTOR)).rejects.toThrow(ConflictException);
      expect(fetchSpy).not.toHaveBeenCalled();
    });

    it('a sale that already has a successful SALE receipt -> 409, not resent', async () => {
      const fetchSpy = vi.fn();
      vi.stubGlobal('fetch', fetchSpy);
      const order = fakeOrder({ fiscal_status: FiscalStatus.MUVAFFAQIYATLI });
      const { repo, saved } = fakeReceiptsRepo([{ id: 71, order_id: 1, receipt_type: FiscalReceiptType.SALE, status: FiscalStatus.MUVAFFAQIYATLI }]);
      const service = new FiscalService(fakeOrdersRepo(order, saved), repo, configured(), fakeAuditLogs(), new NullFiscalAdapter());

      await expect(service.retry(order.id, ACTOR)).rejects.toThrow('Sotuv allaqachon fiskallashtirilgan');
      expect(fetchSpy).not.toHaveBeenCalled();
    });

    it('a cancelled order whose refund already succeeded -> 409', async () => {
      const order = fakeOrder({ status: OrderStatus.BEKOR_QILINGAN });
      const { repo, saved } = fakeReceiptsRepo([
        { id: 72, order_id: 1, receipt_type: FiscalReceiptType.SALE, status: FiscalStatus.MUVAFFAQIYATLI, fiscal_sign: 'S' },
        { id: 73, order_id: 1, receipt_type: FiscalReceiptType.REFUND, status: FiscalStatus.MUVAFFAQIYATLI, refund_of_receipt_id: 72 },
      ]);
      const service = new FiscalService(fakeOrdersRepo(order, saved), repo, configured(), fakeAuditLogs(), new NullFiscalAdapter());

      await expect(service.retry(order.id, ACTOR)).rejects.toThrow('Qaytarish cheki allaqachon chiqarilgan');
    });
  });
});

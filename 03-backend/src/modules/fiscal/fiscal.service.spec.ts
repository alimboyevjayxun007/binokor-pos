/**
 * POS-05 (ACCEPTANCE.md, E-bo'lim) — `FiscalService` holat-mashinasi.
 *
 * BRIEF.md 6-qoida: hech qachon tashqi tarmoqqa haqiqiy so'rov yubormaydi.
 * "Haqiqiy operator" stsenariylari uchun global `fetch` STUB qilinadi
 * (`vi.stubGlobal`) — `RealFiscalAdapter` chaqirilganda ham real tarmoqqa
 * chiqmaydi, bu yerda nazorat qilingan javob qaytariladi.
 */
import { ServiceUnavailableException } from '@nestjs/common';
import { afterEach, describe, expect, it, vi } from 'vitest';
import type { Repository } from 'typeorm';
import { FiscalEnforcement, FiscalStatus, UserRole, type FiscalReceipt, type Order } from '../../database/entities/index.js';
import type { AuditLogsService } from '../audit-logs/audit-logs.service.js';
import { NullFiscalAdapter } from './null-fiscal.adapter.js';
import { FiscalService } from './fiscal.service.js';

const ACTOR = { id: 7, role: UserRole.SOTUVCHI, email: 'actor@binokor.uz', storeId: 1 };

function fakeOrder(overrides: Partial<Order> = {}): Order {
  return {
    id: 1,
    order_number: 'SOT-2026-000001',
    total_amount: 112_000,
    vat_total: 12_000,
    fiscal_status: FiscalStatus.SOZLANMAGAN,
    items: [
      { quantity: 1, unit_price: 112_000, vat_percent: 12, product: { name: 'Sement M400' } },
    ],
    ...overrides,
  } as unknown as Order;
}

function fakeOrdersRepo(order: Order): Repository<Order> {
  // `update()` haqiqiy DB yozuvini mutatsiya qiladi — shu yerda xuddi
  // shunday, keyingi `findOne`/`findOneOrFail` chaqiruvi YANGILANGAN
  // holatni ko'rishi uchun (`retry()` oqimi shunga tayanadi).
  return {
    findOne: vi.fn().mockImplementation(async () => order),
    findOneOrFail: vi.fn().mockImplementation(async () => order),
    update: vi.fn().mockImplementation(async (_id: number, patch: Partial<Order>) => {
      Object.assign(order, patch);
    }),
  } as unknown as Repository<Order>;
}

function fakeReceiptsRepo(): { repo: Repository<FiscalReceipt>; saved: Partial<FiscalReceipt>[] } {
  const saved: Partial<FiscalReceipt>[] = [];
  const repo = {
    create: vi.fn().mockImplementation((data: Partial<FiscalReceipt>) => data),
    save: vi.fn().mockImplementation(async (data: Partial<FiscalReceipt>) => {
      saved.push(data);
      return data;
    }),
    find: vi.fn().mockResolvedValue(saved),
  } as unknown as Repository<FiscalReceipt>;
  return { repo, saved };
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

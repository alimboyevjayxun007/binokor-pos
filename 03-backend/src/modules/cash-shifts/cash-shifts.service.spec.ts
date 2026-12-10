/**
 * POS-03 (ACCEPTANCE.md, E-bo'lim) — `CashShiftsService` birlik testlari.
 * Haqiqiy bazasiz — `fiscal.service.spec.ts` bilan BIR XIL "qo'lda fake
 * repozitoriy" uslubi.
 */
import { ConflictException, ForbiddenException, NotFoundException } from '@nestjs/common';
import { describe, expect, it, vi } from 'vitest';
import type { DataSource, Repository } from 'typeorm';
import { CashShift, Payment, PaymentType, UserRole } from '../../database/entities/index.js';
import { CashShiftsService } from './cash-shifts.service.js';

function fakeConfig(values: Record<string, unknown>) {
  return { get: vi.fn((key: string) => values[key]) } as unknown as import('@nestjs/config').ConfigService;
}

function fakeShiftRepo(initial: Partial<CashShift> | null): {
  repo: Repository<CashShift>;
  state: { shift: (Partial<CashShift> & { id: number }) | null };
} {
  const state: { shift: (Partial<CashShift> & { id: number }) | null } = {
    shift: initial ? ({ id: 1, ...initial } as Partial<CashShift> & { id: number }) : null,
  };
  const repo = {
    // Honors `where.opened_by` like the real repository, so scoping by opener is observable.
    findOne: vi.fn().mockImplementation(async (options?: { where?: { opened_by?: number } }) => {
      const openedBy = options?.where?.opened_by;
      if (openedBy !== undefined && state.shift?.opened_by !== openedBy) return null;
      return state.shift;
    }),
    create: vi.fn().mockImplementation((data: Partial<CashShift>) => data),
    save: vi.fn().mockImplementation(async (data: Partial<CashShift>) => {
      const saved = { id: state.shift?.id ?? 1, ...data } as Partial<CashShift> & { id: number };
      state.shift = saved;
      return saved;
    }),
    // `close()`/`forceClose()` endi `pessimistic_write` qulfi bilan BIR XIL
    // qatorni o'qiydi (nachalnik ko'rigi — poyga holati tuzatishi) —
    // `setLock`/`where` zanjiri `self`ga qaytadi, `getOne` joriy holatni beradi.
    createQueryBuilder: vi.fn(() => {
      const qb: Record<string, unknown> = {};
      const self = () => qb;
      qb.setLock = vi.fn(self);
      qb.where = vi.fn(self);
      qb.andWhere = vi.fn(self);
      qb.getOne = vi.fn(async () => state.shift);
      return qb;
    }),
  } as unknown as Repository<CashShift>;
  return { repo, state };
}

/**
 * `close()`/`forceClose()` endi `this.dataSource.transaction(...)` ichida
 * ishlaydi — fake `DataSource.transaction` berilgan callbackni soxta
 * `EntityManager` bilan chaqiradi, `manager.getRepository(...)` esa ENTITY
 * turiga qarab bir xil `shiftRepo`/`paymentsRepo` obyektlarini qaytaradi
 * (shuning uchun `state` BIR XIL — tranzaksiyadan tashqarida (`open`/
 * `current`) va ichida (`close`/`forceClose`) ko'rinadigan holat izchil).
 */
function fakeDataSource(shiftRepo: Repository<CashShift>, paymentsRepo: Repository<Payment>): DataSource {
  interface FakeManager {
    getRepository: (entity: unknown) => unknown;
    save: (data: unknown) => unknown;
  }
  const manager: FakeManager = {
    getRepository: vi.fn((entity: unknown) => (entity === CashShift ? shiftRepo : paymentsRepo)),
    save: vi.fn((data: unknown) => (shiftRepo as unknown as { save: (d: unknown) => unknown }).save(data)),
  };
  return {
    transaction: vi.fn(async (cb: (manager: FakeManager) => unknown) => cb(manager)),
  } as unknown as DataSource;
}

/** `computeExpectedCash` ichidagi query builder zanjirini soxtalashtiradi. */
function fakePaymentsRepo(rawRows: { type: PaymentType; total: string }[]): Repository<Payment> {
  const qb: Record<string, unknown> = {};
  const self = () => qb;
  qb.innerJoin = vi.fn(self);
  qb.select = vi.fn(self);
  qb.addSelect = vi.fn(self);
  qb.where = vi.fn(self);
  qb.andWhere = vi.fn(self);
  qb.groupBy = vi.fn(self);
  qb.getRawMany = vi.fn().mockResolvedValue(rawRows);
  return { createQueryBuilder: vi.fn(() => qb) } as unknown as Repository<Payment>;
}

const ADMIN = { id: 1, role: UserRole.ADMIN, email: 'admin@binokor.uz', storeId: 1 } as import('../../common/index.js').AuthUser;
const SOTUVCHI_A = { id: 2, role: UserRole.SOTUVCHI, email: 'a@binokor.uz', storeId: 1 } as import('../../common/index.js').AuthUser;
const SOTUVCHI_B = { id: 3, role: UserRole.SOTUVCHI, email: 'b@binokor.uz', storeId: 1 } as import('../../common/index.js').AuthUser;

describe('CashShiftsService — POS-03', () => {
  describe('assertCashSaleAllowed', () => {
    it("CASH_SHIFT_REQUIRED=false bo'lsa hech narsa tekshirmaydi (regress yo'q)", async () => {
      const { repo } = fakeShiftRepo(null);
      const payments = fakePaymentsRepo([]);
      const service = new CashShiftsService(repo, payments, fakeConfig({ cashShiftRequired: false }), fakeDataSource(repo, payments));
      await expect(service.assertCashSaleAllowed(1, 1)).resolves.toBeUndefined();
    });

    it("CASH_SHIFT_REQUIRED=true va ochiq smena yo'q bo'lsa 409 (Conflict)", async () => {
      const { repo } = fakeShiftRepo(null);
      const payments = fakePaymentsRepo([]);
      const service = new CashShiftsService(repo, payments, fakeConfig({ cashShiftRequired: true }), fakeDataSource(repo, payments));
      await expect(service.assertCashSaleAllowed(1, 1)).rejects.toBeInstanceOf(ConflictException);
    });

    it('CASH_SHIFT_REQUIRED=true va ochiq smena BOR bo\'lsa xatosiz davom etadi', async () => {
      const { repo } = fakeShiftRepo({ warehouse_id: 1, status: 'OCHIQ' });
      const payments = fakePaymentsRepo([]);
      const service = new CashShiftsService(repo, payments, fakeConfig({ cashShiftRequired: true }), fakeDataSource(repo, payments));
      await expect(service.assertCashSaleAllowed(1, 1)).resolves.toBeUndefined();
    });
  });

  describe('open', () => {
    it("bir ombor uchun allaqachon OCHIQ smena bo'lsa 409", async () => {
      const { repo } = fakeShiftRepo({ warehouse_id: 5, status: 'OCHIQ' });
      const payments = fakePaymentsRepo([]);
      const service = new CashShiftsService(repo, payments, fakeConfig({}), fakeDataSource(repo, payments));
      await expect(service.open({ warehouse_id: 5 }, ADMIN)).rejects.toBeInstanceOf(ConflictException);
    });
  });

  describe("current (X-hisobot) va close (Z-hisobot)", () => {
    it("expected_cash = starting_cash + Sigma(naqd TOLOV) - Sigma(naqd QAYTARISH), smena OCHIQ qoladi", async () => {
      const opened_at = new Date(Date.now() - 60_000);
      const { repo } = fakeShiftRepo({
        warehouse_id: 1, opened_by: SOTUVCHI_A.id, opened_at, starting_cash: 100_000, status: 'OCHIQ',
      });
      const payments = fakePaymentsRepo([
        { type: PaymentType.TOLOV, total: '50000' },
        { type: PaymentType.QAYTARISH, total: '10000' },
      ]);
      const service = new CashShiftsService(repo, payments, fakeConfig({}), fakeDataSource(repo, payments));

      const report = await service.current(1, ADMIN);
      expect(report.expected_cash).toBe(140_000); // 100000 + 50000 - 10000
      expect(report.status).toBe('OCHIQ');
    });

    it("SOTUVCHI faqat O'ZI ochgan smenani yopa oladi — boshqasiniki 403", async () => {
      const { repo } = fakeShiftRepo({
        warehouse_id: 1, opened_by: SOTUVCHI_A.id, opened_at: new Date(), starting_cash: 0, status: 'OCHIQ',
      });
      const payments = fakePaymentsRepo([]);
      const service = new CashShiftsService(repo, payments, fakeConfig({}), fakeDataSource(repo, payments));
      await expect(service.close(1, { actual_cash: 1000 }, SOTUVCHI_B)).rejects.toBeInstanceOf(ForbiddenException);
    });

    it("yopilgandan keyin difference hisoblanadi va qayta yopishga urinish 409 (natija o'zgarmas)", async () => {
      const { repo } = fakeShiftRepo({
        warehouse_id: 1, opened_by: SOTUVCHI_A.id, opened_at: new Date(), starting_cash: 20_000, status: 'OCHIQ',
      });
      const payments = fakePaymentsRepo([{ type: PaymentType.TOLOV, total: '30000' }]);
      const service = new CashShiftsService(repo, payments, fakeConfig({}), fakeDataSource(repo, payments));

      const closed = await service.close(1, { actual_cash: 48_000 }, SOTUVCHI_A);
      expect(closed.expected_cash).toBe(50_000); // 20000 + 30000
      expect(closed.difference).toBe(-2_000); // 48000 - 50000
      expect(closed.status).toBe('YOPIQ');

      await expect(service.close(1, { actual_cash: 999_999 }, ADMIN)).rejects.toBeInstanceOf(ConflictException);
    });
  });

  describe('current — a seller sees only the shift he opened', () => {
    function currentService(openedBy: number): CashShiftsService {
      const { repo } = fakeShiftRepo({
        warehouse_id: 1, opened_by: openedBy, opened_at: new Date(), starting_cash: 100_000, status: 'OCHIQ',
      });
      const payments = fakePaymentsRepo([]);
      return new CashShiftsService(repo, payments, fakeConfig({}), fakeDataSource(repo, payments));
    }
    const caller = (role: UserRole): import('../../common/index.js').AuthUser => ({ id: 7, email: 'x@binokor.uz', role, storeId: 1 });

    it.each([UserRole.SOTUVCHI, UserRole.OMBORCHI])("%s gets 404 for a colleague's open shift (no cash figures leak)", async (role) => {
      await expect(currentService(2).current(1, caller(role))).rejects.toBeInstanceOf(NotFoundException);
    });

    it.each([UserRole.SOTUVCHI, UserRole.OMBORCHI])('%s sees the shift he opened himself', async (role) => {
      await expect(currentService(7).current(1, caller(role))).resolves.toMatchObject({ status: 'OCHIQ' });
    });

    it.each([UserRole.ADMIN, UserRole.MENEJER])("%s sees any warehouse's open shift", async (role) => {
      await expect(currentService(2).current(1, caller(role))).resolves.toMatchObject({ status: 'OCHIQ' });
    });
  });

  describe('close — who may close a shift opened by somebody else', () => {
    function openShiftService(openedBy: number): CashShiftsService {
      const { repo } = fakeShiftRepo({
        warehouse_id: 1, opened_by: openedBy, opened_at: new Date(), starting_cash: 0, status: 'OCHIQ',
      });
      const payments = fakePaymentsRepo([]);
      return new CashShiftsService(repo, payments, fakeConfig({}), fakeDataSource(repo, payments));
    }

    function user(role: UserRole): import('../../common/index.js').AuthUser {
      return { id: 7, email: 'x@binokor.uz', role, storeId: 1 };
    }

    // `cash_shifts.close` can be granted to any role, so only ADMIN/MENEJER
    // may close a shift they did not open.
    it.each([UserRole.OMBORCHI, UserRole.SOTUVCHI, UserRole.SUPERADMIN])('%s gets 403', async (role) => {
      await expect(openShiftService(2).close(1, { actual_cash: 0 }, user(role))).rejects.toBeInstanceOf(ForbiddenException);
    });

    it.each([UserRole.OMBORCHI, UserRole.SOTUVCHI])('%s may close their own shift', async (role) => {
      await expect(openShiftService(7).close(1, { actual_cash: 0 }, user(role))).resolves.toMatchObject({ status: 'YOPIQ' });
    });

    it.each([UserRole.ADMIN, UserRole.MENEJER])('%s may close any shift', async (role) => {
      await expect(openShiftService(2).close(1, { actual_cash: 0 }, user(role))).resolves.toMatchObject({ status: 'YOPIQ' });
    });
  });

  describe('forceClose — ACCEPTANCE.md POS-03 chekka holat', () => {
    it("actual_cash/difference NULL qoladi, is_forced=true ('tasdiqlanmagan' belgisi)", async () => {
      const { repo } = fakeShiftRepo({
        warehouse_id: 1, opened_by: SOTUVCHI_A.id, opened_at: new Date(), starting_cash: 10_000, status: 'OCHIQ',
      });
      const payments = fakePaymentsRepo([]);
      const service = new CashShiftsService(repo, payments, fakeConfig({}), fakeDataSource(repo, payments));

      const result = await service.forceClose(1, ADMIN);
      expect(result.is_forced).toBe(true);
      expect(result.actual_cash).toBeNull();
      expect(result.difference).toBeNull();
      expect(result.status).toBe('YOPIQ');
    });
  });
});

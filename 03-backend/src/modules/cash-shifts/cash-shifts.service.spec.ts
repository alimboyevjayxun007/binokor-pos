/**
 * POS-03 (ACCEPTANCE.md, E-bo'lim) — `CashShiftsService` birlik testlari.
 * Haqiqiy bazasiz — `fiscal.service.spec.ts` bilan BIR XIL "qo'lda fake
 * repozitoriy" uslubi.
 */
import { BadRequestException, ConflictException, ForbiddenException, NotFoundException } from '@nestjs/common';
import { describe, expect, it, vi } from 'vitest';
import { FindOperator, type DataSource, type Repository } from 'typeorm';
import { CashRegister, CashShift, Payment, PaymentType, UserRole, Warehouse } from '../../database/entities/index.js';
import { CASH_SHIFT_MESSAGES, CashShiftsService } from './cash-shifts.service.js';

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
/** Every repository call made through the fakes, in order (ADR-13 lock ordering). */
type CallLog = { entity: string; method: string; options?: unknown }[];

/** Warehouses exist in store 1 unless listed in `missing`; lookups are logged. */
function fakeWarehouseRepo(log: CallLog = [], missing: number[] = []): Repository<Warehouse> {
  return {
    findOne: vi.fn(async (options?: { where?: { id?: number; store_id?: number } }) => {
      log.push({ entity: 'Warehouse', method: 'findOne', options });
      const id = options?.where?.id ?? 0;
      return missing.includes(id) || options?.where?.store_id !== 1 ? null : { id, store_id: 1 };
    }),
  } as unknown as Repository<Warehouse>;
}

function fakeDataSource(
  shiftRepo: Repository<CashShift>,
  paymentsRepo: Repository<Payment>,
  registerRepo: Repository<CashRegister> = fakeRegisterRepo([]),
  warehouseRepo: Repository<Warehouse> = fakeWarehouseRepo(),
): DataSource {
  interface FakeManager {
    getRepository: (entity: unknown) => unknown;
    save: (data: unknown) => unknown;
  }
  const byEntity = new Map<unknown, unknown>([
    [CashShift, shiftRepo], [CashRegister, registerRepo], [Warehouse, warehouseRepo], [Payment, paymentsRepo],
  ]);
  const manager: FakeManager = {
    getRepository: vi.fn((entity: unknown) => byEntity.get(entity) ?? paymentsRepo),
    save: vi.fn((data: unknown) => (shiftRepo as unknown as { save: (d: unknown) => unknown }).save(data)),
  };
  return {
    transaction: vi.fn(async (cb: (manager: FakeManager) => unknown) => cb(manager)),
  } as unknown as DataSource;
}

/**
 * In-memory `where` matcher for the ADR-13 fakes: plain values compare with
 * `===`, TypeORM's `IsNull()` matches `null`/`undefined`.
 */
function matches<T extends object>(row: T, where: Record<string, unknown> | undefined): boolean {
  if (!where) return true;
  return Object.entries(where).every(([key, expected]) => {
    const actual = (row as Record<string, unknown>)[key];
    if (expected instanceof FindOperator) return expected.type === 'isNull' ? actual === null || actual === undefined : false;
    return actual === expected;
  });
}

function fakeRegisterRepo(rows: Partial<CashRegister>[], log: CallLog = []): Repository<CashRegister> {
  return {
    findOne: vi.fn(async (options?: { where?: Record<string, unknown> }) => {
      log.push({ entity: 'CashRegister', method: 'findOne', options });
      return rows.find((r) => matches(r, options?.where)) ?? null;
    }),
    count: vi.fn(async (options?: { where?: Record<string, unknown> }) => {
      log.push({ entity: 'CashRegister', method: 'count', options });
      return rows.filter((r) => matches(r, options?.where)).length;
    }),
  } as unknown as Repository<CashRegister>;
}

/** Shift repository over an array — enough for `open()` and `loadDetail()`. */
function fakeShiftTable(rows: (Partial<CashShift> & { id: number })[]): Repository<CashShift> {
  return {
    findOne: vi.fn(async (options?: { where?: Record<string, unknown> }) => rows.find((r) => matches(r, options?.where)) ?? null),
    create: vi.fn((data: Partial<CashShift>) => data),
    save: vi.fn(async (data: Partial<CashShift>) => {
      const saved = { ...data, id: rows.length + 100 } as Partial<CashShift> & { id: number };
      rows.push(saved);
      return saved;
    }),
  } as unknown as Repository<CashShift>;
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
      const service = new CashShiftsService(repo, payments, fakeConfig({ cashShiftRequired: false }), fakeDataSource(repo, payments), fakeRegisterRepo([]));
      await expect(service.assertCashSaleAllowed(1, 1, 2)).resolves.toBeUndefined();
    });

    it("CASH_SHIFT_REQUIRED=true va ochiq smena yo'q bo'lsa 409 (Conflict)", async () => {
      const { repo } = fakeShiftRepo(null);
      const payments = fakePaymentsRepo([]);
      const service = new CashShiftsService(repo, payments, fakeConfig({ cashShiftRequired: true }), fakeDataSource(repo, payments), fakeRegisterRepo([]));
      await expect(service.assertCashSaleAllowed(1, 1, 2)).rejects.toBeInstanceOf(ConflictException);
    });

    it('CASH_SHIFT_REQUIRED=true va ochiq smena BOR bo\'lsa xatosiz davom etadi', async () => {
      const { repo } = fakeShiftRepo({ warehouse_id: 1, status: 'OCHIQ' });
      const payments = fakePaymentsRepo([]);
      const service = new CashShiftsService(repo, payments, fakeConfig({ cashShiftRequired: true }), fakeDataSource(repo, payments), fakeRegisterRepo([]));
      await expect(service.assertCashSaleAllowed(1, 1, 2)).resolves.toBeUndefined();
    });
  });

  describe('open', () => {
    it("bir ombor uchun allaqachon OCHIQ smena bo'lsa 409", async () => {
      const { repo } = fakeShiftRepo({ warehouse_id: 5, status: 'OCHIQ' });
      const payments = fakePaymentsRepo([]);
      const service = new CashShiftsService(repo, payments, fakeConfig({}), fakeDataSource(repo, payments), fakeRegisterRepo([]));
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
      const service = new CashShiftsService(repo, payments, fakeConfig({}), fakeDataSource(repo, payments), fakeRegisterRepo([]));

      const report = await service.current(1, ADMIN);
      expect(report.expected_cash).toBe(140_000); // 100000 + 50000 - 10000
      expect(report.status).toBe('OCHIQ');
    });

    it("SOTUVCHI faqat O'ZI ochgan smenani yopa oladi — boshqasiniki 403", async () => {
      const { repo } = fakeShiftRepo({
        warehouse_id: 1, opened_by: SOTUVCHI_A.id, opened_at: new Date(), starting_cash: 0, status: 'OCHIQ',
      });
      const payments = fakePaymentsRepo([]);
      const service = new CashShiftsService(repo, payments, fakeConfig({}), fakeDataSource(repo, payments), fakeRegisterRepo([]));
      await expect(service.close(1, { actual_cash: 1000 }, SOTUVCHI_B)).rejects.toBeInstanceOf(ForbiddenException);
    });

    it("yopilgandan keyin difference hisoblanadi va qayta yopishga urinish 409 (natija o'zgarmas)", async () => {
      const { repo } = fakeShiftRepo({
        warehouse_id: 1, opened_by: SOTUVCHI_A.id, opened_at: new Date(), starting_cash: 20_000, status: 'OCHIQ',
      });
      const payments = fakePaymentsRepo([{ type: PaymentType.TOLOV, total: '30000' }]);
      const service = new CashShiftsService(repo, payments, fakeConfig({}), fakeDataSource(repo, payments), fakeRegisterRepo([]));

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
      return new CashShiftsService(repo, payments, fakeConfig({}), fakeDataSource(repo, payments), fakeRegisterRepo([]));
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
      return new CashShiftsService(repo, payments, fakeConfig({}), fakeDataSource(repo, payments), fakeRegisterRepo([]));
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
      const service = new CashShiftsService(repo, payments, fakeConfig({}), fakeDataSource(repo, payments), fakeRegisterRepo([]));

      const result = await service.forceClose(1, ADMIN);
      expect(result.is_forced).toBe(true);
      expect(result.actual_cash).toBeNull();
      expect(result.difference).toBeNull();
      expect(result.status).toBe('YOPIQ');
    });
  });
  describe('open — ADR-13 registers', () => {
    const WAREHOUSE = 5;
    const OTHER_WAREHOUSE = 6;
    const registers: Partial<CashRegister>[] = [
      { id: 11, store_id: 1, warehouse_id: WAREHOUSE, name: 'Kassa 1', is_active: true },
      { id: 12, store_id: 1, warehouse_id: WAREHOUSE, name: 'Kassa 2', is_active: false },
      { id: 21, store_id: 1, warehouse_id: OTHER_WAREHOUSE, name: 'Kassa A', is_active: true },
      { id: 31, store_id: 2, warehouse_id: 9, name: 'Begona', is_active: true },
    ];

    function service(shifts: (Partial<CashShift> & { id: number })[], regs = registers, log: CallLog = []): CashShiftsService {
      const repo = fakeShiftTable(shifts);
      const payments = fakePaymentsRepo([]);
      const registerRepo = fakeRegisterRepo(regs, log);
      return new CashShiftsService(
        repo, payments, fakeConfig({}), fakeDataSource(repo, payments, registerRepo, fakeWarehouseRepo(log)), registerRepo,
      );
    }

    it('locks the register row FOR SHARE when a register is given', async () => {
      const log: CallLog = [];
      await service([], registers, log).open({ warehouse_id: WAREHOUSE, cash_register_id: 11 }, SOTUVCHI_A);
      expect(log[0]).toMatchObject({ entity: 'CashRegister', method: 'findOne', options: { lock: { mode: 'pessimistic_read' } } });
    });

    it('without a register locks the warehouse FOR SHARE before counting its registers', async () => {
      const log: CallLog = [];
      await service([], [], log).open({ warehouse_id: 7 }, SOTUVCHI_A);
      expect(log.map((c) => `${c.entity}.${c.method}`)).toEqual(['Warehouse.findOne', 'CashRegister.count']);
      expect(log[0]!.options).toMatchObject({ where: { id: 7, store_id: 1 }, lock: { mode: 'pessimistic_read' } });
    });

    it("answers 404 for a warehouse outside the caller's store", async () => {
      const repo = fakeShiftTable([]);
      const payments = fakePaymentsRepo([]);
      const regs = fakeRegisterRepo([]);
      const svc = new CashShiftsService(repo, payments, fakeConfig({}), fakeDataSource(repo, payments, regs, fakeWarehouseRepo([], [7])), regs);
      await expect(svc.open({ warehouse_id: 7 }, SOTUVCHI_A)).rejects.toThrow(new NotFoundException(CASH_SHIFT_MESSAGES.warehouseNotFound));
    });

    it('requires a register when the warehouse has an active one (400)', async () => {
      await expect(service([]).open({ warehouse_id: WAREHOUSE }, SOTUVCHI_A))
        .rejects.toThrow(new BadRequestException(CASH_SHIFT_MESSAGES.registerRequired));
    });

    it('rejects a register given for a warehouse without registers (400)', async () => {
      const regs = [{ id: 12, store_id: 1, warehouse_id: WAREHOUSE, name: 'Kassa 2', is_active: false }];
      await expect(service([], regs).open({ warehouse_id: WAREHOUSE, cash_register_id: 12 }, SOTUVCHI_A))
        .rejects.toThrow(new BadRequestException(CASH_SHIFT_MESSAGES.registerNotExpected));
    });

    it('rejects an inactive register while an active one exists (400)', async () => {
      await expect(service([]).open({ warehouse_id: WAREHOUSE, cash_register_id: 12 }, SOTUVCHI_A))
        .rejects.toThrow(new BadRequestException(CASH_SHIFT_MESSAGES.registerInactive));
    });

    it("rejects another warehouse's register (400)", async () => {
      await expect(service([]).open({ warehouse_id: WAREHOUSE, cash_register_id: 21 }, SOTUVCHI_A))
        .rejects.toThrow(new BadRequestException(CASH_SHIFT_MESSAGES.registerOtherWarehouse));
    });

    it("answers 404 for another store's or a missing register", async () => {
      await expect(service([]).open({ warehouse_id: WAREHOUSE, cash_register_id: 31 }, SOTUVCHI_A)).rejects.toBeInstanceOf(NotFoundException);
      await expect(service([]).open({ warehouse_id: WAREHOUSE, cash_register_id: 999 }, SOTUVCHI_A)).rejects.toBeInstanceOf(NotFoundException);
    });

    it('opens a shift bound to the register', async () => {
      const shifts: (Partial<CashShift> & { id: number })[] = [];
      const detail = await service(shifts).open({ warehouse_id: WAREHOUSE, cash_register_id: 11, starting_cash: 1000 }, SOTUVCHI_A);
      expect(detail.cash_register_id).toBe(11);
      expect(shifts[0]).toMatchObject({ cash_register_id: 11, opened_by: SOTUVCHI_A.id, status: 'OCHIQ' });
    });

    it('allows one open shift per register (409)', async () => {
      const shifts = [{ id: 1, store_id: 1, warehouse_id: WAREHOUSE, cash_register_id: 11, opened_by: SOTUVCHI_B.id, status: 'OCHIQ' as const }];
      await expect(service(shifts).open({ warehouse_id: WAREHOUSE, cash_register_id: 11 }, SOTUVCHI_A))
        .rejects.toThrow(new ConflictException(CASH_SHIFT_MESSAGES.registerHasOpenShift));
    });

    it('allows one open shift per user, in any warehouse (409)', async () => {
      const shifts = [{ id: 1, store_id: 1, warehouse_id: OTHER_WAREHOUSE, cash_register_id: 21, opened_by: SOTUVCHI_A.id, status: 'OCHIQ' as const }];
      await expect(service(shifts).open({ warehouse_id: WAREHOUSE, cash_register_id: 11 }, SOTUVCHI_A))
        .rejects.toThrow(new ConflictException(CASH_SHIFT_MESSAGES.userHasOpenShift));
    });

    it('keeps one open shift per warehouse for shifts without a register only', async () => {
      const shifts = [{ id: 1, store_id: 1, warehouse_id: 7, cash_register_id: null, opened_by: SOTUVCHI_B.id, status: 'OCHIQ' as const }];
      await expect(service(shifts).open({ warehouse_id: 7 }, SOTUVCHI_A))
        .rejects.toThrow(new ConflictException(CASH_SHIFT_MESSAGES.warehouseHasOpenShift));
      // A closed shift of the same user does not count.
      const closed = [{ id: 2, store_id: 1, warehouse_id: 7, cash_register_id: null, opened_by: SOTUVCHI_A.id, status: 'YOPIQ' as const }];
      await expect(service(closed).open({ warehouse_id: 7 }, SOTUVCHI_A)).resolves.toMatchObject({ status: 'OCHIQ', cash_register_id: null });
    });
  });

  describe('current — cashRegisterId filter', () => {
    it('narrows the lookup to the register', async () => {
      const { repo } = fakeShiftRepo({ warehouse_id: 1, opened_by: 2, opened_at: new Date(), starting_cash: 0, status: 'OCHIQ' });
      const payments = fakePaymentsRepo([]);
      const service = new CashShiftsService(repo, payments, fakeConfig({}), fakeDataSource(repo, payments), fakeRegisterRepo([]));
      const findOne = vi.spyOn(repo, 'findOne');
      await service.current(1, ADMIN, 11);
      expect(findOne).toHaveBeenCalledWith(expect.objectContaining({
        where: expect.objectContaining({ warehouse_id: 1, cash_register_id: 11 }),
      }));
    });
  });
  describe('ADR-13 — cash attribution and the cash-sale check', () => {
    function recordingPayments(): { repo: Repository<Payment>; andWhere: ReturnType<typeof vi.fn> } {
      const qb: Record<string, unknown> = {};
      const self = () => qb;
      const andWhere = vi.fn(self);
      qb.innerJoin = vi.fn(self);
      qb.select = vi.fn(self);
      qb.addSelect = vi.fn(self);
      qb.where = vi.fn(self);
      qb.andWhere = andWhere;
      qb.groupBy = vi.fn(self);
      qb.getRawMany = vi.fn().mockResolvedValue([]);
      return { repo: { createQueryBuilder: vi.fn(() => qb) } as unknown as Repository<Payment>, andWhere };
    }

    it.each([
      [11, true],
      [null, false],
    ])('register %s: expected cash filtered by the cashier = %s', async (registerId, filtered) => {
      const { repo } = fakeShiftRepo({
        warehouse_id: 1, opened_by: 2, opened_at: new Date(), starting_cash: 0, status: 'OCHIQ', cash_register_id: registerId,
      });
      const { repo: payments, andWhere } = recordingPayments();
      const svc = new CashShiftsService(repo, payments, fakeConfig({}), fakeDataSource(repo, payments), fakeRegisterRepo([]));
      await svc.current(1, ADMIN);
      const userFilter = andWhere.mock.calls.find(([sql]) => sql === 'p.user_id = :cashierId');
      if (filtered) expect(userFilter?.[1]).toEqual({ cashierId: 2 });
      else expect(userFilter).toBeUndefined();
    });

    function cashSaleService(shift: Partial<CashShift> | null, registers: Partial<CashRegister>[]): CashShiftsService {
      const { repo } = fakeShiftRepo(shift);
      const payments = fakePaymentsRepo([]);
      const regs = fakeRegisterRepo(registers);
      return new CashShiftsService(repo, payments, fakeConfig({ cashShiftRequired: true }), fakeDataSource(repo, payments, regs), regs);
    }
    const ACTIVE_REGISTER = [{ id: 11, store_id: 1, warehouse_id: 1, is_active: true }];

    it("in a register warehouse a colleague's open shift is not enough (409)", async () => {
      const svc = cashSaleService({ warehouse_id: 1, opened_by: SOTUVCHI_B.id, status: 'OCHIQ' }, ACTIVE_REGISTER);
      await expect(svc.assertCashSaleAllowed(1, 1, SOTUVCHI_A.id))
        .rejects.toThrow(new ConflictException(CASH_SHIFT_MESSAGES.ownRegisterShiftRequired));
    });

    it('in a register warehouse the seller with an own open shift may sell', async () => {
      const svc = cashSaleService({ warehouse_id: 1, opened_by: SOTUVCHI_A.id, status: 'OCHIQ' }, ACTIVE_REGISTER);
      await expect(svc.assertCashSaleAllowed(1, 1, SOTUVCHI_A.id)).resolves.toBeUndefined();
    });

    it("in a warehouse without registers any open shift is enough (colleague's included)", async () => {
      const svc = cashSaleService({ warehouse_id: 1, opened_by: SOTUVCHI_B.id, status: 'OCHIQ' }, []);
      await expect(svc.assertCashSaleAllowed(1, 1, SOTUVCHI_A.id)).resolves.toBeUndefined();
    });
  });

  describe('current — which open shift without cashRegisterId', () => {
    function svcWith(shifts: (Partial<CashShift> & { id: number })[]): { svc: CashShiftsService; repo: Repository<CashShift> } {
      const repo = fakeShiftTable(shifts);
      const payments = fakePaymentsRepo([]);
      return { svc: new CashShiftsService(repo, payments, fakeConfig({}), fakeDataSource(repo, payments), fakeRegisterRepo([])), repo };
    }
    const base = { store_id: 1, warehouse_id: 1, status: 'OCHIQ' as const, opened_at: new Date(), starting_cash: 0 };

    it("returns the caller's own open shift first", async () => {
      const { svc } = svcWith([{ id: 1, ...base, opened_by: 3 }, { id: 2, ...base, opened_by: ADMIN.id }]);
      await expect(svc.current(1, ADMIN)).resolves.toMatchObject({ id: 2 });
    });

    it('a manager without an own shift gets the most recently opened one (explicit order)', async () => {
      const { svc, repo } = svcWith([{ id: 1, ...base, opened_by: 3 }]);
      const findOne = vi.spyOn(repo, 'findOne');
      await expect(svc.current(1, ADMIN)).resolves.toMatchObject({ id: 1 });
      expect(findOne).toHaveBeenNthCalledWith(2, expect.objectContaining({ order: { opened_at: 'DESC', id: 'DESC' } }));
    });
  });
});

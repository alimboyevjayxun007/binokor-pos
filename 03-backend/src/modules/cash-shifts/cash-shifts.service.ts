import {
  BadRequestException, ConflictException, ForbiddenException, Injectable, NotFoundException,
} from '@nestjs/common';
import { InjectDataSource, InjectRepository } from '@nestjs/typeorm';
import { ConfigService } from '@nestjs/config';
import { DataSource, EntityManager, IsNull, Repository } from 'typeorm';
import {
  CashRegister, CashShift, Payment, PaymentMethod, PaymentType, User, UserRole, Warehouse,
} from '../../database/entities/index.js';
import { addStableOrder, paginated, type AuthUser, type ListMeta, type PaginationDto } from '../../common/index.js';
import type { CloseCashShiftDto, OpenCashShiftDto } from './dto/cash-shift.dto.js';

/* ===== Javobda ko'rsatiladigan qisqartirilgan bog'lanishlar ===== */

type UserBrief = Pick<User, 'id' | 'full_name'>;

/** ADR-13 — the register a shift runs on, as printed on receipts. */
export type CashRegisterBrief = Pick<CashRegister, 'id' | 'name' | 'paper_width' | 'printer_connection'>;

export const CASH_SHIFT_MESSAGES = {
  warehouseHasOpenShift: 'Bu ombor uchun allaqachon ochiq kassa smenasi mavjud',
  registerHasOpenShift: 'Bu kassada allaqachon ochiq smena mavjud',
  userHasOpenShift: 'Sizda allaqachon ochiq kassa smenasi bor — yangisini ochishdan oldin uni yoping',
  registerRequired: 'Bu omborda kassa apparatlari bor — smena ochish uchun kassani tanlang',
  registerNotExpected: "Bu omborda faol kassa apparati yo'q — smena kassasiz ochiladi",
  registerNotFound: 'Kassa topilmadi',
  registerOtherWarehouse: 'Tanlangan kassa bu omborga tegishli emas',
  registerInactive: 'Tanlangan kassa nofaol',
  warehouseNotFound: 'Ombor topilmadi',
  ownRegisterShiftRequired: "Naqd sotuv uchun avval o'z kassangizda smena oching",
} as const;

export interface CashShiftDetail {
  id: number;
  warehouse_id: number;
  cash_register_id: number | null;
  opened_by: number;
  opened_at: Date;
  starting_cash: number;
  closed_by: number | null;
  closed_at: Date | null;
  /** OCHIQ smenada bu maydon JONLI hisoblanadi (saqlanmaydi) — X-hisobot. */
  expected_cash: number | null;
  actual_cash: number | null;
  difference: number | null;
  status: 'OCHIQ' | 'YOPIQ';
  is_forced: boolean;
  warehouse?: { id: number; name: string };
  cash_register: CashRegisterBrief | null;
  opened_by_user?: UserBrief;
  closed_by_user?: UserBrief | null;
}

const round2 = (value: number): number => Math.round(value * 100) / 100;

/**
 * POS-03 (ACCEPTANCE.md, E-bo'lim) — kassa smenasi (X/Z hisobot).
 *
 * `@Global()` modul (`cash-shifts.module.ts`ga qarang) — `FiscalModule`
 * bilan BIR XIL sabab: `OrdersService` (D3/E2 ayni paytda kengaytirgan
 * `src/modules/orders/**`) bu servisni `orders.module.ts`ga tegmasdan
 * inject qila oladi (`assertCashSaleAllowed` — `CASH_SHIFT_REQUIRED=true`
 * bo'lsa naqd to'lovli yangi sotuv uchun ochiq smena majburiy).
 */
@Injectable()
export class CashShiftsService {
  constructor(
    @InjectRepository(CashShift) private readonly repo: Repository<CashShift>,
    @InjectRepository(Payment) private readonly payments: Repository<Payment>,
    private readonly config: ConfigService,
    @InjectDataSource() private readonly dataSource: DataSource,
    @InjectRepository(CashRegister) private readonly registers: Repository<CashRegister>,
  ) {}

  /**
   * `OrdersService.create()` dan chaqiriladi (naqd to'lovli YANGI sotuvdan
   * OLDIN). `CASH_SHIFT_REQUIRED` standart `false` — chaqirilsa ham hech
   * narsa qilmaydi (regress yo'q).
   *
   * ADR-13 — in a warehouse with an active register the seller needs an open
   * shift of their OWN there (register shifts count only their opener's cash,
   * see `computeExpectedCash`); a warehouse without registers keeps the old
   * rule: any open shift in the warehouse is enough.
   */
  async assertCashSaleAllowed(warehouseId: number, storeId: number | null, userId: number): Promise<void> {
    const required = this.config.get<boolean>('cashShiftRequired') ?? false;
    if (!required) return;

    const activeRegisters = await this.registers.count({
      where: { store_id: storeId ?? -1, warehouse_id: warehouseId, is_active: true },
    });
    if (activeRegisters > 0) {
      const own = await this.repo.findOne({
        where: { warehouse_id: warehouseId, store_id: storeId ?? -1, status: 'OCHIQ', opened_by: userId },
      });
      if (!own) throw new ConflictException(CASH_SHIFT_MESSAGES.ownRegisterShiftRequired);
      return;
    }

    const open = await this.repo.findOne({ where: { warehouse_id: warehouseId, store_id: storeId ?? -1, status: 'OCHIQ' } });
    if (!open) {
      throw new ConflictException(
        'Naqd sotuv uchun avval kassa smenasini oching — bu omborda ochiq smena topilmadi',
      );
    }
  }

  /**
   * `POST /cash-shifts` — open a shift (ADR-13).
   *
   * A warehouse with at least one active register requires `cash_register_id`
   * (active, same warehouse, current store); a warehouse without one must not
   * get it and keeps the old rule (one open shift per warehouse). In both cases
   * a register holds one open shift and a user holds one open shift.
   *
   * The checks below give the usual case a precise message; concurrent requests
   * are settled by the partial UNIQUE indexes `uq_cash_shifts_one_open_per_*`
   * (`31-cash-registers.sql`), whose 23505 becomes a 409 in `http-exception.filter.ts`.
   */
  async open(dto: OpenCashShiftDto, currentUser: AuthUser): Promise<CashShiftDetail> {
    const storeId = currentUser.storeId ?? -1;
    const shiftId = await this.dataSource.transaction(async (manager) => {
      const shifts = manager.getRepository(CashShift);
      const registerId = await this.resolveRegisterForOpen(dto, storeId, manager);

      if (registerId === null) {
        const existing = await shifts.findOne({
          where: { warehouse_id: dto.warehouse_id, store_id: storeId, status: 'OCHIQ', cash_register_id: IsNull() },
        });
        if (existing) throw new ConflictException(CASH_SHIFT_MESSAGES.warehouseHasOpenShift);
      } else {
        const existing = await shifts.findOne({ where: { cash_register_id: registerId, status: 'OCHIQ' } });
        if (existing) throw new ConflictException(CASH_SHIFT_MESSAGES.registerHasOpenShift);
      }
      const own = await shifts.findOne({ where: { opened_by: currentUser.id, status: 'OCHIQ' } });
      if (own) throw new ConflictException(CASH_SHIFT_MESSAGES.userHasOpenShift);

      const saved = await shifts.save(
        shifts.create({
          store_id: storeId,
          warehouse_id: dto.warehouse_id,
          cash_register_id: registerId,
          opened_by: currentUser.id,
          starting_cash: dto.starting_cash ?? 0,
          status: 'OCHIQ',
        }),
      );
      return saved.id;
    });
    return this.loadDetail(shiftId, storeId);
  }

  /**
   * The register the new shift is bound to, or `null` for a warehouse without
   * active registers. Runs inside the `open()` transaction and takes share
   * locks that serialise it with `CashRegistersService`:
   *   - with a register: the register row `FOR SHARE` (a concurrent
   *     deactivation holds `FOR UPDATE` and is seen before we decide);
   *   - without one: the warehouse row `FOR SHARE` (creating the first
   *     register holds it `FOR UPDATE`), then the active registers are counted.
   */
  private async resolveRegisterForOpen(dto: OpenCashShiftDto, storeId: number, manager: EntityManager): Promise<number | null> {
    const registers = manager.getRepository(CashRegister);
    const requested = dto.cash_register_id ?? null;
    if (requested === null) {
      const warehouse = await manager.getRepository(Warehouse).findOne({
        where: { id: dto.warehouse_id, store_id: storeId },
        lock: { mode: 'pessimistic_read' },
      });
      if (!warehouse) throw new NotFoundException(CASH_SHIFT_MESSAGES.warehouseNotFound);
      const active = await registers.count({
        where: { store_id: storeId, warehouse_id: dto.warehouse_id, is_active: true },
      });
      if (active > 0) throw new BadRequestException(CASH_SHIFT_MESSAGES.registerRequired);
      return null;
    }

    const register = await registers.findOne({
      where: { id: requested, store_id: storeId },
      lock: { mode: 'pessimistic_read' },
    });
    if (!register) throw new NotFoundException(CASH_SHIFT_MESSAGES.registerNotFound);
    if (register.warehouse_id !== dto.warehouse_id) throw new BadRequestException(CASH_SHIFT_MESSAGES.registerOtherWarehouse);
    if (!register.is_active) {
      const active = await registers.count({
        where: { store_id: storeId, warehouse_id: dto.warehouse_id, is_active: true },
      });
      throw new BadRequestException(active > 0 ? CASH_SHIFT_MESSAGES.registerInactive : CASH_SHIFT_MESSAGES.registerNotExpected);
    }
    return register.id;
  }

  /**
   * `GET /cash-shifts/current?warehouseId=` — X-hisobot: joriy OCHIQ
   * smenaning kutilgan naqd summasi JONLI hisoblanadi, smena YOPILMAYDI.
   * ADR-13 — `cashRegisterId` narrows it to the shift of one register.
   * Without it the caller's own open shift wins; ADMIN/MENEJER without one get
   * the most recently opened shift of the warehouse (deterministic order).
   */
  async current(warehouseId: number, currentUser: AuthUser, cashRegisterId?: number): Promise<CashShiftDetail> {
    const storeId = currentUser.storeId ?? -1;
    // Everyone except ADMIN/MENEJER sees only the shift they opened themselves: a colleague's
    // open shift (and its cash figures) is not theirs to read.
    const seesAny = currentUser.role === UserRole.ADMIN || currentUser.role === UserRole.MENEJER;
    const where = {
      warehouse_id: warehouseId, store_id: storeId, status: 'OCHIQ' as const,
      ...(cashRegisterId !== undefined ? { cash_register_id: cashRegisterId } : {}),
    };
    const order = { opened_at: 'DESC', id: 'DESC' } as const;
    let shift = await this.repo.findOne({ where: { ...where, opened_by: currentUser.id }, order });
    if (!shift && seesAny) shift = await this.repo.findOne({ where, order });
    if (!shift) throw new NotFoundException('Bu omborda sizning ochiq kassa smenangiz topilmadi');

    const expectedCash = await this.computeExpectedCash(shift, new Date());
    const detail = await this.loadDetail(shift.id, storeId);
    return { ...detail, expected_cash: expectedCash };
  }

  /**
   * `PATCH /cash-shifts/:id/close` — Z report. `ADMIN`/`MENEJER` may close any
   * shift, everyone else only the one they opened (with a real count,
   * `actual_cash` is required). The result of a closed shift is IMMUTABLE
   * (closing again is a 409).
   *
   * NACHALNIK TUZATISHI (ko'rik) — ILGARI `shift` oddiy `findOne` bilan
   * o'qilib, tekshiruvdan keyin qulfsiz saqlanardi: ikki parallel
   * `close()` so'rovi (masalan ADMIN va kassir bir vaqtda) ikkisi ham
   * `status === 'OCHIQ'`ni ko'rib, ikkisi ham 200 bilan yopib, ikkinchisi
   * BIRINCHINING `actual_cash`/`difference`ini O'CHIRIB yuborishi mumkin
   * edi ("lost update" — moliyaviy ma'lumot jim yo'qolardi, 409 chiqmay).
   * `orders.service.ts`dagi `assignDelivery`/`addPayment` BILAN BIR XIL
   * naqsh: butun amal BITTA tranzaksiyada, `cash_shifts` qatori
   * `pessimistic_write` bilan qulflanadi — ikkinchi parallel so'rov
   * birinchisi COMMIT bo'lgunicha kutadi, keyin `status`ni YOPIQ ko'rib
   * ANIQ 409 oladi (ma'lumot yo'qolmaydi).
   */
  async close(id: number, dto: CloseCashShiftDto, currentUser: AuthUser): Promise<CashShiftDetail> {
    return this.dataSource.transaction(async (manager) => {
      const shift = await manager
        .getRepository(CashShift)
        .createQueryBuilder('cs')
        .setLock('pessimistic_write')
        .where('cs.id = :id', { id })
        .andWhere('cs.store_id = :storeId', { storeId: currentUser.storeId ?? -1 })
        .getOne();
      if (!shift) throw new NotFoundException('Kassa smenasi topilmadi');
      if (shift.status === 'YOPIQ') {
        throw new ConflictException('Bu kassa smenasi allaqachon yopilgan — natija o\'zgartirilmaydi');
      }
      // Allow-list: `cash_shifts.close` can be granted to any role, so everyone
      // except ADMIN/MENEJER may close only the shift they opened.
      const mayCloseAny = currentUser.role === UserRole.ADMIN || currentUser.role === UserRole.MENEJER;
      if (!mayCloseAny && shift.opened_by !== currentUser.id) {
        throw new ForbiddenException("Faqat o'zingiz ochgan smenani yopa olasiz");
      }

      const closedAt = new Date();
      const expectedCash = await this.computeExpectedCash(shift, closedAt, manager);
      const actualCash = round2(dto.actual_cash);

      shift.status = 'YOPIQ';
      shift.closed_by = currentUser.id;
      shift.closed_at = closedAt;
      shift.expected_cash = expectedCash;
      shift.actual_cash = actualCash;
      shift.difference = round2(actualCash - expectedCash);
      await manager.save(shift);

      return this.loadDetail(shift.id, currentUser.storeId, manager);
    });
  }

  /**
   * `POST /cash-shifts/:id/force-close` — ACCEPTANCE.md POS-03 "chekka
   * holatlar": ADMIN ochiq qolgan (masalan kassir hisoblamasdan ketgan)
   * smenani majburan yopadi. `actual_cash`/`difference` `NULL` qoladi —
   * `is_forced=true` UI'da "tasdiqlanmagan" deb aniq belgilanadi.
   *
   * `close()` BILAN BIR XIL poyga-holati tuzatishi — `pessimistic_write`
   * qulfi bilan ikkinchi parallel (`close()` yoki `force-close`) so'rov
   * birinchisi tugagunicha kutib, keyin ANIQ 409 oladi.
   */
  async forceClose(id: number, currentUser: AuthUser): Promise<CashShiftDetail> {
    return this.dataSource.transaction(async (manager) => {
      const shift = await manager
        .getRepository(CashShift)
        .createQueryBuilder('cs')
        .setLock('pessimistic_write')
        .where('cs.id = :id', { id })
        .andWhere('cs.store_id = :storeId', { storeId: currentUser.storeId ?? -1 })
        .getOne();
      if (!shift) throw new NotFoundException('Kassa smenasi topilmadi');
      if (shift.status === 'YOPIQ') {
        throw new ConflictException('Bu kassa smenasi allaqachon yopilgan — natija o\'zgartirilmaydi');
      }

      const closedAt = new Date();
      shift.status = 'YOPIQ';
      shift.closed_by = currentUser.id;
      shift.closed_at = closedAt;
      shift.expected_cash = await this.computeExpectedCash(shift, closedAt, manager);
      shift.actual_cash = null;
      shift.difference = null;
      shift.is_forced = true;
      await manager.save(shift);

      return this.loadDetail(shift.id, currentUser.storeId, manager);
    });
  }

  /** `GET /cash-shifts` — tarix (ADMIN/MENEJER). */
  async findAll(
    dto: PaginationDto,
    currentUser: AuthUser,
    warehouseId?: number,
    status?: 'OCHIQ' | 'YOPIQ',
  ): Promise<{ data: CashShiftDetail[]; meta: ListMeta }> {
    const qb = this.repo
      .createQueryBuilder('cs')
      .leftJoinAndSelect('cs.warehouse', 'warehouse')
      .leftJoinAndSelect('cs.cash_register', 'cash_register')
      .leftJoinAndSelect('cs.opened_by_user', 'opened_by_user')
      .leftJoinAndSelect('cs.closed_by_user', 'closed_by_user')
      // MT-02/MT-03 — `storeId` FAQAT tokendan.
      .where('cs.store_id = :storeId', { storeId: currentUser.storeId });

    if (warehouseId !== undefined) qb.andWhere('cs.warehouse_id = :warehouseId', { warehouseId });
    if (status) qb.andWhere('cs.status = :status', { status });

    const total = await qb.getCount();
    qb.orderBy('cs.opened_at', 'DESC').offset(dto.skip).limit(dto.limit ?? 20);
    addStableOrder(qb, 'cs.id', 'DESC');
    const rows = await qb.getMany();

    return paginated(rows.map((row) => this.toDetail(row)), total, dto);
  }

  /** `manager` berilsa — `close()`/`forceClose()` ochgan tranzaksiya ICHIDA, BIR XIL qulflangan qatorni o'qiydi. */
  private async loadDetail(id: number, storeId: number | null, manager?: EntityManager): Promise<CashShiftDetail> {
    const shift = await (manager ? manager.getRepository(CashShift) : this.repo).findOne({
      where: { id, store_id: storeId ?? -1 },
      relations: { warehouse: true, cash_register: true, opened_by_user: true, closed_by_user: true },
    });
    if (!shift) throw new NotFoundException('Kassa smenasi topilmadi');
    return this.toDetail(shift);
  }

  private toDetail(shift: CashShift): CashShiftDetail {
    return {
      id: shift.id,
      warehouse_id: shift.warehouse_id,
      cash_register_id: shift.cash_register_id ?? null,
      opened_by: shift.opened_by,
      opened_at: shift.opened_at,
      starting_cash: shift.starting_cash,
      closed_by: shift.closed_by,
      closed_at: shift.closed_at,
      expected_cash: shift.expected_cash,
      actual_cash: shift.actual_cash,
      difference: shift.difference,
      status: shift.status,
      is_forced: shift.is_forced,
      warehouse: shift.warehouse ? { id: shift.warehouse.id, name: shift.warehouse.name } : undefined,
      cash_register: shift.cash_register
        ? {
          id: shift.cash_register.id,
          name: shift.cash_register.name,
          paper_width: shift.cash_register.paper_width,
          printer_connection: shift.cash_register.printer_connection,
        }
        : null,
      opened_by_user: shift.opened_by_user
        ? { id: shift.opened_by_user.id, full_name: shift.opened_by_user.full_name }
        : undefined,
      closed_by_user: shift.closed_by_user
        ? { id: shift.closed_by_user.id, full_name: shift.closed_by_user.full_name }
        : null,
    };
  }

  /**
   * ACCEPTANCE.md POS-03 — `expected_cash = starting_cash + Σnaqd to'lov −
   * Σnaqd qaytarish`. Smena OMBORI bo'yicha, `[opened_at, until]` oraliqdagi
   * `payments.method = NAQD` yozuvlari (`payments` -> `orders.warehouse_id`
   * orqali) yig'indisi — qo'shimcha `cash_shift_id` ustuni kerak emas
   * (sotuv/to'lov yozuvlari o'zgartirilmaydi, D3/E2 kesimiga tegilmaydi).
   */
  private async computeExpectedCash(shift: CashShift, until: Date, manager?: EntityManager): Promise<number> {
    const qb = (manager ? manager.getRepository(Payment) : this.payments)
      .createQueryBuilder('p')
      .innerJoin('p.order', 'o')
      .select('p.type', 'type')
      .addSelect('COALESCE(SUM(p.amount), 0)', 'total')
      .where('o.warehouse_id = :warehouseId', { warehouseId: shift.warehouse_id })
      .andWhere('p.method = :method', { method: PaymentMethod.NAQD })
      .andWhere('p.paid_at >= :from', { from: shift.opened_at })
      .andWhere('p.paid_at <= :to', { to: until });
    // ADR-13 — several register shifts can be open in one warehouse; each counts
    // only the cash its own cashier took (a user holds one open shift, so the
    // attribution is unambiguous). Shifts without a register keep the
    // warehouse-wide sum.
    if (shift.cash_register_id !== null && shift.cash_register_id !== undefined) {
      qb.andWhere('p.user_id = :cashierId', { cashierId: shift.opened_by });
    }
    const rows = await qb.groupBy('p.type').getRawMany<{ type: PaymentType; total: string }>();

    let tolov = 0;
    let qaytarish = 0;
    for (const row of rows) {
      if (row.type === PaymentType.QAYTARISH) qaytarish = Number(row.total);
      else tolov = Number(row.total);
    }
    return round2(Number(shift.starting_cash) + tolov - qaytarish);
  }
}

/** Faqat tip eksporti uchun — `orders.service.ts` ichki foydalanish uchun kerak bo'lsa. */
export type { EntityManager };

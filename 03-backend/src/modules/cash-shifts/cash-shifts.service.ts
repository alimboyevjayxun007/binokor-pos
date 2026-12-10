import {
  ConflictException, ForbiddenException, Injectable, NotFoundException,
} from '@nestjs/common';
import { InjectDataSource, InjectRepository } from '@nestjs/typeorm';
import { ConfigService } from '@nestjs/config';
import { DataSource, EntityManager, Repository } from 'typeorm';
import {
  CashShift, Payment, PaymentMethod, PaymentType, User, UserRole,
} from '../../database/entities/index.js';
import { addStableOrder, paginated, type AuthUser, type ListMeta, type PaginationDto } from '../../common/index.js';
import type { CloseCashShiftDto, OpenCashShiftDto } from './dto/cash-shift.dto.js';

/* ===== Javobda ko'rsatiladigan qisqartirilgan bog'lanishlar ===== */

type UserBrief = Pick<User, 'id' | 'full_name'>;

export interface CashShiftDetail {
  id: number;
  warehouse_id: number;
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
  ) {}

  /**
   * `OrdersService.create()` dan chaqiriladi (naqd to'lovli YANGI sotuvdan
   * OLDIN). `CASH_SHIFT_REQUIRED` standart `false` — chaqirilsa ham hech
   * narsa qilmaydi (regress yo'q).
   */
  async assertCashSaleAllowed(warehouseId: number, storeId: number | null): Promise<void> {
    const required = this.config.get<boolean>('cashShiftRequired') ?? false;
    if (!required) return;

    const open = await this.repo.findOne({ where: { warehouse_id: warehouseId, store_id: storeId ?? -1, status: 'OCHIQ' } });
    if (!open) {
      throw new ConflictException(
        'Naqd sotuv uchun avval kassa smenasini oching — bu omborda ochiq smena topilmadi',
      );
    }
  }

  /** `POST /cash-shifts` — smenani ochish. Bir ombor uchun faqat bitta OCHIQ smena. */
  async open(dto: OpenCashShiftDto, currentUser: AuthUser): Promise<CashShiftDetail> {
    const storeId = currentUser.storeId ?? -1;
    const existing = await this.repo.findOne({ where: { warehouse_id: dto.warehouse_id, store_id: storeId, status: 'OCHIQ' } });
    if (existing) {
      throw new ConflictException('Bu ombor uchun allaqachon ochiq kassa smenasi mavjud');
    }

    // DB qisman UNIQUE indeksi (`uq_cash_shifts_one_open_per_warehouse`,
    // `22-cash-shifts.sql`) parallel "ochish" so'rovlarini 23505/409 bilan
    // rad etadi (`http-exception.filter.ts`) — yuqoridagi tekshiruv faqat
    // oddiy holatda tezkor/aniq xabar beradi.
    const shift = await this.repo.save(
      this.repo.create({
        store_id: storeId,
        warehouse_id: dto.warehouse_id,
        opened_by: currentUser.id,
        starting_cash: dto.starting_cash ?? 0,
        status: 'OCHIQ',
      }),
    );
    return this.loadDetail(shift.id, storeId);
  }

  /**
   * `GET /cash-shifts/current?warehouseId=` — X-hisobot: joriy OCHIQ
   * smenaning kutilgan naqd summasi JONLI hisoblanadi, smena YOPILMAYDI.
   */
  async current(warehouseId: number, currentUser: AuthUser): Promise<CashShiftDetail> {
    const storeId = currentUser.storeId ?? -1;
    // Everyone except ADMIN/MENEJER sees only the shift they opened themselves: a colleague's
    // open shift (and its cash figures) is not theirs to read.
    const seesAny = currentUser.role === UserRole.ADMIN || currentUser.role === UserRole.MENEJER;
    const shift = await this.repo.findOne({
      where: {
        warehouse_id: warehouseId, store_id: storeId, status: 'OCHIQ',
        ...(seesAny ? {} : { opened_by: currentUser.id }),
      },
    });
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
      relations: { warehouse: true, opened_by_user: true, closed_by_user: true },
    });
    if (!shift) throw new NotFoundException('Kassa smenasi topilmadi');
    return this.toDetail(shift);
  }

  private toDetail(shift: CashShift): CashShiftDetail {
    return {
      id: shift.id,
      warehouse_id: shift.warehouse_id,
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
    const rows = await (manager ? manager.getRepository(Payment) : this.payments)
      .createQueryBuilder('p')
      .innerJoin('p.order', 'o')
      .select('p.type', 'type')
      .addSelect('COALESCE(SUM(p.amount), 0)', 'total')
      .where('o.warehouse_id = :warehouseId', { warehouseId: shift.warehouse_id })
      .andWhere('p.method = :method', { method: PaymentMethod.NAQD })
      .andWhere('p.paid_at >= :from', { from: shift.opened_at })
      .andWhere('p.paid_at <= :to', { to: until })
      .groupBy('p.type')
      .getRawMany<{ type: PaymentType; total: string }>();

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

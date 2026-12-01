import { ConflictException, Injectable, NotFoundException } from '@nestjs/common';
import { InjectDataSource, InjectRepository } from '@nestjs/typeorm';
import { DataSource, Repository } from 'typeorm';
import {
  Product, Supplier, SupplierPayment, Supply, SupplyStatus,
} from '../../database/entities/index.js';
import type { AuthUser } from '../../common/index.js';
import { addStableOrder, paginated } from '../../common/index.js';
import type { CreateSupplierDto } from './dto/create-supplier.dto.js';
import type { UpdateSupplierDto } from './dto/update-supplier.dto.js';
import type { QuerySupplierDto } from './dto/query-supplier.dto.js';
import type { CreateSupplierPaymentDto } from './dto/supplier-payment.dto.js';
import type { SupplierStatementQueryDto } from './dto/supplier-statement.dto.js';

/** `sortBy` orqali qabul qilinadigan ustunlar — ixtiyoriy SQL in'ektsiyasining oldini oladi. */
const SORTABLE_COLUMNS = new Set(['id', 'name', 'created_at']);

/**
 * Yetkazib beruvchi javobi — entity + hisoblangan mahsulotlar soni.
 *
 * `debt` — RET-05: `Σsupplies.total_amount − Σsupplier_payments.amount`,
 * SO'ROV VAQTIDA hisoblanadi (ustun emas). Faqat `findOne`/`findAll`da
 * to'ldiriladi — controller darajasida butun modul ADMIN/MENEJER ga
 * cheklangani uchun (SEC-03) qo'shimcha rolga qarab niqoblash shart emas.
 */
export interface SupplierResponse {
  id: number;
  name: string;
  contact_person: string | null;
  phone: string | null;
  email: string | null;
  address: string | null;
  inn: string | null;
  is_active: boolean;
  created_at: Date;
  product_count: number;
  debt: number;
}

interface SupplierStatementLine {
  date: Date;
  type: 'FAKTURA' | 'TOLOV';
  reference: string;
  amount: number;
  balance: number;
}

export interface SupplierStatement {
  supplier: Pick<Supplier, 'id' | 'name'>;
  from: string | null;
  to: string | null;
  opening_balance: number;
  lines: SupplierStatementLine[];
  closing_balance: number;
}

/**
 * Entity'ni javob obyektiga aylantiradi.
 *
 * `{ ...supplier }` ko'rinishida yozmaymiz: spread entity nusxasining
 * prototipini yo'qotadi va `class-transformer` dekoratorlari (`@Exclude()`
 * kabi) ishlamay qoladi. Maydonlarni aniq sanab chiqish — qaysi ma'lumot
 * tashqariga chiqayotgani kodda ko'rinib turadi.
 */
function toResponse(supplier: Supplier, productCount: number, debt: number): SupplierResponse {
  return {
    id: supplier.id,
    name: supplier.name,
    contact_person: supplier.contact_person,
    phone: supplier.phone,
    email: supplier.email,
    address: supplier.address,
    inn: supplier.inn,
    is_active: supplier.is_active,
    created_at: supplier.created_at,
    product_count: productCount,
    debt,
  };
}

function round2(value: number): number {
  return Math.round(value * 100) / 100;
}

/** Brief 4.4 / 6-bo'lim C — yetkazib beruvchilar CRUD. */
@Injectable()
export class SuppliersService {
  constructor(
    @InjectRepository(Supplier) private readonly supplierRepo: Repository<Supplier>,
    @InjectRepository(Product) private readonly productRepo: Repository<Product>,
    @InjectRepository(Supply) private readonly supplyRepo: Repository<Supply>,
    @InjectRepository(SupplierPayment) private readonly supplierPaymentRepo: Repository<SupplierPayment>,
    @InjectDataSource() private readonly dataSource: DataSource,
  ) {}

  async findAll(dto: QuerySupplierDto, currentUser: AuthUser) {
    const qb = this.supplierRepo
      .createQueryBuilder('s')
      .where('s.store_id = :storeId', { storeId: currentUser.storeId });

    if (dto.isActive !== undefined) qb.andWhere('s.is_active = :isActive', { isActive: dto.isActive });
    if (dto.search) {
      qb.andWhere(
        '(s.name ILIKE :search OR s.phone ILIKE :search OR s.inn ILIKE :search OR s.contact_person ILIKE :search)',
        { search: `%${dto.search}%` },
      );
    }

    const sortColumn = dto.sortBy && SORTABLE_COLUMNS.has(dto.sortBy) ? dto.sortBy : 'created_at';
    const sortOrder = dto.sortOrder ?? 'DESC';
    qb.orderBy(`s.${sortColumn}`, sortOrder)
      .skip(dto.skip)
      .take(dto.limit ?? 20);
    addStableOrder(qb, 's.id', sortOrder);

    const [rows, total] = await qb.getManyAndCount();
    const ids = rows.map((row) => row.id);
    const counts = await this.countProducts(ids);
    const debts = await this.computeDebts(ids);

    const items = rows.map((row) => toResponse(row, counts.get(row.id) ?? 0, debts.get(row.id) ?? 0));
    return paginated(items, total, dto);
  }

  async findOne(id: number, currentUser: AuthUser): Promise<SupplierResponse> {
    const supplier = await this.findOneOrFail(id, currentUser.storeId);
    const productCount = await this.productRepo.count({ where: { supplier_id: id } });
    const debts = await this.computeDebts([id]);
    return toResponse(supplier, productCount, debts.get(id) ?? 0);
  }

  async create(dto: CreateSupplierDto, currentUser: AuthUser): Promise<Supplier> {
    const supplier = this.supplierRepo.create({
      store_id: currentUser.storeId!,
      name: dto.name,
      contact_person: dto.contact_person ?? null,
      phone: dto.phone ?? null,
      email: dto.email ?? null,
      address: dto.address ?? null,
      inn: dto.inn ?? null,
      is_active: dto.is_active ?? true,
    });
    return this.supplierRepo.save(supplier);
  }

  async update(id: number, dto: UpdateSupplierDto, currentUser: AuthUser): Promise<Supplier> {
    const supplier = await this.findOneOrFail(id, currentUser.storeId);

    if (dto.name !== undefined) supplier.name = dto.name;
    if (dto.contact_person !== undefined) supplier.contact_person = dto.contact_person;
    if (dto.phone !== undefined) supplier.phone = dto.phone;
    if (dto.email !== undefined) supplier.email = dto.email;
    if (dto.address !== undefined) supplier.address = dto.address;
    if (dto.inn !== undefined) supplier.inn = dto.inn;
    if (dto.is_active !== undefined) supplier.is_active = dto.is_active;

    return this.supplierRepo.save(supplier);
  }

  async remove(id: number, currentUser: AuthUser): Promise<{ success: true; message: string }> {
    await this.findOneOrFail(id, currentUser.storeId);

    const productCount = await this.productRepo.count({ where: { supplier_id: id } });
    if (productCount > 0) {
      throw new ConflictException("Bu yetkazib beruvchining mahsulotlari bor — avval ularni o'zgartiring");
    }

    await this.supplierRepo.delete(id);
    return { success: true, message: "Yetkazib beruvchi o'chirildi" };
  }

  /**
   * `POST /suppliers/:id/payments` — RET-05: to'lovni yozib, eng eski OCHIQ
   * fakturalarni FIFO tartibida yopib boradi (`customers.payments` FIFO
   * naqshi bilan bir xil g'oya — `orders.service.ts`dagi qarz yopish
   * mantiqiga qarang). `supplier_payments` yozuvi ACCEPTANCE.md sxemasi
   * bo'yicha aniq fakturaga BOG'LANMAGAN — umumiy balansga qarshi; har bir
   * faktura o'z `paid_amount`ini FAQAT bookkeeping (akt sverka) uchun oladi.
   */
  async recordPayment(id: number, dto: CreateSupplierPaymentDto, actor: AuthUser): Promise<SupplierResponse> {
    await this.dataSource.transaction(async (manager) => {
      const supplier = await manager.findOne(Supplier, { where: { id, store_id: actor.storeId ?? -1 } });
      if (!supplier) throw new NotFoundException('Yetkazib beruvchi topilmadi');

      await manager.save(
        SupplierPayment,
        manager.create(SupplierPayment, {
          supplier_id: id,
          amount: dto.amount,
          user_id: actor.id,
          note: dto.note ?? null,
        }),
      );

      const openSupplies = await manager
        .getRepository(Supply)
        .createQueryBuilder('s')
        .setLock('pessimistic_write')
        .where('s.supplier_id = :id AND s.status = :status', { id, status: SupplyStatus.OCHIQ })
        .orderBy('s.created_at', 'ASC')
        .getMany();

      let remaining = round2(dto.amount);
      for (const supply of openSupplies) {
        if (remaining <= 0) break;
        const owed = round2(supply.total_amount - supply.paid_amount);
        if (owed <= 0) continue;
        const allocated = Math.min(owed, remaining);
        supply.paid_amount = round2(supply.paid_amount + allocated);
        if (supply.paid_amount >= supply.total_amount) supply.status = SupplyStatus.YOPILGAN;
        await manager.save(supply);
        remaining = round2(remaining - allocated);
      }
    });

    return this.findOne(id, actor);
  }

  /**
   * `GET /suppliers/:id/statement` — RET-05: akt sverka. Faktura (+) va
   * to'lovlar (−) davr bo'yicha xronologik tartibda, boshlang'ich/yakuniy
   * qoldiq bilan.
   */
  async statement(id: number, query: SupplierStatementQueryDto, currentUser: AuthUser): Promise<SupplierStatement> {
    const supplier = await this.findOneOrFail(id, currentUser.storeId);

    const from = query.from ? new Date(`${query.from}T00:00:00.000Z`) : null;
    const to = query.to ? new Date(`${query.to}T23:59:59.999Z`) : null;

    const allSupplies = await this.supplyRepo.find({ where: { supplier_id: id }, order: { created_at: 'ASC' } });
    const allPayments = await this.supplierPaymentRepo.find({ where: { supplier_id: id }, order: { paid_at: 'ASC' } });

    const openingSupplies = from ? allSupplies.filter((s) => s.created_at < from) : [];
    const openingPayments = from ? allPayments.filter((p) => p.paid_at < from) : [];
    const openingBalance = round2(
      openingSupplies.reduce((sum, s) => sum + s.total_amount, 0)
        - openingPayments.reduce((sum, p) => sum + p.amount, 0),
    );

    const inRange = (date: Date) => (!from || date >= from) && (!to || date <= to);

    type RawLine = { date: Date; type: 'FAKTURA' | 'TOLOV'; reference: string; amount: number };
    const rawLines: RawLine[] = [
      ...allSupplies.filter((s) => inRange(s.created_at)).map((s) => ({
        date: s.created_at, type: 'FAKTURA' as const, reference: s.invoice_number, amount: s.total_amount,
      })),
      ...allPayments.filter((p) => inRange(p.paid_at)).map((p) => ({
        date: p.paid_at, type: 'TOLOV' as const, reference: p.note ?? `To'lov #${p.id}`, amount: -p.amount,
      })),
    ].sort((a, b) => a.date.getTime() - b.date.getTime());

    let balance = openingBalance;
    const lines: SupplierStatementLine[] = rawLines.map((line) => {
      balance = round2(balance + line.amount);
      return { ...line, balance };
    });

    return {
      supplier: { id: supplier.id, name: supplier.name },
      from: query.from ?? null,
      to: query.to ?? null,
      opening_balance: openingBalance,
      lines,
      closing_balance: balance,
    };
  }

  /** `Σsupplies.total_amount − Σsupplier_payments.amount`, so'rov vaqtida hisoblanadi. */
  private async computeDebts(supplierIds: number[]): Promise<Map<number, number>> {
    const debts = new Map<number, number>();
    if (supplierIds.length === 0) return debts;

    const supplyTotals = await this.supplyRepo
      .createQueryBuilder('s')
      .select('s.supplier_id', 'supplierId')
      .addSelect('COALESCE(SUM(s.total_amount), 0)', 'total')
      .where('s.supplier_id IN (:...ids)', { ids: supplierIds })
      .groupBy('s.supplier_id')
      .getRawMany<{ supplierId: number; total: string }>();

    const paymentTotals = await this.supplierPaymentRepo
      .createQueryBuilder('p')
      .select('p.supplier_id', 'supplierId')
      .addSelect('COALESCE(SUM(p.amount), 0)', 'total')
      .where('p.supplier_id IN (:...ids)', { ids: supplierIds })
      .groupBy('p.supplier_id')
      .getRawMany<{ supplierId: number; total: string }>();

    for (const id of supplierIds) debts.set(id, 0);
    for (const row of supplyTotals) debts.set(Number(row.supplierId), round2(Number(row.total)));
    for (const row of paymentTotals) {
      const current = debts.get(Number(row.supplierId)) ?? 0;
      debts.set(Number(row.supplierId), round2(current - Number(row.total)));
    }
    return debts;
  }

  /** MT-03 — boshqa do'kon ta'minotchisini `id` orqali "taxmin qilib" so'rash → 404. */
  private async findOneOrFail(id: number, storeId: number | null): Promise<Supplier> {
    const supplier = await this.supplierRepo.findOne({ where: { id, store_id: storeId ?? -1 } });
    if (!supplier) throw new NotFoundException('Yetkazib beruvchi topilmadi');
    return supplier;
  }

  private async countProducts(supplierIds: number[]): Promise<Map<number, number>> {
    const counts = new Map<number, number>();
    if (supplierIds.length === 0) return counts;

    const rows = await this.productRepo
      .createQueryBuilder('p')
      .select('p.supplier_id', 'supplierId')
      .addSelect('COUNT(*)', 'count')
      .where('p.supplier_id IN (:...supplierIds)', { supplierIds })
      .groupBy('p.supplier_id')
      .getRawMany<{ supplierId: number; count: string }>();

    for (const row of rows) counts.set(Number(row.supplierId), Number(row.count));
    return counts;
  }
}

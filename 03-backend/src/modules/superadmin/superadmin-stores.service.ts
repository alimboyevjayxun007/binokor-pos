import { Injectable, NotFoundException } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository } from 'typeorm';
import {
  Order, Store, User, UserStore, Warehouse,
} from '../../database/entities/index.js';
import { addStableOrder, paginated, type ListMeta } from '../../common/index.js';
import { runWithTenantContext } from '../../common/tenancy/tenant-context.js';
import { ensureDefaultSubscription } from '../subscription/subscription-billing.util.js';
import type { CreateStoreDto } from './dto/create-store.dto.js';
import type { QueryStoreDto } from './dto/query-store.dto.js';

/** `sortBy` orqali qabul qilinadigan ustunlar — SQL in'eksiyadan himoya (`suppliers.service.ts` naqshi). */
const SORTABLE_COLUMNS = new Set(['id', 'name', 'is_active', 'created_at']);

export interface StoreListItem {
  id: number;
  name: string;
  legal_name: string | null;
  inn: string | null;
  address: string | null;
  phone: string | null;
  is_active: boolean;
  /** ADR-16 — manual/expiry access restriction. */
  access_restricted: boolean;
  restricted_reason: Store['restricted_reason'];
  created_at: Date;
  updated_at: Date;
  /** SA-02 — `user_stores` COUNT, N+1 YO'Q (batch). */
  employee_count: number;
  /** SA-02 — faol omborlar soni, N+1 YO'Q (batch). */
  active_warehouse_count: number;
  /** SA-02 — oxirgi sotuv sanasi (`orders.created_at` MAX), hali sotuv bo'lmasa `null`. */
  last_sale_at: Date | null;
}

export interface StoreStaffMember {
  id: number;
  full_name: string;
  email: string;
  role: string;
  is_active: boolean;
  assigned_at: Date;
}

export interface StoreDetail extends StoreListItem {
  staff: StoreStaffMember[];
}

/**
 * SA-01/SA-02 (ACCEPTANCE-2.md) — SUPERADMIN do'kon provisioning/ko'rish.
 *
 * `stores` jadvalining O'ZI RLS ostida EMAS (A.1/A.2 — tenant ILDIZI, har
 * bir qatorning o'zi BOSHQA-boshqa tenant, "qaysi do'konga tegishli"
 * tushunchasi shu jadvalga qo'llanmaydi), shuning uchun `stores` ustida
 * oddiy repozitoriy so'rovi bypasssiz xavfsiz. LEKIN har bir do'kon uchun
 * xodim/ombor/sotuv AGREGATLARI `user_stores`/`warehouses`/`orders`dan
 * keladi — bu UCHTASI HAM RLS ostida (`store_isolation`), shuning uchun
 * ANIQ, ko'rinadigan bypass (`withSuperadminContext()` bilan BIR XIL
 * mohiyat — A.3 invarianti) bilan o'qiladi: SUPERADMIN ATAYLAB BARCHA
 * do'konlar bo'yicha agregat ko'rishi kerak (A.4 — "nimani ko'radi: barcha
 * do'konlar ro'yxati va holati").
 */
@Injectable()
export class SuperadminStoresService {
  constructor(
    @InjectRepository(Store) private readonly stores: Repository<Store>,
    @InjectRepository(UserStore) private readonly userStores: Repository<UserStore>,
    @InjectRepository(Warehouse) private readonly warehouses: Repository<Warehouse>,
    @InjectRepository(Order) private readonly orders: Repository<Order>,
    @InjectRepository(User) private readonly users: Repository<User>,
  ) {}

  async create(dto: CreateStoreDto): Promise<Store> {
    // SA-01 — yangi do'kon BO'SH yaratiladi: `warehouses.service.ts`dagi
    // "barcha mavjud mahsulotga 0-qoldiq" naqshi BU YERDA ATAYLAB
    // QO'LLANMAYDI (bu DO'KON, FILIAL emas — mahsulot/mijoz/ta'minotchi
    // umuman yo'q, A.1/SA-01 qabul mezoni).
    const store = this.stores.create({
      name: dto.name,
      legal_name: dto.legal_name ?? null,
      inn: dto.inn ?? null,
      address: dto.address ?? null,
      phone: dto.phone ?? null,
    });
    // ADR-15 — a new store starts on the default `trial` tariff (TRIAL), in the same transaction.
    // The connection takes its RLS settings at checkout, so the bypass must wrap the whole
    // transaction (`store_subscriptions` is under RLS and the SUPERADMIN has no store context).
    return runWithTenantContext({ storeId: null, bypass: true }, () =>
      this.stores.manager.transaction(async (manager) => {
        const saved = await manager.getRepository(Store).save(store);
        await ensureDefaultSubscription(manager, saved.id);
        return saved;
      }),
    );
  }

  async findAll(dto: QueryStoreDto): Promise<{ data: StoreListItem[]; meta: ListMeta }> {
    const qb = this.stores.createQueryBuilder('s');

    if (dto.search) {
      qb.andWhere('s.name ILIKE :search', { search: `%${dto.search}%` });
    }
    if (dto.isActive !== undefined) qb.andWhere('s.is_active = :isActive', { isActive: dto.isActive });

    const sortColumn = dto.sortBy && SORTABLE_COLUMNS.has(dto.sortBy) ? dto.sortBy : 'created_at';
    const sortOrder = dto.sortOrder ?? 'DESC';
    addStableOrder(qb.orderBy(`s.${sortColumn}`, sortOrder), 's.id', sortOrder)
      .skip(dto.skip)
      .take(dto.limit ?? 20);

    const [rows, total] = await qb.getManyAndCount();
    const ids = rows.map((row) => row.id);
    const aggregates = await this.loadAggregates(ids);

    const items = rows.map((row) => this.toListItem(row, aggregates));
    return paginated(items, total, dto);
  }

  async findOne(id: number): Promise<StoreDetail> {
    const store = await this.stores.findOneBy({ id });
    if (!store) throw new NotFoundException("Do'kon topilmadi");

    const aggregates = await this.loadAggregates([id]);
    const staff = await this.loadStaff(id);

    return { ...this.toListItem(store, aggregates), staff };
  }

  /**
   * SA-08/AUD-03 (ACCEPTANCE-2.md, `SA-PANEL-SPEC.md` 186-204) — bloklash
   * (`is_active:false`)/faollashtirish (`is_active:true`). MT-07 bilan BIR
   * XIL ta'sir: do'kon bloklansa, uning BARCHA xodimlari KEYINGI login/
   * tokenni DB'dan qayta tekshirishda rad etiladi (`JwtStrategy.validate()`)
   * — bu yerda FAQAT `stores.is_active` o'zgaradi, boshqa hech narsaga
   * tegilmaydi (xodimlar/ma'lumot O'CHIRILMAYDI).
   */
  async updateStatus(id: number, isActive: boolean): Promise<Store> {
    const store = await this.stores.findOneBy({ id });
    if (!store) throw new NotFoundException("Do'kon topilmadi");
    store.is_active = isActive;
    return this.stores.save(store);
  }

  /**
   * SA-02 — BITTA batch (3 ta kichik, qatorlar SONIGA bog'liq bo'lmagan
   * guruhlash so'rovi) orqali barcha kerakli agregatlarni oladi — har bir
   * do'kon uchun ALOHIDA so'rov YO'Q (D2 ko'rigidagi "N+1 yo'q" standarti,
   * `suppliers.service.ts#computeDebts`/`countProducts` bilan BIR XIL
   * naqsh). RLS ostidagi jadvallar uchun ANIQ bypass (yuqoridagi sinf
   * izohi).
   */
  private async loadAggregates(storeIds: number[]): Promise<{
    employeeCounts: Map<number, number>;
    warehouseCounts: Map<number, number>;
    lastSales: Map<number, Date>;
  }> {
    const employeeCounts = new Map<number, number>();
    const warehouseCounts = new Map<number, number>();
    const lastSales = new Map<number, Date>();
    if (storeIds.length === 0) return { employeeCounts, warehouseCounts, lastSales };

    await runWithTenantContext({ storeId: null, bypass: true }, async () => {
      const employeeRows = await this.userStores
        .createQueryBuilder('us')
        .select('us.store_id', 'storeId')
        .addSelect('COUNT(*)', 'count')
        .where('us.store_id IN (:...ids)', { ids: storeIds })
        .groupBy('us.store_id')
        .getRawMany<{ storeId: number; count: string }>();
      for (const row of employeeRows) employeeCounts.set(Number(row.storeId), Number(row.count));

      const warehouseRows = await this.warehouses
        .createQueryBuilder('w')
        .select('w.store_id', 'storeId')
        .addSelect('COUNT(*)', 'count')
        .where('w.store_id IN (:...ids) AND w.is_active = true', { ids: storeIds })
        .groupBy('w.store_id')
        .getRawMany<{ storeId: number; count: string }>();
      for (const row of warehouseRows) warehouseCounts.set(Number(row.storeId), Number(row.count));

      const saleRows = await this.orders
        .createQueryBuilder('o')
        .select('o.store_id', 'storeId')
        .addSelect('MAX(o.created_at)', 'lastSale')
        .where('o.store_id IN (:...ids)', { ids: storeIds })
        .groupBy('o.store_id')
        .getRawMany<{ storeId: number; lastSale: Date | string }>();
      for (const row of saleRows) {
        if (row.lastSale) lastSales.set(Number(row.storeId), new Date(row.lastSale));
      }
    });

    return { employeeCounts, warehouseCounts, lastSales };
  }

  private async loadStaff(storeId: number): Promise<StoreStaffMember[]> {
    return runWithTenantContext({ storeId: null, bypass: true }, async () => {
      const rows = await this.userStores
        .createQueryBuilder('us')
        .innerJoin(User, 'u', 'u.id = us.user_id')
        .select(['u.id AS id', 'u.full_name AS full_name', 'u.email AS email', 'u.role AS role', 'u.is_active AS is_active', 'us.assigned_at AS assigned_at'])
        .where('us.store_id = :storeId', { storeId })
        .orderBy('us.assigned_at', 'ASC')
        .getRawMany<{ id: number; full_name: string; email: string; role: string; is_active: boolean; assigned_at: Date }>();
      return rows.map((r) => ({
        id: Number(r.id), full_name: r.full_name, email: r.email, role: r.role, is_active: r.is_active, assigned_at: r.assigned_at,
      }));
    });
  }

  private toListItem(
    store: Store,
    aggregates: { employeeCounts: Map<number, number>; warehouseCounts: Map<number, number>; lastSales: Map<number, Date> },
  ): StoreListItem {
    return {
      id: store.id,
      name: store.name,
      legal_name: store.legal_name,
      inn: store.inn,
      address: store.address,
      phone: store.phone,
      is_active: store.is_active,
      access_restricted: store.access_restricted,
      restricted_reason: store.restricted_reason,
      created_at: store.created_at,
      updated_at: store.updated_at,
      // SA-02 chekka holati — 0 xodimli yangi do'kon `0` ko'rsatadi, xato bermaydi.
      employee_count: aggregates.employeeCounts.get(store.id) ?? 0,
      active_warehouse_count: aggregates.warehouseCounts.get(store.id) ?? 0,
      last_sale_at: aggregates.lastSales.get(store.id) ?? null,
    };
  }
}

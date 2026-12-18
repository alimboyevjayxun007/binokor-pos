import {
  BadRequestException, ConflictException, Injectable, NotFoundException, Optional,
} from '@nestjs/common';
import { InjectDataSource, InjectRepository } from '@nestjs/typeorm';
import { DataSource, Repository } from 'typeorm';
import bcrypt from 'bcrypt';
import {
  CashShift, Order, Payment, StockMovement, Store, Supply, SupplierPayment, User, UserPermission,
  UserRole, UserStore, WarehouseTransfer,
} from '../../database/entities/index.js';
import type { AuthUser } from '../../common/index.js';
import { addStableOrder, paginated, type ListMeta } from '../../common/index.js';
import { runWithTenantContext } from '../../common/tenancy/tenant-context.js';
import { SubscriptionLimitsService } from '../subscription/subscription-limits.service.js';
import type { CreateSuperadminUserDto } from './dto/create-superadmin-user.dto.js';
import type { UpdateSuperadminUserDto } from './dto/update-superadmin-user.dto.js';
import type { QueryPlatformUserDto } from './dto/query-platform-user.dto.js';

/** bcrypt murakkablik darajasi — `auth.service.ts`/`users.service.ts` dagi kabi 10 round (brief 4.1). */
const BCRYPT_ROUNDS = 10;

/** `sortBy` orqali qabul qilinadigan ustunlar — SQL in'eksiyadan himoya (`users.service.ts` naqshi). */
const SORTABLE_COLUMNS = new Set(['id', 'full_name', 'email', 'role', 'is_active', 'created_at', 'updated_at']);

export interface StoreAssignment {
  id: number;
  name: string;
  is_active: boolean;
  assigned_at: Date;
}

/**
 * B.3/B.4 (SA-PANEL-SPEC.md) — `GET /superadmin/users` va `GET
 * /superadmin/users/:id` javobi, `02-frontend/src/shared/types/domain.ts`
 * dagi `PlatformUser` BILAN AYNAN moslashtirilgan shakl (frontend
 * ALLAQACHON yozilgan, backend UNGA moslashadi).
 */
export interface PlatformUserListItem {
  id: number;
  full_name: string;
  email: string;
  role: UserRole;
  phone: string | null;
  is_active: boolean;
  created_at: Date;
  updated_at: Date;
  /** `stores?: SuperadminStoreAssignment[]` (`domain.ts`) — ro'yxatda chip, 0 ta bo'lsa "Biriktirilmagan". */
  stores: StoreAssignment[];
}

/**
 * SA-03/SA-04/SA-07 (ACCEPTANCE-2.md) — platforma darajasida xodim
 * yaratish va do'konga biriktirish, FAQAT SUPERADMIN.
 *
 * `UsersService.create()` (`users.service.ts:72-100`) BU YERDA to'g'ridan-
 * to'g'ri CHAQIRILMAYDI: u `currentUser.storeId!` bilan YANGI xodimni
 * DOIM chaqiruvchining do'koniga biriktiradi (do'kon ADMINi uchun to'g'ri
 * taxmin) — SUPERADMIN uchun bu taxmin NOTO'G'RI (`currentUser.storeId`
 * HAR DOIM `null`, SA-03: do'kon biriktirish MAJBURIY emas). `users.
 * service.ts`ning O'ZI ATAYLAB TEGILMAYDI (PRM-03 — 17 controllerning
 * REGRESSIYA xavfini oshirmaslik uchun qo'shilgan amaliy chegara, bu
 * servisga ham qo'llanadi: mavjud testlar aynan shu metodning joriy
 * xulq-atvoriga tayanadi). Shuning uchun bcrypt/uniqueness mantig'i —
 * BIR XIL qoida (10 round, "Bu email allaqachon band" xabari) — shu
 * yerda ALOHIDA, lekin DUPLIKATSIYA emas: bir xil KICHIK, barqaror
 * naqsh (parol hash qilish) ikki joyda yozilgan, bu "DRY buzilishi"
 * darajasiga YETMAYDI (loyihada `auth.service.ts`/`users.service.ts`
 * ALLAQACHON xuddi shu ikki qatorni ikki marta yozadi).
 */
@Injectable()
export class SuperadminUsersService {
  constructor(
    @InjectRepository(User) private readonly users: Repository<User>,
    @InjectRepository(Store) private readonly stores: Repository<Store>,
    @InjectRepository(UserStore) private readonly userStores: Repository<UserStore>,
    @InjectRepository(UserPermission) private readonly userPermissions: Repository<UserPermission>,
    @InjectRepository(Order) private readonly orders: Repository<Order>,
    @InjectRepository(StockMovement) private readonly movements: Repository<StockMovement>,
    @InjectRepository(Payment) private readonly payments: Repository<Payment>,
    @InjectRepository(CashShift) private readonly cashShifts: Repository<CashShift>,
    @InjectRepository(Supply) private readonly supplies: Repository<Supply>,
    @InjectRepository(SupplierPayment) private readonly supplierPayments: Repository<SupplierPayment>,
    @InjectRepository(WarehouseTransfer) private readonly warehouseTransfers: Repository<WarehouseTransfer>,
    @InjectDataSource() private readonly dataSource: DataSource,
    // ADR-15 — optional so that direct construction in unit tests keeps working.
    @Optional() private readonly limits?: SubscriptionLimitsService,
  ) {}

  /**
   * B.3 — `GET /superadmin/users`: platforma bo'yicha BARCHA foydalanuvchilar
   * ro'yxati (sahifalash/qidiruv/`role`/`isActive`/`unassigned` filtrlari,
   * `superadmin-stores.service.ts#findAll` BILAN BIR XIL naqsh).
   *
   * `unassigned` filtri `user_stores`ga (RLS ostida) `NOT EXISTS` orqali
   * murojaat qiladi — shuning uchun asosiy SELECTning O'ZI ham ANIQ
   * bypass konteksti ICHIDA bajariladi (A.3). `users` jadvalining o'zi
   * RLS ostida EMAS (sinf izohiga qarang), lekin BITTA so'rovda ikkisi
   * QO'SHILGANI uchun ikkisi ham BIR XIL kontekstda ishlaydi.
   */
  async findAll(dto: QueryPlatformUserDto): Promise<{ data: PlatformUserListItem[]; meta: ListMeta }> {
    const qb = this.users.createQueryBuilder('u');

    if (dto.search) {
      qb.andWhere('(u.full_name ILIKE :search OR u.email ILIKE :search)', { search: `%${dto.search}%` });
    }
    if (dto.role) qb.andWhere('u.role = :role', { role: dto.role });
    if (dto.isActive !== undefined) qb.andWhere('u.is_active = :isActive', { isActive: dto.isActive });
    if (dto.unassigned) {
      qb.andWhere('NOT EXISTS (SELECT 1 FROM user_stores us WHERE us.user_id = u.id)');
    }

    const sortColumn = dto.sortBy && SORTABLE_COLUMNS.has(dto.sortBy) ? dto.sortBy : 'created_at';
    const sortOrder = dto.sortOrder ?? 'DESC';
    addStableOrder(qb.orderBy(`u.${sortColumn}`, sortOrder), 'u.id', sortOrder)
      .skip(dto.skip)
      .take(dto.limit ?? 20);

    const [rows, total] = await runWithTenantContext({ storeId: null, bypass: true }, () => qb.getManyAndCount());

    // SA-02 nachalnik ko'rigidagi "N+1 yo'q" standarti — har bir foydalanuvchi
    // uchun ALOHIDA so'rov EMAS, BITTA batch (`loadUserStores`).
    const storesByUser = await this.loadUserStores(rows.map((row) => row.id));
    const items = rows.map((row) => this.toListItem(row, storesByUser.get(row.id) ?? []));
    return paginated(items, total, dto);
  }

  /** B.4 — `GET /superadmin/users/:id`: bitta foydalanuvchi + uning do'konlari. */
  async findOne(id: number): Promise<PlatformUserListItem> {
    const user = await this.users.findOneBy({ id });
    if (!user) throw new NotFoundException('Foydalanuvchi topilmadi');

    const storesByUser = await this.loadUserStores([id]);
    return this.toListItem(user, storesByUser.get(id) ?? []);
  }

  /**
   * B.3/B.4 — BITTA batch so'rov (qatorlar SONIGA bog'liq bo'lmagan) orqali
   * berilgan foydalanuvchilarning BARCHA do'konlarini oladi (`superadmin-
   * stores.service.ts#loadAggregates`/`#loadStaff` BILAN BIR XIL naqsh).
   * RLS ostidagi `user_stores` uchun ANIQ bypass (sinf izohiga qarang).
   */
  private async loadUserStores(userIds: number[]): Promise<Map<number, StoreAssignment[]>> {
    const map = new Map<number, StoreAssignment[]>();
    if (userIds.length === 0) return map;

    await runWithTenantContext({ storeId: null, bypass: true }, async () => {
      const rows = await this.userStores
        .createQueryBuilder('us')
        .innerJoin(Store, 's', 's.id = us.store_id')
        .select(['us.user_id AS user_id', 's.id AS id', 's.name AS name', 's.is_active AS is_active', 'us.assigned_at AS assigned_at'])
        .where('us.user_id IN (:...ids)', { ids: userIds })
        .orderBy('us.assigned_at', 'ASC')
        .getRawMany<{ user_id: number; id: number; name: string; is_active: boolean; assigned_at: Date }>();

      for (const row of rows) {
        const list = map.get(row.user_id) ?? [];
        list.push({ id: row.id, name: row.name, is_active: row.is_active, assigned_at: row.assigned_at });
        map.set(row.user_id, list);
      }
    });

    return map;
  }

  private toListItem(user: User, stores: StoreAssignment[]): PlatformUserListItem {
    return {
      id: user.id,
      full_name: user.full_name,
      email: user.email,
      role: user.role,
      phone: user.phone,
      is_active: user.is_active,
      created_at: user.created_at,
      updated_at: user.updated_at,
      stores,
    };
  }

  /** SA-03 — platforma darajasida xodim (yoki yangi SUPERADMIN, SA-07) yaratish. */
  async create(dto: CreateSuperadminUserDto, actor: AuthUser): Promise<User> {
    const exists = await this.users.findOne({ where: { email: dto.email } });
    if (exists) throw new ConflictException('Bu email allaqachon band');

    const user = this.users.create({
      full_name: dto.full_name,
      email: dto.email,
      password_hash: await bcrypt.hash(dto.password, BCRYPT_ROUNDS),
      phone: dto.phone ?? null,
      role: dto.role,
      is_active: dto.is_active ?? true,
    });
    const saved = await this.users.save(user);

    // SA-03 — `store_id` IXTIYORIY. Berilgan bo'lsa, SA-04 bilan BIR XIL
    // tekshiruv zanjiri (role===SUPERADMIN → 400, do'kon topilmadi → 404,
    // takror → 409) — kodni ikki marta yozmaslik uchun `assignStore()`ga
    // uzatiladi.
    if (dto.store_id !== undefined) {
      try {
        await this.assignStore(saved.id, dto.store_id, actor);
      } catch (error) {
        // M3 — a refused assignment (unknown store, tariff limit, ...) must not leave an orphan user behind.
        await this.users.delete(saved.id);
        throw error;
      }
    }

    return saved;
  }

  /**
   * SA-04 — `POST /superadmin/users/:id/stores`.
   *
   * Tekshiruv tartibi (ANIQ, qabul mezonidagi ketma-ketlik): foydalanuvchi
   * mavjud → SUPERADMIN emasligi (A.4 — "do'konlardan tashqarida",
   * o'z-o'zini/boshqa SUPERADMINni biriktirish RUXSAT ETILMAYDI) → do'kon
   * mavjud → hali biriktirilmagan.
   */
  async assignStore(userId: number, storeId: number, actor: AuthUser): Promise<StoreAssignment> {
    const user = await this.users.findOne({ where: { id: userId } });
    if (!user) throw new NotFoundException('Foydalanuvchi topilmadi');

    if (user.role === UserRole.SUPERADMIN) {
      throw new BadRequestException("SUPERADMIN roli do'konga biriktirilmaydi");
    }

    const store = await this.stores.findOneBy({ id: storeId });
    if (!store) throw new NotFoundException("Do'kon topilmadi");

    return runWithTenantContext({ storeId: null, bypass: true }, async () => {
      const already = await this.userStores.existsBy({ user_id: userId, store_id: storeId });
      if (already) {
        throw new ConflictException('Foydalanuvchi allaqachon shu do\'konga biriktirilgan');
      }

      // M3 — an ACTIVE user takes a tariff seat: checked under the subscription row lock in one transaction.
      const assignment = await this.dataSource.transaction(async (manager) => {
        if (user.is_active) await this.limits?.assertCanAdd(storeId, 'users', manager);
        const repo = manager.getRepository(UserStore);
        return repo.save(repo.create({ user_id: userId, store_id: storeId, assigned_by: actor.id }));
      });
      return { id: store.id, name: store.name, is_active: store.is_active, assigned_at: assignment.assigned_at };
    });
  }

  /** SA-04 — `GET /superadmin/users/:id/stores`: foydalanuvchining barcha do'konlari. */
  async listStores(userId: number): Promise<StoreAssignment[]> {
    const user = await this.users.findOne({ where: { id: userId } });
    if (!user) throw new NotFoundException('Foydalanuvchi topilmadi');

    return runWithTenantContext({ storeId: null, bypass: true }, async () => {
      const rows = await this.userStores.find({
        where: { user_id: userId },
        relations: { store: true },
        order: { assigned_at: 'ASC' },
      });
      return rows.map((r) => ({
        id: r.store_id, name: r.store!.name, is_active: r.store!.is_active, assigned_at: r.assigned_at,
      }));
    });
  }

  /**
   * SA-04 — `DELETE /superadmin/users/:id/stores/:storeId`: biriktirishni
   * olib tashlaydi. Shu (user,store) doirasidagi `user_permissions`
   * override'lari HAM o'chadi (qabul mezoni — "store-kontekstsiz override
   * MA'NOSIZ"). `user_stores`dan `user_permissions`ga HAQIQIY DB FK yo'q
   * (ular FAQAT (user_id,store_id) jufti orqali bog'liq, `Store`ga
   * `ON DELETE CASCADE` FAQAT `stores` qatori o'chganda ishlaydi, bu yerda
   * EMAS) — shuning uchun bu "kaskad" ILOVA DARAJASIDA, BITTA tranzaksiyada
   * QO'LDA bajariladi.
   */
  async removeStoreAssignment(userId: number, storeId: number): Promise<{ success: true; message: string }> {
    const user = await this.users.findOne({ where: { id: userId } });
    if (!user) throw new NotFoundException('Foydalanuvchi topilmadi');

    await runWithTenantContext({ storeId: null, bypass: true }, () =>
      this.dataSource.transaction(async (manager) => {
        const assignment = await manager.findOne(UserStore, { where: { user_id: userId, store_id: storeId } });
        if (!assignment) throw new NotFoundException("Bu foydalanuvchi shu do'konga biriktirilmagan");

        await manager.delete(UserPermission, { user_id: userId, store_id: storeId });
        await manager.remove(assignment);
      }),
    );

    return { success: true, message: "Biriktirish olib tashlandi" };
  }

  /**
   * SA-backend ishchi agentining bo'shlig'i — `PATCH /superadmin/users/:id`:
   * `SuperadminUsersPage.tsx` "Tahrirlash"/"Faollashtirish" tugmalari shu
   * endpointga tayanadi (`useUpdatePlatformUser`). `users.service.ts#update`
   * BILAN BIR XIL naqsh (email band bo'lsa 409, parol berilsa qayta
   * hashlanadi), lekin `role` — TO'LIQ `UserRole` enum: `ASSIGNABLE_USER_
   * ROLES` CHEKLOVI BU YERGA QO'LLANMAYDI (bu do'kon ADMINi uchun emas,
   * platforma darajasi — SA-07, SUPERADMIN rolini FAQAT shu SUPERADMIN-only
   * endpoint orqali berish/olish mumkin, `@Roles(UserRole.SUPERADMIN)`
   * controller darajasida buni ta'minlaydi).
   */
  async update(id: number, dto: UpdateSuperadminUserDto): Promise<User> {
    const user = await this.users.findOne({ where: { id } });
    if (!user) throw new NotFoundException('Foydalanuvchi topilmadi');

    if (dto.email !== undefined && dto.email !== user.email) {
      const exists = await this.users.findOne({ where: { email: dto.email } });
      if (exists) throw new ConflictException('Bu email allaqachon band');
      user.email = dto.email;
    }
    if (dto.full_name !== undefined) user.full_name = dto.full_name;
    if (dto.phone !== undefined) user.phone = dto.phone ?? null;
    if (dto.role !== undefined) user.role = dto.role;
    if (dto.is_active === true && !user.is_active && this.limits) {
      // M3 — reactivation takes a seat in every store the user belongs to.
      const memberships = await runWithTenantContext({ storeId: null, bypass: true }, () =>
        this.userStores.find({ where: { user_id: id } }));
      for (const membership of memberships) await this.limits.assertCanAdd(membership.store_id, 'users');
    }
    if (dto.is_active !== undefined) user.is_active = dto.is_active;
    if (dto.password) user.password_hash = await bcrypt.hash(dto.password, BCRYPT_ROUNDS);

    return this.users.save(user);
  }

  /**
   * SA-backend ishchi agentining bo'shlig'i — `DELETE /superadmin/users/:id`:
   * `SuperadminUsersPage.tsx` "O'chirish" tugmasi shu endpointga tayanadi
   * (`useDeletePlatformUser`).
   *
   * `users.service.ts#remove` BILAN BIR XIL xavf sinfi (FK `ON DELETE
   * RESTRICT` oldindan tekshirilmasa, bazadagi cheklov 500 bilan qulaydi),
   * lekin KO'PROQ jadval — `modules/users`dagi ADMIN faqat o'z do'koni
   * xodimini o'chiradi (odatda `OMBORCHI`/`SOTUVCHI`, kamdan-kam kassa/
   * ta'minot operatsiyasi bilan bog'liq), SUPERADMIN esa HAR QANDAY
   * platforma xodimini — shu jumladan kassa smenasi ochgan/yopgan, ta'minot
   * fakturasi yaratgan yoki filiallararo ko'chirish yuborgan ADMIN/MENEJER/
   * OMBORCHIni ham — o'chirishga urinishi mumkin. Shuning uchun bu yerda
   * `orders`/`stock_movements`/`payments`dan TASHQARI yana to'rt FK RESTRICT
   * jadvali tekshiriladi: `cash_shifts` (`opened_by`/`closed_by`), `supplies`
   * (`created_by`), `supplier_payments` (`user_id`), `warehouse_transfers`
   * (`sent_by`/`received_by`).
   *
   * Tekshiruv tartibi: o'zini o'chirish (400) → mavjudligi (404) → FK
   * RESTRICT jadvallari (409, 500 EMAS) → `user_stores`/`user_permissions`
   * BITTA tranzaksiyada (RLS ostida, `removeStoreAssignment()` naqshi) →
   * `users` qatorining o'zi.
   */
  async remove(id: number, actor: AuthUser): Promise<{ success: true; message: string }> {
    if (id === actor.id) {
      throw new BadRequestException("O'z hisobingizni o'chira olmaysiz");
    }

    const user = await this.users.findOne({ where: { id } });
    if (!user) throw new NotFoundException('Foydalanuvchi topilmadi');

    // `orders`/`stock_movements`/`cash_shifts`/`supplies`/`warehouse_transfers`
    // — BARCHASI RLS ostida (`01-schema.sql` `rls_tables` ro'yxati, MT-01).
    // SUPERADMINning joriy konteksti `{storeId: null, bypass: false}`
    // (`JwtStrategy`/`TenancyInterceptor` — SUPERADMIN hech qanday do'konga
    // tegishli emas), bypass'siz bu so'rovlar XATOSIZ, lekin NOTO'G'RI
    // "topilmadi" (bo'sh natija) qaytaradi — keyin haqiqiy DELETE bazadagi
    // FK RESTRICT bilan 500ga qulaydi. Shu sabab ANIQ bypass (A.3) SHART.
    // `payments`/`supplier_payments` bu ro'yxatda YO'Q (RLS ostida emas —
    // `store_id` ustuni yo'q), shuning uchun ular UCHUN bypass shart emas,
    // lekin zarar ham qilmaydi — bir xil blok ichida qoldirildi.
    await runWithTenantContext({ storeId: null, bypass: true }, async () => {
      const hasOrders = await this.orders.existsBy([{ user_id: id }, { delivery_user_id: id }]);
      if (hasOrders) {
        throw new ConflictException("Bu foydalanuvchining sotuvlari (yoki unga tayinlangan yetkazib berishlari) bor — o'chirish o'rniga bloklang");
      }

      const hasMovements = await this.movements.existsBy({ user_id: id });
      if (hasMovements) {
        throw new ConflictException("Bu foydalanuvchi ombor harakatlari tarixida ishtirok etgan — o'chirish o'rniga bloklang");
      }

      const hasPayments = await this.payments.existsBy({ user_id: id });
      if (hasPayments) {
        throw new ConflictException("Bu foydalanuvchi to'lovlar tarixida ishtirok etgan — o'chirish o'rniga bloklang");
      }

      const hasCashShifts = await this.cashShifts.existsBy([{ opened_by: id }, { closed_by: id }]);
      if (hasCashShifts) {
        throw new ConflictException("Bu foydalanuvchi kassa smenalarini ochgan/yopgan — o'chirish o'rniga bloklang");
      }

      const hasSupplies = await this.supplies.existsBy({ created_by: id });
      if (hasSupplies) {
        throw new ConflictException("Bu foydalanuvchi ta'minot fakturalarini yaratgan — o'chirish o'rniga bloklang");
      }

      const hasSupplierPayments = await this.supplierPayments.existsBy({ user_id: id });
      if (hasSupplierPayments) {
        throw new ConflictException("Bu foydalanuvchi ta'minotchiga to'lovlar qilgan — o'chirish o'rniga bloklang");
      }

      const hasTransfers = await this.warehouseTransfers.existsBy([{ sent_by: id }, { received_by: id }]);
      if (hasTransfers) {
        throw new ConflictException("Bu foydalanuvchi filiallararo ko'chirishlarda ishtirok etgan — o'chirish o'rniga bloklang");
      }
    });

    // SA-04 (`removeStoreAssignment()`) BILAN BIR XIL naqsh — `user_stores`/
    // `user_permissions` RLS ostida, ANIQ bypass bilan, BITTA tranzaksiyada.
    await runWithTenantContext({ storeId: null, bypass: true }, () =>
      this.dataSource.transaction(async (manager) => {
        await manager.delete(UserPermission, { user_id: id });
        await manager.delete(UserStore, { user_id: id });
        await manager.remove(user);
      }),
    );

    return { success: true, message: "Foydalanuvchi o'chirildi" };
  }
}

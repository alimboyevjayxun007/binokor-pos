import {
  BadRequestException, ConflictException, Injectable, NotFoundException,
} from '@nestjs/common';
import { InjectDataSource, InjectRepository } from '@nestjs/typeorm';
import { DataSource, Repository } from 'typeorm';
import bcrypt from 'bcrypt';
import {
  Store, User, UserPermission, UserRole, UserStore,
} from '../../database/entities/index.js';
import type { AuthUser } from '../../common/index.js';
import { runWithTenantContext } from '../../common/tenancy/tenant-context.js';
import type { CreateSuperadminUserDto } from './dto/create-superadmin-user.dto.js';

/** bcrypt murakkablik darajasi — `auth.service.ts`/`users.service.ts` dagi kabi 10 round (brief 4.1). */
const BCRYPT_ROUNDS = 10;

export interface StoreAssignment {
  id: number;
  name: string;
  is_active: boolean;
  assigned_at: Date;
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
    @InjectDataSource() private readonly dataSource: DataSource,
  ) {}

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
      await this.assignStore(saved.id, dto.store_id, actor);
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

      const assignment = await this.userStores.save(
        this.userStores.create({ user_id: userId, store_id: storeId, assigned_by: actor.id }),
      );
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
}

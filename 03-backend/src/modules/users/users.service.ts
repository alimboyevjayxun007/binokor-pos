import {
  BadRequestException, ConflictException, ForbiddenException, Injectable, NotFoundException, Optional,
} from '@nestjs/common';
import { InjectDataSource, InjectRepository } from '@nestjs/typeorm';
import {
  DataSource, EntityManager, Not, Repository,
} from 'typeorm';
import { SubscriptionLimitsService } from '../subscription/subscription-limits.service.js';
import bcrypt from 'bcrypt';
import {
  Order, Payment, RolePermission, StockMovement, User, UserPermission, UserRole, UserStore,
} from '../../database/entities/index.js';
import { addStableOrder, paginated, type AuthUser, type ListMeta } from '../../common/index.js';
import { runWithTenantContext } from '../../common/tenancy/tenant-context.js';
import type { CreateUserDto } from './dto/create-user.dto.js';
import type { UpdateUserDto } from './dto/update-user.dto.js';
import type { QueryUserDto } from './dto/query-user.dto.js';

/** bcrypt murakkablik darajasi — `auth.service.ts` dagi kabi 10 round (brief 4.1). */
const BCRYPT_ROUNDS = 10;

/** `sortBy` orqali kelgan ustun nomini whitelist qilish — SQL in'eksiyadan himoya. */
const SORTABLE_COLUMNS = new Set(['id', 'full_name', 'email', 'role', 'is_active', 'created_at', 'updated_at']);

/**
 * Roles that a non-ADMIN holder of `users.manage` may create, assign and manage.
 * An allow-list: MENEJER, ADMIN, SUPERADMIN and any role added later stay out of
 * reach. It does not keep the holder within their own rights: a SOTUVCHI who
 * manages an OMBORCHI account (or the reverse) can sign in as it and use that
 * role's permissions. Accepted risk, see docs/DECISIONS.md ADR-10.
 */
const STAFF_ROLES: readonly UserRole[] = [UserRole.OMBORCHI, UserRole.SOTUVCHI];

/**
 * MT-02/MT-03 (ACCEPTANCE-2.md) — `users`da to'g'ridan-to'g'ri `store_id`
 * YO'Q (A.1 band 1, M:N ko'prik, `users.email` GLOBAL UNIQUE saqlanishi
 * uchun). Shunga qaramay, bir do'kon ADMINi boshqa do'konning xodimini
 * ko'ra/tahrirlay OLMASLIGI kerak — bu yerda filtr `user_stores` orqali
 * ("defense-in-depth", A.3 band "d" — bu entity MT-03ning rasmiy 11-jadval
 * ro'yxatida yo'q, lekin xuddi shu xavf sinfi).
 */
@Injectable()
export class UsersService {
  constructor(
    @InjectRepository(User) private readonly users: Repository<User>,
    @InjectRepository(Order) private readonly orders: Repository<Order>,
    @InjectRepository(StockMovement) private readonly movements: Repository<StockMovement>,
    @InjectRepository(Payment) private readonly payments: Repository<Payment>,
    @InjectRepository(UserStore) private readonly userStores: Repository<UserStore>,
    @InjectRepository(UserPermission) private readonly userPermissions: Repository<UserPermission>,
    @InjectRepository(RolePermission) private readonly rolePermissions: Repository<RolePermission>,
    // ADR-15 — optional so that direct `new UsersService(...)` in unit tests keeps working.
    @Optional() private readonly limits?: SubscriptionLimitsService,
    @Optional() @InjectDataSource() private readonly dataSource?: DataSource,
  ) {}

  async findAll(dto: QueryUserDto, currentUser: AuthUser): Promise<{ data: User[]; meta: ListMeta }> {
    const qb = this.users
      .createQueryBuilder('u')
      .innerJoin('user_stores', 'us', 'us.user_id = u.id AND us.store_id = :storeId', {
        storeId: currentUser.storeId,
      });

    if (dto.search) {
      qb.andWhere(
        '(u.full_name ILIKE :search OR u.email ILIKE :search OR u.phone ILIKE :search)',
        { search: `%${dto.search}%` },
      );
    }
    if (dto.role) qb.andWhere('u.role = :role', { role: dto.role });
    if (dto.isActive !== undefined) qb.andWhere('u.is_active = :isActive', { isActive: dto.isActive });

    const sortBy = dto.sortBy && SORTABLE_COLUMNS.has(dto.sortBy) ? dto.sortBy : 'created_at';
    const sortOrder = dto.sortOrder ?? 'DESC';
    qb.orderBy(`u.${sortBy}`, sortOrder);
    addStableOrder(qb, 'u.id', sortOrder);
    qb.skip(dto.skip).take(dto.limit ?? 20);

    const [rows, total] = await qb.getManyAndCount();
    // Same rule as update/remove, so the UI can hide actions that would only end in a 403.
    // Role defaults are read once per role for the whole page, not once per row.
    const defaults = new Map<UserRole, string[]>();
    for (const row of rows) row.manageable = await this.mayManage(row, currentUser, defaults);
    return paginated(rows, total, dto);
  }

  private async mayManage(target: User, currentUser: AuthUser, defaults: Map<UserRole, string[]>): Promise<boolean> {
    try {
      await this.assertMayManage(target, currentUser, defaults);
      return true;
    } catch (err) {
      if (err instanceof ForbiddenException) return false;
      throw err;
    }
  }

  /** MT-03 — boshqa do'kon xodimini `id` orqali "taxmin qilib" so'rash → 404 (403 emas). */
  private async assertBelongsToStore(id: number, storeId: number | null): Promise<void> {
    const belongs = await this.userStores.existsBy({ user_id: id, store_id: storeId ?? -1 });
    if (!belongs) throw new NotFoundException('Foydalanuvchi topilmadi');
  }

  async findOne(id: number, currentUser: AuthUser): Promise<User> {
    await this.assertBelongsToStore(id, currentUser.storeId);
    const user = await this.users.findOne({ where: { id } });
    if (!user) throw new NotFoundException('Foydalanuvchi topilmadi');
    return user;
  }

  /**
   * `users.manage` can be granted to any role, so it must not lead to manager or admin rights.
   * An ADMIN may assign a role only if they hold every default code of it, so an
   * ADMIN whose rights were cut cannot get them back through a new account.
   */
  private async assertMayAssignRole(role: UserRole, currentUser: AuthUser): Promise<void> {
    if (currentUser.role === UserRole.ADMIN) {
      const missing = this.missingFrom(await this.roleDefaults(role), currentUser);
      if (missing.length > 0) {
        throw new ForbiddenException(
          `Bu rolni bera olmaysiz — rolning quyidagi ruxsatlari sizda yo'q: ${missing.join(', ')}`,
        );
      }
      return;
    }
    if (STAFF_ROLES.includes(role)) return;
    throw new ForbiddenException('Bu rolni faqat ADMIN bera oladi — siz omborchi yoki sotuvchi rolini bera olasiz');
  }

  private async assertMayManage(
    target: User,
    currentUser: AuthUser,
    defaults?: Map<UserRole, string[]>,
  ): Promise<void> {
    if (currentUser.role === UserRole.ADMIN) {
      // Own account: its permissions are the actor's own, nothing to gain.
      if (target.id === currentUser.id) return;
      // A shared account opens other stores: only SUPERADMIN manages it.
      if (await this.attachedElsewhere(target.id, currentUser)) {
        throw new ForbiddenException(
          "Bu hisob boshqa do'konga ham biriktirilgan — uni faqat superadmin o'zgartira oladi",
        );
      }
      const missing = this.missingFrom(await this.effectivePermissions(target, currentUser.storeId, defaults), currentUser);
      if (missing.length > 0) {
        throw new ForbiddenException(
          `Bu hisobni o'zgartira yoki o'chira olmaysiz — unda sizda yo'q ruxsatlar bor: ${missing.join(', ')}`,
        );
      }
      return;
    }
    const mayManage = STAFF_ROLES.includes(target.role)
      && (target.id === currentUser.id || !(await this.hasWiderAccess(target.id, currentUser)));
    if (!mayManage) {
      throw new ForbiddenException("Bu hisobni faqat ADMIN o'zgartira yoki o'chira oladi");
    }
  }

  /**
   * Would control of this account (its password or email) give the actor access
   * they do not have now: another store, or a permission granted to the target
   * that the actor lacks?
   */
  private async hasWiderAccess(userId: number, currentUser: AuthUser): Promise<boolean> {
    if (await this.attachedElsewhere(userId, currentUser)) return true;

    const storeId = currentUser.storeId ?? -1;
    const grants = await this.userPermissions.findBy({ user_id: userId, store_id: storeId, granted: true });
    const own = new Set(currentUser.permissions ?? []);
    return grants.some((grant) => !own.has(grant.permission_code));
  }

  /** Is the user also attached to a store other than the actor's? */
  private async attachedElsewhere(userId: number, currentUser: AuthUser): Promise<boolean> {
    const storeId = currentUser.storeId ?? -1;
    // `user_stores` is under RLS: other stores are visible only with the explicit
    // bypass. Only a yes/no answer about this one user leaves the query.
    return runWithTenantContext({ storeId: null, bypass: true }, () =>
      this.userStores.existsBy({ user_id: userId, store_id: Not(storeId) }),
    );
  }

  private async roleDefaults(role: UserRole, cache?: Map<UserRole, string[]>): Promise<string[]> {
    const cached = cache?.get(role);
    if (cached) return cached;
    const rows = await this.rolePermissions.find({ where: { role } });
    const codes = rows.map((row) => row.permission_code);
    cache?.set(role, codes);
    return codes;
  }

  /**
   * The target's effective permissions in the actor's store, by the formula of
   * `JwtStrategy`: role defaults plus granted overrides minus denied ones.
   */
  private async effectivePermissions(
    target: User,
    storeId: number | null,
    defaults?: Map<UserRole, string[]>,
  ): Promise<string[]> {
    const effective = new Set(await this.roleDefaults(target.role, defaults));
    // `user_permissions` is under RLS: read with the explicit bypass, limited to
    // this one user and the actor's store.
    const overrides = await runWithTenantContext({ storeId: null, bypass: true }, () =>
      this.userPermissions.findBy({ user_id: target.id, store_id: storeId ?? -1 }),
    );
    for (const override of overrides) {
      if (override.granted) effective.add(override.permission_code);
      else effective.delete(override.permission_code);
    }
    return [...effective];
  }

  /** Codes of `codes` that the actor does not hold. */
  private missingFrom(codes: string[], currentUser: AuthUser): string[] {
    const own = new Set(currentUser.permissions ?? []);
    return codes.filter((code) => !own.has(code)).sort();
  }

  async create(dto: CreateUserDto, currentUser: AuthUser): Promise<User> {
    await this.assertMayAssignRole(dto.role, currentUser);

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

    // MT-01/A.6 — yangi xodim DARHOL yaratuvchi ADMINning do'koniga
    // biriktiriladi (`currentUser.storeId` har doim mavjud). ADR-15 — the tariff limit is checked
    // under a `store_subscriptions` row lock inside the same transaction as the inserts (M3).
    const persist = async (
      userRepo: Repository<User>, userStoreRepo: Repository<UserStore>, manager?: EntityManager,
    ): Promise<User> => {
      if (this.limits) await this.limits.assertCanAdd(currentUser.storeId!, 'users', manager);
      const created = await userRepo.save(user);
      await userStoreRepo.save(
        userStoreRepo.create({ user_id: created.id, store_id: currentUser.storeId!, assigned_by: currentUser.id }),
      );
      return created;
    };
    // Unit tests build the service without a DataSource: plain repositories, no transaction.
    if (!this.dataSource) return persist(this.users, this.userStores);
    return this.dataSource.transaction((manager) =>
      persist(manager.getRepository(User), manager.getRepository(UserStore), manager));
  }

  async update(id: number, dto: UpdateUserDto, currentUser: AuthUser): Promise<User> {
    await this.assertBelongsToStore(id, currentUser.storeId);
    const user = await this.findOne(id, currentUser);
    await this.assertMayManage(user, currentUser);
    if (dto.role !== undefined && dto.role !== user.role) {
      if (currentUser.role !== UserRole.ADMIN && id === currentUser.id) {
        throw new ForbiddenException("O'z rolingizni o'zgartira olmaysiz");
      }
      await this.assertMayAssignRole(dto.role, currentUser);
    }

    if (dto.email !== undefined && dto.email !== user.email) {
      const exists = await this.users.findOne({ where: { email: dto.email } });
      if (exists) throw new ConflictException('Bu email allaqachon band');
      user.email = dto.email;
    }
    if (dto.full_name !== undefined) user.full_name = dto.full_name;
    if (dto.phone !== undefined) user.phone = dto.phone ?? null;
    if (dto.role !== undefined) user.role = dto.role;
    if (dto.is_active === true && !user.is_active && currentUser.storeId) {
      // M3 — reactivation takes a tariff seat again.
      await this.limits?.assertCanAdd(currentUser.storeId, 'users');
    }
    if (dto.is_active !== undefined) user.is_active = dto.is_active;
    if (dto.password) user.password_hash = await bcrypt.hash(dto.password, BCRYPT_ROUNDS);

    return this.users.save(user);
  }

  async remove(id: number, currentUser: AuthUser): Promise<{ success: true; message: string }> {
    if (id === currentUser.id) {
      throw new BadRequestException("O'z hisobingizni o'chira olmaysiz");
    }
    const user = await this.findOne(id, currentUser);
    await this.assertMayManage(user, currentUser);

    const hasOrders = await this.orders.existsBy({ user_id: id });
    if (hasOrders) {
      throw new ConflictException("Bu foydalanuvchining sotuvlari bor — o'chirish o'rniga bloklang");
    }

    // DAT-05 — `stock_movements.user_id`/`payments.user_id` FK `ON DELETE
    // RESTRICT`: foydalanuvchi sotuv yaratmagan bo'lsa ham, ombor harakati
    // (KIRIM/CHIQIM/KORREKSIYA) yoki to'lov qabul qilgan bo'lishi mumkin.
    // Oldindan tekshirilmasa, bazadagi FK cheklovi 500 bilan qulardi —
    // o'rniga aniq 409.
    const hasMovements = await this.movements.existsBy({ user_id: id });
    if (hasMovements) {
      throw new ConflictException("Bu foydalanuvchi ombor harakatlari tarixida ishtirok etgan — o'chirish o'rniga bloklang");
    }

    const hasPayments = await this.payments.existsBy({ user_id: id });
    if (hasPayments) {
      throw new ConflictException("Bu foydalanuvchi to'lovlar tarixida ishtirok etgan — o'chirish o'rniga bloklang");
    }

    await this.users.remove(user);
    return { success: true, message: "Foydalanuvchi o'chirildi" };
  }
}

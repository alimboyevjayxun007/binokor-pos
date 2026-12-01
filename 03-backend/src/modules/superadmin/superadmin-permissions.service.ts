import { BadRequestException, Injectable, NotFoundException } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository } from 'typeorm';
import {
  Permission, RolePermission, User, UserPermission, UserStore,
} from '../../database/entities/index.js';
import type { AuthUser } from '../../common/index.js';
import { runWithTenantContext } from '../../common/tenancy/tenant-context.js';
import { AuditLogsService } from '../audit-logs/audit-logs.service.js';
import type { PatchUserPermissionDto } from './dto/patch-user-permission.dto.js';

/**
 * Codes that no per-user override may touch: `platform.*` belongs to SUPERADMIN
 * only, and the two read codes guard routes that stay open to every role
 * (they carry no decorator), so an override would silently do nothing.
 */
const NON_OVERRIDABLE_CODES = new Set(['units.read', 'shop_config.read']);

function isOverridable(code: string): boolean {
  return !code.startsWith('platform.') && !NON_OVERRIDABLE_CODES.has(code);
}

export interface UserPermissionsView {
  user_id: number;
  role: string;
  /** Rol STANDARTidan kelgan kodlar (A.5 — "rol standart beradi" qatlami). */
  role_permissions: string[];
  /** Foydalanuvchiga QO'LDA berilgan/olib qo'yilgan override'lar — rol standartidan ALOHIDA ko'rsatiladi (PRM-02 qabul mezoni). */
  overrides: Array<{
    store_id: number;
    permission_code: string;
    granted: boolean;
    granted_by: number | null;
    granted_at: Date;
  }>;
}

/**
 * PRM-01/02/04/06/07 (ACCEPTANCE-2.md, A.5) — SUPERADMIN'ning granular
 * ruxsat boshqaruvi. Effektiv ruxsatning O'ZI bu yerda HISOBLANMAYDI —
 * u `JwtStrategy.resolveEffectivePermissions()` da, HAR so'rovda (PRM-05,
 * keshlanmagan). Bu servis faqat `user_permissions` qatorlarini
 * yaratadi/o'chiradi (CRUD) va audit yozadi.
 */
@Injectable()
export class SuperadminPermissionsService {
  constructor(
    @InjectRepository(Permission) private readonly permissions: Repository<Permission>,
    @InjectRepository(RolePermission) private readonly rolePermissions: Repository<RolePermission>,
    @InjectRepository(UserPermission) private readonly userPermissions: Repository<UserPermission>,
    @InjectRepository(User) private readonly users: Repository<User>,
    @InjectRepository(UserStore) private readonly userStores: Repository<UserStore>,
    private readonly auditLogs: AuditLogsService,
  ) {}

  /** PRM-01 — `GET /superadmin/permissions`: barcha mavjud ruxsat kodlari. */
  async listPermissions(): Promise<Permission[]> {
    return this.permissions.find({ order: { code: 'ASC' } });
  }

  private async assertUserExists(userId: number): Promise<User> {
    // PRM/A.4 — `users`da `store_id` yo'q (M:N ko'prik orqali), bu
    // so'rovning o'zi RLS ostida EMAS — bypasssiz xavfsiz.
    const user = await this.users.findOne({ where: { id: userId } });
    if (!user) throw new NotFoundException('Foydalanuvchi topilmadi');
    return user;
  }

  /**
   * PRM-07 — ruxsat FAQAT foydalanuvchi biriktirilgan do'kon doirasida
   * beriladi. `user_stores` RLS ostida (`store_id` bor) — SUPERADMIN
   * o'zi hech qanday do'konga tegishli EMAS (storeId=null), shuning uchun
   * bu ANIQ tekshiruv aniq, ko'rinadigan bypass bilan (A.3) o'qiladi —
   * natija FAQAT shu `user_id`+`store_id` juftligi bo'yicha, boshqa
   * do'kon ma'lumoti oshkor bo'lmaydi.
   */
  private async assertAssignedToStore(userId: number, storeId: number): Promise<void> {
    const belongs = await runWithTenantContext({ storeId: null, bypass: true }, () =>
      this.userStores.existsBy({ user_id: userId, store_id: storeId }),
    );
    if (!belongs) {
      throw new BadRequestException(
        "Bu foydalanuvchi ko'rsatilgan do'konga biriktirilmagan — avval biriktiring",
      );
    }
  }

  /** PRM-02 — rol standarti VA override'lar ALOHIDA ko'rsatiladi (UI uchun). */
  async getUserPermissions(userId: number): Promise<UserPermissionsView> {
    const user = await this.assertUserExists(userId);

    const roleRows = await this.rolePermissions.find({ where: { role: user.role } });
    const overrides = await runWithTenantContext({ storeId: null, bypass: true }, () =>
      this.userPermissions.find({ where: { user_id: userId }, order: { granted_at: 'DESC' } }),
    );

    return {
      user_id: userId,
      role: user.role,
      role_permissions: roleRows.map((r) => r.permission_code).sort(),
      overrides: overrides.map((o) => ({
        store_id: o.store_id,
        permission_code: o.permission_code,
        granted: o.granted,
        granted_by: o.granted_by,
        granted_at: o.granted_at,
      })),
    };
  }

  /**
   * PRM-02/04 — GRANT/REVOKE (UPSERT — bir xil `(user_id, store_id,
   * permission_code)` uchun ikkinchi PATCH mavjud qatorni YANGILAYDI,
   * yangi qator QO'SHMAYDI, C.3 chekka holati).
   */
  async setUserPermission(
    userId: number,
    dto: PatchUserPermissionDto,
    actor: AuthUser,
  ): Promise<UserPermission> {
    await this.assertUserExists(userId);

    if (!isOverridable(dto.permission_code)) {
      throw new BadRequestException("Bu ruxsatni foydalanuvchi darajasida o'zgartirib bo'lmaydi");
    }

    const permission = await this.permissions.findOne({ where: { code: dto.permission_code } });
    if (!permission) throw new NotFoundException("Bu ruxsat kodi mavjud emas");

    await this.assertAssignedToStore(userId, dto.store_id);

    return runWithTenantContext({ storeId: null, bypass: true }, async () => {
      const existing = await this.userPermissions.findOne({
        where: { user_id: userId, store_id: dto.store_id, permission_code: dto.permission_code },
      });
      const oldGranted: boolean | null = existing?.granted ?? null;

      const saved = existing
        ? await this.userPermissions.save(Object.assign(existing, { granted: dto.granted, granted_by: actor.id }))
        : await this.userPermissions.save(
            this.userPermissions.create({
              user_id: userId,
              store_id: dto.store_id,
              permission_code: dto.permission_code,
              granted: dto.granted,
              granted_by: actor.id,
            }),
          );

      // PRM-04 — `old_value`da MAQSADLI foydalanuvchining `password_hash`i
      // YO'Q (bu operatsiyaga UMUMAN aloqasi yo'q — faqat `granted` holati
      // yoziladi, SYS-02 ruhiga mos minimal, aniq diff).
      await this.auditLogs.record({
        user_id: actor.id,
        user_role: actor.role,
        store_id: dto.store_id,
        action: dto.granted ? 'PERMISSION_GRANTED' : 'PERMISSION_REVOKED',
        entity: 'permissions',
        entity_id: String(userId),
        method: 'PATCH',
        path: `/superadmin/users/${userId}/permissions`,
        status_code: 200,
        ip_address: null,
        user_agent: null,
        summary: null,
        old_value: { granted: oldGranted },
        new_value: { granted: dto.granted, permission_code: dto.permission_code, target_user_id: userId },
      });

      return saved;
    });
  }

  /**
   * PRM-02 — C.3 chekka holati: override BUTUNLAY o'chadi (DENY ham,
   * GRANT ham emas — rol standart holatiga avtomatik qaytadi, formula
   * uchinchi shoxga tushadi).
   *
   * Audit harakati — NACHALNIK TUZATISHI (2026-11-25): ILGARI bu yerda
   * (ishchi agent qoldirgan ochiq band) `PERMISSION_REVOKED` yozilardi —
   * xato, chunki bu operatsiya ANIQ DENY EMAS (PATCH `granted=false`dan
   * semantik FARQLI): agar o'chirilayotgan override `granted=true`
   * (GRANT) bo'lsa, foydalanuvchi ruxsatni YO'QOTADI (haqiqatan
   * "revoke"ga o'xshaydi); LEKIN agar override `granted=false` (DENY)
   * bo'lsa, o'chirish aksincha foydalanuvchiga ruxsatni QAYTARADI (rol
   * standarti qayta ishga tushadi) — bu holatda "REVOKED" deb yozish
   * audit jurnalini CHALKASHTIRADI (ruxsat BERILAYOTGAN amal "olib
   * tashlandi" deb ko'rinadi). Shuning uchun uchinchi, ANIQ action —
   * `PERMISSION_RESET` (16 belgi, `VARCHAR(30)` chegarasiga mos,
   * `enforceFieldLengths` baribir tekshiradi) — eski `granted` qiymatidan
   * QAT'IY NAZAR, DOIM shu harakat yoziladi ("standart holatga qaytarish"
   * PATCH GRANT/REVOKE'dan har doim aniq ajratiladi).
   */
  async deleteUserPermission(userId: number, code: string, storeId: number, actor: AuthUser): Promise<void> {
    await this.assertUserExists(userId);
    await this.assertAssignedToStore(userId, storeId);

    await runWithTenantContext({ storeId: null, bypass: true }, async () => {
      const existing = await this.userPermissions.findOne({
        where: { user_id: userId, store_id: storeId, permission_code: code },
      });
      if (!existing) throw new NotFoundException('Bu ruxsat override topilmadi');

      const oldGranted = existing.granted;
      await this.userPermissions.remove(existing);

      await this.auditLogs.record({
        user_id: actor.id,
        user_role: actor.role,
        store_id: storeId,
        action: 'PERMISSION_RESET',
        entity: 'permissions',
        entity_id: String(userId),
        method: 'DELETE',
        path: `/superadmin/users/${userId}/permissions/${code}`,
        status_code: 200,
        ip_address: null,
        user_agent: null,
        summary: null,
        old_value: { granted: oldGranted },
        new_value: null,
      });
    });
  }
}

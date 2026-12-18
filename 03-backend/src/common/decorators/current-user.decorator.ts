import { createParamDecorator, type ExecutionContext } from '@nestjs/common';
import type { Request } from 'express';
import type { UserRole } from '../../database/entities/enums.js';

/**
 * JWT dan ochilgan foydalanuvchi ma'lumoti.
 *
 * MT-02 (ACCEPTANCE-2.md) — `storeId` FAQAT `JwtStrategy.validate()` ichida
 * DB'dan (`user_stores`) hisoblanadi, HECH QACHON JWT payload'ning o'ziga
 * (va asIo ko'ra, mijoz so'roviga) ishonilmaydi. Bosqich-1'da SUPERADMIN
 * roli hali yo'q, shuning uchun amalda doim `number` (login muvaffaqiyatli
 * bo'lgan foydalanuvchi aynan bitta do'konga biriktirilgan) — `null` tipi
 * kelajakdagi SUPERADMIN (A.4) uchun oldindan tayyorlangan.
 */
/**
 * PRM (ACCEPTANCE-2.md, A.4) — SUPERADMIN uchun `storeId` HAR DOIM `null`
 * (`user_stores`da nolta qator — do'konlardan tashqarida).
 *
 * `permissions` — PRM-02/05 (A.5) — effektiv ruxsat kodlari ro'yxati,
 * `JwtStrategy.validate()` da HAR so'rovda (keshlanmagan) A.5 formulasi
 * bo'yicha qayta hisoblanadi: `role_permissions[role] ∪ user_permissions[
 * grant=true] \ user_permissions[grant=false]`. `PermissionsGuard` checks
 * every `@RequirePermission` route against it; `RolesGuard` (superadmin
 * controllers) does not read it.
 * IXTIYORIY (`?`) — real HTTP oqimida `JwtStrategy` HAR DOIM to'ldiradi,
 * lekin ko'plab mavjud `*.service.spec.ts` testlari `AuthUser` obyektini
 * qo'lda (HTTP'siz) yasaydi va bu maydonga MUTLAQO ahamiyatsiz (PRM
 * doirasidan oldingi testlar — ularning BIRORTASI o'zgartirilmaydi,
 * regressiya xavfi); `PermissionsGuard` yo'qligida bo'sh ro'yxat deb oladi.
 */
export interface AuthUser {
  id: number;
  email: string;
  role: UserRole;
  storeId: number | null;
  permissions?: string[];
  /** ADR-16 — the user's store is restricted (`stores.access_restricted`); filled by `JwtStrategy.validate()`. */
  storeRestricted?: boolean;
}

/**
 * Kontrollerda joriy foydalanuvchini oladi:
 * `@CurrentUser() user: AuthUser`
 */
export const CurrentUser = createParamDecorator(
  (data: keyof AuthUser | undefined, ctx: ExecutionContext) => {
    const request = ctx.switchToHttp().getRequest<Request & { user?: AuthUser }>();
    const user = request.user;
    return data && user ? user[data] : user;
  },
);

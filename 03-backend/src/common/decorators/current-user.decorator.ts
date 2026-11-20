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
export interface AuthUser {
  id: number;
  email: string;
  role: UserRole;
  storeId: number | null;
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

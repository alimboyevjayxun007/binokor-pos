import { CanActivate, ExecutionContext, ForbiddenException, Injectable } from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import type { Request } from 'express';
import { REQUIRE_PERMISSION_KEY } from '../decorators/require-permission.decorator.js';
import type { AuthUser } from '../decorators/current-user.decorator.js';

/**
 * PRM-03 (ACCEPTANCE-2.md, A.5) — `@RequirePermission(...)` bilan
 * belgilangan endpointlarga ruxsatni tekshiradi. `RolesGuard`dan KEYIN,
 * BIR XIL `APP_GUARD` zanjirida (`app.module.ts`) — zanjir tartibi
 * o'zidan AND mantiqini (PRM-03 chekka holati) beradi: `RolesGuard` rad
 * etsa bu guard umuman ishga tushmaydi, bu guard rad etsa natija bir xil
 * (403).
 *
 * Dekorator qo'yilmagan endpoint uchun — RolesGuarddagi BIR XIL qoida:
 * hech narsa cheklamaydi, `true` qaytaradi (mavjud 78 endpoint buni
 * HECH QACHON his qilmaydi — ularda bu dekorator yo'q).
 *
 * `user.permissions` — `JwtStrategy.validate()` da A.5 formulasiga ko'ra
 * HAR so'rovda qayta hisoblangan effektiv ruxsat kodlari ro'yxati
 * (PRM-05 — keshlanmagan, shuning uchun bu yerda qo'shimcha DB so'rovi
 * SHART EMAS — ro'yxat allaqachon tayyor).
 */
@Injectable()
export class PermissionsGuard implements CanActivate {
  constructor(private readonly reflector: Reflector) {}

  canActivate(context: ExecutionContext): boolean {
    const required = this.reflector.getAllAndOverride<string[] | undefined>(REQUIRE_PERMISSION_KEY, [
      context.getHandler(),
      context.getClass(),
    ]);
    if (!required || required.length === 0) return true;

    const request = context.switchToHttp().getRequest<Request & { user?: AuthUser }>();
    const user = request.user;
    const granted = new Set(user?.permissions ?? []);

    const ok = required.every((code) => granted.has(code));
    if (!user || !ok) {
      throw new ForbiddenException('Bu amalni bajarish uchun ruxsatingiz yetarli emas');
    }
    return true;
  }
}

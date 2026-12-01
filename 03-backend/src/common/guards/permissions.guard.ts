import { CanActivate, ExecutionContext, ForbiddenException, Injectable } from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import type { Request } from 'express';
import { REQUIRE_PERMISSION_KEY } from '../decorators/require-permission.decorator.js';
import { ROLES_KEY } from '../decorators/roles.decorator.js';
import type { AuthUser } from '../decorators/current-user.decorator.js';
import { SUPERADMIN_STORE_CONTEXT_MESSAGE } from '../interceptors/tenancy.interceptor.js';
import { UserRole } from '../../database/entities/enums.js';

/**
 * PRM-01/02/03 (ACCEPTANCE-2.md, A.5) — checks `@RequirePermission(...)`, the
 * guard of every store endpoint and of the superadmin controllers. Runs after
 * `RolesGuard` in the same `APP_GUARD` chain (`app.module.ts`), so a route
 * carrying both decorators (superadmin controllers) must satisfy both.
 *
 * A route without the decorator is not restricted here.
 *
 * `user.permissions` is recomputed by `JwtStrategy.validate()` on every request
 * (PRM-05, not cached), so no extra query is needed.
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
      // A SUPERADMIN rejected on a route without `@Roles` hit a store endpoint:
      // keep the SA-09 explanation. Everyone else gets the `RolesGuard` text.
      const isStoreRouteForSuperadmin =
        user?.role === UserRole.SUPERADMIN &&
        !this.reflector.getAllAndOverride<UserRole[] | undefined>(ROLES_KEY, [
          context.getHandler(),
          context.getClass(),
        ]);
      throw new ForbiddenException(
        isStoreRouteForSuperadmin
          ? SUPERADMIN_STORE_CONTEXT_MESSAGE
          : 'Bu amalni bajarish uchun huquqingiz yetarli emas',
      );
    }
    return true;
  }
}

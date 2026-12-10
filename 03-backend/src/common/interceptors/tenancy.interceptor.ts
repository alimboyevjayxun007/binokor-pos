import {
  ForbiddenException,
  Injectable,
  type CallHandler,
  type ExecutionContext,
  type NestInterceptor,
} from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import type { Request } from 'express';
import { Observable, throwError } from 'rxjs';
import type { AuthUser } from '../decorators/current-user.decorator.js';
import { REQUIRE_PERMISSION_KEY } from '../decorators/require-permission.decorator.js';
import { ROLES_KEY } from '../decorators/roles.decorator.js';
import { UserRole } from '../../database/entities/enums.js';
import { runWithTenantContext } from '../tenancy/tenant-context.js';

/**
 * SA-09 (ACCEPTANCE-2.md, A.4) — SUPERADMIN lives outside the stores
 * (`storeId` is always `null`). Store endpoints carry `@RequirePermission(...)`
 * and SUPERADMIN holds none of those codes, so `PermissionsGuard` rejects it
 * before this interceptor runs.
 *
 * This interceptor is the second barrier: a route without any guard is open to
 * every authenticated user, and with `storeId=null` RLS would answer it with a
 * silent 200+`[]`. SA-09 forbids that — it must be an explicit error.
 *
 * Exceptions (`SUPERADMIN_GLOBAL_EXCEPTIONS`) are controllers that need no
 * store context at all:
 *   - `AuthController` — the caller's own profile (`/auth/me` and so on);
 *   - `UnitsController` — the only global table (the exception named in SA-09);
 *   - `ShopConfigController` — `GET /config/receipt`; without a store
 *     (SUPERADMIN) it answers from the `.env` shop config only (ADR-13).
 */
const SUPERADMIN_GLOBAL_EXCEPTIONS = new Set([
  'AuthController',
  'UnitsController',
  'ShopConfigController',
]);

/** Shared with `PermissionsGuard`, which rejects SUPERADMIN on store routes. */
export const SUPERADMIN_STORE_CONTEXT_MESSAGE =
  "Bu amal do'kon konteksti talab qiladi — superadmin hisobi bilan bajarilmaydi";

/**
 * MT-06 (ACCEPTANCE-2.md, A.3) — har bir HTTP so'rov uchun RLS kontekstini
 * (`app.current_store_id`) `AuthUser.storeId`dan (MT-02 — FAQAT tokendan,
 * `@CurrentUser()` bilan BIR XIL manba) o'rnatadi.
 *
 * Guard'lardan (shu jumladan `JwtAuthGuard`/`RolesGuard`) KEYIN, lekin
 * controller ishga tushishidan OLDIN ishlaydi (NestJS so'rov tsikli —
 * Guard -> Interceptor -> Pipe -> Handler), shuning uchun `request.user`
 * BU YERDA aniq to'ldirilgan bo'ladi.
 *
 * Autentifikatsiyasiz (`@Public()`) so'rovlarda `request.user` yo'q —
 * kontekst `storeId: null, bypass: false` (xavfsiz standart, `pg-rls.patch.ts`).
 *
 * `providers` ro'yxatida BIRINCHI (`app.module.ts`) — shunda kontekst
 * `ResponseInterceptor`/`AuditInterceptor` VA controller/servis
 * zanjirining BUTUNI uchun amal qiladi.
 */
@Injectable()
export class TenancyInterceptor implements NestInterceptor {
  constructor(private readonly reflector: Reflector) {}

  intercept(context: ExecutionContext, next: CallHandler): Observable<unknown> {
    const request = context
      .switchToHttp()
      .getRequest<Request & { user?: AuthUser }>();
    const storeId = request.user?.storeId ?? null;

    if (request.user?.role === UserRole.SUPERADMIN) {
      // A guarded route was already decided by `RolesGuard`/`PermissionsGuard`
      // (both run before interceptors): SUPERADMIN only gets here when listed
      // in `@Roles` or holding every `@RequirePermission` code, and it holds
      // only `platform.*` and `audit_logs.read`. What is left to reject are
      // routes without any guard, which are open to every authenticated role.
      const targets = [context.getHandler(), context.getClass()];
      const roles = this.reflector.getAllAndOverride<UserRole[] | undefined>(
        ROLES_KEY,
        targets,
      );
      const codes = this.reflector.getAllAndOverride<string[] | undefined>(
        REQUIRE_PERMISSION_KEY,
        targets,
      );
      const isGuarded = Boolean(roles?.length) || Boolean(codes?.length);
      const isExempt = SUPERADMIN_GLOBAL_EXCEPTIONS.has(
        context.getClass().name,
      );
      if (!isGuarded && !isExempt) {
        return throwError(
          () => new ForbiddenException(SUPERADMIN_STORE_CONTEXT_MESSAGE),
        );
      }
    }

    return new Observable((subscriber) => {
      runWithTenantContext({ storeId, bypass: false }, () => {
        const subscription = next.handle().subscribe(subscriber);
        return subscription;
      });
    });
  }
}

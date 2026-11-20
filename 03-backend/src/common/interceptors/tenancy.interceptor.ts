import { Injectable, type CallHandler, type ExecutionContext, type NestInterceptor } from '@nestjs/common';
import type { Request } from 'express';
import { Observable } from 'rxjs';
import type { AuthUser } from '../decorators/current-user.decorator.js';
import { runWithTenantContext } from '../tenancy/tenant-context.js';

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
  intercept(context: ExecutionContext, next: CallHandler): Observable<unknown> {
    const request = context.switchToHttp().getRequest<Request & { user?: AuthUser }>();
    const storeId = request.user?.storeId ?? null;

    return new Observable((subscriber) => {
      runWithTenantContext({ storeId, bypass: false }, () => {
        const subscription = next.handle().subscribe(subscriber);
        return subscription;
      });
    });
  }
}

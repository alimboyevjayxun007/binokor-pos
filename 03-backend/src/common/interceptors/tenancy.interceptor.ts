import { ForbiddenException, Injectable, type CallHandler, type ExecutionContext, type NestInterceptor } from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import type { Request } from 'express';
import { Observable, throwError } from 'rxjs';
import type { AuthUser } from '../decorators/current-user.decorator.js';
import { ROLES_KEY } from '../decorators/roles.decorator.js';
import { UserRole } from '../../database/entities/enums.js';
import { runWithTenantContext } from '../tenancy/tenant-context.js';

/**
 * SA-09 (ACCEPTANCE-2.md, A.4) — SUPERADMIN "do'konlardan tashqarida"
 * (`storeId` har doim `null`). Mavjud ~40 do'kon-skopli endpointning
 * KO'PCHILIGI `@Roles(ADMIN, ...)` bilan himoyalangan — ro'yxatda
 * SUPERADMIN YO'Q (hech kim tahrirlamagan), shuning uchun `RolesGuard`
 * ULARNI allaqachon, BU interceptor'GA YETMASDAN, 403 bilan rad etadi.
 *
 * LEKIN bir nechta ro'yxat endpointi (`GET /products`, `GET /customers`,
 * `GET /orders`, `GET /warehouses`, `GET /stock`, ... — hech qanday
 * `@Roles()` YO'Q, "autentifikatsiyadan o'tgan HAR KIM" uchun ochiq)
 * RolesGuard'dan BEMALOL o'tib ketardi, so'ng RLS `storeId=null`ni
 * HECH QAYSI qatorga mos kelmaydigan qiymat deb ko'rib, "sukut bo'yicha
 * xavfsiz" 200+`[]` qaytarardi — SA-09 buni ANIQ TAQIQLAYDI ("hech qachon
 * jim muvaffaqiyat emas, aniq xato"). Shuning uchun BU YERDA, controller/
 * servisga YETMASDAN, ERTA va ANIQ 403 qaytariladi.
 *
 * Istisnolar (`SUPERADMIN_GLOBAL_EXCEPTIONS`) — do'kon KONTEKSTIGA
 * UMUMAN muhtoj bo'lmagan kontroller'lar:
 *   - `AuthController` — foydalanuvchining O'Z profili (`/auth/me` va h.k.),
 *     tenant resursi EMAS (SUPERADMIN buni ALLAQACHON ishlatadi —
 *     `permissions.e2e-spec.ts`).
 *   - `UnitsController` — A.1dagi YAGONA global JADVAL (SA-09ning o'z
 *     matnidagi ANIQ istisno).
 *   - `ShopConfigController` — `GET /config/receipt` bazaga UMUMAN
 *     murojaat qilmaydi, faqat `.env` dan o'qiydi (na `store_id`, na RLS) —
 *     "do'kon-skopli" degan ta'rifga MOS EMAS, shuning uchun SA-09ning
 *     "yagona istisno — units" iborasi bu holatga QO'LLANMAYDI (u "yagona
 *     global JADVAL" haqida, bu esa jadval ham emas).
 */
const SUPERADMIN_GLOBAL_EXCEPTIONS = new Set(['AuthController', 'UnitsController', 'ShopConfigController']);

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
    const request = context.switchToHttp().getRequest<Request & { user?: AuthUser }>();
    const storeId = request.user?.storeId ?? null;

    if (request.user?.role === UserRole.SUPERADMIN) {
      // `@Roles(...)` mavjud bo'lsa — `RolesGuard` (bu interceptor'dan
      // OLDIN ishlaydi) ALLAQACHON hal qilgan: ro'yxatda SUPERADMIN yo'q
      // bo'lsa so'rov bu yergacha UMUMAN yetib kelmaydi; bor bo'lsa (yangi
      // SA controllerlari) — ANIQ niyat, bu yerda qo'shimcha tekshiruv
      // ORTIQCHA. Shuning uchun BU YERDA FAQAT dekoratorsiz ("ochiq")
      // yo'llar tekshiriladi.
      const hasRoleGuard = this.reflector.getAllAndOverride<UserRole[] | undefined>(ROLES_KEY, [
        context.getHandler(),
        context.getClass(),
      ]);
      const isExempt = SUPERADMIN_GLOBAL_EXCEPTIONS.has(context.getClass().name);
      if ((!hasRoleGuard || hasRoleGuard.length === 0) && !isExempt) {
        return throwError(() => new ForbiddenException(
          "Bu amal do'kon konteksti talab qiladi — superadmin hisobi bilan bajarilmaydi",
        ));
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

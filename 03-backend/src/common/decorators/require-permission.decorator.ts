import { SetMetadata } from '@nestjs/common';

export const REQUIRE_PERMISSION_KEY = 'require_permission';

/**
 * PRM-03 (ACCEPTANCE-2.md, A.5) — YANGI, granular ruxsat tekshiruvi.
 * `@Roles(...)`/`RolesGuard` BILAN PARALLEL yashaydi, uni ALMASHTIRMAYDI —
 * mavjud 17 controllerning BIRORTASI bu dekoratorni OLMAYDI (PRM-08
 * backlog). Faqat YANGI SA/MT (platforma darajasidagi) endpointlar uchun.
 *
 * `PermissionsGuard` (`permissions.guard.ts`) bu metadatani
 * `AuthUser.permissions` (JwtStrategy.validate() da A.5 formulasi bo'yicha
 * HAR so'rovda qayta hisoblangan effektiv ruxsatlar ro'yxati) bilan
 * solishtiradi. Bitta endpointda IKKALASI (`@Roles` + `@RequirePermission`)
 * bo'lsa — AND mantiqi (ikkisi ham qondirilishi SHART) — bu guard
 * zanjirining TABIIY natijasi (RolesGuard avval, PermissionsGuard keyin,
 * ikkisidan BIRI rad etsa so'rov to'xtaydi), alohida kod YOZILMAYDI.
 *
 * Misol: `@RequirePermission('platform.permissions.manage')`
 */
export const RequirePermission = (...codes: string[]) => SetMetadata(REQUIRE_PERMISSION_KEY, codes);

import { SetMetadata } from '@nestjs/common';

export const REQUIRE_PERMISSION_KEY = 'require_permission';

/**
 * PRM-01/02/03 (ACCEPTANCE-2.md, A.5) — the permission check of every store
 * endpoint and of the superadmin controllers.
 *
 * `PermissionsGuard` compares the codes with `AuthUser.permissions`, the
 * effective list (role defaults plus per-user overrides) recomputed on every
 * request, so a grant or revoke applies to tokens already issued.
 *
 * Do not combine it with `@Roles` on a store endpoint: both guards must pass,
 * so `RolesGuard` would still reject a granted user. Superadmin controllers use
 * both on purpose. The code for each handler is listed in
 * `common/permissions/route-permission-map.ts`.
 *
 * Example: `@RequirePermission('reports.sales')`
 */
export const RequirePermission = (...codes: string[]) => SetMetadata(REQUIRE_PERMISSION_KEY, codes);

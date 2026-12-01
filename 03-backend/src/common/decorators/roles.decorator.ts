import { SetMetadata } from '@nestjs/common';
import { UserRole } from '../../database/entities/enums.js';

export const ROLES_KEY = 'roles';

/**
 * Restricts an endpoint to the given roles, ignoring per-user permission
 * overrides. Used by the superadmin controllers only; store endpoints use
 * `@RequirePermission`.
 *
 * Example: `@Roles(UserRole.SUPERADMIN)`
 */
export const Roles = (...roles: UserRole[]) => SetMetadata(ROLES_KEY, roles);

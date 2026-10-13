import { SetMetadata } from '@nestjs/common';
import { UserRole } from '../../database/entities/enums.js';

export const ROLES_KEY = 'roles';

/**
 * Endpointni faqat berilgan rollarga ochadi.
 * Misol: `@Roles(UserRole.ADMIN, UserRole.MENEJER)`
 */
export const Roles = (...roles: UserRole[]) => SetMetadata(ROLES_KEY, roles);

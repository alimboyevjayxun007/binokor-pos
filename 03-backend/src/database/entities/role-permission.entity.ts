import { Entity, PrimaryColumn } from 'typeorm';
import { UserRole } from './enums.js';

/**
 * PRM-01 (ACCEPTANCE-2.md, A.5) — the default permissions of each role, as data.
 * `JwtStrategy.validate()` combines them with the per-user overrides and
 * `PermissionsGuard` enforces the result, so a row here decides who may call a
 * store endpoint. `role-permissions-consistency.spec.ts` keeps the table equal
 * to `common/permissions/default-role-matrix.ts`.
 *
 * Global (no `store_id`), therefore no RLS.
 */
@Entity('role_permissions')
export class RolePermission {
  @PrimaryColumn({ type: 'enum', enum: UserRole })
  role: UserRole;

  @PrimaryColumn({ type: 'varchar', length: 60 })
  permission_code: string;
}

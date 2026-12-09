import type { FindManyOptions } from 'typeorm';
import { UserRole } from '../database/entities/enums.js';
import { Warehouse } from '../database/entities/warehouse.entity.js';
import type { AuthUser } from './decorators/current-user.decorator.js';

/** The slice of `EntityManager` the scope lookup needs (a `DataSource` manager or a transaction manager). */
export interface WarehouseFinder {
  find(target: typeof Warehouse, options: FindManyOptions<Warehouse>): Promise<Pick<Warehouse, 'id'>[]>;
}

/**
 * ADR-12 — the warehouses a user is limited to.
 *
 * `null` = unrestricted (ADMIN, MENEJER, SOTUVCHI, SUPERADMIN). For OMBORCHI the
 * result is the list of warehouses of his store with `manager_id = user.id`; an
 * EMPTY list means "no managed warehouse" and the keeper sees nothing, never
 * "everything".
 *
 * `manager` must run under the caller's tenant context (any `DataSource` /
 * transaction manager used inside an HTTP request does), so RLS keeps the read
 * inside the caller's store; `store_id` is filtered explicitly as well.
 */
export async function resolveOwnWarehouseIds(
  manager: WarehouseFinder,
  user: Pick<AuthUser, 'id' | 'role' | 'storeId'>,
): Promise<number[] | null> {
  if (user.role !== UserRole.OMBORCHI) return null;
  if (user.storeId === null) return [];
  const rows = await manager.find(Warehouse, {
    where: { store_id: user.storeId, manager_id: user.id },
    select: { id: true },
    order: { id: 'ASC' },
  });
  return rows.map((row) => row.id);
}

/** True when the scope is unrestricted or contains the warehouse. */
export function isWarehouseInScope(scope: readonly number[] | null, warehouseId: number): boolean {
  return scope === null || scope.includes(warehouseId);
}

/**
 * SQL condition limiting `column` to the scope. The ids come from the database
 * (integers), so they are inlined; an empty scope yields `FALSE`.
 */
export function warehouseScopeSql(column: string, scope: readonly number[] | null): string {
  if (scope === null) return 'TRUE';
  const ids = scope.filter((id) => Number.isInteger(id));
  return ids.length === 0 ? 'FALSE' : `${column} IN (${ids.join(', ')})`;
}

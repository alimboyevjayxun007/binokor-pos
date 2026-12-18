/**
 * Default role -> permission matrix, mirroring the `role_permissions` seed in
 * `04-database/sql/01-schema.sql`. Used by the MSW mock of `GET /auth/me` and by
 * test fixtures only; production code never imports it.
 */
import type { UserRole } from '@/shared/types/domain';
import type { PermissionCode } from '@/shared/types/permissions';

const ALL: readonly UserRole[] = ['ADMIN', 'MENEJER', 'OMBORCHI', 'SOTUVCHI'];
const ADMIN: readonly UserRole[] = ['ADMIN'];
const MANAGERS: readonly UserRole[] = ['ADMIN', 'MENEJER'];
const SELLERS: readonly UserRole[] = ['ADMIN', 'MENEJER', 'SOTUVCHI'];
const STOCKERS: readonly UserRole[] = ['ADMIN', 'MENEJER', 'OMBORCHI'];
const PLATFORM: readonly UserRole[] = ['SUPERADMIN'];

const MATRIX: Record<PermissionCode, readonly UserRole[]> = {
  'categories.read': ALL,
  'categories.manage': MANAGERS,
  'units.read': ALL,
  'warehouses.read': ALL,
  'warehouses.manage': ADMIN,
  'suppliers.read': MANAGERS,
  'suppliers.manage': MANAGERS,
  'suppliers.payments.create': MANAGERS,
  'suppliers.statement.read': MANAGERS,
  'supplies.manage': MANAGERS,
  'products.read': ALL,
  'products.create': MANAGERS,
  'products.update': MANAGERS,
  'products.delete': MANAGERS,
  'stock.read': ALL,
  'stock_movements.read': ALL,
  'stock_movements.create': STOCKERS,
  'warehouse_transfers.manage': STOCKERS,
  'customers.read': SELLERS,
  'customers.create': SELLERS,
  'customers.update': SELLERS,
  'customers.delete': MANAGERS,
  'customers.anonymize': MANAGERS,
  'customers.payments.create': SELLERS,
  'orders.delivery_candidates.read': MANAGERS,
  'orders.read': ALL,
  'orders.create': SELLERS,
  'orders.update_status': MANAGERS,
  'orders.payments.create': SELLERS,
  'orders.delivery.assign': MANAGERS,
  'orders.delivery.complete': STOCKERS,
  'reports.dashboard': ALL,
  'reports.sales': MANAGERS,
  'reports.stock': MANAGERS,
  'reports.top_products': MANAGERS,
  'reports.abc': MANAGERS,
  'audit_logs.read': ['ADMIN', 'SUPERADMIN'],
  'cash_shifts.read': MANAGERS,
  'cash_shifts.current.read': SELLERS,
  'cash_shifts.open': SELLERS,
  'cash_shifts.close': SELLERS,
  'cash_shifts.force_close': ADMIN,
  'cash_registers.read': SELLERS,
  'cash_registers.manage': ADMIN,
  'stores.requisites.manage': ADMIN,
  'fiscal.offline_warnings.read': MANAGERS,
  'fiscal.status.read': SELLERS,
  'fiscal.retry': SELLERS,
  'shop_config.read': ALL,
  'users.manage': ADMIN,
  'platform.stores.manage': PLATFORM,
  'platform.users.manage': PLATFORM,
  'platform.permissions.manage': PLATFORM,
  'platform.audit.read': PLATFORM,
  'platform.tariffs.manage': PLATFORM,
  'platform.subscriptions.manage': PLATFORM,
  'subscription.read': MANAGERS,
  'subscription.pay': ADMIN,
};

/** Effective codes of a user with no overrides. */
export function rolePermissions(role: UserRole): PermissionCode[] {
  return (Object.keys(MATRIX) as PermissionCode[]).filter((code) => MATRIX[code].includes(role));
}

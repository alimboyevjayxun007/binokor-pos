import { UserRole } from '../../database/entities/enums.js';

const { ADMIN, MENEJER, OMBORCHI, SOTUVCHI, SUPERADMIN } = UserRole;

const ALL_STORE_ROLES = [ADMIN, MENEJER, OMBORCHI, SOTUVCHI] as const;
const MANAGEMENT = [ADMIN, MENEJER] as const;
const SALES = [ADMIN, MENEJER, SOTUVCHI] as const;
const WAREHOUSE = [ADMIN, MENEJER, OMBORCHI] as const;
const ADMIN_ONLY = [ADMIN] as const;
const PLATFORM = [SUPERADMIN] as const;

/**
 * Default role matrix (permission code -> roles), frozen from the `@Roles`
 * decorators that guarded the store endpoints before they were replaced by
 * `@RequirePermission` (docs/ishlar/PRM-RUXSATLAR.md B.1).
 *
 * `role_permissions` must equal this table exactly
 * (`role-permissions-consistency.spec.ts`). Changing a default grant means
 * changing the SQL seed and this constant together, on purpose.
 */
export const DEFAULT_ROLE_MATRIX: Readonly<Record<string, readonly UserRole[]>> = Object.freeze({
  'categories.read': ALL_STORE_ROLES,
  'categories.manage': MANAGEMENT,
  'units.read': ALL_STORE_ROLES,
  'warehouses.read': ALL_STORE_ROLES,
  'warehouses.manage': ADMIN_ONLY,
  'suppliers.read': MANAGEMENT,
  'suppliers.manage': MANAGEMENT,
  'suppliers.payments.create': MANAGEMENT,
  'suppliers.statement.read': MANAGEMENT,
  'supplies.manage': MANAGEMENT,
  'products.read': ALL_STORE_ROLES,
  'products.create': MANAGEMENT,
  'products.update': MANAGEMENT,
  'products.delete': MANAGEMENT,
  'stock.read': ALL_STORE_ROLES,
  'stock_movements.read': ALL_STORE_ROLES,
  'stock_movements.create': WAREHOUSE,
  'warehouse_transfers.manage': WAREHOUSE,
  'customers.read': SALES,
  'customers.create': SALES,
  'customers.update': SALES,
  'customers.delete': MANAGEMENT,
  'customers.anonymize': MANAGEMENT,
  'customers.payments.create': SALES,
  'orders.delivery_candidates.read': MANAGEMENT,
  'orders.read': ALL_STORE_ROLES,
  'orders.create': SALES,
  'orders.update_status': MANAGEMENT,
  'orders.payments.create': SALES,
  'orders.delivery.assign': MANAGEMENT,
  'orders.delivery.complete': WAREHOUSE,
  'reports.dashboard': ALL_STORE_ROLES,
  'reports.sales': MANAGEMENT,
  'reports.stock': MANAGEMENT,
  'reports.top_products': MANAGEMENT,
  'reports.abc': MANAGEMENT,
  'audit_logs.read': [ADMIN, SUPERADMIN],
  'cash_shifts.read': MANAGEMENT,
  'cash_shifts.current.read': SALES,
  'cash_shifts.open': SALES,
  'cash_shifts.close': SALES,
  'cash_shifts.force_close': ADMIN_ONLY,
  'cash_registers.read': SALES,
  'cash_registers.manage': ADMIN_ONLY,
  'fiscal.offline_warnings.read': MANAGEMENT,
  'fiscal.status.read': SALES,
  'fiscal.retry': SALES,
  'shop_config.read': ALL_STORE_ROLES,
  'subscription.read': MANAGEMENT,
  'subscription.pay': ADMIN_ONLY,
  'users.manage': ADMIN_ONLY,
  'stores.requisites.manage': ADMIN_ONLY,
  'platform.stores.manage': PLATFORM,
  'platform.users.manage': PLATFORM,
  'platform.permissions.manage': PLATFORM,
  'platform.audit.read': PLATFORM,
  'platform.tariffs.manage': PLATFORM,
  'platform.subscriptions.manage': PLATFORM,
});

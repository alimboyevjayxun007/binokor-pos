/**
 * Permission codes known to the backend (`docs/ishlar/PRM-RUXSATLAR.md` B.1,
 * seeded in `04-database/sql/01-schema.sql`). The union only guards against
 * typos — what a user may actually do comes from `GET /auth/me`.
 */
export type PermissionCode =
  | 'categories.read' | 'categories.manage'
  | 'units.read'
  | 'warehouses.read' | 'warehouses.manage'
  | 'suppliers.read' | 'suppliers.manage' | 'suppliers.payments.create' | 'suppliers.statement.read'
  | 'supplies.manage'
  | 'products.read' | 'products.create' | 'products.update' | 'products.delete'
  | 'stock.read' | 'stock_movements.read' | 'stock_movements.create'
  | 'warehouse_transfers.manage'
  | 'customers.read' | 'customers.create' | 'customers.update' | 'customers.delete'
  | 'customers.anonymize' | 'customers.payments.create'
  | 'orders.delivery_candidates.read' | 'orders.read' | 'orders.create' | 'orders.update_status'
  | 'orders.payments.create' | 'orders.delivery.assign' | 'orders.delivery.complete'
  | 'reports.dashboard' | 'reports.sales' | 'reports.stock' | 'reports.top_products'
  | 'reports.abc'
  | 'audit_logs.read'
  | 'cash_shifts.read' | 'cash_shifts.current.read' | 'cash_shifts.open' | 'cash_shifts.close'
  | 'cash_shifts.force_close'
  | 'cash_registers.read' | 'cash_registers.manage'
  | 'stores.requisites.manage'
  | 'fiscal.offline_warnings.read' | 'fiscal.status.read' | 'fiscal.retry'
  | 'shop_config.read'
  | 'users.manage'
  | 'platform.stores.manage' | 'platform.users.manage' | 'platform.permissions.manage'
  | 'platform.audit.read'
  | 'platform.tariffs.manage' | 'platform.subscriptions.manage'
  | 'subscription.read' | 'subscription.pay';

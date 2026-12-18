import type { Type } from '@nestjs/common';
import { UsersController } from '../../modules/users/users.controller.js';
import { CategoriesController } from '../../modules/categories/categories.controller.js';
import { UnitsController } from '../../modules/units/units.controller.js';
import { WarehousesController } from '../../modules/warehouses/warehouses.controller.js';
import { SuppliersController } from '../../modules/suppliers/suppliers.controller.js';
import { SuppliesController } from '../../modules/supplies/supplies.controller.js';
import { ProductsController } from '../../modules/products/products.controller.js';
import { StockController } from '../../modules/stock/stock.controller.js';
import { StockMovementsController } from '../../modules/stock/stock-movements.controller.js';
import { WarehouseTransfersController } from '../../modules/warehouse-transfers/warehouse-transfers.controller.js';
import { CustomersController } from '../../modules/customers/customers.controller.js';
import { OrdersController } from '../../modules/orders/orders.controller.js';
import { ReportsController } from '../../modules/reports/reports.controller.js';
import { AuditLogsController } from '../../modules/audit-logs/audit-logs.controller.js';
import { CashShiftsController } from '../../modules/cash-shifts/cash-shifts.controller.js';
import { FiscalController } from '../../modules/fiscal/fiscal.controller.js';
import { ShopConfigController } from '../../modules/shop-config/shop-config.controller.js';
import { StoreRequisitesController } from '../../modules/shop-config/store-requisites.controller.js';
import { CashRegistersController } from '../../modules/cash-registers/cash-registers.controller.js';
import { SubscriptionController } from '../../modules/subscription/subscription.controller.js';

export interface RoutePermissionEntry {
  controller: Type<unknown>;
  /** Controller sinfidagi metod nomi (HTTP yo'l EMAS — `role-permissions-consistency.spec.ts` `MetadataScanner` orqali bog'laydi). */
  handler: string;
  /** B.1 jadvalidagi ruxsat kodi (`docs/ishlar/PRM-RUXSATLAR.md`). */
  code: string;
}

/**
 * PRM-01/02 (ACCEPTANCE-2.md, A.5) — binds each controller handler (class and
 * method name) to its permission code from the B.1 table
 * (`docs/ishlar/PRM-RUXSATLAR.md`). The handler must carry exactly
 * `@RequirePermission(<code>)`; `role-permissions-consistency.spec.ts` enforces
 * that, together with the default role matrix (`default-role-matrix.ts`).
 *
 * Two entries stay undecorated and open to every role: `units.read` and
 * `shop_config.read` (SUPERADMIN needs them too). The self-service `auth.*`
 * routes are not listed: they act on the caller and have no permission code.
 */
export const ROUTE_PERMISSION_MAP: RoutePermissionEntry[] = [
  // users
  { controller: UsersController, handler: 'findAll', code: 'users.manage' },
  { controller: UsersController, handler: 'findOne', code: 'users.manage' },
  { controller: UsersController, handler: 'create', code: 'users.manage' },
  { controller: UsersController, handler: 'update', code: 'users.manage' },
  { controller: UsersController, handler: 'remove', code: 'users.manage' },

  // categories
  { controller: CategoriesController, handler: 'findAll', code: 'categories.read' },
  { controller: CategoriesController, handler: 'create', code: 'categories.manage' },
  { controller: CategoriesController, handler: 'update', code: 'categories.manage' },
  { controller: CategoriesController, handler: 'remove', code: 'categories.manage' },

  // units — undecorated, open to every role
  { controller: UnitsController, handler: 'findAll', code: 'units.read' },

  // warehouses
  { controller: WarehousesController, handler: 'findAll', code: 'warehouses.read' },
  { controller: WarehousesController, handler: 'findOne', code: 'warehouses.read' },
  { controller: WarehousesController, handler: 'create', code: 'warehouses.manage' },
  { controller: WarehousesController, handler: 'update', code: 'warehouses.manage' },
  { controller: WarehousesController, handler: 'remove', code: 'warehouses.manage' },

  // suppliers
  { controller: SuppliersController, handler: 'findAll', code: 'suppliers.read' },
  { controller: SuppliersController, handler: 'findOne', code: 'suppliers.read' },
  { controller: SuppliersController, handler: 'create', code: 'suppliers.manage' },
  { controller: SuppliersController, handler: 'update', code: 'suppliers.manage' },
  { controller: SuppliersController, handler: 'remove', code: 'suppliers.manage' },
  { controller: SuppliersController, handler: 'recordPayment', code: 'suppliers.payments.create' },
  { controller: SuppliersController, handler: 'statement', code: 'suppliers.statement.read' },

  // supplies
  { controller: SuppliesController, handler: 'findAll', code: 'supplies.manage' },
  { controller: SuppliesController, handler: 'findOne', code: 'supplies.manage' },
  { controller: SuppliesController, handler: 'create', code: 'supplies.manage' },

  // products
  { controller: ProductsController, handler: 'findLowStock', code: 'products.read' },
  { controller: ProductsController, handler: 'findByBarcode', code: 'products.read' },
  { controller: ProductsController, handler: 'findAll', code: 'products.read' },
  { controller: ProductsController, handler: 'findOne', code: 'products.read' },
  { controller: ProductsController, handler: 'create', code: 'products.create' },
  { controller: ProductsController, handler: 'update', code: 'products.update' },
  { controller: ProductsController, handler: 'remove', code: 'products.delete' },

  // stock
  { controller: StockController, handler: 'summary', code: 'stock.read' },
  { controller: StockController, handler: 'findAll', code: 'stock.read' },

  // stock-movements
  { controller: StockMovementsController, handler: 'findAll', code: 'stock_movements.read' },
  { controller: StockMovementsController, handler: 'create', code: 'stock_movements.create' },

  // warehouse-transfers
  { controller: WarehouseTransfersController, handler: 'findAll', code: 'warehouse_transfers.manage' },
  { controller: WarehouseTransfersController, handler: 'findOne', code: 'warehouse_transfers.manage' },
  { controller: WarehouseTransfersController, handler: 'create', code: 'warehouse_transfers.manage' },
  { controller: WarehouseTransfersController, handler: 'receive', code: 'warehouse_transfers.manage' },
  { controller: WarehouseTransfersController, handler: 'cancel', code: 'warehouse_transfers.manage' },

  // customers
  { controller: CustomersController, handler: 'findAll', code: 'customers.read' },
  { controller: CustomersController, handler: 'findOne', code: 'customers.read' },
  { controller: CustomersController, handler: 'create', code: 'customers.create' },
  { controller: CustomersController, handler: 'update', code: 'customers.update' },
  { controller: CustomersController, handler: 'remove', code: 'customers.delete' },
  { controller: CustomersController, handler: 'anonymize', code: 'customers.anonymize' },
  { controller: CustomersController, handler: 'payDebt', code: 'customers.payments.create' },

  // orders
  { controller: OrdersController, handler: 'deliveryCandidates', code: 'orders.delivery_candidates.read' },
  { controller: OrdersController, handler: 'findAll', code: 'orders.read' },
  { controller: OrdersController, handler: 'findOne', code: 'orders.read' },
  { controller: OrdersController, handler: 'create', code: 'orders.create' },
  { controller: OrdersController, handler: 'updateStatus', code: 'orders.update_status' },
  { controller: OrdersController, handler: 'addPayment', code: 'orders.payments.create' },
  { controller: OrdersController, handler: 'assignDelivery', code: 'orders.delivery.assign' },
  { controller: OrdersController, handler: 'completeDelivery', code: 'orders.delivery.complete' },

  // reports
  { controller: ReportsController, handler: 'dashboard', code: 'reports.dashboard' },
  { controller: ReportsController, handler: 'salesChart', code: 'reports.dashboard' },
  { controller: ReportsController, handler: 'sales', code: 'reports.sales' },
  { controller: ReportsController, handler: 'stock', code: 'reports.stock' },
  { controller: ReportsController, handler: 'topProducts', code: 'reports.top_products' },
  { controller: ReportsController, handler: 'abc', code: 'reports.abc' },

  // audit-logs — the same code for the store ADMIN and SUPERADMIN (AUD-02)
  { controller: AuditLogsController, handler: 'findAll', code: 'audit_logs.read' },

  // cash-shifts
  { controller: CashShiftsController, handler: 'findAll', code: 'cash_shifts.read' },
  { controller: CashShiftsController, handler: 'current', code: 'cash_shifts.current.read' },
  { controller: CashShiftsController, handler: 'open', code: 'cash_shifts.open' },
  { controller: CashShiftsController, handler: 'close', code: 'cash_shifts.close' },
  { controller: CashShiftsController, handler: 'forceClose', code: 'cash_shifts.force_close' },

  // cash-registers (ADR-13)
  { controller: CashRegistersController, handler: 'findAll', code: 'cash_registers.read' },
  { controller: CashRegistersController, handler: 'findOne', code: 'cash_registers.read' },
  { controller: CashRegistersController, handler: 'create', code: 'cash_registers.manage' },
  { controller: CashRegistersController, handler: 'update', code: 'cash_registers.manage' },
  { controller: CashRegistersController, handler: 'testPrint', code: 'cash_registers.manage' },

  // store requisites (ADR-13)
  { controller: StoreRequisitesController, handler: 'getRequisites', code: 'shop_config.read' },
  { controller: StoreRequisitesController, handler: 'updateRequisites', code: 'stores.requisites.manage' },

  // subscription (ADR-16)
  { controller: SubscriptionController, handler: 'current', code: 'subscription.read' },
  { controller: SubscriptionController, handler: 'tariffs', code: 'subscription.read' },
  { controller: SubscriptionController, handler: 'createInvoice', code: 'subscription.pay' },
  { controller: SubscriptionController, handler: 'invoices', code: 'subscription.read' },
  { controller: SubscriptionController, handler: 'createCard', code: 'subscription.pay' },
  { controller: SubscriptionController, handler: 'cardVerifyCode', code: 'subscription.pay' },
  { controller: SubscriptionController, handler: 'cardVerify', code: 'subscription.pay' },
  { controller: SubscriptionController, handler: 'payByCard', code: 'subscription.pay' },

  // fiscal
  { controller: FiscalController, handler: 'offlineWarnings', code: 'fiscal.offline_warnings.read' },
  { controller: FiscalController, handler: 'getStatus', code: 'fiscal.status.read' },
  { controller: FiscalController, handler: 'retry', code: 'fiscal.retry' },

  // shop-config — undecorated, open to every role
  { controller: ShopConfigController, handler: 'getReceiptConfig', code: 'shop_config.read' },
];

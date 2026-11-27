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

export interface RoutePermissionEntry {
  controller: Type<unknown>;
  /** Controller sinfidagi metod nomi (HTTP yo'l EMAS — `role-permissions-consistency.spec.ts` `MetadataScanner` orqali bog'laydi). */
  handler: string;
  /** B.1 jadvalidagi ruxsat kodi (`docs/ishlar/PRM-RUXSATLAR.md`). */
  code: string;
}

/**
 * PRM-01 (ACCEPTANCE-2.md, A.5) — har bir controller metodini (klass +
 * handler nomi) `docs/ishlar/PRM-RUXSATLAR.md` B.1 jadvalidagi ruxsat
 * koduga bog'laydi. `role-permissions-consistency.spec.ts` BU xaritadan
 * foydalanib, har bir qator uchun:
 *   1) `@Roles(...)` metadatasidan (Nest `Reflector.getAllAndOverride` —
 *      `RolesGuard` bilan AYNAN BIR XIL ustunlik qoidasi) "kutilgan rollar"ni
 *      hisoblaydi,
 *   2) DB'dagi `role_permissions WHERE permission_code = :code` natijasi
 *      bilan **to'plam sifatida** solishtiradi.
 * Ikkisi farqlansa (biri tuzatilib, ikkinchisi "unutilsa") — test QIZARADI
 * (E.1 xavfi, ACCEPTANCE-2.md/PRM-RUXSATLAR.md E bo'limi).
 *
 * `auth.*` (8 endpoint) ATAYLAB bu xaritada YO'Q — o'z-o'ziga xizmat
 * (self-service), rol tekshiruvi yo'q, ruxsat kodi TAYINLANMAYDI
 * (PRM-RUXSATLAR.md A.1 izohi).
 *
 * Jami: **70** qator (78 endpoint − 8 auth) — `docs/ishlar/
 * PRM-RUXSATLAR.md` A bo'limi bilan bir-ma'nolik moslikda.
 */
export const ROUTE_PERMISSION_MAP: RoutePermissionEntry[] = [
  // users — klass darajasida @Roles(ADMIN), barcha 5 metod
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

  // units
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

  // supplies — klass darajasida @Roles(ADMIN, MENEJER), barcha 3 metod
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

  // warehouse-transfers — klass darajasida @Roles(ADMIN, MENEJER, OMBORCHI), barcha 5 metod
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
  { controller: ReportsController, handler: 'sales', code: 'reports.sales' },
  { controller: ReportsController, handler: 'stock', code: 'reports.stock' },
  { controller: ReportsController, handler: 'topProducts', code: 'reports.top_products' },

  // audit-logs — klass darajasida @Roles(ADMIN, SUPERADMIN) (AUD-02,
  // ACCEPTANCE-2.md A.7). Ikkisi HAM bir xil `audit_logs.read` kodiga
  // yoziladi (`role_permissions`, `29-audit-superadmin-permission.sql`).
  { controller: AuditLogsController, handler: 'findAll', code: 'audit_logs.read' },

  // cash-shifts
  { controller: CashShiftsController, handler: 'findAll', code: 'cash_shifts.read' },
  { controller: CashShiftsController, handler: 'current', code: 'cash_shifts.current.read' },
  { controller: CashShiftsController, handler: 'open', code: 'cash_shifts.open' },
  { controller: CashShiftsController, handler: 'close', code: 'cash_shifts.close' },
  { controller: CashShiftsController, handler: 'forceClose', code: 'cash_shifts.force_close' },

  // fiscal
  { controller: FiscalController, handler: 'offlineWarnings', code: 'fiscal.offline_warnings.read' },
  { controller: FiscalController, handler: 'getStatus', code: 'fiscal.status.read' },
  { controller: FiscalController, handler: 'retry', code: 'fiscal.retry' },

  // shop-config — @Roles YO'Q (barcha autentifikatsiyadan o'tgan rolga ochiq)
  { controller: ShopConfigController, handler: 'getReceiptConfig', code: 'shop_config.read' },
];

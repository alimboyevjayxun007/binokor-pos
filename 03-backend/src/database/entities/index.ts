/** Barcha entity'lar — TypeORM konfiguratsiyasi va modullar shu yerdan oladi. */
export * from './enums.js';
export * from './numeric.transformer.js';
export * from './store.entity.js';
export * from './user-store.entity.js';
export * from './user.entity.js';
export * from './category.entity.js';
export * from './unit.entity.js';
export * from './supplier.entity.js';
export * from './warehouse.entity.js';
export * from './product.entity.js';
export * from './stock.entity.js';
export * from './stock-movement.entity.js';
export * from './customer.entity.js';
export * from './order.entity.js';
export * from './order-item.entity.js';
export * from './payment.entity.js';
export * from './audit-log.entity.js';
export * from './unit-conversion.entity.js';
export * from './product-price.entity.js';
export * from './supply.entity.js';
export * from './supply-item.entity.js';
export * from './supplier-payment.entity.js';
export * from './warehouse-transfer.entity.js';
export * from './warehouse-transfer-item.entity.js';
export * from './fiscal-receipt.entity.js';
export * from './cash-register.entity.js';
export * from './cash-shift.entity.js';
export * from './permission.entity.js';
export * from './role-permission.entity.js';
export * from './user-permission.entity.js';
export * from './tariff.entity.js';
export * from './store-subscription.entity.js';
export * from './subscription-invoice.entity.js';
export * from './payme-transaction.entity.js';

import { Store } from './store.entity.js';
import { UserStore } from './user-store.entity.js';
import { User } from './user.entity.js';
import { Category } from './category.entity.js';
import { Unit } from './unit.entity.js';
import { Supplier } from './supplier.entity.js';
import { Warehouse } from './warehouse.entity.js';
import { Product } from './product.entity.js';
import { Stock } from './stock.entity.js';
import { StockMovement } from './stock-movement.entity.js';
import { Customer } from './customer.entity.js';
import { Order } from './order.entity.js';
import { OrderItem } from './order-item.entity.js';
import { Payment } from './payment.entity.js';
import { AuditLog } from './audit-log.entity.js';
import { UnitConversion } from './unit-conversion.entity.js';
import { ProductPrice } from './product-price.entity.js';
import { Supply } from './supply.entity.js';
import { SupplyItem } from './supply-item.entity.js';
import { SupplierPayment } from './supplier-payment.entity.js';
import { WarehouseTransfer } from './warehouse-transfer.entity.js';
import { WarehouseTransferItem } from './warehouse-transfer-item.entity.js';
import { FiscalReceipt } from './fiscal-receipt.entity.js';
import { CashRegister } from './cash-register.entity.js';
import { CashShift } from './cash-shift.entity.js';
import { Permission } from './permission.entity.js';
import { RolePermission } from './role-permission.entity.js';
import { UserPermission } from './user-permission.entity.js';
import { Tariff } from './tariff.entity.js';
import { StoreSubscription } from './store-subscription.entity.js';
import { SubscriptionInvoice } from './subscription-invoice.entity.js';
import { PaymeTransaction } from './payme-transaction.entity.js';

/**
 * YAGONA entity ro'yxati — TypeORM konfiguratsiyasi (`app.module.ts`) VA
 * mustaqil `DataSource` ishlatadigan standalone skriptlar (`seed.ts`,
 * `audit-prune.ts`, `fiscal-retry.ts`) BIR XIL massivdan foydalanishi SHART.
 *
 * Tester (2026-11-14/15, yakuniy jonli sinov, 2-band): `fiscal-retry.ts` va
 * `audit-prune.ts`dagi qo'lda yozilgan `entities:` ro'yxatlari ESKIRGAN edi
 * (`Supply`/`SupplyItem`/`SupplierPayment`/`WarehouseTransfer`/
 * `WarehouseTransferItem`/`ProductPrice`/`UnitConversion`/`CashShift` yo'q
 * edi, lekin `Supplier` ularga `@OneToMany` bilan bog'langan) — natijada
 * ikkala skript ham `TypeORMError: Entity metadata ... was not found` bilan
 * ishga tushgan zahoti qulardi. Yangi entity qo'shilganda faqat SHU
 * massivga (va yuqoridagi `export *` qatoriga) qo'shish kifoya — drift
 * endi mumkin emas, chunki uni ishlatuvchilarning hech biri o'z nusxasini
 * saqlamaydi.
 */
export const ALL_ENTITIES = [
  Store, UserStore,
  User, Category, Unit, Supplier, Warehouse, Product,
  Stock, StockMovement, Customer, Order, OrderItem, Payment,
  AuditLog, UnitConversion, ProductPrice,
  Supply, SupplyItem, SupplierPayment, WarehouseTransfer, WarehouseTransferItem,
  FiscalReceipt,
  CashRegister, CashShift,
  Permission, RolePermission, UserPermission,
  Tariff, StoreSubscription, SubscriptionInvoice, PaymeTransaction,
];

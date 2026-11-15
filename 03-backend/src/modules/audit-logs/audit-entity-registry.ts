import type { EntityTarget, ObjectLiteral } from 'typeorm';
import {
  Category, Customer, Order, Product, StockMovement, Supplier, Supply, Unit, User, Warehouse,
  WarehouseTransfer,
} from '../../database/entities/index.js';

/**
 * SYS-02 — URL prefiksidan (marshrut birinchi segmenti) TypeORM entity
 * sinfiga UMUMIY (generic) xarita.
 *
 * `AuditInterceptor` shu xaritadan foydalanib, `old_value`/`new_value` uchun
 * yozuvni to'g'ridan-to'g'ri bazadan o'qiydi — har bir modul servisiga
 * (`products.service.ts`, `customers.service.ts` va h.k.) alohida tegmasdan.
 * Yangi mutatsion endpoint qo'shilganda shu yerga bitta qator qo'shish
 * kifoya.
 */
export const AUDIT_ENTITY_REGISTRY: Record<string, EntityTarget<ObjectLiteral>> = {
  products: Product,
  customers: Customer,
  orders: Order,
  suppliers: Supplier,
  users: User,
  categories: Category,
  warehouses: Warehouse,
  'stock-movements': StockMovement,
  units: Unit,
  supplies: Supply,
  'warehouse-transfers': WarehouseTransfer,
};

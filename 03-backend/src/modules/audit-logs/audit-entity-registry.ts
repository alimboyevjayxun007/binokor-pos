import type { EntityTarget, ObjectLiteral } from 'typeorm';
import {
  Category, Customer, Order, Product, StockMovement, Store, Supplier, Supply, Unit, User, UserPermission,
  Warehouse, WarehouseTransfer,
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
  // PRM-04 (ACCEPTANCE-2.md) — `users` KALITIGA QO'SHILMAYDI (foydalanuvchi
  // profilining o'zi emas, ruxsat OVERRIDE qatori), ALOHIDA `'permissions'`
  // kaliti bilan. `SuperadminPermissionsService` `PERMISSION_GRANTED`/
  // `PERMISSION_REVOKED` (PATCH, aniq GRANT/DENY) / `PERMISSION_RESET`
  // (DELETE, standart holatga qaytarish — nachalnik ko'rigi, 2026-11-25:
  // bu uchinchisi ILGARI xato ravishda `PERMISSION_REVOKED` deb yozilardi)
  // audit yozuvini TO'G'RIDAN-TO'G'RI (`CUSTOMER_ANONYMIZED` bilan bir xil
  // naqsh, `customers.service.ts`) `entity: 'permissions'` bilan yozadi —
  // bu registr yozuvi shu nom bilan KELISHGANLIKNI ta'minlaydi (va
  // kelajakda shu yo'lga avtomatik snapshot kerak bo'lsa, tayyor turadi).
  permissions: UserPermission,
  // AUD-03 (ACCEPTANCE-2.md, A.7) — SA ishchisi qoldirgan ochiq band
  // yopildi: `/superadmin/*` yo'llari ILGARI bu registrda UMUMAN YO'Q edi
  // (birinchi segment `superadmin` registr kaliti sifatida ISHLATILMAYDI —
  // `AuditInterceptor.parsePath()` endi nested superadmin yo'llar uchun
  // qo'shma kalit, `superadmin/<sub-resurs>`, hisoblaydi). DIQQAT — bu
  // yozuvlar HALI snapshot-asosli diff BERMAYDI (ichki id ikkinchi
  // segmentdan OLDIN emas, KEYIN keladi — `pathEntityId` doim `null`
  // qoladi), FAQAT tozalangan fallback (`new_value` — javob tanasidan)
  // ishlaydi. Snapshot diffga o'tish — ALOHIDA, bu band doirasidan
  // tashqarida qoladigan kengaytma (xavfi — noto'g'ri entity_id bilan
  // yolg'on diff o'qish).
  'superadmin/stores': Store,
  'superadmin/users': User,
};

/**
 * B.4.2 (SA-PANEL-SPEC.md) — 50 ta ruxsat kodini (`PRM-RUXSATLAR.md` B.1
 * jadvali) modul guruhlariga ajratish va "xavfli ruxsatlar" ro'yxati.
 *
 * `Permission` entity'sida (`03-backend/.../permission.entity.ts`) guruh
 * maydoni YO'Q — faqat `code`/`description`. Guruhlash shuning uchun
 * FRONTEND tomonida, kod prefiksidan (`<resurs>.<amal>`) chiqariladi —
 * `PRM-RUXSATLAR.md` B.1 jadvalidagi nomlash sxemasiga mos.
 */
const GROUP_BY_PREFIX: Record<string, string> = {
  products: 'Mahsulotlar',
  categories: 'Mahsulotlar',
  stock: 'Ombor',
  stock_movements: 'Ombor',
  warehouses: 'Ombor',
  warehouse_transfers: 'Ombor',
  units: 'Ombor',
  customers: 'Mijozlar',
  orders: 'Sotuvlar',
  suppliers: "Ta'minotchilar",
  supplies: "Ta'minotchilar",
  reports: 'Hisobotlar',
  cash_shifts: 'Kassa',
  cash_registers: 'Kassa',
  stores: 'Boshqa',
  fiscal: 'Fiskal',
  users: 'Foydalanuvchilar',
  audit_logs: 'Audit',
  shop_config: 'Boshqa',
  platform: 'Platforma',
};

/** `products.view_purchase_price` → `products` */
function prefixOf(code: string): string {
  return code.split('.')[0] ?? code;
}

export function permissionGroupLabel(code: string): string {
  return GROUP_BY_PREFIX[prefixOf(code)] ?? 'Boshqa';
}

/** Guruh ko'rsatish tartibi — B.4.2dagi ro'yxat bilan BIR XIL. */
export const PERMISSION_GROUP_ORDER = [
  'Mahsulotlar', 'Ombor', 'Mijozlar', 'Sotuvlar', "Ta'minotchilar",
  'Hisobotlar', 'Kassa', 'Fiskal', 'Foydalanuvchilar', 'Audit', 'Platforma', 'Boshqa',
];

/**
 * B.4.2 — "Xavfli ruxsatlar" bo'limi: ularni ON qilishdan oldin
 * `ConfirmModal` so'raladi. `products.view_purchase_price`/
 * `customers.view_contact`/`reports.financial` HOZIRCHA 50 kodlik
 * katalogda YO'Q (`PRM-RUXSATLAR.md` B.2 — PRM-09 backlog, "SONGA
 * QO'SHILMAYDI") — shuning uchun ularni ro'yxatga qo'yish ZARARSIZ
 * (bugun hech qanday kod bilan mos kelmaydi, kelajakda PRM-09 shu
 * kodlarni qo'shsa, UI AVTOMATIK ularni ham "xavfli" deb belgilaydi,
 * qo'shimcha frontend o'zgarish talab qilinmaydi).
 */
export const SENSITIVE_PERMISSION_CODES = new Set([
  'products.view_purchase_price',
  'reports.financial',
  'orders.payments.create',
  'audit_logs.read',
  'customers.view_contact',
]);

export function isSensitivePermission(code: string): boolean {
  return SENSITIVE_PERMISSION_CODES.has(code);
}

/**
 * The backend rejects per-user overrides for platform codes and for the two
 * reference reads every store employee needs.
 */
const LOCKED_PERMISSION_CODES = new Set(['units.read', 'shop_config.read']);

export function isOverridablePermission(code: string): boolean {
  return prefixOf(code) !== 'platform' && !LOCKED_PERMISSION_CODES.has(code);
}

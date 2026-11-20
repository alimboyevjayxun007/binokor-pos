/**
 * BINOKOR — demo ma'lumotlar bilan to'ldirish (seed) skripti.
 *
 * Mustaqil ishga tushadi — NestJS ilovasini ko'tarmasdan TypeORM `DataSource`
 * to'g'ridan-to'g'ri yaratiladi, ulanish parametrlari `.env` fayldan olinadi.
 *
 * Ma'lumotlar `docs/LOYIHA-BRIEF.md` 9-bo'limi va 2-bosqichda yozilgan
 * `02-frontend/src/mocks/db.ts` dagi `PRODUCT_SEED` / `CUSTOMER_SEED` va
 * boshqa massivlardan AYNAN ko'chirilgan — shunda frontend mock bilan
 * haqiqiy baza bir xil ko'rinadi.
 *
 * Ishga tushirish:
 *   npm run build
 *   npm run seed            → faqat ogohlantirish chiqaradi, hech narsa o'chirmaydi
 *   npm run seed -- --force → bazani tozalab, demo ma'lumotlarni qayta yozadi
 *
 * `--force` bayrog'isiz skript BAZAGA TEGMAYDI — faqat ogohlantirish chiqarib
 * to'xtaydi, chunki `TRUNCATE ... CASCADE` qaytarib bo'lmaydigan amal.
 */
import "reflect-metadata";
import { DataSource } from "typeorm";
import type { EntityManager, QueryDeepPartialEntity } from "typeorm";
import bcrypt from "bcrypt";

import {
  User, UserRole, Category, Unit, Supplier, Warehouse, Product, Stock,
  StockMovement, MovementType, MovementReference, Customer, CustomerType,
  Order, OrderStatus, PaymentStatus, OrderItem, Payment, PaymentMethod,
  ALL_ENTITIES, Store, UserStore,
} from "./entities/index.js";
import { withSuperadminContext } from "./with-superadmin-context.js";

/**
 * MT-01/MT-08/MT-10 (ACCEPTANCE-2.md) — Bosqich-1'da BITTA do'kon
 * ("Asosiy do'kon") bor; seed BARCHA demo ma'lumotni shu do'konga
 * biriktiradi. ID QATTIQ KODLANMAYDI — nom orqali topiladi/yaratiladi
 * (`stores` jadvali `TRUNCATE ALL_TABLES`ga KIRMAYDI — tenancy
 * infratuzilmasi demo-qayta-yozishda SAQLANADI).
 */
const MAIN_STORE_NAME = "Asosiy do'kon";

async function resolveOrCreateMainStoreId(manager: EntityManager): Promise<number> {
  const existing = await manager.getRepository(Store).findOneBy({ name: MAIN_STORE_NAME });
  if (existing) return existing.id;
  const created = await manager.getRepository(Store).save(
    manager.getRepository(Store).create({ name: MAIN_STORE_NAME }),
  );
  return created.id;
}

/* ===================================================================== */
/* 0. `--force` tasdig'i — bazani tozalashdan oldin MAJBURIY              */
/* ===================================================================== */

const FORCE_FLAG = process.argv.includes("--force");
if (!FORCE_FLAG) {
  console.warn(
    [
      "",
      "OGOHLANTIRISH: bu skript `binokor_db` bazasidagi BARCHA jadvallarni",
      "TRUNCATE ... RESTART IDENTITY CASCADE bilan butunlay tozalaydi, so'ngra",
      "demo ma'lumotlarni qaytadan yozadi. Bu QAYTARIB BO'LMAYDIGAN amal.",
      "",
      "Davom etish uchun --force bayrog'i bilan ishga tushiring:",
      "  node --env-file=.env dist/database/seed.js --force",
      "",
    ].join("\n"),
  );
  process.exit(1);
}

/* ===================================================================== */
/* 1. Determinatsiyalangan tasodifiy sonlar — frontend mock (db.ts) dagi */
/*    mulberry32 naqshi, seed = 2026. Har safar bir xil natija chiqadi.  */
/* ===================================================================== */

function createRandom(seed: number): () => number {
  let a = seed;
  return () => {
    a |= 0;
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

const rand = createRandom(2026);
const randInt = (min: number, max: number): number => min + Math.floor(rand() * (max - min + 1));

function pick<T>(items: readonly T[]): T {
  const item = items[randInt(0, items.length - 1)];
  if (item === undefined) throw new Error("pick(): bo'sh ro'yxatdan tanlab bo'lmaydi");
  return item;
}

/** Barcha sanalar «bugun» ga nisbatan hisoblanadi. */
const TODAY = new Date();
function daysAgo(n: number, hour = 10, minute = 0): Date {
  const d = new Date(TODAY);
  d.setDate(d.getDate() - n);
  d.setHours(hour, minute, 0, 0);
  return d;
}

function slugify(value: string): string {
  return value
    .toLowerCase()
    .replace(/[‘’']/g, "")
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "");
}

/* ===================================================================== */
/* 2. O'lchov birliklari — brief 4.3                                     */
/* ===================================================================== */

interface UnitRow { id: number; name: string; short_name: string }

const UNIT_ROWS: UnitRow[] = [
  { id: 1, name: "dona", short_name: "dona" },
  { id: 2, name: "kilogramm", short_name: "kg" },
  { id: 3, name: "kvadrat metr", short_name: "m²" },
  { id: 4, name: "kub metr", short_name: "m³" },
  { id: 5, name: "qop", short_name: "qop" },
  { id: 6, name: "tonna", short_name: "t" },
  { id: 7, name: "metr", short_name: "m" },
  { id: 8, name: "litr", short_name: "l" },
];

/* ===================================================================== */
/* 3. Foydalanuvchilar — brief 9-bo'lim (parol hammasida bir xil)        */
/* ===================================================================== */

const DEMO_PASSWORD = "Parol123!";
const BCRYPT_ROUNDS = 10;

interface UserRow {
  id: number;
  full_name: string;
  email: string;
  password_hash: string;
  role: UserRole;
  phone: string;
  is_active: boolean;
  created_at: Date;
  updated_at: Date;
}

/* ===================================================================== */
/* 4. Kategoriyalar — ierarxik, 8 ildiz + 23 ichki (brief 9-bo'lim)       */
/* ===================================================================== */

const CATEGORY_TREE: Array<[string, string[]]> = [
  ["Qurilish aralashmalari", ["Sement", "Gips", "Qum-shag'al"]],
  ["G‘isht va bloklar", ["Pishiq g‘isht", "Gazoblok", "Keramzit blok"]],
  ["Metall buyumlar", ["Armatura", "Profil quvur", "Mix"]],
  ["Yog‘och materiallar", ["Taxta", "Brus", "Fanera"]],
  ["Tom yopish", ["Shifer", "Metalloprofil", "Soft tom"]],
  ["Pardozlash", ["Bo‘yoq", "Shpaklyovka", "Kafel"]],
  ["Izolyatsiya", ["Penoplast", "Mineral vata"]],
  ["Sanitariya-texnika", ["Quvur", "Kran", "Fitting"]],
];

interface CategoryRow {
  id: number;
  name: string;
  slug: string;
  parent_id: number | null;
  description: null;
  created_at: Date;
}

const CATEGORY_ROWS: CategoryRow[] = [];
{
  let id = 1;
  for (const [parentName, children] of CATEGORY_TREE) {
    const parentId = id++;
    CATEGORY_ROWS.push({
      id: parentId, name: parentName, slug: slugify(parentName),
      parent_id: null, description: null, created_at: daysAgo(270),
    });
    for (const childName of children) {
      CATEGORY_ROWS.push({
        id: id++, name: childName, slug: slugify(`${parentName}-${childName}`),
        parent_id: parentId, description: null, created_at: daysAgo(270),
      });
    }
  }
}

function categoryIdByName(name: string): number {
  const found = CATEGORY_ROWS.find((c) => c.name === name);
  if (!found) throw new Error(`Kategoriya topilmadi: ${name}`);
  return found.id;
}

/* ===================================================================== */
/* 5. Yetkazib beruvchilar — brief 9-bo'lim                               */
/* ===================================================================== */

interface SupplierRow {
  id: number; name: string; contact_person: string; phone: string; email: string;
  address: string; inn: string; is_active: boolean; created_at: Date;
}

const SUPPLIER_ROWS: SupplierRow[] = [
  { id: 1, name: "Qizilqum Sement AJ", contact_person: "Rahmonov Ulug‘bek", phone: "+998712001455", email: "info@qizilqumsement.uz", address: "Navoiy viloyati, Navbahor tumani", inn: "201456783", is_active: true, created_at: daysAgo(268) },
  { id: 2, name: "Toshkent Metall Zavodi", contact_person: "Yusupov Alisher", phone: "+998712150820", email: "sales@tmz.uz", address: "Toshkent, Bektemir tumani", inn: "203558741", is_active: true, created_at: daysAgo(266) },
  { id: 3, name: "Angren Gazoblok MChJ", contact_person: "Ismoilov Jasur", phone: "+998712347109", email: "angren.blok@mail.uz", address: "Toshkent viloyati, Angren shahri", inn: "205944125", is_active: true, created_at: daysAgo(262) },
  { id: 4, name: "Yog‘och Savdo MChJ", contact_person: "Nazarov Shuhrat", phone: "+998712443618", email: "yogochsavdo@mail.uz", address: "Toshkent, Sergeli tumani", inn: "207120564", is_active: true, created_at: daysAgo(255) },
  { id: 5, name: "Pardoz Plus MChJ", contact_person: "Sobirova Gulnora", phone: "+998712674192", email: "pardozplus@mail.uz", address: "Toshkent, Chilonzor tumani", inn: "209477803", is_active: true, created_at: daysAgo(250) },
];

/* ===================================================================== */
/* 6. Omborlar — brief 9-bo'lim                                          */
/* ===================================================================== */

interface WarehouseRow {
  id: number; name: string; address: string; manager_id: number; is_active: boolean; created_at: Date;
}

const WAREHOUSE_ROWS: WarehouseRow[] = [
  { id: 1, name: "Markaziy ombor", address: "Toshkent, Sergeli tumani, Yangi Sergeli ko‘chasi 14", manager_id: 3, is_active: true, created_at: daysAgo(270) },
  { id: 2, name: "Yunusobod filiali", address: "Toshkent, Yunusobod tumani, Amir Temur shoh ko‘chasi 108", manager_id: 3, is_active: true, created_at: daysAgo(210) },
  { id: 3, name: "Chilonzor filiali", address: "Toshkent, Chilonzor tumani, Bunyodkor shoh ko‘chasi 42", manager_id: 2, is_active: true, created_at: daysAgo(160) },
];

/* ===================================================================== */
/* 7. Mahsulotlar — 48 ta real qurilish materiali                        */
/*    (`02-frontend/src/mocks/db.ts` dagi PRODUCT_SEED dan AYNAN)         */
/* ===================================================================== */

interface ProductSeed {
  sku: string; name: string; category: string; unit: number; supplier: number;
  purchase: number; sale: number; min: number; description: string | null;
}

const PRODUCT_SEED: ProductSeed[] = [
  { sku: "SM-M400-50", name: "Sement M400 50kg qop", category: "Sement", unit: 5, supplier: 1, purchase: 41_000, sale: 48_000, min: 100, description: "Portlandsement M400, umumqurilish ishlari uchun. Qop og'irligi 50 kg. Saqlash muddati — ishlab chiqarilgan kundan 60 kun." },
  { sku: "SM-M500-50", name: "Sement M500 50kg qop", category: "Sement", unit: 5, supplier: 1, purchase: 47_000, sale: 55_000, min: 80, description: null },
  { sku: "SM-BOZ-25", name: "Oq sement 25kg qop", category: "Sement", unit: 5, supplier: 1, purchase: 62_000, sale: 74_000, min: 30, description: null },
  { sku: "GP-G5-30", name: "Gips G-5 30kg qop", category: "Gips", unit: 5, supplier: 5, purchase: 26_000, sale: 32_000, min: 40, description: null },
  { sku: "GP-ALB-30", name: "Alebastr 30kg qop", category: "Gips", unit: 5, supplier: 5, purchase: 21_000, sale: 27_000, min: 40, description: null },
  { sku: "QM-YUV-01", name: "Qum (yuvilgan)", category: "Qum-shag'al", unit: 4, supplier: 1, purchase: 150_000, sale: 180_000, min: 50, description: null },
  { sku: "QM-ODD-01", name: "Qum (oddiy)", category: "Qum-shag'al", unit: 4, supplier: 1, purchase: 120_000, sale: 145_000, min: 50, description: null },
  { sku: "SH-520-01", name: "Shag'al 5-20 mm", category: "Qum-shag'al", unit: 4, supplier: 1, purchase: 165_000, sale: 198_000, min: 40, description: null },
  { sku: "GS-M150-01", name: "Pishiq g'isht M150", category: "Pishiq g‘isht", unit: 1, supplier: 3, purchase: 980, sale: 1_200, min: 20_000, description: null },
  { sku: "GS-M100-01", name: "Pishiq g'isht M100", category: "Pishiq g‘isht", unit: 1, supplier: 3, purchase: 850, sale: 1_050, min: 20_000, description: null },
  { sku: "GS-OBL-01", name: "Oblitsovka g'isht", category: "Pishiq g‘isht", unit: 1, supplier: 3, purchase: 1_650, sale: 2_050, min: 8_000, description: null },
  { sku: "GB-630200", name: "Gazoblok 600×300×200", category: "Gazoblok", unit: 1, supplier: 3, purchase: 23_500, sale: 28_000, min: 300, description: null },
  { sku: "GB-630100", name: "Gazoblok 600×300×100", category: "Gazoblok", unit: 1, supplier: 3, purchase: 13_000, sale: 16_000, min: 300, description: null },
  { sku: "KB-390190", name: "Keramzit blok 390×190×188", category: "Keramzit blok", unit: 1, supplier: 3, purchase: 9_800, sale: 12_500, min: 500, description: null },
  { sku: "AR-A500-12", name: "Armatura A500C ⌀12", category: "Armatura", unit: 7, supplier: 2, purchase: 12_200, sale: 14_500, min: 1_000, description: null },
  { sku: "AR-A500-10", name: "Armatura A500C ⌀10", category: "Armatura", unit: 7, supplier: 2, purchase: 9_400, sale: 11_300, min: 1_000, description: null },
  { sku: "AR-A500-16", name: "Armatura A500C ⌀16", category: "Armatura", unit: 7, supplier: 2, purchase: 20_800, sale: 24_600, min: 600, description: null },
  { sku: "AR-A500-08", name: "Armatura A500C ⌀8", category: "Armatura", unit: 7, supplier: 2, purchase: 6_200, sale: 7_600, min: 1_200, description: null },
  { sku: "PR-QUV-50", name: "Profil quvur 50×50×2", category: "Profil quvur", unit: 7, supplier: 2, purchase: 32_000, sale: 38_000, min: 800, description: null },
  { sku: "PR-QUV-40", name: "Profil quvur 40×40×2", category: "Profil quvur", unit: 7, supplier: 2, purchase: 25_500, sale: 30_500, min: 800, description: null },
  { sku: "PR-QUV-20", name: "Profil quvur 20×20×1,5", category: "Profil quvur", unit: 7, supplier: 2, purchase: 11_800, sale: 14_200, min: 1_000, description: null },
  { sku: "MX-100-01", name: "Mix 100 mm (1 kg)", category: "Mix", unit: 2, supplier: 2, purchase: 14_500, sale: 18_000, min: 200, description: null },
  { sku: "MX-070-01", name: "Mix 70 mm (1 kg)", category: "Mix", unit: 2, supplier: 2, purchase: 14_000, sale: 17_500, min: 200, description: null },
  { sku: "TX-25X150", name: "Taxta 25×150×6000", category: "Taxta", unit: 1, supplier: 4, purchase: 78_000, sale: 95_000, min: 150, description: null },
  { sku: "TX-40X150", name: "Taxta 40×150×6000", category: "Taxta", unit: 1, supplier: 4, purchase: 124_000, sale: 148_000, min: 100, description: null },
  { sku: "BR-100100", name: "Brus 100×100×6000", category: "Brus", unit: 1, supplier: 4, purchase: 196_000, sale: 232_000, min: 60, description: null },
  { sku: "BR-050100", name: "Brus 50×100×6000", category: "Brus", unit: 1, supplier: 4, purchase: 103_000, sale: 124_000, min: 80, description: null },
  { sku: "FN-18MM-01", name: "Fanera 18 mm (1525×1525)", category: "Fanera", unit: 1, supplier: 4, purchase: 168_000, sale: 198_000, min: 50, description: null },
  { sku: "FN-12MM-01", name: "Fanera 12 mm (1525×1525)", category: "Fanera", unit: 1, supplier: 4, purchase: 122_000, sale: 146_000, min: 50, description: null },
  { sku: "SH-8TLQ-01", name: "Shifer 8 to'lqinli", category: "Shifer", unit: 1, supplier: 5, purchase: 52_000, sale: 62_000, min: 50, description: null },
  { sku: "SH-7TLQ-01", name: "Shifer 7 to'lqinli", category: "Shifer", unit: 1, supplier: 5, purchase: 46_000, sale: 55_000, min: 50, description: null },
  { sku: "MP-C8-050", name: "Metalloprofil C8 (0,5 mm)", category: "Metalloprofil", unit: 3, supplier: 2, purchase: 68_000, sale: 82_000, min: 200, description: null },
  { sku: "MP-C21-05", name: "Metalloprofil C21 (0,5 mm)", category: "Metalloprofil", unit: 3, supplier: 2, purchase: 74_000, sale: 89_000, min: 200, description: null },
  { sku: "ST-BIT-01", name: "Soft tom (bitum cherepitsa)", category: "Soft tom", unit: 3, supplier: 5, purchase: 58_000, sale: 72_000, min: 150, description: null },
  { sku: "BY-VD-20L", name: "Suvemulsion bo'yoq 20 l", category: "Bo‘yoq", unit: 1, supplier: 5, purchase: 152_000, sale: 185_000, min: 60, description: null },
  { sku: "BY-FAS-20", name: "Fasad bo'yog'i 20 l", category: "Bo‘yoq", unit: 1, supplier: 5, purchase: 198_000, sale: 240_000, min: 40, description: null },
  { sku: "BY-EMAL-3", name: "PF-115 emal 3 kg", category: "Bo‘yoq", unit: 1, supplier: 5, purchase: 56_000, sale: 70_000, min: 80, description: null },
  { sku: "SP-START-25", name: "Shpaklyovka Start 25 kg", category: "Shpaklyovka", unit: 5, supplier: 5, purchase: 38_000, sale: 47_000, min: 100, description: null },
  { sku: "SP-FINISH-25", name: "Shpaklyovka Finish 25 kg", category: "Shpaklyovka", unit: 5, supplier: 5, purchase: 44_000, sale: 54_000, min: 100, description: null },
  { sku: "KF-3060-01", name: "Kafel 30×60 (devor)", category: "Kafel", unit: 3, supplier: 5, purchase: 64_000, sale: 79_000, min: 150, description: null },
  { sku: "KF-6060-01", name: "Keramogranit 60×60 (pol)", category: "Kafel", unit: 3, supplier: 5, purchase: 96_000, sale: 118_000, min: 120, description: null },
  { sku: "PN-50MM-01", name: "Penoplast 50 mm", category: "Penoplast", unit: 3, supplier: 5, purchase: 19_500, sale: 24_000, min: 40, description: null },
  { sku: "PN-30MM-01", name: "Penoplast 30 mm", category: "Penoplast", unit: 3, supplier: 5, purchase: 13_000, sale: 16_500, min: 60, description: null },
  { sku: "MV-100MM-1", name: "Mineral vata 100 mm", category: "Mineral vata", unit: 3, supplier: 5, purchase: 27_000, sale: 34_000, min: 80, description: null },
  { sku: "QV-PP-20", name: "Polipropilen quvur ⌀20", category: "Quvur", unit: 7, supplier: 5, purchase: 7_800, sale: 9_800, min: 500, description: null },
  { sku: "QV-PP-32", name: "Polipropilen quvur ⌀32", category: "Quvur", unit: 7, supplier: 5, purchase: 13_500, sale: 16_800, min: 400, description: null },
  { sku: "KR-SHAR-12", name: 'Sharli kran 1/2"', category: "Kran", unit: 1, supplier: 5, purchase: 31_000, sale: 39_000, min: 100, description: null },
  { sku: "FT-BURCH-20", name: "Burchak fitting ⌀20", category: "Fitting", unit: 1, supplier: 5, purchase: 4_200, sale: 5_600, min: 300, description: null },
];

interface ProductRow {
  id: number; sku: string; name: string; category_id: number; unit_id: number;
  // RET-01 — bazaviy birlik. Seed ma'lumotida konvertatsiya yo'q (hammasi
  // bitta birlikda), shuning uchun `unit_id` bilan bir xil (regress yo'q).
  base_unit_id: number;
  supplier_id: number; purchase_price: number; sale_price: number; min_stock: number;
  description: string | null; image_url: null; is_active: boolean; created_at: Date; updated_at: Date;
}

const PRODUCT_ROWS: ProductRow[] = PRODUCT_SEED.map((seed, i) => ({
  id: i + 1,
  sku: seed.sku,
  name: seed.name,
  category_id: categoryIdByName(seed.category),
  unit_id: seed.unit,
  base_unit_id: seed.unit,
  supplier_id: seed.supplier,
  purchase_price: seed.purchase,
  sale_price: seed.sale,
  min_stock: seed.min,
  description: seed.description,
  image_url: null,
  is_active: true,
  created_at: daysAgo(randInt(200, 265)),
  updated_at: daysAgo(randInt(1, 60)),
}));

/* ===================================================================== */
/* 8. Mijozlar — 19 ta (7 yuridik + 12 jismoniy)                          */
/* ===================================================================== */

interface CustomerSeed { name: string; type: CustomerType; phone: string | null; inn: string | null }

const CUSTOMER_SEED: CustomerSeed[] = [
  { name: '"Mega Qurilish" MChJ', type: CustomerType.YURIDIK, phone: "+998712001455", inn: "302154876" },
  { name: '"Baraka Bild" MChJ', type: CustomerType.YURIDIK, phone: "+998712150820", inn: "305887412" },
  { name: '"Yangi Avlod" MChJ', type: CustomerType.YURIDIK, phone: "+998712347109", inn: "309441253" },
  { name: '"Qurilish Servis" MChJ', type: CustomerType.YURIDIK, phone: "+998712443618", inn: "311205649" },
  { name: '"Tong Quruvchi" MChJ', type: CustomerType.YURIDIK, phone: "+998712674192", inn: "314778035" },
  { name: '"Oq Saroy Bild" MChJ', type: CustomerType.YURIDIK, phone: "+998712881047", inn: "316920471" },
  { name: '"Zamin Qurilish" MChJ', type: CustomerType.YURIDIK, phone: "+998712996318", inn: "318334902" },
  { name: "Qodirov Sherzod", type: CustomerType.JISMONIY, phone: "+998901234567", inn: null },
  { name: "Yusupova Zilola", type: CustomerType.JISMONIY, phone: "+998935402218", inn: null },
  { name: "Ergashev Oybek", type: CustomerType.JISMONIY, phone: "+998947116034", inn: null },
  { name: "Rahimov Doniyor", type: CustomerType.JISMONIY, phone: "+998973028541", inn: null },
  { name: "Sultonova Malika", type: CustomerType.JISMONIY, phone: "+998916280973", inn: null },
  { name: "Abdullayev Jahongir", type: CustomerType.JISMONIY, phone: "+998903471265", inn: null },
  { name: "Nazarova Dilorom", type: CustomerType.JISMONIY, phone: "+998936104892", inn: null },
  { name: "Xolmatov Ulug‘bek", type: CustomerType.JISMONIY, phone: "+998946720513", inn: null },
  { name: "To‘rayev Sanjar", type: CustomerType.JISMONIY, phone: "+998971854206", inn: null },
  { name: "Ismoilova Shahnoza", type: CustomerType.JISMONIY, phone: "+998912603748", inn: null },
  { name: "Ochilov Farrux", type: CustomerType.JISMONIY, phone: "+998905129634", inn: null },
  // UX-2-FIX (🟡 3-band) — standart "ko'cha xaridori" mijozi. Qurilish
  // mollari do'konida xaridorlarning katta qismi BIR MARTALIK — har safar
  // to'liq ro'yxatdan o'tkazish amaliy emas. `NewOrderPage.tsx` bu nomni
  // ro'yxatdan topib, BIR BOSISHDA tanlaydigan tugma ko'rsatadi. FAQAT YANGI
  // o'rnatishlar uchun (`seed.ts`) — mavjud `binokor_db`ga qo'lda yozilmaydi
  // (BRIEF.md 3-band), mavjud o'rnatishlar uchun eslatma `ISHGA-TUSHIRISH.md`da.
  { name: "Noma'lum xaridor", type: CustomerType.JISMONIY, phone: null, inn: null },
];

const CUSTOMER_ADDRESSES = [
  "Toshkent, Sergeli tumani",
  "Toshkent, Yunusobod tumani",
  "Toshkent, Chilonzor tumani",
  "Toshkent viloyati, Zangiota tumani",
];

interface CustomerRow {
  id: number; full_name: string; type: CustomerType; phone: string | null; email: string | null;
  address: string; inn: string | null; debt: number; created_at: Date; updated_at: Date;
}

const CUSTOMER_ROWS: CustomerRow[] = CUSTOMER_SEED.map((seed, i) => ({
  id: i + 1,
  full_name: seed.name,
  type: seed.type,
  phone: seed.phone,
  email: seed.type === CustomerType.YURIDIK ? `info@${slugify(seed.name).slice(0, 14)}.uz` : null,
  address: pick(CUSTOMER_ADDRESSES),
  inn: seed.inn,
  debt: 0, // quyida sotuvlardan hisoblanadi (brief 5.6)
  created_at: daysAgo(randInt(30, 260)),
  updated_at: daysAgo(randInt(0, 25)),
}));

/* ===================================================================== */
/* 9. Sotuvlar, tarkibi, to'lovlar va ombor harakatlari                  */
/* ===================================================================== */

interface OrderRow {
  id: number; order_number: string; customer_id: number; warehouse_id: number; user_id: number;
  status: OrderStatus; payment_status: PaymentStatus; subtotal: number; discount: number;
  total_amount: number; paid_amount: number; note: null; created_at: Date; updated_at: Date;
}
interface OrderItemRow {
  id: number; order_id: number; product_id: number; quantity: number; unit_price: number; total_price: number;
  // RET-01 — seed ma'lumotida konvertatsiya yo'q, shuning uchun mahsulotning
  // bazaviy birligi bilan bir xil (regress yo'q).
  unit_id: number;
}
interface PaymentRow {
  id: number; order_id: number; amount: number; method: PaymentMethod; user_id: number; paid_at: Date; note: null;
}
interface MovementRow {
  id: number; product_id: number; warehouse_id: number; type: MovementType; quantity: number;
  unit_price: number; reference_type: MovementReference | null; reference_id: number | null;
  note: string | null; user_id: number; created_at: Date;
}
interface StockRow { id: number; product_id: number; warehouse_id: number; quantity: number; updated_at: Date }

function derivePaymentStatus(paid: number, total: number): PaymentStatus {
  if (paid <= 0) return PaymentStatus.TOLANMAGAN;
  if (paid >= total) return PaymentStatus.TOLANGAN;
  return PaymentStatus.QISMAN;
}

const sellerIds = [UserRole.SOTUVCHI, UserRole.MENEJER]; // faqat rol tiplari — pastda to'ldiriladi

/** USER_ROWS quyida tuziladi — parol hashlash async, shuning uchun generatsiya alohida funksiyada. */
async function buildAll(): Promise<{
  users: UserRow[]; stock: StockRow[]; orders: OrderRow[]; orderItems: OrderItemRow[];
  payments: PaymentRow[]; movements: MovementRow[];
}> {
  const passwordHash = await bcrypt.hash(DEMO_PASSWORD, BCRYPT_ROUNDS);

  const users: UserRow[] = [
    { id: 1, full_name: "Alimboyev Jayxun", email: "admin@binokor.uz", password_hash: passwordHash, role: UserRole.ADMIN, phone: "+998901234567", is_active: true, created_at: daysAgo(271), updated_at: daysAgo(12) },
    { id: 2, full_name: "Qodirova Dilnoza", email: "menejer@binokor.uz", password_hash: passwordHash, role: UserRole.MENEJER, phone: "+998935402218", is_active: true, created_at: daysAgo(265), updated_at: daysAgo(30) },
    { id: 3, full_name: "Toshmatov Bekzod", email: "omborchi@binokor.uz", password_hash: passwordHash, role: UserRole.OMBORCHI, phone: "+998947116034", is_active: true, created_at: daysAgo(260), updated_at: daysAgo(44) },
    { id: 4, full_name: "Karimova Nilufar", email: "sotuvchi@binokor.uz", password_hash: passwordHash, role: UserRole.SOTUVCHI, phone: "+998973028541", is_active: true, created_at: daysAgo(240), updated_at: daysAgo(8) },
    { id: 5, full_name: "Rasulov Sardor", email: "sardor@binokor.uz", password_hash: passwordHash, role: UserRole.SOTUVCHI, phone: "+998916280973", is_active: false, created_at: daysAgo(180), updated_at: daysAgo(60) },
  ];

  const sellers = users.filter((u) => sellerIds.includes(u.role)).map((u) => u.id);
  const storekeeperId = users.find((u) => u.role === UserRole.OMBORCHI)?.id;
  if (storekeeperId === undefined) throw new Error("OMBORCHI rolidagi foydalanuvchi topilmadi");

  const orders: OrderRow[] = [];
  const orderItems: OrderItemRow[] = [];
  const payments: PaymentRow[] = [];
  const movements: MovementRow[] = [];

  let itemIdSeq = 1;
  let paymentIdSeq = 1;
  let movementIdSeq = 1;

  // Oxirgi 178 kun ichida 96 ta sotuv — hisobot grafiklari mazmunli bo'lishi uchun
  const ORDER_COUNT = 96;

  for (let orderId = 1; orderId <= ORDER_COUNT; orderId++) {
    const i = orderId - 1;
    const ago = Math.floor((1 - i / ORDER_COUNT) * 178);
    const createdAt = daysAgo(ago, randInt(8, 18), randInt(0, 59));
    const customer = pick(CUSTOMER_ROWS);
    const warehouse = pick(WAREHOUSE_ROWS);
    const sellerId = pick(sellers);

    const itemCount = randInt(1, 3);
    const chosenProductIds = new Set<number>();
    const rows: OrderItemRow[] = [];
    let subtotal = 0;

    for (let k = 0; k < itemCount; k++) {
      const product = pick(PRODUCT_ROWS);
      if (chosenProductIds.has(product.id)) continue;
      chosenProductIds.add(product.id);

      const unit = UNIT_ROWS.find((u) => u.id === product.unit_id);
      const bulk = unit !== undefined && ["dona", "m", "kg"].includes(unit.short_name);
      const quantity = bulk ? randInt(20, 400) : randInt(2, 60);
      const total = quantity * product.sale_price;
      subtotal += total;

      rows.push({
        id: itemIdSeq++, order_id: orderId, product_id: product.id, quantity,
        unit_price: product.sale_price, total_price: total, unit_id: product.base_unit_id,
      });
    }
    // Nazariy jihatdan har doim kamida 1 qator bo'ladi (k=0 har doim yangi mahsulot tanlaydi).
    if (rows.length === 0) continue;

    // Chegirma — har beshinchi sotuvda, summaning 1-3%i, 1000 so'mga yaxlitlangan
    const discount = i % 5 === 0 ? Math.round((subtotal * (0.01 + rand() * 0.02)) / 1000) * 1000 : 0;
    const totalAmount = subtotal - discount;

    const status: OrderStatus =
      ago < 2 ? OrderStatus.YANGI
      : ago < 7 ? pick([OrderStatus.TASDIQLANGAN, OrderStatus.YETKAZILGAN, OrderStatus.YETKAZILGAN] as const)
      : rand() < 0.06 ? OrderStatus.BEKOR_QILINGAN
      : OrderStatus.YETKAZILGAN;

    let paidAmount = 0;
    if (status !== OrderStatus.BEKOR_QILINGAN) {
      const roll = rand();
      if (roll < 0.74) paidAmount = totalAmount;
      else if (roll < 0.9) paidAmount = Math.round((totalAmount * (0.3 + rand() * 0.4)) / 1000) * 1000;
      else paidAmount = 0;
    }
    const paymentStatus = status === OrderStatus.BEKOR_QILINGAN
      ? PaymentStatus.TOLANMAGAN
      : derivePaymentStatus(paidAmount, totalAmount);

    if (paidAmount > 0) {
      const method = pick([PaymentMethod.NAQD, PaymentMethod.PLASTIK, PaymentMethod.OTKAZMA] as const);
      payments.push({ id: paymentIdSeq++, order_id: orderId, amount: paidAmount, method, user_id: sellerId, paid_at: createdAt, note: null });
    }

    orders.push({
      id: orderId,
      order_number: `SOT-2026-${String(orderId).padStart(6, "0")}`,
      customer_id: customer.id,
      warehouse_id: warehouse.id,
      user_id: sellerId,
      status,
      payment_status: paymentStatus,
      subtotal,
      discount,
      total_amount: totalAmount,
      paid_amount: paidAmount,
      note: null,
      created_at: createdAt,
      updated_at: createdAt,
    });
    orderItems.push(...rows);

    // Har bir sotuv qatori uchun CHIQIM harakati (brief 5.1). Bekor qilingan
    // sotuvlar uchun CHIQIM YOZILMAYDI (brief talabi — qoldiqqa ta'sir qilmaydi).
    if (status !== OrderStatus.BEKOR_QILINGAN) {
      for (const row of rows) {
        movements.push({
          id: movementIdSeq++,
          product_id: row.product_id,
          warehouse_id: warehouse.id,
          type: MovementType.CHIQIM,
          quantity: row.quantity,
          unit_price: row.unit_price,
          reference_type: MovementReference.ORDER,
          reference_id: orderId,
          note: `SOT-2026-${String(orderId).padStart(6, "0")}`,
          user_id: sellerId,
          created_at: createdAt,
        });
      }
    }
  }

  // Yetkazib beruvchilardan tasodifiy KIRIM harakatlari
  const SUPPLY_KIRIM_COUNT = 40;
  for (let i = 0; i < SUPPLY_KIRIM_COUNT; i++) {
    const product = pick(PRODUCT_ROWS);
    const warehouse = pick(WAREHOUSE_ROWS);
    const supplier = SUPPLIER_ROWS.find((s) => s.id === product.supplier_id) ?? null;
    movements.push({
      id: movementIdSeq++,
      product_id: product.id,
      warehouse_id: warehouse.id,
      type: MovementType.KIRIM,
      quantity: Math.round(product.min_stock * (0.5 + rand() * 2)),
      unit_price: product.purchase_price,
      reference_type: MovementReference.SUPPLY,
      reference_id: supplier?.id ?? null,
      note: supplier?.name ?? null,
      user_id: storekeeperId,
      created_at: daysAgo(randInt(0, 178), randInt(8, 17), randInt(0, 59)),
    });
  }

  // Inventarizatsiya korreksiyalari
  const CORRECTION_COUNT = 14;
  for (let i = 0; i < CORRECTION_COUNT; i++) {
    const product = pick(PRODUCT_ROWS);
    movements.push({
      id: movementIdSeq++,
      product_id: product.id,
      warehouse_id: pick(WAREHOUSE_ROWS).id,
      type: MovementType.KORREKSIYA,
      quantity: randInt(1, 12),
      unit_price: 0,
      reference_type: MovementReference.MANUAL,
      reference_id: null,
      note: "Inventarizatsiya farqi",
      user_id: storekeeperId,
      created_at: daysAgo(randInt(0, 150), randInt(9, 16), randInt(0, 59)),
    });
  }

  /* ===== Qoldiqlarni harakatlar yig'indisiga moslashtirish =====
   * `stock.quantity` har doim shu (product_id, warehouse_id) juftligi uchun
   * barcha harakatlar yig'indisiga (KIRIM − CHIQIM − KORREKSIYA) mos
   * kelishi SHART. 7 ta belgilangan mahsulot Markaziy omborda ataylab
   * kritik darajada qoldiriladi (dashboard ogohlantirishi bo'sh
   * ko'rinmasligi uchun), qolganlari esa yetarli darajada bo'ladi. */
  const CRITICAL_SKUS = new Set([
    "SM-M400-50", "AR-A500-12", "SH-8TLQ-01", "PN-50MM-01", "GP-ALB-30", "MX-070-01", "KR-SHAR-12",
  ]);

  const pairKey = (productId: number, warehouseId: number): string => `${productId}:${warehouseId}`;

  const netByPair = new Map<string, number>();
  for (const m of movements) {
    const key = pairKey(m.product_id, m.warehouse_id);
    const delta = m.type === MovementType.KIRIM ? m.quantity : -m.quantity;
    netByPair.set(key, (netByPair.get(key) ?? 0) + delta);
  }

  const stock: StockRow[] = [];
  let stockIdSeq = 1;

  for (const product of PRODUCT_ROWS) {
    for (const warehouse of WAREHOUSE_ROWS) {
      const key = pairKey(product.id, warehouse.id);
      const rawNet = netByPair.get(key) ?? 0;
      const isCritical = CRITICAL_SKUS.has(product.sku) && warehouse.id === 1;

      let targetQuantity: number;
      if (isCritical) {
        // min_stock ning 8%-22% i — kritik chegaradan sezilarli past
        targetQuantity = Math.round(product.min_stock * (0.08 + rand() * 0.14));
      } else if (rawNet > product.min_stock) {
        // Tabiiy harakatlar yetarli qoldiq bergan — o'zgartirishga hojat yo'q
        targetQuantity = rawNet;
      } else {
        // min_stock ning 130%-330% i — yetarli, kritik emas
        targetQuantity = Math.round(product.min_stock * (1.3 + rand() * 2.0));
      }
      if (targetQuantity < 0) targetQuantity = 0;

      const adjustment = targetQuantity - rawNet;
      if (adjustment > 0) {
        movements.push({
          id: movementIdSeq++,
          product_id: product.id,
          warehouse_id: warehouse.id,
          type: MovementType.KIRIM,
          quantity: adjustment,
          unit_price: product.purchase_price,
          reference_type: MovementReference.SUPPLY,
          reference_id: product.supplier_id,
          note: "Boshlang'ich qoldiq",
          user_id: storekeeperId,
          created_at: daysAgo(179, 9, 0),
        });
      } else if (adjustment < 0) {
        movements.push({
          id: movementIdSeq++,
          product_id: product.id,
          warehouse_id: warehouse.id,
          type: MovementType.KORREKSIYA,
          quantity: -adjustment,
          unit_price: 0,
          reference_type: MovementReference.MANUAL,
          reference_id: null,
          note: "Ortiqcha qoldiqni to'g'irlash",
          user_id: storekeeperId,
          created_at: daysAgo(179, 9, 0),
        });
      }

      stock.push({
        id: stockIdSeq++,
        product_id: product.id,
        warehouse_id: warehouse.id,
        quantity: targetQuantity,
        updated_at: daysAgo(randInt(0, 20)),
      });
    }
  }

  movements.sort((a, b) => a.created_at.getTime() - b.created_at.getTime());

  return { users, stock, orders, orderItems, payments, movements };
}

/* ===================================================================== */
/* 10. Baza bilan ishlash — TRUNCATE, kiritish, tekshiruv                 */
/* ===================================================================== */

const ALL_TABLES = [
  "payments", "order_items", "orders", "stock_movements", "stock",
  "customers", "products", "warehouses", "suppliers", "categories", "units", "users",
  // 2026-11-15 (yakuniy jonli sinov, 5-band — `binokor_test` qayta qurish):
  // `order_number_counters` AVVAL shu ro'yxatda yo'q edi — `--force` bilan
  // qayta seed qilinganda eski (oldingi progondan qolgan) hisoblagich qatori
  // SAQLANIB qolardi, pastdagi yangi sinxronlash esa UPSERT ekanligi uchun
  // bu o'zi muammo tug'dirmaydi, lekin TOZA boshlanish uchun BU HAM
  // tozalanadi (keyin pastda to'g'ri qiymat bilan qayta yoziladi).
  "order_number_counters",
];

async function truncateAll(manager: EntityManager): Promise<void> {
  await manager.query(`TRUNCATE TABLE ${ALL_TABLES.join(", ")} RESTART IDENTITY CASCADE;`);
  console.log("✓ Barcha jadvallar tozalandi (TRUNCATE ... RESTART IDENTITY CASCADE)");
}

async function insertAll(
  manager: EntityManager,
  storeId: number,
  data: {
    users: UserRow[]; stock: StockRow[]; orders: OrderRow[]; orderItems: OrderItemRow[];
    payments: PaymentRow[]; movements: MovementRow[];
  },
): Promise<void> {
  const withStore = <T extends object>(rows: readonly T[]): (T & { store_id: number })[] =>
    rows.map((row) => ({ ...row, store_id: storeId }));

  await manager.getRepository(Unit).insert(UNIT_ROWS as QueryDeepPartialEntity<Unit>[]);
  console.log(`✓ ${UNIT_ROWS.length} ta o'lchov birligi qo'shildi`);

  await manager.getRepository(Category).insert(withStore(CATEGORY_ROWS) as QueryDeepPartialEntity<Category>[]);
  console.log(`✓ ${CATEGORY_ROWS.length} ta kategoriya qo'shildi (8 ildiz + 23 ichki)`);

  await manager.getRepository(User).insert(data.users as QueryDeepPartialEntity<User>[]);
  console.log(`✓ ${data.users.length} ta foydalanuvchi qo'shildi`);

  // MT-01/A.6 — `users`da to'g'ridan-to'g'ri `store_id` YO'Q (M:N ko'prik):
  // har bir seed qilingan foydalanuvchi "Asosiy do'kon"ga biriktiriladi,
  // aks holda `JwtStrategy.validate()` ularni "hali hech qanday do'kon
  // biriktirilmagan" deb rad etadi (login butunlay ishlamay qoladi).
  await manager.getRepository(UserStore).insert(
    data.users.map((u) => ({ user_id: u.id, store_id: storeId })) as QueryDeepPartialEntity<UserStore>[],
  );
  console.log(`✓ ${data.users.length} ta foydalanuvchi "${MAIN_STORE_NAME}"ga biriktirildi (user_stores)`);

  await manager.getRepository(Warehouse).insert(withStore(WAREHOUSE_ROWS) as QueryDeepPartialEntity<Warehouse>[]);
  console.log(`✓ ${WAREHOUSE_ROWS.length} ta ombor qo'shildi`);

  await manager.getRepository(Supplier).insert(withStore(SUPPLIER_ROWS) as QueryDeepPartialEntity<Supplier>[]);
  console.log(`✓ ${SUPPLIER_ROWS.length} ta yetkazib beruvchi qo'shildi`);

  await manager.getRepository(Product).insert(withStore(PRODUCT_ROWS) as QueryDeepPartialEntity<Product>[]);
  console.log(`✓ ${PRODUCT_ROWS.length} ta mahsulot qo'shildi`);

  await manager.getRepository(Customer).insert(withStore(CUSTOMER_ROWS) as QueryDeepPartialEntity<Customer>[]);
  console.log(`✓ ${CUSTOMER_ROWS.length} ta mijoz qo'shildi`);

  await manager.getRepository(Stock).insert(withStore(data.stock) as QueryDeepPartialEntity<Stock>[]);
  console.log(`✓ ${data.stock.length} ta qoldiq yozuvi qo'shildi (${PRODUCT_ROWS.length} mahsulot × ${WAREHOUSE_ROWS.length} ombor)`);

  await manager.getRepository(Order).insert(withStore(data.orders) as QueryDeepPartialEntity<Order>[]);
  console.log(`✓ ${data.orders.length} ta sotuv qo'shildi`);

  // DAT-03 (2026-11-15, yakuniy jonli sinov, 5-band): `order_number_counters`
  // ni yuqoridagi qo'lda kiritilgan `order_number`larga MOS holga keltiramiz.
  // Bo'lmasa — hisoblagich bo'sh (0) qoladi, keyingi HAQIQIY sotuv (API
  // orqali) `OrdersService` da `last_seq=1` dan boshlaydi va yuqoridagi
  // `SOT-2026-000001` bilan `UQ_order_number`ga to'qnashib 409 beradi
  // (tester bu xatoni jonli aniqladi — "Bunday yozuv allaqachon mavjud").
  const maxSeqByYear = new Map<number, number>();
  for (const order of data.orders) {
    const match = /^SOT-(\d{4})-(\d+)$/.exec(order.order_number);
    if (!match) continue;
    const year = Number(match[1]);
    const seq = Number(match[2]);
    maxSeqByYear.set(year, Math.max(maxSeqByYear.get(year) ?? 0, seq));
  }
  for (const [year, lastSeq] of maxSeqByYear) {
    await manager.query(
      `INSERT INTO order_number_counters (store_id, year, last_seq) VALUES ($1, $2, $3)
       ON CONFLICT (store_id, year) DO UPDATE SET last_seq = EXCLUDED.last_seq`,
      [storeId, year, lastSeq],
    );
  }
  console.log(`✓ order_number_counters sinxronlandi (${[...maxSeqByYear.entries()].map(([y, s]) => `${y}->${s}`).join(", ")})`);

  await manager.getRepository(OrderItem).insert(data.orderItems as QueryDeepPartialEntity<OrderItem>[]);
  console.log(`✓ ${data.orderItems.length} ta sotuv tarkibi (order_items) qo'shildi`);

  await manager.getRepository(Payment).insert(data.payments as QueryDeepPartialEntity<Payment>[]);
  console.log(`✓ ${data.payments.length} ta to'lov qo'shildi`);

  await manager.getRepository(StockMovement).insert(withStore(data.movements) as QueryDeepPartialEntity<StockMovement>[]);
  console.log(`✓ ${data.movements.length} ta ombor harakati qo'shildi`);

  // Mijozlar qarzini sotuvlardan hisoblash (brief 5.6) — bekor qilinganlar hisobga olinmaydi
  for (const customer of CUSTOMER_ROWS) {
    const own = data.orders.filter((o) => o.customer_id === customer.id && o.status !== OrderStatus.BEKOR_QILINGAN);
    const debt = own.reduce((sum, o) => sum + (o.total_amount - o.paid_amount), 0);
    if (debt !== 0) {
      await manager.getRepository(Customer).update({ id: customer.id }, { debt });
    }
  }
  console.log("✓ Mijozlar qarzi sotuvlardan hisoblandi");
}

interface MismatchRow {
  product_id: number;
  warehouse_id: number;
  stock_qty: string;
  movement_qty: string;
}

async function verify(dataSource: DataSource): Promise<void> {
  const counts: Array<{ t: string; count: string }> = await dataSource.query(`
    SELECT 'users' AS t, count(*)::text FROM users UNION ALL
    SELECT 'categories', count(*)::text FROM categories UNION ALL
    SELECT 'units', count(*)::text FROM units UNION ALL
    SELECT 'suppliers', count(*)::text FROM suppliers UNION ALL
    SELECT 'warehouses', count(*)::text FROM warehouses UNION ALL
    SELECT 'products', count(*)::text FROM products UNION ALL
    SELECT 'stock', count(*)::text FROM stock UNION ALL
    SELECT 'customers', count(*)::text FROM customers UNION ALL
    SELECT 'orders', count(*)::text FROM orders UNION ALL
    SELECT 'order_items', count(*)::text FROM order_items UNION ALL
    SELECT 'payments', count(*)::text FROM payments UNION ALL
    SELECT 'stock_movements', count(*)::text FROM stock_movements;
  `);

  console.log("\nJadvallardagi yozuvlar soni:");
  for (const row of counts) {
    console.log(`  ${row.t.padEnd(16)} ${row.count}`);
  }

  const mismatches: MismatchRow[] = await dataSource.query(`
    SELECT s.product_id, s.warehouse_id, s.quantity::text AS stock_qty,
           COALESCE(SUM(CASE WHEN m.type = 'KIRIM' THEN m.quantity ELSE -m.quantity END), 0)::text AS movement_qty
    FROM stock s
    LEFT JOIN stock_movements m ON m.product_id = s.product_id AND m.warehouse_id = s.warehouse_id
    GROUP BY s.id, s.product_id, s.warehouse_id, s.quantity
    HAVING s.quantity <> COALESCE(SUM(CASE WHEN m.type = 'KIRIM' THEN m.quantity ELSE -m.quantity END), 0);
  `);

  if (mismatches.length > 0) {
    console.error(`\n✗ Nomuvofiqlik topildi: ${mismatches.length} ta mahsulot-ombor juftligida stock.quantity stock_movements yig'indisiga mos kelmaydi:`);
    for (const row of mismatches.slice(0, 20)) {
      console.error(`  product_id=${row.product_id} warehouse_id=${row.warehouse_id} stock=${row.stock_qty} harakatlar_yig'indisi=${row.movement_qty}`);
    }
    throw new Error("Qoldiq (stock.quantity) va harakatlar (stock_movements) yig'indisi mos kelmadi.");
  }

  console.log("\n✓ Tekshiruv muvaffaqiyatli: barcha qoldiqlar harakatlar yig'indisiga mos keladi (nomuvofiq = 0).");
}

/* ===================================================================== */
/* 11. Kirish nuqtasi                                                    */
/* ===================================================================== */

async function main(): Promise<void> {
  const dataSource = new DataSource({
    type: "postgres",
    host: process.env.DB_HOST ?? "127.0.0.1",
    port: Number(process.env.DB_PORT ?? 5432),
    // MT-06 — `DB_APP_USER` (cheklangan rol, `configuration.ts`dagi BIR
    // XIL naqsh) bilan ulanadi, `withSuperadminContext()` orqali bypass
    // qilinadi (A.3 — "ANIQ chaqiriladigan util", `with-superadmin-context.ts`).
    username: process.env.DB_APP_USER ?? process.env.DB_USER ?? "postgres",
    password: process.env.DB_APP_PASSWORD ?? process.env.DB_PASSWORD ?? "",
    database: process.env.DB_NAME ?? "binokor_db",
    // 2026-11-15 (yakuniy jonli sinov, 2-band — drift tuzatish): avval shu
    // yerda qo'lda yozilgan qisman ro'yxat bor edi, `Supply`/`WarehouseTransfer`
    // kabi `Supplier`ga `@OneToMany` bilan bog'langan entity'lar yo'q edi —
    // `--force` bilan ishga tushirilganda `Entity metadata ... was not found`
    // bilan qulardi. Endi `entities/index.ts`dagi YAGONA `ALL_ENTITIES`dan.
    entities: ALL_ENTITIES,
    synchronize: false,
    logging: false,
  });

  console.log(`Ulanish: ${process.env.DB_HOST ?? "127.0.0.1"}:${process.env.DB_PORT ?? 5432}/${process.env.DB_NAME ?? "binokor_db"}`);
  await dataSource.initialize();
  console.log("✓ Ma'lumotlar bazasiga ulanish o'rnatildi\n");

  try {
    const data = await buildAll();

    // MT-10 — `withSuperadminContext()` ORQALI ANIQ: seed TIZIM darajasida
    // ishlaydi, RLS uni cheklamasligi kerak (joriy muhitda `DB_USER`
    // superuser bo'lgani uchun allaqachon chetlab o'tadi, lekin bu util
    // "qayerda bypass qilinadi" savolini ANIQ, qidirib topish oson joyga
    // bog'laydi — A.3/MT-06 izohiga qarang).
    await withSuperadminContext(dataSource, async () => {
      await dataSource.transaction(async (manager) => {
        await truncateAll(manager);
        // `stores`/`user_stores` TRUNCATE ro'yxatida YO'Q (tenancy
        // infratuzilmasi demo-qayta-yozishda saqlanadi) — shuning uchun
        // "Asosiy do'kon" ID'si QATTIQ KODLANMAYDI (MT-08), har safar nom
        // orqali topiladi/yo'q bo'lsa yaratiladi.
        const storeId = await resolveOrCreateMainStoreId(manager);
        await insertAll(manager, storeId, data);
      });

      console.log("\n✓ Barcha demo ma'lumotlar bitta tranzaksiya ichida muvaffaqiyatli yuklandi.");

      // MT-10 — `verify()` HAM `withSuperadminContext()` ICHIDA qoladi:
      // bu funksiya barcha jadvallardan `count(*)` o'qiydi, agar bypass
      // konteksti blokdan tashqariga chiqib ketsa (ilgari shunday edi),
      // cheklangan DB-rolida bu o'qishlar RLS tufayli 0 qaytarib,
      // tekshiruvni NOTO'G'RI "mos keladi" deb yopib qo'yishi mumkin edi
      // (NUQSONLAR-REGISTRI.md 6.2/6.6/6.7dagi "jim noto'g'ri ishlash"
      // sinfidagi xato — nachalnik ko'rigida topildi).
      await verify(dataSource);
    });
  } finally {
    await dataSource.destroy();
  }
}

try {
  await main();
  console.log("\n✓ Seed skripti muvaffaqiyatli yakunlandi.");
} catch (err) {
  console.error("\n✗ Seed skripti xatolik bilan to'xtadi:", err);
  process.exitCode = 1;
}

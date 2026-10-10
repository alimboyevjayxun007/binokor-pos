/**
 * Mock ma'lumotlar bazasi (xotirada).
 *
 * 2-bosqichda backend hali yozilmagan, shuning uchun frontend shu "baza" bilan
 * ishlaydi. Ma'lumotlar `docs/LOYIHA-BRIEF.md` ning 9-bo'limidagi demo
 * to'plamiga mos — 4-bosqichda PostgreSQL seed fayli ham AYNAN shu
 * qiymatlardan tuziladi.
 *
 * Tasodifiy sonlar determinatsiyalangan (seed = 2026): sahifa har safar
 * yangilanganda bir xil ma'lumot chiqadi, aks holda testlar beqaror bo'lardi.
 */
import type {
  Category, Customer, CustomerType, Order, OrderItem, OrderStatus, Payment,
  PaymentMethod, PaymentStatus, Product, Stock, StockMovement, Supplier, Unit,
  User, Warehouse,
} from '@/shared/types/domain';

/* ===== Determinatsiyalangan tasodifiy sonlar (mulberry32) ===== */

function createRandom(seed: number) {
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
const randInt = (min: number, max: number) => min + Math.floor(rand() * (max - min + 1));
const pick = <T,>(items: readonly T[]): T => items[randInt(0, items.length - 1)]!;

/** Hisobot sanalari «bugun» ga nisbatan hisoblanadi. */
export const TODAY = new Date();
const daysAgo = (n: number, hour = 10, minute = 0) => {
  const d = new Date(TODAY);
  d.setDate(d.getDate() - n);
  d.setHours(hour, minute, 0, 0);
  return d.toISOString();
};

/* ===== 1. Foydalanuvchilar (brief 9-bo'lim) ===== */

export const users: User[] = [
  { id: 1, full_name: 'Alimboyev Jayxun', email: 'admin@binokor.uz', role: 'ADMIN', phone: '+998901234567', is_active: true, created_at: daysAgo(271), updated_at: daysAgo(12) },
  { id: 2, full_name: 'Qodirova Dilnoza', email: 'menejer@binokor.uz', role: 'MENEJER', phone: '+998935402218', is_active: true, created_at: daysAgo(265), updated_at: daysAgo(30) },
  { id: 3, full_name: 'Toshmatov Bekzod', email: 'omborchi@binokor.uz', role: 'OMBORCHI', phone: '+998947116034', is_active: true, created_at: daysAgo(260), updated_at: daysAgo(44) },
  { id: 4, full_name: 'Karimova Nilufar', email: 'sotuvchi@binokor.uz', role: 'SOTUVCHI', phone: '+998973028541', is_active: true, created_at: daysAgo(240), updated_at: daysAgo(8) },
  { id: 5, full_name: 'Rasulov Sardor', email: 'sardor@binokor.uz', role: 'SOTUVCHI', phone: '+998916280973', is_active: false, created_at: daysAgo(180), updated_at: daysAgo(60) },
];

/** Demo parol — barcha hisoblar uchun bir xil (brief 9-bo'lim). */
export const DEMO_PASSWORD = 'Parol123!';

/* ===== 2. O'lchov birliklari ===== */

export const units: Unit[] = [
  { id: 1, name: 'dona', short_name: 'dona' },
  { id: 2, name: 'kilogramm', short_name: 'kg' },
  { id: 3, name: 'kvadrat metr', short_name: 'm²' },
  { id: 4, name: 'kub metr', short_name: 'm³' },
  { id: 5, name: 'qop', short_name: 'qop' },
  { id: 6, name: 'tonna', short_name: 't' },
  { id: 7, name: 'metr', short_name: 'm' },
  { id: 8, name: 'litr', short_name: 'l' },
];

/* ===== 3. Kategoriyalar (ierarxik) ===== */

const CATEGORY_TREE: [string, string[]][] = [
  ['Qurilish aralashmalari', ['Sement', 'Gips', "Qum-shag'al"]],
  ['G‘isht va bloklar', ['Pishiq g‘isht', 'Gazoblok', 'Keramzit blok']],
  ['Metall buyumlar', ['Armatura', 'Profil quvur', 'Mix']],
  ['Yog‘och materiallar', ['Taxta', 'Brus', 'Fanera']],
  ['Tom yopish', ['Shifer', 'Metalloprofil', 'Soft tom']],
  ['Pardozlash', ["Bo‘yoq", 'Shpaklyovka', 'Kafel']],
  ['Izolyatsiya', ['Penoplast', 'Mineral vata']],
  ['Sanitariya-texnika', ['Quvur', 'Kran', 'Fitting']],
];

const slugify = (value: string) =>
  value.toLowerCase()
    .replace(/‘|'/g, '')
    .replace(/[^a-z0-9Ѐ-ӿ]+/gi, '-')
    .replace(/^-|-$/g, '');

export const categories: Category[] = [];
{
  let id = 1;
  for (const [parent, children] of CATEGORY_TREE) {
    const parentId = id++;
    categories.push({ id: parentId, name: parent, slug: slugify(parent), parent_id: null, description: null, created_at: daysAgo(270) });
    for (const child of children) {
      categories.push({ id: id++, name: child, slug: slugify(`${parent}-${child}`), parent_id: parentId, description: null, created_at: daysAgo(270) });
    }
  }
}

const categoryByName = (name: string) => categories.find((c) => c.name === name)!;

/* ===== 4. Yetkazib beruvchilar ===== */

export const suppliers: Supplier[] = [
  { id: 1, name: 'Qizilqum Sement AJ', contact_person: 'Rahmonov Ulug‘bek', phone: '+998712001455', email: 'info@qizilqumsement.uz', address: 'Navoiy viloyati, Navbahor tumani', inn: '201456783', is_active: true, created_at: daysAgo(268) },
  { id: 2, name: 'Toshkent Metall Zavodi', contact_person: 'Yusupov Alisher', phone: '+998712150820', email: 'sales@tmz.uz', address: 'Toshkent, Bektemir tumani', inn: '203558741', is_active: true, created_at: daysAgo(266) },
  { id: 3, name: 'Angren Gazoblok MChJ', contact_person: 'Ismoilov Jasur', phone: '+998712347109', email: 'angren.blok@mail.uz', address: "Toshkent viloyati, Angren shahri", inn: '205944125', is_active: true, created_at: daysAgo(262) },
  { id: 4, name: 'Yog‘och Savdo MChJ', contact_person: 'Nazarov Shuhrat', phone: '+998712443618', email: 'yogochsavdo@mail.uz', address: 'Toshkent, Sergeli tumani', inn: '207120564', is_active: true, created_at: daysAgo(255) },
  { id: 5, name: 'Pardoz Plus MChJ', contact_person: 'Sobirova Gulnora', phone: '+998712674192', email: 'pardozplus@mail.uz', address: 'Toshkent, Chilonzor tumani', inn: '209477803', is_active: true, created_at: daysAgo(250) },
];

/* ===== 5. Omborlar ===== */

export const warehouses: Warehouse[] = [
  { id: 1, name: 'Markaziy ombor', address: 'Toshkent, Sergeli tumani, Yangi Sergeli ko‘chasi 14', manager_id: 3, is_active: true, created_at: daysAgo(270) },
  { id: 2, name: 'Yunusobod filiali', address: 'Toshkent, Yunusobod tumani, Amir Temur shoh ko‘chasi 108', manager_id: 3, is_active: true, created_at: daysAgo(210) },
  { id: 3, name: 'Chilonzor filiali', address: 'Toshkent, Chilonzor tumani, Bunyodkor shoh ko‘chasi 42', manager_id: 2, is_active: true, created_at: daysAgo(160) },
];

/* ===== 6. Mahsulotlar — 42 ta real qurilish materiali ===== */

interface Seed {
  sku: string; name: string; category: string; unit: number; supplier: number;
  purchase: number; sale: number; min: number; description?: string;
}

const PRODUCT_SEED: Seed[] = [
  { sku: 'SM-M400-50', name: 'Sement M400 50kg qop', category: 'Sement', unit: 5, supplier: 1, purchase: 41_000, sale: 48_000, min: 100, description: "Portlandsement M400, umumqurilish ishlari uchun. Qop og'irligi 50 kg. Saqlash muddati — ishlab chiqarilgan kundan 60 kun." },
  { sku: 'SM-M500-50', name: 'Sement M500 50kg qop', category: 'Sement', unit: 5, supplier: 1, purchase: 47_000, sale: 55_000, min: 80 },
  { sku: 'SM-BOZ-25', name: 'Oq sement 25kg qop', category: 'Sement', unit: 5, supplier: 1, purchase: 62_000, sale: 74_000, min: 30 },
  { sku: 'GP-G5-30', name: 'Gips G-5 30kg qop', category: 'Gips', unit: 5, supplier: 5, purchase: 26_000, sale: 32_000, min: 40 },
  { sku: 'GP-ALB-30', name: 'Alebastr 30kg qop', category: 'Gips', unit: 5, supplier: 5, purchase: 21_000, sale: 27_000, min: 40 },
  { sku: 'QM-YUV-01', name: 'Qum (yuvilgan)', category: "Qum-shag'al", unit: 4, supplier: 1, purchase: 150_000, sale: 180_000, min: 50 },
  { sku: 'QM-ODD-01', name: 'Qum (oddiy)', category: "Qum-shag'al", unit: 4, supplier: 1, purchase: 120_000, sale: 145_000, min: 50 },
  { sku: 'SH-520-01', name: "Shag'al 5-20 mm", category: "Qum-shag'al", unit: 4, supplier: 1, purchase: 165_000, sale: 198_000, min: 40 },
  { sku: 'GS-M150-01', name: "Pishiq g'isht M150", category: "Pishiq g‘isht", unit: 1, supplier: 3, purchase: 980, sale: 1_200, min: 20_000 },
  { sku: 'GS-M100-01', name: "Pishiq g'isht M100", category: "Pishiq g‘isht", unit: 1, supplier: 3, purchase: 850, sale: 1_050, min: 20_000 },
  { sku: 'GS-OBL-01', name: "Oblitsovka g'isht", category: "Pishiq g‘isht", unit: 1, supplier: 3, purchase: 1_650, sale: 2_050, min: 8_000 },
  { sku: 'GB-630200', name: 'Gazoblok 600×300×200', category: 'Gazoblok', unit: 1, supplier: 3, purchase: 23_500, sale: 28_000, min: 300 },
  { sku: 'GB-630100', name: 'Gazoblok 600×300×100', category: 'Gazoblok', unit: 1, supplier: 3, purchase: 13_000, sale: 16_000, min: 300 },
  { sku: 'KB-390190', name: 'Keramzit blok 390×190×188', category: 'Keramzit blok', unit: 1, supplier: 3, purchase: 9_800, sale: 12_500, min: 500 },
  { sku: 'AR-A500-12', name: 'Armatura A500C ⌀12', category: 'Armatura', unit: 7, supplier: 2, purchase: 12_200, sale: 14_500, min: 1_000 },
  { sku: 'AR-A500-10', name: 'Armatura A500C ⌀10', category: 'Armatura', unit: 7, supplier: 2, purchase: 9_400, sale: 11_300, min: 1_000 },
  { sku: 'AR-A500-16', name: 'Armatura A500C ⌀16', category: 'Armatura', unit: 7, supplier: 2, purchase: 20_800, sale: 24_600, min: 600 },
  { sku: 'AR-A500-08', name: 'Armatura A500C ⌀8', category: 'Armatura', unit: 7, supplier: 2, purchase: 6_200, sale: 7_600, min: 1_200 },
  { sku: 'PR-QUV-50', name: 'Profil quvur 50×50×2', category: 'Profil quvur', unit: 7, supplier: 2, purchase: 32_000, sale: 38_000, min: 800 },
  { sku: 'PR-QUV-40', name: 'Profil quvur 40×40×2', category: 'Profil quvur', unit: 7, supplier: 2, purchase: 25_500, sale: 30_500, min: 800 },
  { sku: 'PR-QUV-20', name: 'Profil quvur 20×20×1,5', category: 'Profil quvur', unit: 7, supplier: 2, purchase: 11_800, sale: 14_200, min: 1_000 },
  { sku: 'MX-100-01', name: 'Mix 100 mm (1 kg)', category: 'Mix', unit: 2, supplier: 2, purchase: 14_500, sale: 18_000, min: 200 },
  { sku: 'MX-070-01', name: 'Mix 70 mm (1 kg)', category: 'Mix', unit: 2, supplier: 2, purchase: 14_000, sale: 17_500, min: 200 },
  { sku: 'TX-25X150', name: 'Taxta 25×150×6000', category: 'Taxta', unit: 1, supplier: 4, purchase: 78_000, sale: 95_000, min: 150 },
  { sku: 'TX-40X150', name: 'Taxta 40×150×6000', category: 'Taxta', unit: 1, supplier: 4, purchase: 124_000, sale: 148_000, min: 100 },
  { sku: 'BR-100100', name: 'Brus 100×100×6000', category: 'Brus', unit: 1, supplier: 4, purchase: 196_000, sale: 232_000, min: 60 },
  { sku: 'BR-050100', name: 'Brus 50×100×6000', category: 'Brus', unit: 1, supplier: 4, purchase: 103_000, sale: 124_000, min: 80 },
  { sku: 'FN-18MM-01', name: 'Fanera 18 mm (1525×1525)', category: 'Fanera', unit: 1, supplier: 4, purchase: 168_000, sale: 198_000, min: 50 },
  { sku: 'FN-12MM-01', name: 'Fanera 12 mm (1525×1525)', category: 'Fanera', unit: 1, supplier: 4, purchase: 122_000, sale: 146_000, min: 50 },
  { sku: 'SH-8TLQ-01', name: "Shifer 8 to'lqinli", category: 'Shifer', unit: 1, supplier: 5, purchase: 52_000, sale: 62_000, min: 50 },
  { sku: 'SH-7TLQ-01', name: "Shifer 7 to'lqinli", category: 'Shifer', unit: 1, supplier: 5, purchase: 46_000, sale: 55_000, min: 50 },
  { sku: 'MP-C8-050', name: 'Metalloprofil C8 (0,5 mm)', category: 'Metalloprofil', unit: 3, supplier: 2, purchase: 68_000, sale: 82_000, min: 200 },
  { sku: 'MP-C21-05', name: 'Metalloprofil C21 (0,5 mm)', category: 'Metalloprofil', unit: 3, supplier: 2, purchase: 74_000, sale: 89_000, min: 200 },
  { sku: 'ST-BIT-01', name: 'Soft tom (bitum cherepitsa)', category: 'Soft tom', unit: 3, supplier: 5, purchase: 58_000, sale: 72_000, min: 150 },
  { sku: 'BY-VD-20L', name: "Suvemulsion bo'yoq 20 l", category: "Bo‘yoq", unit: 1, supplier: 5, purchase: 152_000, sale: 185_000, min: 60 },
  { sku: 'BY-FAS-20', name: "Fasad bo'yog'i 20 l", category: "Bo‘yoq", unit: 1, supplier: 5, purchase: 198_000, sale: 240_000, min: 40 },
  { sku: 'BY-EMAL-3', name: 'PF-115 emal 3 kg', category: "Bo‘yoq", unit: 1, supplier: 5, purchase: 56_000, sale: 70_000, min: 80 },
  { sku: 'SP-START-25', name: 'Shpaklyovka Start 25 kg', category: 'Shpaklyovka', unit: 5, supplier: 5, purchase: 38_000, sale: 47_000, min: 100 },
  { sku: 'SP-FINISH-25', name: 'Shpaklyovka Finish 25 kg', category: 'Shpaklyovka', unit: 5, supplier: 5, purchase: 44_000, sale: 54_000, min: 100 },
  { sku: 'KF-3060-01', name: 'Kafel 30×60 (devor)', category: 'Kafel', unit: 3, supplier: 5, purchase: 64_000, sale: 79_000, min: 150 },
  { sku: 'KF-6060-01', name: 'Keramogranit 60×60 (pol)', category: 'Kafel', unit: 3, supplier: 5, purchase: 96_000, sale: 118_000, min: 120 },
  { sku: 'PN-50MM-01', name: 'Penoplast 50 mm', category: 'Penoplast', unit: 3, supplier: 5, purchase: 19_500, sale: 24_000, min: 40 },
  { sku: 'PN-30MM-01', name: 'Penoplast 30 mm', category: 'Penoplast', unit: 3, supplier: 5, purchase: 13_000, sale: 16_500, min: 60 },
  { sku: 'MV-100MM-1', name: 'Mineral vata 100 mm', category: 'Mineral vata', unit: 3, supplier: 5, purchase: 27_000, sale: 34_000, min: 80 },
  { sku: 'QV-PP-20', name: 'Polipropilen quvur ⌀20', category: 'Quvur', unit: 7, supplier: 5, purchase: 7_800, sale: 9_800, min: 500 },
  { sku: 'QV-PP-32', name: 'Polipropilen quvur ⌀32', category: 'Quvur', unit: 7, supplier: 5, purchase: 13_500, sale: 16_800, min: 400 },
  { sku: 'KR-SHAR-12', name: 'Sharli kran 1/2"', category: 'Kran', unit: 1, supplier: 5, purchase: 31_000, sale: 39_000, min: 100 },
  { sku: 'FT-BURCH-20', name: 'Burchak fitting ⌀20', category: 'Fitting', unit: 1, supplier: 5, purchase: 4_200, sale: 5_600, min: 300 },
];

export const products: Product[] = PRODUCT_SEED.map((seed, i) => ({
  id: i + 1,
  sku: seed.sku,
  name: seed.name,
  category_id: categoryByName(seed.category).id,
  unit_id: seed.unit,
  supplier_id: seed.supplier,
  purchase_price: seed.purchase,
  sale_price: seed.sale,
  min_stock: seed.min,
  description: seed.description ?? null,
  image_url: null,
  is_active: true,
  created_at: daysAgo(randInt(200, 265)),
  updated_at: daysAgo(randInt(1, 60)),
}));

/* ===== 7. Ombor qoldiqlari =====
   Bir nechta mahsulot ataylab kritik darajada qoldiriladi — boshqaruv
   panelidagi ogohlantirish bloki bo'sh ko'rinmasligi uchun. */

const CRITICAL_SKUS = new Set(['SM-M400-50', 'AR-A500-12', 'SH-8TLQ-01', 'PN-50MM-01', 'GP-ALB-30', 'MX-070-01', 'KR-SHAR-12']);

export const stock: Stock[] = [];
{
  let id = 1;
  for (const product of products) {
    for (const warehouse of warehouses) {
      const isCritical = CRITICAL_SKUS.has(product.sku) && warehouse.id === 1;
      const base = product.min_stock;
      const quantity = isCritical
        ? Math.round(base * (0.08 + rand() * 0.14))
        : Math.round(base * (0.9 + rand() * 2.6));
      stock.push({
        id: id++,
        product_id: product.id,
        warehouse_id: warehouse.id,
        quantity,
        updated_at: daysAgo(randInt(0, 20)),
      });
    }
  }
}

/* ===== 8. Mijozlar ===== */

const CUSTOMER_SEED: [string, CustomerType, string, string | null][] = [
  ['"Mega Qurilish" MChJ', 'YURIDIK', '+998712001455', '302154876'],
  ['"Baraka Bild" MChJ', 'YURIDIK', '+998712150820', '305887412'],
  ['"Yangi Avlod" MChJ', 'YURIDIK', '+998712347109', '309441253'],
  ['"Qurilish Servis" MChJ', 'YURIDIK', '+998712443618', '311205649'],
  ['"Tong Quruvchi" MChJ', 'YURIDIK', '+998712674192', '314778035'],
  ['"Oq Saroy Bild" MChJ', 'YURIDIK', '+998712881047', '316920471'],
  ['"Zamin Qurilish" MChJ', 'YURIDIK', '+998712996318', '318334902'],
  ['Qodirov Sherzod', 'JISMONIY', '+998901234567', null],
  ['Yusupova Zilola', 'JISMONIY', '+998935402218', null],
  ['Ergashev Oybek', 'JISMONIY', '+998947116034', null],
  ['Rahimov Doniyor', 'JISMONIY', '+998973028541', null],
  ['Sultonova Malika', 'JISMONIY', '+998916280973', null],
  ['Abdullayev Jahongir', 'JISMONIY', '+998903471265', null],
  ['Nazarova Dilorom', 'JISMONIY', '+998936104892', null],
  ['Xolmatov Ulug‘bek', 'JISMONIY', '+998946720513', null],
  ['To‘rayev Sanjar', 'JISMONIY', '+998971854206', null],
  ['Ismoilova Shahnoza', 'JISMONIY', '+998912603748', null],
  ['Ochilov Farrux', 'JISMONIY', '+998905129634', null],
];

export const customers: Customer[] = CUSTOMER_SEED.map(([name, type, phone, inn], i) => ({
  id: i + 1,
  full_name: name,
  type,
  phone,
  email: type === 'YURIDIK' ? `info@${slugify(name).slice(0, 14)}.uz` : null,
  address: pick(['Toshkent, Sergeli tumani', 'Toshkent, Yunusobod tumani', 'Toshkent, Chilonzor tumani', 'Toshkent viloyati, Zangiota tumani']),
  inn,
  debt: 0, // quyida sotuvlardan hisoblanadi
  created_at: daysAgo(randInt(30, 260)),
  updated_at: daysAgo(randInt(0, 25)),
}));

/* ===== 9. Sotuvlar, tarkibi va to'lovlar ===== */

export const orders: Order[] = [];
export const orderItems: OrderItem[] = [];
export const payments: Payment[] = [];
export const movements: StockMovement[] = [];

{
  let orderId = 1;
  let itemId = 1;
  let paymentId = 1;
  let movementId = 1;

  // Oxirgi 180 kun ichida 96 ta sotuv — hisobot grafiklari mazmunli bo'lishi uchun
  const ORDER_COUNT = 96;
  const sellers = users.filter((u) => u.role === 'SOTUVCHI' || u.role === 'MENEJER');

  for (let i = 0; i < ORDER_COUNT; i++) {
    const ago = Math.floor((1 - i / ORDER_COUNT) * 178);
    const createdAt = daysAgo(ago, randInt(8, 18), randInt(0, 59));
    const customer = pick(customers);
    const warehouse = pick(warehouses);
    const seller = pick(sellers);

    const itemCount = randInt(1, 6);
    const chosen = new Set<number>();
    let subtotal = 0;
    const rows: OrderItem[] = [];

    for (let k = 0; k < itemCount; k++) {
      const product = pick(products);
      if (chosen.has(product.id)) continue;
      chosen.add(product.id);

      const unit = units.find((u) => u.id === product.unit_id)!;
      const bulk = ['dona', 'm', 'kg'].includes(unit.short_name);
      const quantity = bulk ? randInt(20, 400) : randInt(2, 60);
      const total = quantity * product.sale_price;
      subtotal += total;

      rows.push({
        id: itemId++,
        order_id: orderId,
        product_id: product.id,
        quantity,
        unit_price: product.sale_price,
        total_price: total,
      });
    }
    if (rows.length === 0) continue;

    // Chegirma — har beshinchi sotuvda, summaning 1–3% i, 1000 ga yaxlitlangan
    const discount = i % 5 === 0 ? Math.round((subtotal * (0.01 + rand() * 0.02)) / 1000) * 1000 : 0;
    const totalAmount = subtotal - discount;

    const status: OrderStatus =
      ago < 2 ? 'YANGI'
      : ago < 7 ? pick(['TASDIQLANGAN', 'YETKAZILGAN', 'YETKAZILGAN'] as const)
      : rand() < 0.06 ? 'BEKOR_QILINGAN'
      : 'YETKAZILGAN';

    let paidAmount = 0;
    let paymentStatus: PaymentStatus = 'TOLANMAGAN';

    if (status !== 'BEKOR_QILINGAN') {
      const roll = rand();
      if (roll < 0.74) { paidAmount = totalAmount; paymentStatus = 'TOLANGAN'; }
      else if (roll < 0.9) { paidAmount = Math.round((totalAmount * (0.3 + rand() * 0.4)) / 1000) * 1000; paymentStatus = 'QISMAN'; }
      else { paidAmount = 0; paymentStatus = 'TOLANMAGAN'; }

      if (paidAmount > 0) {
        const method: PaymentMethod = pick(['NAQD', 'PLASTIK', 'OTKAZMA'] as const);
        payments.push({
          id: paymentId++, order_id: orderId, amount: paidAmount, method,
          user_id: seller.id, paid_at: createdAt, note: null,
        });
      }
    }

    orders.push({
      id: orderId,
      order_number: `SOT-2026-${String(orderId).padStart(6, '0')}`,
      customer_id: customer.id,
      warehouse_id: warehouse.id,
      user_id: seller.id,
      status,
      payment_status: paymentStatus,
      subtotal,
      discount,
      total_amount: totalAmount,
      paid_amount: paidAmount,
      note: null,
      created_at: createdAt,
      updated_at: createdAt,
      item_count: rows.length,
    });

    orderItems.push(...rows);

    // Har bir sotuv qatori uchun CHIQIM harakati (brief 5-bo'lim, 1-qoida)
    if (status !== 'BEKOR_QILINGAN') {
      for (const row of rows) {
        movements.push({
          id: movementId++,
          product_id: row.product_id,
          warehouse_id: warehouse.id,
          type: 'CHIQIM',
          quantity: row.quantity,
          unit_price: row.unit_price,
          reference_type: 'ORDER',
          reference_id: orderId,
          note: `SOT-2026-${String(orderId).padStart(6, '0')}`,
          user_id: seller.id,
          created_at: createdAt,
        });
      }
    }

    orderId++;
  }

  // Yetkazib beruvchilardan KIRIM harakatlari
  const storekeeper = users.find((u) => u.role === 'OMBORCHI')!;
  for (let i = 0; i < 70; i++) {
    const product = pick(products);
    const warehouse = pick(warehouses);
    const supplier = suppliers.find((s) => s.id === product.supplier_id);
    movements.push({
      id: movementId++,
      product_id: product.id,
      warehouse_id: warehouse.id,
      type: 'KIRIM',
      quantity: Math.round(product.min_stock * (0.5 + rand() * 2)),
      unit_price: product.purchase_price,
      reference_type: 'SUPPLY',
      reference_id: supplier?.id ?? null,
      note: supplier?.name ?? null,
      user_id: storekeeper.id,
      created_at: daysAgo(randInt(0, 178), randInt(8, 17), randInt(0, 59)),
    });
  }

  // Inventarizatsiya korreksiyalari
  for (let i = 0; i < 14; i++) {
    const product = pick(products);
    movements.push({
      id: movementId++,
      product_id: product.id,
      warehouse_id: pick(warehouses).id,
      type: 'KORREKSIYA',
      quantity: randInt(1, 12),
      unit_price: 0,
      reference_type: 'MANUAL',
      reference_id: null,
      note: 'Inventarizatsiya farqi',
      user_id: storekeeper.id,
      created_at: daysAgo(randInt(0, 150), randInt(9, 16), randInt(0, 59)),
    });
  }

  movements.sort((a, b) => b.created_at.localeCompare(a.created_at));
}

/* ===== 10. Mijozlar qarzini sotuvlardan hisoblash (brief 5-bo'lim, 6-qoida) ===== */

for (const customer of customers) {
  const own = orders.filter((o) => o.customer_id === customer.id && o.status !== 'BEKOR_QILINGAN');
  customer.debt = own.reduce((sum, o) => sum + (o.total_amount - o.paid_amount), 0);
  customer.order_count = own.length;
  customer.total_purchase = own.reduce((sum, o) => sum + o.total_amount, 0);
  customer.last_order_at = own.at(-1)?.created_at ?? null;
}

/** Keyingi `id` ni beradi — yangi yozuv qo'shishda ishlatiladi. */
export function nextId<T extends { id: number }>(rows: T[]): number {
  return rows.reduce((max, row) => Math.max(max, row.id), 0) + 1;
}

export const db = {
  users, units, categories, suppliers, warehouses, products,
  stock, customers, orders, orderItems, payments, movements,
};

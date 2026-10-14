/**
 * Qoldiq darajasini aniqlaydigan YAGONA manba (brief 5.7).
 *
 * Bu fayl `common/` da turadi, chunki bir xil qoida uch joyda kerak:
 * `products` (mahsulotlar ro'yxati), `stock` (qoldiqlar jadvali) va
 * `reports` (boshqaruv paneli ko'rsatkichi). Ilgari har bir modul o'z
 * nusxasini yozgan edi va ular bir-biridan farq qilib qoldi — natijada
 * boshqaruv panelida "kritik qoldiq: 0" deb turgani holda ro'yxatda
 * mahsulotlar ko'rinardi.
 *
 * ## Qoidalar
 *
 * `products.min_stock` — BITTA ombor uchun qayta buyurtma nuqtasi, jami
 * qoldiq uchun emas. Shuning uchun mahsulotning umumiy holati eng yomon
 * ombordagi holat bo'yicha aniqlanadi: bitta filialda tugab qolgan bo'lsa,
 * boshqasida ko'p bo'lsa ham bu muammo — mijozga o'sha filialda sotib
 * bo'lmaydi.
 *
 * `min_stock <= 0` — chegara belgilanmagan degani. Bunday mahsulot hech
 * qachon KRITIK hisoblanmaydi: tizimda menejer chegara qo'ymagan bo'lsa,
 * uni ogohlantirish bilan bezovta qilishga asos yo'q. Qoldiq nolga tengligi
 * qoldiqlar jadvalida baribir ko'rinib turadi.
 *
 * Sof funksiyalar — bazasiz sinaladi (`stock-level.util.spec.ts`).
 */

export type StockLevel = 'KRITIK' | 'KAM' | 'YETARLI';

/** KAM darajasi chegarasi: minimal qoldiqdan 25% yuqorigacha. */
const LOW_STOCK_FACTOR = 1.25;

const LEVEL_RANK: Record<StockLevel, number> = { KRITIK: 0, KAM: 1, YETARLI: 2 };

/**
 * Bitta ombordagi qoldiq darajasi.
 *
 * `min_stock <= 0`            → YETARLI (chegara belgilanmagan)
 * `quantity <= min_stock`     → KRITIK
 * `quantity <= min_stock*1.25` → KAM
 * aks holda                   → YETARLI
 */
export function warehouseStockLevel(quantity: number, minStock: number): StockLevel {
  if (minStock <= 0) return 'YETARLI';
  if (quantity <= minStock) return 'KRITIK';
  if (quantity <= minStock * LOW_STOCK_FACTOR) return 'KAM';
  return 'YETARLI';
}

/** Darajalar ro'yxatidan eng yomonini tanlaydi (KRITIK > KAM > YETARLI). */
export function worstOf(levels: StockLevel[]): StockLevel {
  return levels.reduce<StockLevel>(
    (worst, level) => (LEVEL_RANK[level] < LEVEL_RANK[worst] ? level : worst),
    'YETARLI',
  );
}

/**
 * Mahsulotning umumiy holati — barcha omborlardagi qoldiqlar orasidan eng
 * yomoni.
 *
 * Ombor qatorlari umuman bo'lmasa: chegara belgilangan bo'lsa KRITIK
 * (mahsulot hech qayerda yo'q), belgilanmagan bo'lsa YETARLI.
 */
export function productStockLevel(quantities: number[], minStock: number): StockLevel {
  if (minStock <= 0) return 'YETARLI';
  if (quantities.length === 0) return 'KRITIK';
  return worstOf(quantities.map((quantity) => warehouseStockLevel(quantity, minStock)));
}

/**
 * SQL da bir xil qoidani qo'llash uchun shart ifodasi.
 * `reports` moduli agregatsiyada shundan foydalanadi — qoida ikki marta
 * yozilmasligi uchun.
 */
export const CRITICAL_STOCK_SQL = 'p.min_stock > 0 AND s.quantity <= p.min_stock';

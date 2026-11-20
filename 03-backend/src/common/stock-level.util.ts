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

/**
 * UX-2-FIX (🔴 2-band) — `warehouseStockLevel`ning SQL `CASE` varianti,
 * LEKIN qaysi ustunga (yoki ifodaga) nisbatan hisoblanishi CHAQIRUVCHIGA
 * qoldirilgan (`column` — tayyor SQL ifoda, masalan `sa.total`, `sa.worst`,
 * `ws.quantity`; `COALESCE(..., 0)` FUNKSIYA ICHIDA qo'llanadi, chaqiruvchi
 * o'zi qo'shimcha `COALESCE` qilishi shart emas).
 *
 * Nega bitta `LEVEL_SQL` konstantasi (har doim `sa.worst` — "eng yomon
 * ombor") YETARLI EMAS: 2-tur audit — `GET /products` global ro'yxatida
 * (omborsiz) ekranda UMUMIY qoldiq ("997 dona") ko'rsatilardi, lekin daraja
 * ENG YOMON OMBOR bo'yicha hisoblanardi — natijada "997 dona" yonida qizil
 * "Kritik" chiqib, signal 100% hollarda ishga tushib shovqinga aylanardi
 * (xodimlar e'tiborsiz qoldirishni o'rganadi). Qabul qilingan qoida:
 *   - `warehouseId` filtri YO'Q (global ro'yxat, dashboard) → `sa.total`
 *     (xuddi shu raqam ekranda ko'rsatiladi — displeyda ko'rinadigan son va
 *     daraja HAR DOIM bir xil asosdan hisoblanadi).
 *   - `warehouseId` filtri BOR → o'sha ombordagi aniq qoldiq (`ws.quantity`,
 *     "eng yomon ombor" EMAS — foydalanuvchi aynan shu omborni so'ragan).
 * `productStockLevel`/`worstOf` (eng yomon ombor bo'yicha) hamon to'g'ri va
 * ishlatiladi — FAQAT bitta mahsulotning BARCHA omborlar bo'yicha to'liq
 * taqsimoti bir ekranda ko'rinadigan joyларда (`ProductsService.findOne()`),
 * u yerda mos kelmaslik xavfi yo'q.
 */
export function levelSql(column: string): string {
  return `CASE
  WHEN p.min_stock <= 0 THEN 'YETARLI'
  WHEN COALESCE(${column}, 0) <= p.min_stock THEN 'KRITIK'
  WHEN COALESCE(${column}, 0) <= p.min_stock * ${LOW_STOCK_FACTOR} THEN 'KAM'
  ELSE 'YETARLI'
END`;
}

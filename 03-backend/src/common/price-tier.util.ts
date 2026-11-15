import { PriceType } from '../database/entities/enums.js';

/**
 * RET-02 (ACCEPTANCE.md, D-bo'lim) — mijoz narx toifasiga mos narxni
 * tanlaydigan YAGONA qoida.
 *
 * `OrdersService.create()` (sotuv paytida avtomatik narx) va
 * `ProductsService` (mahsulot javobida `prices` xaritasini ko'rsatish)
 * ikkisi ham shu funksiyadan foydalanadi.
 *
 * Qoida: `tierPrices[priceType]` topilsa — shu qiymat; topilmasa (masalan
 * mahsulotda faqat CHAKANA narxi kiritilgan, lekin ULGURJI mijoz sotib
 * olmoqda) — `fallbackSalePrice` (`products.sale_price`). Xato BERMAYDI —
 * ACCEPTANCE.md RET-02 "chekka holatlar" bandi.
 *
 * Sof funksiya — baza yoki boshqa yon ta'sirlarga bog'liq emas.
 */
export function resolveTierPrice(
  priceType: PriceType,
  fallbackSalePrice: number,
  tierPrices: Partial<Record<PriceType, number>>,
): number {
  const price = tierPrices[priceType];
  return price !== undefined ? price : fallbackSalePrice;
}

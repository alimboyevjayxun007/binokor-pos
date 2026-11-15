/**
 * RET-01 (ACCEPTANCE.md, D-bo'lim) — ko'p o'lchov birligi konvertatsiyasi.
 *
 * Sof funksiya — `OrdersService.create()` kassir TANLAGAN birlikdagi
 * miqdorni (masalan "4 qop") bazaviy birlikdagi miqdorga (masalan "0.2
 * tonna") aylantirish uchun shu yerdan foydalanadi, so'ng aynan shu qiymat
 * `stock.quantity`dan ayiriladi va `stock_movements.quantity`ga yoziladi.
 *
 * `factor_to_base` — `unit_conversions.factor_to_base` (yoki bazaviy
 * birlikning o'zi tanlangan bo'lsa `1`). Miqdor 3 kasr xonaga yaxlitlanadi —
 * `stock.quantity`/`order_items.quantity` ustunlari bilan bir xil aniqlik
 * (`orders.service.ts`dagi `round3` bilan bir xil qoida).
 */
export function convertToBase(quantitySelectedUnit: number, factorToBase: number): number {
  if (factorToBase <= 0) {
    throw new RangeError(`factor_to_base noldan katta bo'lishi kerak: ${factorToBase}`);
  }
  if (quantitySelectedUnit <= 0) {
    throw new RangeError(`Miqdor noldan katta bo'lishi kerak: ${quantitySelectedUnit}`);
  }
  return Math.round(quantitySelectedUnit * factorToBase * 1000) / 1000;
}

/** `SOT-{yil}-{6 xonali ketma-ket raqam}` — masalan `SOT-2026-000097`. */
const ORDER_NUMBER_PATTERN = /^SOT-(\d{4})-(\d{6})$/;

/**
 * Keyingi sotuv raqamini hisoblaydi (brief 5-bo'lim, 7-qoida).
 *
 * Ketma-ket raqam HAR YIL uchun alohida hisoblanadi: agar `lastOrderNumber`
 * joriy yilga tegishli bo'lmasa (yoki umuman bo'lmasa), hisob 1 dan qaytadan
 * boshlanadi.
 *
 * Sof funksiya — chaqiruvchi (`orders.service.ts`) shu yildagi eng katta
 * `order_number`ni bazadan o'zi topib, shu yerga uzatadi.
 *
 * @param year joriy yil (sotuv yaratilayotgan payt, masalan `new Date().getFullYear()`)
 * @param lastOrderNumber shu yildagi eng katta `order_number` (topilmasa `null`)
 */
export function generateOrderNumber(year: number, lastOrderNumber: string | null): string {
  const match = lastOrderNumber?.match(ORDER_NUMBER_PATTERN) ?? null;
  const isSameYear = match !== null && Number(match[1]) === year;
  const nextSequence = isSameYear ? Number(match![2]) + 1 : 1;

  return `SOT-${year}-${String(nextSequence).padStart(6, '0')}`;
}

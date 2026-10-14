/**
 * Hisobotlar uchun sof (side-effectsiz) hisob-kitob funksiyalari.
 *
 * Servisdan ajratilgan — shunda ma'lumotlar bazasisiz, oddiy unit testlar
 * bilan tekshirish mumkin (`report-math.util.spec.ts`).
 */

/**
 * Foiz o'zgarishi: `((joriy - oldingi) / oldingi) * 100`, 1 kasr xonagacha.
 *
 * `oldingi` 0 bo'lsa (nolga bo'linish) — soxta raqam qo'ymasdan 0 qaytaradi,
 * chunki "0 dan o'sish" foizi aniqlanmagan (brief: "hisoblash uchun
 * ma'lumot yetmaganda 0 qaytar").
 */
export function percentDelta(previous: number, current: number): number {
  if (!previous) return 0;
  return Number((((current - previous) / previous) * 100).toFixed(1));
}

/**
 * O'rtacha chek — sotuvlar soni 0 bo'lganda nolga bo'linish bo'lmasligi kerak.
 */
export function averageCheck(revenue: number, orderCount: number): number {
  if (!orderCount) return 0;
  return Math.round(revenue / orderCount);
}

/**
 * Ulush foizi (masalan, kategoriya ulushi) — yig'indi 0 bo'lganda 0 qaytaradi.
 */
export function sharePercent(amount: number, total: number): number {
  if (!total) return 0;
  return Math.round((amount / total) * 100);
}

/**
 * Sof foyda = tushum − tannarx. Tushum tannarxdan kichik bo'lsa natija
 * tabiiy ravishda manfiy chiqadi (zarar bilan sotilgan holat) — bu
 * to'g'ri xatti-harakat, yashirilmaydi.
 */
export function netProfit(revenue: number, cost: number): number {
  return revenue - cost;
}

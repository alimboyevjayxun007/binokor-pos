/** `SOT-{yil}-{6 xonali ketma-ket raqam}` — masalan `SOT-2026-000097`. */

/**
 * Sotuv raqamini (yil + ketma-ket raqam) formatlaydi (brief 5-bo'lim, 7-qoida).
 *
 * DAT-03 (PROBLEM_FIX_27_10_2026.md, domen eksperti tuzatishi 2026-10-27):
 * ilgari bu modul "shu yildagi eng katta `order_number`ni toping va +1
 * qiling" mantig'ini o'z ichiga olardi (`generateOrderNumber`) — chaqiruvchi
 * (`orders.service.ts`) oxirgi raqamni `pessimistic_write` qulfi bilan
 * bazadan qidirardi. Bo'sh jadvalga (yangi yil boshida yoki bo'sh bazada)
 * `FOR UPDATE` qulf qo'yib bo'lmaydi — ikki parallel sotuv bir xil raqamni
 * olib, ikkinchisi `UQ_order_number` bilan qulardi.
 *
 * Endi ketma-ket raqam `order_number_counters` jadvalidagi ATOMIK
 * `INSERT ... ON CONFLICT (year) DO UPDATE ... RETURNING last_seq` orqali
 * olinadi (`orders.service.ts`) — bu funksiya endi faqat TAYYOR (hisoblagich
 * qaytargan) raqamni formatlaydi. Yillik qayta boshlash endi JADVAL
 * darajasida ta'minlanadi: har bir yil uchun ALOHIDA qator (PRIMARY KEY
 * `year`), shuning uchun har bir yilning hisoblagichi boshqa yildan
 * mustaqil ravishda 1dan boshlanadi.
 *
 * Sof funksiya — chaqiruvchi hisoblagichdan olingan `sequence`ni shu yerga
 * uzatadi.
 *
 * @param year joriy yil (sotuv yaratilayotgan payt, masalan `new Date().getFullYear()`)
 * @param sequence hisoblagichdan olingan ketma-ket raqam (1 dan boshlanadi)
 */
export function formatOrderNumber(year: number, sequence: number): string {
  if (!Number.isInteger(sequence) || sequence < 1) {
    throw new RangeError(`Ketma-ket raqam 1 dan kichik bo'lishi mumkin emas: ${sequence}`);
  }
  return `SOT-${year}-${String(sequence).padStart(6, '0')}`;
}

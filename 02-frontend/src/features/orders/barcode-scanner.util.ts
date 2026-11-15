/**
 * POS-01 (ACCEPTANCE.md, E-bo'lim) — skaner-detektsiya sof funksiyalari.
 *
 * Qabul mezoni: 6+ raqamli ketma-ketlik <50ms oraliq bilan + `Enter`.
 * Chekka holat (ACCEPTANCE.md "chekka holatlar"): mahsulot nomidagi/qo'lda
 * kiritilgan raqamlar bilan adashtirmaslik uchun MINIMAL UZUNLIK 8+ va
 * FAQAT-RAQAM filtri qo'llanadi (6+ dan qattiqroq — ikkala talabni ham
 * qondiradi). Qo'lda (sekin) kiritish oddiy qidiruv matni sifatida
 * talqin qilinadi — bu funksiyalar DOM/React'dan mustaqil, shuning uchun
 * `NewOrderPage.tsx`dagi haqiqiy `onKeyDown` oqimidan ALOHIDA sinaladi.
 */

export interface ScanKeystroke {
  /** `KeyboardEvent.key` — faqat bitta belgi kutiladi ('0'..'9'). */
  key: string;
  /** `performance.now()`/`Date.now()` — millisekundlarda. */
  time: number;
}

/** Chekka holat — mahsulot nomidagi raqamlar bilan adashtirmaslik uchun. */
export const MIN_BARCODE_LENGTH = 8;
/** Qabul mezoni — ketma-ket tugmalar orasidagi maksimal farq. */
export const MAX_KEY_INTERVAL_MS = 50;

/**
 * Berilgan ketma-ketlik HAQIQIY skaner kiritishi (tez, faqat raqam,
 * yetarlicha uzun) ekanligini aniqlaydi. Qo'lda sekin yoki qisqa
 * (masalan mahsulot nomidagi raqam) kiritish `false` qaytaradi.
 */
export function isScannerSequence(buffer: ScanKeystroke[]): boolean {
  if (buffer.length < MIN_BARCODE_LENGTH) return false;
  if (!buffer.every((k) => /^[0-9]$/.test(k.key))) return false;
  for (let i = 1; i < buffer.length; i++) {
    if (buffer[i]!.time - buffer[i - 1]!.time >= MAX_KEY_INTERVAL_MS) return false;
  }
  return true;
}

/** Buferdagi tugmalardan shtrix-kod matnini yig'adi. */
export function extractBarcode(buffer: ScanKeystroke[]): string {
  return buffer.map((k) => k.key).join('');
}

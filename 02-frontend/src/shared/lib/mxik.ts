/**
 * POS-04 (ACCEPTANCE.md, E-bo'lim) — O'zbekiston MXIK/IKPU kodi formati.
 *
 * Backend (`03-backend/src/modules/products/dto/create-product.dto.ts`)
 * bilan AYNAN BIR XIL qoida: majburiy EMAS (bo'sh satr — "to'ldirilmagan"),
 * lekin kiritilsa aniq 17 raqamdan iborat bo'lishi SHART.
 */
export function isValidMxikCode(value: string): boolean {
  const trimmed = value.trim();
  return trimmed === '' || /^\d{17}$/.test(trimmed);
}

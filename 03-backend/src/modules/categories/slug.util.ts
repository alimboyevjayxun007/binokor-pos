/**
 * Kategoriya `slug` maydonini hosil qiluvchi sof funksiyalar (brief 4.2, B).
 *
 * Sof funksiya — baza yoki boshqa yon ta'sirlarsiz, shuning uchun unit test
 * yozish oson (`slug.util.spec.ts`).
 */

/** O'zbekcha matnlarda uchraydigan barcha apostrof variantlari. */
const APOSTROPHE_PATTERN = /['‘’ʻʼ`]/g;

/**
 * Nomdan slug hosil qiladi: kichik harf, apostroflar olib tashlanadi,
 * bo'shliqlar `-` ga aylanadi, lotin harf/raqam/chiziqchadan boshqa belgilar
 * tashlab yuboriladi.
 */
export function slugify(name: string): string {
  return name
    .trim()
    .toLowerCase()
    .replace(APOSTROPHE_PATTERN, '')
    .replace(/\s+/g, '-')
    .replace(/[^a-z0-9-]/g, '')
    .replace(/-+/g, '-')
    .replace(/^-+|-+$/g, '');
}

/**
 * Berilgan asosiy slug band bo'lsa, `-2`, `-3`, ... qo'shib bo'sh variantni
 * topadi. `existing` ro'yxatida tekshirilayotgan yozuvning o'zi bo'lmasligi
 * kerak (yangilashda chaqiruvchi tomondan chetlab o'tiladi).
 */
export function uniqueSlug(base: string, existing: string[]): string {
  if (!existing.includes(base)) return base;

  let counter = 2;
  let candidate = `${base}-${counter}`;
  while (existing.includes(candidate)) {
    counter += 1;
    candidate = `${base}-${counter}`;
  }
  return candidate;
}

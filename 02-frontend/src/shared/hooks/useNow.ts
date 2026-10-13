/**
 * Komponent birinchi render bo'lgan paytdagi vaqtni qaytaradi.
 *
 * `new Date()` ni to'g'ridan-to'g'ri render ichida chaqirish React uchun
 * "nopok" (impure) amal — har renderda boshqa qiymat chiqadi va natija
 * oldindan aytib bo'lmaydigan bo'lib qoladi. `useState` ning dangasa
 * initializatori esa faqat BIR MARTA ishlaydi, shuning uchun qiymat
 * komponent umri davomida barqaror qoladi.
 */
import { useState } from 'react';

export function useNow(): Date {
  const [now] = useState(() => new Date());
  return now;
}

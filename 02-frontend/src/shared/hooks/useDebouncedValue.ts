/**
 * Qidiruv maydonlari uchun debounce — har bosilgan tugmada so'rov
 * yubormaslik uchun qiymatni `delay` millisekund kutib qaytaradi.
 *
 * Bu yerda `useEffect` o'rinli: taymer — tashqi tizim, va uni tozalash
 * (`clearTimeout`) ham shu yerda bo'lishi kerak.
 */
import { useEffect, useState } from 'react';

export function useDebouncedValue<T>(value: T, delay = 350): T {
  const [debounced, setDebounced] = useState(value);

  useEffect(() => {
    const timer = setTimeout(() => setDebounced(value), delay);
    return () => clearTimeout(timer);
  }, [value, delay]);

  return debounced;
}

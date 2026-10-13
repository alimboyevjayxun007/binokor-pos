import type { ValueTransformer } from 'typeorm';

/**
 * PostgreSQL `NUMERIC` ustunini JS `number` sifatida qaytaradi.
 *
 * `pg` drayveri NUMERIC ni **satr** ko'rinishida beradi (aniqlikni yo'qotmaslik
 * uchun), lekin JSON javobda `"48000.00"` emas, `48000` bo'lishi kerak —
 * frontend raqam kutadi. Shu sababli barcha pul va miqdor ustunlarida
 * shu transformer ishlatiladi.
 */
export const numericTransformer: ValueTransformer = {
  to: (value: number | null) => value,
  from: (value: string | null) => (value === null ? null : Number(value)),
};

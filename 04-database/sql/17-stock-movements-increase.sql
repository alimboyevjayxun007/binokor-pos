-- =============================================================================
-- BINOKOR — 17-stock-movements-increase.sql
-- RET-07 (ACCEPTANCE.md, D-bo'lim + PROBLEM_FIX_27_10_2026.md): musbat korreksiya
-- =============================================================================
--
-- Muammo: `stock-movements.service.ts`da `KORREKSIYA` doim `sign = -1` bilan
-- ishlatilardi — inventarizatsiyada chiqqan ORTIQCHA tovarni tizimga musbat
-- korreksiya bilan kiritib bo'lmasdi.
--
-- Yechim: `is_increase BOOLEAN NULL` ustuni. Faqat `KORREKSIYA` uchun
-- ma'noga ega: `true` -> qoldiq oshadi, `false`/`NULL` -> kamayadi (orqaga
-- moslik — eski yozuvlar `NULL` bilan qoladi va xatti-harakati o'zgarmaydi).
-- `KIRIM`/`CHIQIM` uchun har doim `NULL` (yo'nalish `type` orqali).
--
-- Idempotent — `ADD COLUMN IF NOT EXISTS`. Mavjud qatorlar o'zgarmaydi.
--
-- Ishlatish:
--   psql -h 127.0.0.1 -U postgres -d binokor_db   -f 17-stock-movements-increase.sql
--   psql -h 127.0.0.1 -U postgres -d binokor_test -f 17-stock-movements-increase.sql
-- =============================================================================

ALTER TABLE stock_movements
    ADD COLUMN IF NOT EXISTS is_increase boolean;

COMMENT ON COLUMN stock_movements.is_increase IS
    'RET-07 — faqat KORREKSIYA uchun: true=qoldiq oshadi, false/NULL=kamayadi (eski xatti-harakat).';

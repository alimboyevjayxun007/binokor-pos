-- =============================================================================
-- BINOKOR — 05-anonymize.sql
-- O'RQ-547: Mijozni anonimlashtirish huquqi (ACCEPTANCE.md, B-bo'lim —
-- "Eksport / o'chirish (anonimlashtirish) huquqi")
-- =============================================================================
--
-- Sotuv tarixi bor mijozni jismonan o'chirib bo'lmaydi
-- (`orders.customer_id` ustida `ON DELETE RESTRICT`) — shuning uchun
-- `PATCH /customers/:id/anonymize` (`03-backend/src/modules/customers/`)
-- PII maydonlarini (`full_name`, `phone`, `email`, `address`, `inn`) tozalab,
-- shu ustunni `true` qiladi. Qayta anonimlashtirish `409` bilan rad etiladi.
--
-- Idempotent — `ADD COLUMN IF NOT EXISTS` tufayli bazada ustun mavjud bo'lsa
-- ham xavfsiz qayta ishga tushiriladi. `04-audit-log.sql` kabi TO'G'RIDAN-
-- TO'G'RI `psql -f` bilan ishlaydi.
--
-- Ishlatish:
--   psql -h 127.0.0.1 -U postgres -d binokor_db   -f 05-anonymize.sql
--   psql -h 127.0.0.1 -U postgres -d binokor_test -f 05-anonymize.sql
-- =============================================================================

ALTER TABLE customers ADD COLUMN IF NOT EXISTS is_anonymized boolean NOT NULL DEFAULT false;

COMMENT ON COLUMN customers.is_anonymized IS
  'O''RQ-547 — true bo''lsa, PII (full_name/phone/email/address/inn) tozalangan; qayta anonimlashtirish 409.';

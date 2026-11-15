-- =============================================================================
-- BINOKOR — 13-refund-payments.sql
-- RET-08 (ACCEPTANCE.md + PROBLEM_FIX_27_10_2026.md, domen eksperti
-- tuzatishi 2026-10-27): sotuv bekor qilinganda pul qaytarilmasligi
-- =============================================================================
--
-- Muammo: naqd to'langan sotuv bekor qilinganda (`updateStatus` ->
-- `BEKOR_QILINGAN`) tovar omborga qaytadi, lekin kassadan pul qaytarish
-- (refund) yozilmaydi — kassaning haqiqiy balansi tizimdagidan farq beradi.
--
-- Yechim (domen eksperti tuzatishi — "manfiy to'lov" EMAS, chunki u mavjud
-- `CHECK (amount > 0)` ni buzardi va buxgalteriya nuqtai nazaridan
-- `SUM(amount)` olinganda qaytarilgan/olingan pulni farqlamay qo'yardi):
-- `payments.type` (`TOLOV`|`QAYTARISH`) ustuni, `amount` doim MUSBAT.
-- Bekor qilishda `paid_amount > 0` bo'lsa yangi `type='QAYTARISH'` yozuvi
-- (`amount = paid_amount`) qo'shiladi, `order.paid_amount -> 0`.
-- `ReportsService` naqd oqimi endi
-- `SUM(CASE WHEN type='TOLOV' THEN amount ELSE -amount END)` bilan hisoblanadi.
--
-- `type` `audit_logs.action`/`customers.price_type` kabi VARCHAR+CHECK
-- (yangi PG ENUM turi emas) — ushbu faylning o'zidagi barcha qo'shimcha
-- maydonlar bilan bir xil uslub.
--
-- Idempotent. `binokor_db`dagi mavjud to'lov yozuvlari O'ZGARTIRILMAYDI —
-- hammasi standart `type='TOLOV'` bilan to'ldiriladi (tarixiy to'lovlar
-- haqiqatan ham TO'LOV bo'lgan, bu to'g'ri qiymat).
--
-- Ishlatish:
--   psql -h 127.0.0.1 -U postgres -d binokor_db   -f 13-refund-payments.sql
--   psql -h 127.0.0.1 -U postgres -d binokor_test -f 13-refund-payments.sql
-- =============================================================================

ALTER TABLE payments ADD COLUMN IF NOT EXISTS type varchar(12) NOT NULL DEFAULT 'TOLOV';

DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'chk_payments_type') THEN
    ALTER TABLE payments ADD CONSTRAINT chk_payments_type CHECK (type IN ('TOLOV', 'QAYTARISH'));
  END IF;
END $$;

CREATE INDEX IF NOT EXISTS idx_payments_type ON payments (type);

COMMENT ON COLUMN payments.type IS
  'RET-08 — TOLOV (standart) yoki QAYTARISH (sotuv bekor qilinganda, amount har doim '
  'MUSBAT — mavjud CHECK(amount>0) buzilmaydi). Naqd oqimi: SUM(CASE type=''TOLOV'' '
  'THEN amount ELSE -amount END).';

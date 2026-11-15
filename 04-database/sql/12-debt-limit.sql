-- =============================================================================
-- BINOKOR — 12-debt-limit.sql
-- RET-03 (ACCEPTANCE.md + PROBLEM_FIX_27_10_2026.md): qarz limiti va
-- to'lov muddati — nazoratsiz qarz (eng katta moliyaviy xavf)
-- =============================================================================
--
-- Muammo: `customers.debt` yoziladi, lekin kredit limiti (`debt_limit`) va
-- to'lov muddati (`due_date`) yo'q edi — kassir xohlagan summani 0 so'm
-- to'lov bilan nasiyaga chiqarib yuborishi mumkin edi.
--
-- Yechim: `customers.debt_limit` (`0` = limitsiz — ba'zi mijozga chegarasiz
-- ishonch, regress yo'q) va `default_payment_days` (standart 15 kun).
-- `orders.due_date` — sotuv yaratilganda `created_at + default_payment_days`
-- (OrdersService.create, faqat to'liq to'lanmagan holatlarda).
--
-- Idempotent. `binokor_db`dagi mavjud qatorlar O'ZGARTIRILMAYDI (standart
-- qiymatlar bilan to'ldiriladi — hammasi `debt_limit=0` (nazoratsiz),
-- `default_payment_days=15`, eski `orders.due_date=NULL` holatida qoladi —
-- tarix tiklanmaydi, bu kutilgan cheklov, DAT-02 bilan bir xil mantiq).
--
-- Ishlatish:
--   psql -h 127.0.0.1 -U postgres -d binokor_db   -f 12-debt-limit.sql
--   psql -h 127.0.0.1 -U postgres -d binokor_test -f 12-debt-limit.sql
-- =============================================================================

ALTER TABLE customers ADD COLUMN IF NOT EXISTS debt_limit numeric(14,2) NOT NULL DEFAULT 0;
ALTER TABLE customers ADD COLUMN IF NOT EXISTS default_payment_days integer NOT NULL DEFAULT 15;

DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'chk_customers_debt_limit') THEN
    ALTER TABLE customers ADD CONSTRAINT chk_customers_debt_limit CHECK (debt_limit >= 0);
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'chk_customers_payment_days') THEN
    ALTER TABLE customers ADD CONSTRAINT chk_customers_payment_days CHECK (default_payment_days > 0);
  END IF;
END $$;

COMMENT ON COLUMN customers.debt_limit IS
  'RET-03 — kredit limiti. 0 = limitsiz (tekshiruv yo''q). Yangi sotuv qarzni oshirib bu '
  'qiymatdan oshsa, OrdersService.create 409 bilan rad etadi (tranzaksiya bekor).';
COMMENT ON COLUMN customers.default_payment_days IS
  'RET-03 — nasiya to''lov muddati (kun). orders.due_date = created_at + shu qiymat.';

ALTER TABLE orders ADD COLUMN IF NOT EXISTS due_date timestamptz;
CREATE INDEX IF NOT EXISTS idx_orders_due_date ON orders (due_date) WHERE due_date IS NOT NULL;

COMMENT ON COLUMN orders.due_date IS
  'RET-03 — nasiya to''lov muddati (created_at + customer.default_payment_days). To''liq '
  'to''langan sotuvda NULL (qarz yo''q — muddat ma''nosiz). Muddati o''tgan, TO''LIQ nasiya '
  '(paid_amount=0) sotuv bor mijozga yangi nasiya savdosi bloklanadi.';

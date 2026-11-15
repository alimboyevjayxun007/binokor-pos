-- =============================================================================
-- BINOKOR — 22-cash-shifts.sql
-- POS-03 (ACCEPTANCE.md, E-bo'lim + PROBLEM_FIX_27_10_2026.md): kassa
-- smenasi (Shift / X-Z hisobot) moduli butunlay yo'q edi
-- =============================================================================
--
-- Muammo: kassa qachon ochilgani/yopilgani, smena davomida qancha naqd pul
-- kutilayotgani va haqiqiy kassadagi summa farqi (kamomad/ortiqcha) hech
-- qayerda qayd etilmaydi.
--
-- Yechim — `cash_shifts` jadvali:
--   * `warehouse_id` + `status='OCHIQ'` bo'yicha QISMAN UNIQUE indeks — bir
--     ombor uchun bir vaqtda faqat BITTA ochiq smena bo'lishini DB
--     darajasida kafolatlaydi (parallel "ochish" so'rovlari poyga holatiga
--     tushmaydi — ikkinchisi 23505/409 bilan rad etiladi).
--   * `expected_cash`/`actual_cash`/`difference` FAQAT yopilganda (Z-hisobot)
--     yoziladi — ochiq smenada `NULL` (X-hisobot har safar jonli hisoblanadi,
--     hech narsa saqlanmaydi).
--   * `is_forced` — ADMIN boshqa kassirning ochiq qolgan smenasini (masalan
--     u hisoblamasdan ketgan) majburan yopganda `true`, `actual_cash`/
--     `difference` shu holatda `NULL` qoladi ("tasdiqlanmagan" belgisi).
--
-- Idempotent — `CREATE TABLE IF NOT EXISTS` + indeks mavjudligini
-- tekshiruvchi bloklar. `binokor_db`dagi mavjud yozuvlarga ta'sir qilmaydi
-- (yangi, bo'sh jadval).
--
-- Ishlatish:
--   psql -h 127.0.0.1 -U postgres -d binokor_db   -f 22-cash-shifts.sql
--   psql -h 127.0.0.1 -U postgres -d binokor_test -f 22-cash-shifts.sql
-- =============================================================================

CREATE TABLE IF NOT EXISTS cash_shifts (
    id SERIAL PRIMARY KEY,
    warehouse_id integer NOT NULL REFERENCES warehouses(id) ON DELETE RESTRICT,
    opened_by integer NOT NULL REFERENCES users(id) ON DELETE RESTRICT,
    opened_at timestamptz NOT NULL DEFAULT now(),
    starting_cash numeric(14,2) NOT NULL DEFAULT 0,
    closed_by integer REFERENCES users(id) ON DELETE RESTRICT,
    closed_at timestamptz,
    expected_cash numeric(14,2),
    actual_cash numeric(14,2),
    difference numeric(14,2),
    status varchar(10) NOT NULL DEFAULT 'OCHIQ',
    is_forced boolean NOT NULL DEFAULT false
);

DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'chk_cash_shifts_status') THEN
    ALTER TABLE cash_shifts ADD CONSTRAINT chk_cash_shifts_status CHECK (status IN ('OCHIQ', 'YOPIQ'));
  END IF;
END $$;

-- Bir ombor uchun bir vaqtda faqat BITTA OCHIQ smena — ACCEPTANCE.md POS-03.
CREATE UNIQUE INDEX IF NOT EXISTS uq_cash_shifts_one_open_per_warehouse
  ON cash_shifts (warehouse_id) WHERE status = 'OCHIQ';

CREATE INDEX IF NOT EXISTS idx_cash_shifts_warehouse ON cash_shifts (warehouse_id);
CREATE INDEX IF NOT EXISTS idx_cash_shifts_status ON cash_shifts (status);

COMMENT ON TABLE cash_shifts IS
  'POS-03 — kassa smenasi (X/Z hisobot). Bir ombor uchun bir vaqtda faqat bitta OCHIQ smena.';
COMMENT ON COLUMN cash_shifts.expected_cash IS
  'Z-hisobot: starting_cash + Sigma(naqd TOLOV) - Sigma(naqd QAYTARISH). Faqat yopilganda yoziladi.';
COMMENT ON COLUMN cash_shifts.is_forced IS
  'true — ADMIN boshqa kassirning smenasini majburan yopgan (actual_cash/difference NULL, "tasdiqlanmagan").';

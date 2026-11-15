-- =============================================================================
-- BINOKOR — 15-supplier-payments.sql
-- RET-05 (ACCEPTANCE.md, D-bo'lim): ta'minotchiga qilingan to'lovlar
-- =============================================================================
--
-- `14-supplies.sql`ga bog'liq (FK `suppliers`ga). `supply_id` ATAYLAB yo'q —
-- ACCEPTANCE.md sxemasi bo'yicha to'lov umumiy ta'minotchi balansiga qarshi
-- yoziladi, FAQAT SHU keyin `SuppliersService.recordPayment` eng eski OCHIQ
-- fakturalarni FIFO tartibida yopib boradi (bookkeeping — akt sverkada har
-- bir faktura o'z holatini ko'rsatishi uchun).
--
-- `suppliers.debt` = Σsupplies.total_amount − Σsupplier_payments.amount
-- (hisoblangan, ustun emas) — `GET /suppliers/:id`da qaytariladi.
--
-- Idempotent — `CREATE TABLE IF NOT EXISTS`.
--
-- Ishlatish:
--   psql -h 127.0.0.1 -U postgres -d binokor_db   -f 15-supplier-payments.sql
--   psql -h 127.0.0.1 -U postgres -d binokor_test -f 15-supplier-payments.sql
-- =============================================================================

CREATE TABLE IF NOT EXISTS supplier_payments (
    id integer GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    supplier_id integer NOT NULL REFERENCES suppliers(id) ON DELETE RESTRICT,
    amount numeric(14,2) NOT NULL CHECK (amount > 0),
    user_id integer NOT NULL REFERENCES users(id) ON DELETE RESTRICT,
    paid_at timestamp with time zone DEFAULT now() NOT NULL,
    note text
);

CREATE INDEX IF NOT EXISTS idx_supplier_payments_supplier ON supplier_payments(supplier_id);
CREATE INDEX IF NOT EXISTS idx_supplier_payments_paid_at ON supplier_payments(paid_at DESC);

COMMENT ON TABLE supplier_payments IS
    'RET-05 — ta''minotchiga qilingan to''lov. supply_id YO''Q (umumiy balans); '
    'debt = Σsupplies.total_amount − Σsupplier_payments.amount so''rov vaqtida hisoblanadi.';

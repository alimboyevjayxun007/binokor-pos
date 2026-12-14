-- =============================================================================
-- BINOKOR — 32-fiscal-payload.sql
-- ADR-14 — fiscal payload completeness: a sale is bound to the cash register
-- it was rung up on; fiscal receipts know whether they are a sale or a refund.
-- =============================================================================
--
-- 1) `orders.cash_register_id` (nullable, FK RESTRICT -> cash_registers).
--    Set by the server on `POST /orders` from the seller's OWN open shift in
--    the order's warehouse when that shift has a register; never from client
--    input. Existing orders stay NULL (no backfill: the register of an old
--    sale is unknown).
-- 2) `fiscal_receipts.receipt_type` (`SALE` | `REFUND`, default `SALE`, so
--    every existing row becomes a sale attempt) and
--    `fiscal_receipts.refund_of_receipt_id` (nullable self FK, NO ACTION so
--    deleting an order still cascades over both rows in one statement) — a
--    refund attempt points at the successful sale receipt it reverses.
-- 3) One index per new foreign key column (structural invariant 6.2).
--
-- No new table, no permission change: tables 29, foreign keys 65 -> 67.
--
-- Idempotent — ADD COLUMN IF NOT EXISTS, pg_constraint checks,
-- CREATE INDEX IF NOT EXISTS.
--
-- Usage:
--   psql -h 127.0.0.1 -U postgres -d binokor_db   -f 32-fiscal-payload.sql
--   psql -h 127.0.0.1 -U postgres -d binokor_test -f 32-fiscal-payload.sql
-- =============================================================================

BEGIN;

-- -----------------------------------------------------------------------------
-- 1) orders.cash_register_id
-- -----------------------------------------------------------------------------
ALTER TABLE orders ADD COLUMN IF NOT EXISTS cash_register_id integer;
DO $$ BEGIN
    IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'fk_orders_cash_register') THEN
        ALTER TABLE orders ADD CONSTRAINT fk_orders_cash_register
            FOREIGN KEY (cash_register_id) REFERENCES cash_registers(id) ON DELETE RESTRICT;
    END IF;
END $$;
CREATE INDEX IF NOT EXISTS idx_orders_cash_register ON orders (cash_register_id);

COMMENT ON COLUMN orders.cash_register_id IS
    'ADR-14 — sotuv qaysi kassada urilgan (sotuvchining shu ombordagi o''z ochiq smenasi kassasi). Server qo''yadi, mijozdan olinmaydi.';

-- -----------------------------------------------------------------------------
-- 2) fiscal_receipts.receipt_type + refund_of_receipt_id
-- -----------------------------------------------------------------------------
ALTER TABLE fiscal_receipts ADD COLUMN IF NOT EXISTS receipt_type varchar(10) NOT NULL DEFAULT 'SALE';
ALTER TABLE fiscal_receipts ADD COLUMN IF NOT EXISTS refund_of_receipt_id integer;
DO $$ BEGIN
    IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'chk_fiscal_receipts_receipt_type') THEN
        ALTER TABLE fiscal_receipts ADD CONSTRAINT chk_fiscal_receipts_receipt_type
            CHECK (receipt_type IN ('SALE', 'REFUND'));
    END IF;
    IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'fk_fiscal_receipts_refund_of') THEN
        ALTER TABLE fiscal_receipts ADD CONSTRAINT fk_fiscal_receipts_refund_of
            FOREIGN KEY (refund_of_receipt_id) REFERENCES fiscal_receipts(id);
    END IF;
END $$;
CREATE INDEX IF NOT EXISTS idx_fiscal_receipts_refund_of ON fiscal_receipts (refund_of_receipt_id);

COMMENT ON COLUMN fiscal_receipts.receipt_type IS
    'ADR-14 — SALE (sotuv cheki) yoki REFUND (fiskallangan sotuv bekor qilinganda qaytarish cheki).';
COMMENT ON COLUMN fiscal_receipts.refund_of_receipt_id IS
    'ADR-14 — REFUND urinishi qaytaradigan MUVAFFAQIYATLI SALE cheki; SALE da NULL.';

COMMIT;

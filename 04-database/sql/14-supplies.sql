-- =============================================================================
-- BINOKOR — 14-supplies.sql
-- RET-05 (ACCEPTANCE.md, D-bo'lim + PROBLEM_FIX_27_10_2026.md): ta'minotchilar
-- oldidagi qarz (accounts payable) — kirim fakturalari
-- =============================================================================
--
-- Muammo: zavoddan konsignatsiyaga olingan tovar do'konning ta'minotchi
-- oldidagi qarzi, lekin tizimda umuman yuritilmaydi (faktura, to'lov, qarz
-- hisobi yo'q).
--
-- Yechim: `supplies` (kirim fakturasi) + `supply_items` (faktura qatorlari).
-- Faktura yaratilgan ONDA (tasdiqlash alohida bosqich emas — qabul qilish
-- va yozuv bitta amal) har bir qator uchun `stock_movements`ga `KIRIM`
-- (`reference_type='SUPPLY'`, `reference_id=supplies.id`) yoziladi.
-- Ta'minotchi qarzi (`suppliers.debt`) alohida ustun EMAS — so'rov vaqtida
-- `Σsupplies.total_amount − Σsupplier_payments.amount` sifatida hisoblanadi
-- (`15-supplier-payments.sql`ga qarang).
--
-- Faktura HECH QACHON o'chirilmaydi — faqat `status` (`OCHIQ`/`YOPILGAN`)
-- o'zgaradi.
--
-- Idempotent — `CREATE TABLE IF NOT EXISTS` / `DO $$ ... EXCEPTION WHEN
-- duplicate_object` tufayli bazada mavjud bo'lsa ham xavfsiz qayta ishga
-- tushiriladi. `binokor_db`dagi mavjud ma'lumotlar O'CHIRILMAYDI.
--
-- Ishlatish:
--   psql -h 127.0.0.1 -U postgres -d binokor_db   -f 14-supplies.sql
--   psql -h 127.0.0.1 -U postgres -d binokor_test -f 14-supplies.sql
-- =============================================================================

DO $$ BEGIN
    CREATE TYPE supplies_status_enum AS ENUM ('OCHIQ', 'YOPILGAN');
EXCEPTION
    WHEN duplicate_object THEN NULL;
END $$;

-- RET-06 uchun kerak bo'ladigan 'TRANSFER' qiymati shu yerda ham qo'shiladi —
-- `16-warehouse-transfers.sql`dan oldin bu fayl ishga tushsa ham xavfsiz
-- bo'lishi uchun (ikkalasi ham idempotent, tartib muhim emas).
ALTER TYPE stock_movements_reference_type_enum ADD VALUE IF NOT EXISTS 'TRANSFER';

CREATE TABLE IF NOT EXISTS supplies (
    id integer GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    supplier_id integer NOT NULL REFERENCES suppliers(id) ON DELETE RESTRICT,
    warehouse_id integer NOT NULL REFERENCES warehouses(id) ON DELETE RESTRICT,
    invoice_number character varying(60) NOT NULL,
    total_amount numeric(14,2) NOT NULL DEFAULT 0 CHECK (total_amount >= 0),
    paid_amount numeric(14,2) NOT NULL DEFAULT 0 CHECK (paid_amount >= 0),
    status supplies_status_enum NOT NULL DEFAULT 'OCHIQ',
    note text,
    created_by integer NOT NULL REFERENCES users(id) ON DELETE RESTRICT,
    created_at timestamp with time zone DEFAULT now() NOT NULL,
    CONSTRAINT uq_supplies_supplier_invoice UNIQUE (supplier_id, invoice_number)
);

CREATE INDEX IF NOT EXISTS idx_supplies_supplier ON supplies(supplier_id);
CREATE INDEX IF NOT EXISTS idx_supplies_warehouse ON supplies(warehouse_id);
CREATE INDEX IF NOT EXISTS idx_supplies_status ON supplies(status);
CREATE INDEX IF NOT EXISTS idx_supplies_created_at ON supplies(created_at DESC);

CREATE TABLE IF NOT EXISTS supply_items (
    id integer GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    supply_id integer NOT NULL REFERENCES supplies(id) ON DELETE CASCADE,
    product_id integer NOT NULL REFERENCES products(id) ON DELETE RESTRICT,
    quantity numeric(14,3) NOT NULL CHECK (quantity > 0),
    purchase_price numeric(14,2) NOT NULL CHECK (purchase_price >= 0),
    total_price numeric(14,2) NOT NULL CHECK (total_price >= 0)
);

CREATE INDEX IF NOT EXISTS idx_supply_items_supply ON supply_items(supply_id);
CREATE INDEX IF NOT EXISTS idx_supply_items_product ON supply_items(product_id);

COMMENT ON TABLE supplies IS
    'RET-05 — ta''minotchidan kelgan kirim fakturasi. O''chirilmaydi, faqat status o''zgaradi.';
COMMENT ON TABLE supply_items IS
    'RET-05 — faktura qatorlari; har biri tasdiqlanish paytida stock_movements''ga KIRIM yozadi.';

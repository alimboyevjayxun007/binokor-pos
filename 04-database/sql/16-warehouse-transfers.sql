-- =============================================================================
-- BINOKOR — 16-warehouse-transfers.sql
-- RET-06 (ACCEPTANCE.md, D-bo'lim + PROBLEM_FIX_27_10_2026.md): filiallararo
-- tovar ko'chirish
-- =============================================================================
--
-- Muammo: markaziy ombordan filialga tovar o'tkazish qo'lda CHIQIM+KIRIM
-- bilan qilinardi — yo'lda yo'qolgan tovar uchun javobgar aniqlanmaydi.
--
-- Yechim: `warehouse_transfers` + `warehouse_transfer_items`. Yaratilganda
-- darhol `from_warehouse_id`dan CHIQIM (status `YUBORILDI`), `to_warehouse_id`ga
-- hali KIRIM YO'Q. `PATCH /warehouse-transfers/:id/receive` qabul qiluvchi
-- omborga KIRIM yozadi (status `QABUL_QILINDI`) — qabul qilingan miqdor
-- yuborilganidan kam bo'lsa farq yo'qotish sifatida qoladi (qaytarilmaydi).
-- `YUBORILDI` (yo'lda) holatdagi hujjat bekor qilinsa — `from`ga ortga KIRIM.
--
-- Bir xil ombordan o'ziga transfer — DB darajasida ham CHECK bilan to'silgan
-- (ACCEPTANCE: "bir xil ombordan o'ziga transfer -> 400", servis darajasida
-- ham tekshiriladi, bu ikkinchi himoya qatlami).
--
-- NACHALNIK KO'RIGI (2026-11-14) — `YOLDA` qiymati enumda saqlanadi, LEKIN
-- kod darajasida (`warehouse-transfers.service.ts`) hech bir o'tish uni
-- YOZMAYDI: `YUBORILDI` yaratilgan zahoti tovarning haqiqiy "yo'lda" holatini
-- bildiradi (chunki CHIQIM darhol yoziladi), shuning uchun alohida
-- `YOLDA` bosqichi ortiqcha bo'lardi. Qaror: ongli ravishda tashlab
-- qo'yilgan — kelajakda "jismoniy jo'natish tasdiqlash" bosqichi qo'shilsa
-- (hozir yo'q), `YOLDA` shu yerda ishlatiladi. ACCEPTANCE.md matnidagi
-- "YOLDA holatni bekor qilish" iborasi — `YUBORILDI`ni so'zma-so'z
-- tasvirlaydi, alohida enum o'tishini talab qilmaydi.
--
-- Idempotent — `CREATE TABLE IF NOT EXISTS` / `DO $$ ... EXCEPTION WHEN
-- duplicate_object`.
--
-- Ishlatish:
--   psql -h 127.0.0.1 -U postgres -d binokor_db   -f 16-warehouse-transfers.sql
--   psql -h 127.0.0.1 -U postgres -d binokor_test -f 16-warehouse-transfers.sql
-- =============================================================================

DO $$ BEGIN
    CREATE TYPE warehouse_transfers_status_enum AS ENUM ('YUBORILDI', 'YOLDA', 'QABUL_QILINDI', 'BEKOR_QILINGAN');
EXCEPTION
    WHEN duplicate_object THEN NULL;
END $$;

-- `14-supplies.sql` ham shu qiymatni qo'shadi — ikkisi ham idempotent,
-- qaysi biri birinchi ishga tushishi muhim emas.
ALTER TYPE stock_movements_reference_type_enum ADD VALUE IF NOT EXISTS 'TRANSFER';

CREATE TABLE IF NOT EXISTS warehouse_transfers (
    id integer GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    from_warehouse_id integer NOT NULL REFERENCES warehouses(id) ON DELETE RESTRICT,
    to_warehouse_id integer NOT NULL REFERENCES warehouses(id) ON DELETE RESTRICT,
    status warehouse_transfers_status_enum NOT NULL DEFAULT 'YUBORILDI',
    sent_by integer NOT NULL REFERENCES users(id) ON DELETE RESTRICT,
    received_by integer REFERENCES users(id) ON DELETE RESTRICT,
    sent_at timestamp with time zone DEFAULT now() NOT NULL,
    received_at timestamp with time zone,
    note text,
    CONSTRAINT chk_transfer_different_warehouse CHECK (from_warehouse_id <> to_warehouse_id)
);

CREATE INDEX IF NOT EXISTS idx_transfers_from ON warehouse_transfers(from_warehouse_id);
CREATE INDEX IF NOT EXISTS idx_transfers_to ON warehouse_transfers(to_warehouse_id);
CREATE INDEX IF NOT EXISTS idx_transfers_status ON warehouse_transfers(status);
CREATE INDEX IF NOT EXISTS idx_transfers_sent_at ON warehouse_transfers(sent_at DESC);

CREATE TABLE IF NOT EXISTS warehouse_transfer_items (
    id integer GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    transfer_id integer NOT NULL REFERENCES warehouse_transfers(id) ON DELETE CASCADE,
    product_id integer NOT NULL REFERENCES products(id) ON DELETE RESTRICT,
    quantity numeric(14,3) NOT NULL CHECK (quantity > 0),
    received_quantity numeric(14,3) CHECK (received_quantity >= 0)
);

CREATE INDEX IF NOT EXISTS idx_transfer_items_transfer ON warehouse_transfer_items(transfer_id);
CREATE INDEX IF NOT EXISTS idx_transfer_items_product ON warehouse_transfer_items(product_id);

COMMENT ON TABLE warehouse_transfers IS
    'RET-06 — filiallararo ko''chirish. Kim yuborgani (sent_by) va kim qabul '
    'qilgani (received_by) doim yozuvda qoladi.';
COMMENT ON TABLE warehouse_transfer_items IS
    'RET-06 — ko''chirish qatori. received_quantity < quantity bo''lsa farq '
    'yo''qotish (qaytarilmaydi).';

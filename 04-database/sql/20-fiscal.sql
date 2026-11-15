-- =============================================================================
-- BINOKOR — 20-fiscal.sql
-- POS-05 (ACCEPTANCE.md, E-bo'lim + PROBLEM_FIX_27_10_2026.md): onlayn-NKM/
-- virtual kassa integratsiyasi butunlay yo'q edi
-- =============================================================================
--
-- Muammo: sotuv yakunlanganda fiskal operator (943-son Qaror) orqali fiskal
-- chek/belgi/QR olinmaydi — na so'rov yuboriladi, na natija saqlanadi.
--
-- Yechim:
--   * `orders.fiscal_status` — standart `SOZLANMAGAN` (operator ulanmagan).
--     `FiscalService` (`src/modules/fiscal/`) sotuv yaratilgandan KEYIN
--     yangilaydi: `KUTILMOQDA` (timeout/5xx, qayta urinish mumkin),
--     `MUVAFFAQIYATLI`, `XATOLIK`.
--   * `fiscal_receipts` — har bir urinish tarixi (fiskal belgi, QR havola,
--     chek raqami YOKI xato xabari + urinish soni).
--
-- Idempotent. `binokor_db`dagi mavjud 109 sotuv `fiscal_status='SOZLANMAGAN'`
-- bilan qoladi (tarixiy sotuvlar qayta fiskallashtirilmaydi — ACCEPTANCE.md
-- bu talabni qo'ymagan, faqat YANGI sotuvlar uchun oqim ishlaydi).
--
-- Ishlatish:
--   psql -h 127.0.0.1 -U postgres -d binokor_db   -f 20-fiscal.sql
--   psql -h 127.0.0.1 -U postgres -d binokor_test -f 20-fiscal.sql
-- =============================================================================

ALTER TABLE orders ADD COLUMN IF NOT EXISTS fiscal_status varchar(20) NOT NULL DEFAULT 'SOZLANMAGAN';

DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'chk_orders_fiscal_status') THEN
    ALTER TABLE orders ADD CONSTRAINT chk_orders_fiscal_status
      CHECK (fiscal_status IN ('SOZLANMAGAN', 'KUTILMOQDA', 'MUVAFFAQIYATLI', 'XATOLIK'));
  END IF;
END $$;

CREATE INDEX IF NOT EXISTS idx_orders_fiscal_status ON orders (fiscal_status);

CREATE TABLE IF NOT EXISTS fiscal_receipts (
    id SERIAL PRIMARY KEY,
    order_id integer NOT NULL REFERENCES orders(id) ON DELETE CASCADE,
    status varchar(20) NOT NULL,
    fiscal_sign varchar(100),
    qr_url varchar(500),
    receipt_number varchar(60),
    error_message text,
    attempt_count integer NOT NULL DEFAULT 0,
    total_amount numeric(14,2) NOT NULL DEFAULT 0,
    created_at timestamptz NOT NULL DEFAULT now(),
    updated_at timestamptz NOT NULL DEFAULT now()
);

DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'chk_fiscal_receipts_status') THEN
    ALTER TABLE fiscal_receipts ADD CONSTRAINT chk_fiscal_receipts_status
      CHECK (status IN ('SOZLANMAGAN', 'KUTILMOQDA', 'MUVAFFAQIYATLI', 'XATOLIK'));
  END IF;
END $$;

CREATE INDEX IF NOT EXISTS idx_fiscal_receipts_order ON fiscal_receipts (order_id);

COMMENT ON COLUMN orders.fiscal_status IS
  'POS-05 — fiskal holati. SOZLANMAGAN (standart, operator ulanmagan) | KUTILMOQDA | '
  'MUVAFFAQIYATLI | XATOLIK. NullFiscalAdapter hech qachon MUVAFFAQIYATLI qaytarmaydi.';
COMMENT ON TABLE fiscal_receipts IS
  'POS-05 — fiskal urinishlari tarixi (har bir urinish alohida qator, qayta urinish mumkin).';

-- =============================================================================
-- BINOKOR — 11-price-tiers.sql
-- RET-02 (ACCEPTANCE.md + PROBLEM_FIX_27_10_2026.md): narx darajalari
-- (chakana / usta / ulgurji)
-- =============================================================================
--
-- Muammo: mahsulotda FAQAT bitta `sale_price` bor edi. Qurilish savdosida 3
-- xil narx qat'iy talab qilinadi — chakana xaridor, doimiy usta/prorab
-- (chegirmali) va ulgurji (katta) mijoz.
--
-- Yechim: `customers.price_type` + `product_prices(product_id, price_type,
-- price)`. Yozuv topilmasa `products.sale_price`ga FALLBACK qilinadi (xato
-- bermaydi) — shuning uchun `product_prices` bo'sh bo'lsa ham tizim
-- HOZIRGIDEK ishlaydi (regress yo'q).
--
-- `price_type` PostgreSQL ENUM emas, `audit_logs.action` kabi VARCHAR+CHECK
-- — ALTER TYPE/yangi enum qiymati qo'shish idempotent migratsiyada
-- murakkablashtirmasligi uchun (bu loyihada enum turlari faqat boshlang'ich
-- `01-schema.sql`da, keyingi barcha qo'shimcha maydonlar VARCHAR+CHECK
-- uslubida — `is_anonymized`, `audit_logs.action` kabi).
--
-- Idempotent. `binokor_db`dagi mavjud qatorlar O'ZGARTIRILMAYDI — yangi
-- ustun/jadval faqat QO'SHILADI.
--
-- Ishlatish:
--   psql -h 127.0.0.1 -U postgres -d binokor_db   -f 11-price-tiers.sql
--   psql -h 127.0.0.1 -U postgres -d binokor_test -f 11-price-tiers.sql
-- =============================================================================

ALTER TABLE customers ADD COLUMN IF NOT EXISTS price_type varchar(20) NOT NULL DEFAULT 'CHAKANA';

DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'chk_customers_price_type') THEN
    ALTER TABLE customers
      ADD CONSTRAINT chk_customers_price_type CHECK (price_type IN ('CHAKANA', 'USTA', 'ULGURJI'));
  END IF;
END $$;

COMMENT ON COLUMN customers.price_type IS
  'RET-02 — mijoz narx toifasi. Yangi sotuvda mahsulot narxi shu toifaga avtomatik moslanadi '
  '(product_prices, topilmasa products.sale_price fallback).';

CREATE TABLE IF NOT EXISTS product_prices (
    id SERIAL PRIMARY KEY,
    product_id integer NOT NULL REFERENCES products(id) ON DELETE CASCADE,
    price_type varchar(20) NOT NULL,
    price numeric(14,2) NOT NULL CHECK (price >= 0),
    UNIQUE (product_id, price_type)
);

DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'chk_product_prices_type') THEN
    ALTER TABLE product_prices
      ADD CONSTRAINT chk_product_prices_type CHECK (price_type IN ('CHAKANA', 'USTA', 'ULGURJI'));
  END IF;
END $$;

CREATE INDEX IF NOT EXISTS idx_product_prices_product ON product_prices (product_id);

COMMENT ON TABLE product_prices IS
  'RET-02 — mahsulotning narx toifasi bo''yicha narxi. Yozuv yo''q bo''lgan '
  '(price_type, product_id) juftligi uchun products.sale_price fallback qilinadi.';

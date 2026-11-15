-- =============================================================================
-- BINOKOR — 19-pos-tax.sql
-- POS-04 (ACCEPTANCE.md, E-bo'lim + PROBLEM_FIX_27_10_2026.md): O'zbekiston
-- soliq talablari — MXIK/IKPU kodi va QQS (12%) butunlay yo'q edi
-- =============================================================================
--
-- Muammo: `products` jadvalida MXIK/IKPU kodi, o'ram birligi kodi va QQS
-- stavkasi/"narx QQS bilan"mi belgisi umuman yo'q edi. Sotuvda QQS summasi
-- hisoblanmagan va saqlanmagan — fiskal chek va soliq hisoboti uchun
-- majburiy bu ma'lumotlar yo'qligicha qolardi.
--
-- Yechim:
--   * `products.mxik_code` — 17 raqam, MAJBURIY EMAS (seed'da hali yo'q,
--     qo'lda to'ldiriladi). Berilsa format tekshiriladi (CHECK).
--   * `products.package_code` — o'ram birligi kodi, ixtiyoriy.
--   * `products.vat_percent` — QATTIQ KODLANMAGAN QQS stavkasi, standart
--     12 (`config/configuration.ts` -> `tax.defaultVatPercent`, `.env`
--     orqali sozlanadi). `0` — QQSsiz ("ozod") tovar.
--   * `products.price_includes_vat` — standart `true` (narx QQS bilan
--     ko'rsatiladi, O'zbekiston chakana amaliyoti).
--   * `order_items.vat_percent`/`vat_amount` — sotuv paytidagi QQS
--     MUHRLANADI (DAT-02 `purchase_price` bilan BIR XIL naqsh: mahsulot
--     QQS stavkasi keyin o'zgarsa, eski sotuvning soliq hisobi o'zgarmaydi).
--   * `orders.vat_total` — shu sotuvdagi barcha qatorlarning QQS yig'indisi
--     (soliq hisoboti uchun qayta hisoblashsiz tez o'qish).
--
-- Idempotent — `ADD COLUMN IF NOT EXISTS` + constraint mavjudligini
-- tekshiruvchi `DO $$ ... $$` bloklari. `binokor_db`dagi mavjud 48
-- mahsulot/109 sotuv O'CHIRILMAYDI/O'ZGARTIRILMAYDI — standart qiymatlar
-- bilan to'ldiriladi (`vat_percent=12`, `price_includes_vat=true`,
-- `mxik_code=NULL` — backfill MAJBURIY EMAS, ACCEPTANCE.md shart qilmagan).
--
-- Ishlatish:
--   psql -h 127.0.0.1 -U postgres -d binokor_db   -f 19-pos-tax.sql
--   psql -h 127.0.0.1 -U postgres -d binokor_test -f 19-pos-tax.sql
-- =============================================================================

ALTER TABLE products ADD COLUMN IF NOT EXISTS mxik_code varchar(17);
ALTER TABLE products ADD COLUMN IF NOT EXISTS package_code varchar(10);
ALTER TABLE products ADD COLUMN IF NOT EXISTS vat_percent numeric(5,2) NOT NULL DEFAULT 12;
ALTER TABLE products ADD COLUMN IF NOT EXISTS price_includes_vat boolean NOT NULL DEFAULT true;

DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'chk_products_vat_percent') THEN
    ALTER TABLE products ADD CONSTRAINT chk_products_vat_percent CHECK (vat_percent >= 0 AND vat_percent <= 100);
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'chk_products_mxik_code') THEN
    ALTER TABLE products ADD CONSTRAINT chk_products_mxik_code CHECK (mxik_code IS NULL OR mxik_code ~ '^\d{17}$');
  END IF;
END $$;

ALTER TABLE order_items ADD COLUMN IF NOT EXISTS vat_percent numeric(5,2) NOT NULL DEFAULT 0;
ALTER TABLE order_items ADD COLUMN IF NOT EXISTS vat_amount numeric(14,2) NOT NULL DEFAULT 0;

ALTER TABLE orders ADD COLUMN IF NOT EXISTS vat_total numeric(14,2) NOT NULL DEFAULT 0;

COMMENT ON COLUMN products.mxik_code IS
  'POS-04 — MXIK/IKPU kodi (aniq 17 raqam). Majburiy emas (NULL — "to''ldirilmagan").';
COMMENT ON COLUMN products.package_code IS
  'POS-04 — o''ram birligi kodi (ixtiyoriy, fiskal chek rekviziti).';
COMMENT ON COLUMN products.vat_percent IS
  'POS-04 — QQS stavkasi (foiz). Standart config/.env dan (TAX_DEFAULT_VAT_PERCENT, hozir 12). '
  '0 — QQSsiz ("ozod") tovar.';
COMMENT ON COLUMN products.price_includes_vat IS
  'POS-04 — true: sale_price QQSni o''z ichiga oladi ("ichidan", standart). false: QQS narxga '
  'USTIDAN qo''shiladi (common/vat.util.ts — computeLineVat).';
COMMENT ON COLUMN order_items.vat_percent IS
  'POS-04 — sotuv paytidagi QQS stavkasi MUHRLANADI (DAT-02 purchase_price bilan bir xil naqsh).';
COMMENT ON COLUMN order_items.vat_amount IS
  'POS-04 — shu qatorning total_price summasidagi QQS qismi (sotuv paytida hisoblanadi, keyin o''zgarmaydi).';
COMMENT ON COLUMN orders.vat_total IS
  'POS-04 — SUM(order_items.vat_amount) — soliq hisoboti uchun snapshot.';

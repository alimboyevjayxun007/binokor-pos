-- =============================================================================
-- BINOKOR — 21-barcode.sql
-- POS-01 (ACCEPTANCE.md, E-bo'lim + PROBLEM_FIX_27_10_2026.md): shtrix-kod
-- bo'yicha tez qidiruv uchun ustun/indeks butunlay yo'q edi
-- =============================================================================
--
-- Muammo: kassa sahifasida skaner orqali kelgan kodni mahsulotga bog'lash
-- imkoni yo'q edi — mahsulotlarda shtrix-kod maydoni, qidiruv uchun indeks
-- umuman yo'q.
--
-- Yechim:
--   * `products.barcode` — MAJBURIY EMAS (ba'zi mahsulotda shtrix-kod
--     bo'lmasligi mumkin), lekin BERILGANDA boshqa mahsulot bilan
--     TAKRORLANMASLIGI kerak.
--   * Qisman (partial) UNIQUE indeks — faqat `barcode IS NOT NULL` qiymatlar
--     uchun: bir nechta mahsulot shtrix-kodsiz (`NULL`) qolishi mumkin,
--     standart UNIQUE constraint bo'lsa PostgreSQL `NULL`larni allaqachon
--     teng deb hisoblamaydi, lekin aniqlik uchun shart ham qo'yiladi.
--   * Shu indeks AYNI VAQTDA tez qidiruv (`GET /products/barcode/:code`)
--     uchun ham ishlatiladi — qo'shimcha alohida indeks kerak emas.
--
-- Idempotent — `ADD COLUMN IF NOT EXISTS` + `CREATE UNIQUE INDEX IF NOT
-- EXISTS`. `binokor_db`dagi mavjud 48 mahsulot O'CHIRILMAYDI/O'ZGARTIRILMAYDI
-- — barchasi `barcode=NULL` ("hali kiritilmagan") bilan qoladi.
--
-- Ishlatish:
--   psql -h 127.0.0.1 -U postgres -d binokor_db   -f 21-barcode.sql
--   psql -h 127.0.0.1 -U postgres -d binokor_test -f 21-barcode.sql
-- =============================================================================

ALTER TABLE products ADD COLUMN IF NOT EXISTS barcode varchar(64);

CREATE UNIQUE INDEX IF NOT EXISTS uq_products_barcode ON products (barcode) WHERE barcode IS NOT NULL;

COMMENT ON COLUMN products.barcode IS
  'POS-01 — skanerdan o''qiladigan tashqi shtrix-kod (EAN-8/13, UPC). NULL — hali kiritilmagan. '
  'sku (ichki BINOKOR kodi) bilan ARALASHTIRILMAYDI.';

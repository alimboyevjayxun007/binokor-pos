-- =============================================================================
-- BINOKOR — 10-unit-conversions.sql
-- RET-01 (ACCEPTANCE.md + PROBLEM_FIX_27_10_2026.md, domen eksperti
-- tuzatishi 2026-10-27): ko'p o'lchov birligi — sohaning "№1 to'sig'i"
-- =============================================================================
--
-- Muammo: sement zavoddan TONNADA keladi, ustaga QOPLAB sotiladi (1 tonna =
-- 20 qop), armatura tonnada kelib metr/donalab sotiladi va h.k. Tizimda
-- bitta `products.unit_id` bo'lgani uchun kassir qog'ozda konvertatsiya
-- qilishga majbur bo'lardi.
--
-- Yechim — domen eksperti qat'iy rad etgan "har ikki birlik orasida alohida
-- qator" (N birlik => N*(N-1) juftlik) modeli O'RNIGA, har bir QO'SHIMCHA
-- birlik mahsulotning BITTA bazaviy birligiga nisbatan koeffitsient
-- saqlaydi: `miqdor_bazaviy = miqdor_tanlangan * factor_to_base`. Bazaviy
-- birlikning o'zi uchun qator SHART EMAS (`factor_to_base = 1` deb
-- qabul qilinadi).
--
-- `products.base_unit_id` mavjud `unit_id`dan BACKFILL qilinadi — shuning
-- uchun `unit_conversions`da qatori yo'q mahsulot (masalan g'isht)
-- HOZIRGIDEK bitta birlik bilan ishlaydi (regress yo'q). Qoldiq
-- (`stock.quantity`) doim BAZAVIY birlikda saqlanadi; `order_items.unit_id`
-- esa sotuv paytida kassir TANLAGAN birlikni (masalan "qop") tarixda
-- saqlab qoladi.
--
-- Idempotent — `ADD COLUMN IF NOT EXISTS` / `CREATE TABLE IF NOT EXISTS`
-- tufayli bazada ustun/jadval mavjud bo'lsa ham xavfsiz qayta ishga
-- tushiriladi. `binokor_db`dagi mavjud qatorlarga hech narsa
-- O'CHIRILMAYDI/TRUNCATE QILINMAYDI — faqat BACKFILL qilinadi.
--
-- Ishlatish:
--   psql -h 127.0.0.1 -U postgres -d binokor_db   -f 10-unit-conversions.sql
--   psql -h 127.0.0.1 -U postgres -d binokor_test -f 10-unit-conversions.sql
-- =============================================================================

-- 1) `products.base_unit_id` — mavjud `unit_id`dan backfill.
ALTER TABLE products ADD COLUMN IF NOT EXISTS base_unit_id integer REFERENCES units(id);
UPDATE products SET base_unit_id = unit_id WHERE base_unit_id IS NULL;
-- Backfill tugagandan keyin har doim to'ldirilgan bo'lishi kerak (yangi
-- mahsulotlar ham `ProductsService.create()` orqali doim beradi).
ALTER TABLE products ALTER COLUMN base_unit_id SET NOT NULL;
CREATE INDEX IF NOT EXISTS idx_products_base_unit ON products (base_unit_id);

COMMENT ON COLUMN products.base_unit_id IS
  'RET-01 — qoldiq (stock.quantity) saqlanadigan BAZAVIY birlik. Yangi mahsulotda '
  'odatda unit_id bilan bir xil; ko''p birlikli mahsulotlarda (sement: tonna) admin '
  'qo''lda o''zgartiradi va unit_conversions orqali qo''shimcha sotuv birliklarini qo''shadi.';

-- 2) Qo'shimcha sotuv birliklari — faqat bazaviy birlikdan FARQLI birliklar uchun.
CREATE TABLE IF NOT EXISTS unit_conversions (
    id SERIAL PRIMARY KEY,
    product_id integer NOT NULL REFERENCES products(id) ON DELETE CASCADE,
    unit_id integer NOT NULL REFERENCES units(id) ON DELETE RESTRICT,
    factor_to_base numeric(14,6) NOT NULL CHECK (factor_to_base > 0),
    UNIQUE (product_id, unit_id)
);
CREATE INDEX IF NOT EXISTS idx_unit_conversions_product ON unit_conversions (product_id);

COMMENT ON TABLE unit_conversions IS
  'RET-01 — mahsulotning bazaviy birligidan FARQLI qo''shimcha sotuv birligi va uning '
  'koeffitsienti: miqdor_bazaviy = miqdor_tanlangan * factor_to_base. Bazaviy birlikning '
  'o''zi uchun qator kerak emas (factor=1 qabul qilinadi).';

-- 3) `order_items.unit_id` — sotuv paytida kassir TANLAGAN birlik (tarix uchun).
ALTER TABLE order_items ADD COLUMN IF NOT EXISTS unit_id integer REFERENCES units(id);
UPDATE order_items oi SET unit_id = p.base_unit_id
  FROM products p WHERE oi.product_id = p.id AND oi.unit_id IS NULL;
ALTER TABLE order_items ALTER COLUMN unit_id SET NOT NULL;
CREATE INDEX IF NOT EXISTS idx_order_items_unit ON order_items (unit_id);

COMMENT ON COLUMN order_items.unit_id IS
  'RET-01 — sotuv paytida TANLANGAN birlik (masalan "qop"). quantity ustuni ham shu '
  'birlikda saqlanadi; bazaviy birlikdagi qoldiqdan ayirilgan miqdor factor_to_base bilan '
  'hisoblanadi va qayta saqlanmaydi (OrdersService.create).';

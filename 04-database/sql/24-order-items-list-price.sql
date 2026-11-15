-- =============================================================================
-- BINOKOR — 24-order-items-list-price.sql
-- DE-FIX band 3 (D/E-bo'lim soha mutaxassisi qabul auditi, 2026-11-14,
-- RET-02 + SYS-02): kassir qo'lda narx o'zgartirsa item darajasida aniq
-- audit izi yo'q edi
-- =============================================================================
--
-- Muammo: kassir `unit_price`ni qo'lda o'zgartirganda, faqat buyurtma
-- darajasidagi umumiy audit yozuvi qolardi — "standart narx X edi, kassir Y
-- kiritdi" degan ANIQ, qator darajasidagi iz yo'q edi (SYS-02ning asosiy
-- maqsadi — "kim chegirma berdi" savoliga javob berish).
--
-- Yechim:
--   * `order_items.list_price` — mijoz narx toifasi (`PriceType`) bo'yicha
--     avtomatik hisoblangan "standart" narx. Kassir `unit_price`ni qo'lda
--     o'ZGARTIRMAGANDA `list_price === unit_price` (farq yo'q). Farq bo'lsa
--     `OrdersService.create()` `PRICE_OVERRIDE` audit yozuvini yaratadi
--     (`audit_logs`, mavjud jadval — yangi jadval shart emas).
--
-- Idempotent — `ADD COLUMN IF NOT EXISTS` + backfill faqat `list_price=0`
-- (hali to'ldirilmagan) qatorlarga qo'llanadi, qayta ishga tushirilganda
-- xavfsiz. `binokor_db`dagi mavjud 109 sotuv/qatorlar O'CHIRILMAYDI —
-- eski yozuvlarda "override tarixi" yo'q, shuning uchun eng oqilona
-- backfill: `list_price := unit_price` (override bo'lmagan deb qabul
-- qilinadi, regress yo'q — eski buyurtmalarda farq ko'rsatilmaydi).
--
-- Ishlatish:
--   psql -h 127.0.0.1 -U postgres -d binokor_db   -f 24-order-items-list-price.sql
--   psql -h 127.0.0.1 -U postgres -d binokor_test -f 24-order-items-list-price.sql
-- =============================================================================

ALTER TABLE order_items ADD COLUMN IF NOT EXISTS list_price numeric(14,2) NOT NULL DEFAULT 0;

-- Eski yozuvlarda hali to'ldirilmagan (standart 0) qatorlarni backfill
-- qilamiz. Haqiqatan `unit_price=0` bo'lgan (juda kamdan-kam) qatorlar ham
-- `list_price=0` bo'lib qoladi — bu farq YO'Q degani, xavfsiz.
UPDATE order_items SET list_price = unit_price WHERE list_price = 0;

COMMENT ON COLUMN order_items.list_price IS
  'DE-FIX band 3 — mijoz narx toifasi bo''yicha avtomatik hisoblangan "standart" narx. '
  'Kassir unit_price''ni qo''lda o''zgartirmagan bo''lsa unit_price bilan TENG; farq bo''lsa '
  'OrdersService.create() PRICE_OVERRIDE audit yozuvi (audit_logs) yaratadi.';

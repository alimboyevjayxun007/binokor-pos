-- =============================================================================
-- BINOKOR — 08-cogs.sql
-- DAT-02 (ACCEPTANCE.md + PROBLEM_FIX_27_10_2026.md): tarixiy tannarx (COGS)
-- =============================================================================
--
-- Muammo: `order_items`da sotuv paytidagi tannarx saqlanmagan, shuning uchun
-- `ReportsService` foyda hisobida BUGUNGI `products.purchase_price`dan
-- foydalanadi. Zavod narxi oshganda tizim 6 oy oldingi sotuvlarni ham
-- bugungi (qimmat) tannarx bilan qayta hisoblab, o'tmishda go'yoki zarar
-- bo'lgan deb ko'rsatadi — moliyaviy hisobot 100% soxtalashadi.
--
-- Yechim: `order_items.purchase_price` — sotuv paytida `OrdersService.create`
-- tomonidan MUHRLANADIGAN (snapshot) ustun. Eski (migratsiyadan oldingi)
-- yozuvlar `DEFAULT 0` bilan qoladi — tarix tiklanmaydi, bu kutilgan
-- cheklov (ACCEPTANCE.md DAT-02, "chekka holatlar").
--
-- Idempotent — `ADD COLUMN IF NOT EXISTS` tufayli bazada ustun mavjud bo'lsa
-- ham xavfsiz qayta ishga tushiriladi. `binokor_db`dagi mavjud qatorlarga
-- hech narsa O'CHIRILMAYDI/TRUNCATE QILINMAYDI — faqat ustun qo'shiladi.
--
-- Ishlatish:
--   psql -h 127.0.0.1 -U postgres -d binokor_db   -f 08-cogs.sql
--   psql -h 127.0.0.1 -U postgres -d binokor_test -f 08-cogs.sql
-- =============================================================================

ALTER TABLE order_items
    ADD COLUMN IF NOT EXISTS purchase_price numeric(14,2) NOT NULL DEFAULT 0;

COMMENT ON COLUMN order_items.purchase_price IS
    'DAT-02 — sotuv paytidagi tannarx (tarixiy snapshot). Mahsulotning joriy '
    'purchase_price''i keyin o''zgarsa, bu qiymat O''ZGARMAYDI. Eski yozuvlarda 0 '
    '(migratsiyadan oldingi tarix tiklanmaydi — kutilgan cheklov).';

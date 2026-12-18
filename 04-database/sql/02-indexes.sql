-- =============================================================================
-- BINOKOR — unumdorlik indekslari
-- =============================================================================
--
-- Nega kerak?
--
-- PostgreSQL BIRLAMCHI kalitni (PRIMARY KEY) va UNIQUE cheklovlarni avtomatik
-- indekslaydi, lekin TASHQI KALIT (FOREIGN KEY) ustunlarini INDEKSLAMAYDI.
-- Bu ko'pchilik uchun kutilmagan narsa va ikki xil muammoga olib keladi:
--
--   1. JOIN sekin ishlaydi. Masalan `orders` ni `customers` bilan birlashtirish
--      yoki bitta mijozning sotuvlarini topish — har safar butun jadvalni
--      ko'rib chiqishga (Seq Scan) aylanadi.
--
--   2. O'CHIRISH sekin ishlaydi. Ota yozuvni o'chirishdan oldin PostgreSQL
--      unga bog'langan bolalar bor-yo'qligini tekshiradi. Indeks bo'lmasa
--      bu tekshiruv butun bola jadvalini skanerlaydi.
--
-- Loyihada 16 ta indekssiz tashqi kalit aniqlandi — quyida hammasi yopiladi.
--
-- Ishga tushirish:
--   psql -h 127.0.0.1 -U postgres -d binokor_db -f 04-database/sql/02-indexes.sql
-- =============================================================================

-- -----------------------------------------------------------------------------
-- 1. Tashqi kalit ustunlari
-- -----------------------------------------------------------------------------

-- categories: ierarxiyani ochish (ota -> bolalar)
CREATE INDEX IF NOT EXISTS idx_categories_parent ON categories (parent_id);

-- products: ro'yxatdagi filtrlar (kategoriya, yetkazib beruvchi) va JOIN lar
CREATE INDEX IF NOT EXISTS idx_products_category ON products (category_id);
CREATE INDEX IF NOT EXISTS idx_products_unit     ON products (unit_id);
CREATE INDEX IF NOT EXISTS idx_products_supplier ON products (supplier_id);

-- warehouses: mas'ul xodim bo'yicha qidiruv
CREATE INDEX IF NOT EXISTS idx_warehouses_manager ON warehouses (manager_id);

-- stock: ombor kesimidagi qoldiqlar (product_id allaqachon UNIQUE ichida)
CREATE INDEX IF NOT EXISTS idx_stock_warehouse ON stock (warehouse_id);

-- stock_movements: jurnal filtrlari
CREATE INDEX IF NOT EXISTS idx_movements_product   ON stock_movements (product_id);
CREATE INDEX IF NOT EXISTS idx_movements_warehouse ON stock_movements (warehouse_id);
CREATE INDEX IF NOT EXISTS idx_movements_user      ON stock_movements (user_id);

-- orders: eng ko'p ishlatiladigan filtrlar
CREATE INDEX IF NOT EXISTS idx_orders_customer  ON orders (customer_id);
CREATE INDEX IF NOT EXISTS idx_orders_warehouse ON orders (warehouse_id);
CREATE INDEX IF NOT EXISTS idx_orders_user      ON orders (user_id);

-- order_items: sotuv tafsilotini ochish va mahsulot bo'yicha hisobot
CREATE INDEX IF NOT EXISTS idx_order_items_order   ON order_items (order_id);
CREATE INDEX IF NOT EXISTS idx_order_items_product ON order_items (product_id);

-- payments: sotuvning to'lovlari
CREATE INDEX IF NOT EXISTS idx_payments_order ON payments (order_id);
CREATE INDEX IF NOT EXISTS idx_payments_user  ON payments (user_id);

-- Yakuniy jonli sinov (2026-11-14/15), 4-band: D/E-bo'lim jadvallarida
-- (RET-05/06, POS-03) qoldirilgan 7 ta indekssiz tashqi kalit — batafsil
-- izoh `25-missing-fk-indexes.sql`da. Shu yerda ham qo'shilgan — toza
-- o'rnatishda (`01-schema.sql` -> `02-indexes.sql` -> `03-views.sql`
-- ketma-ketligida) alohida migratsiya kerak bo'lmasligi uchun.
CREATE INDEX IF NOT EXISTS idx_unit_conversions_unit ON unit_conversions (unit_id);
CREATE INDEX IF NOT EXISTS idx_supplies_created_by   ON supplies (created_by);
CREATE INDEX IF NOT EXISTS idx_supplier_payments_user ON supplier_payments (user_id);
CREATE INDEX IF NOT EXISTS idx_transfers_sent_by     ON warehouse_transfers (sent_by);
CREATE INDEX IF NOT EXISTS idx_transfers_received_by ON warehouse_transfers (received_by);
CREATE INDEX IF NOT EXISTS idx_cash_shifts_opened_by ON cash_shifts (opened_by);
CREATE INDEX IF NOT EXISTS idx_cash_shifts_closed_by ON cash_shifts (closed_by);

-- ADR-14 (`32-fiscal-payload.sql`): sotuv kassasi va qaytarish chekining asl cheki
CREATE INDEX IF NOT EXISTS idx_orders_cash_register      ON orders (cash_register_id);
CREATE INDEX IF NOT EXISTS idx_fiscal_receipts_refund_of ON fiscal_receipts (refund_of_receipt_id);

-- -----------------------------------------------------------------------------
-- 2. Qo'shma (composite) indekslar — tez-tez birga ishlatiladigan ustunlar
-- -----------------------------------------------------------------------------

-- Ombor harakatlari jurnali: "shu omborda, shu oraliqda nima bo'lgan?"
-- Ustunlar tartibi muhim: avval tenglik sharti (warehouse_id), keyin oraliq
-- sharti (created_at) — shunda indeks to'liq ishlatiladi.
CREATE INDEX IF NOT EXISTS idx_movements_warehouse_date
  ON stock_movements (warehouse_id, created_at DESC);

-- Mahsulot kartochkasidagi "oxirgi harakatlar" bloki
CREATE INDEX IF NOT EXISTS idx_movements_product_date
  ON stock_movements (product_id, created_at DESC);

-- Sotuvlar ro'yxati: status bo'yicha filtrlab, sana bo'yicha saralash
CREATE INDEX IF NOT EXISTS idx_orders_status_date
  ON orders (status, created_at DESC);

-- Hisobotlar: sana oralig'i bo'yicha yig'indilar
CREATE INDEX IF NOT EXISTS idx_orders_date_status
  ON orders (created_at DESC, status);

-- -----------------------------------------------------------------------------
-- 3. Qisman (partial) indeks — kritik qoldiqlar
-- -----------------------------------------------------------------------------
-- Boshqaruv panelidagi "kritik qoldiq" so'rovi faqat qoldig'i kam bo'lgan
-- qatorlar bilan ishlaydi. Qisman indeks butun jadval o'rniga faqat shu
-- qatorlarni saqlaydi — kichikroq va tezroq.
CREATE INDEX IF NOT EXISTS idx_stock_low_quantity
  ON stock (product_id, warehouse_id)
  WHERE quantity < 1000;

-- -----------------------------------------------------------------------------
-- 4. Matn qidiruvi uchun trigram indekslar
-- -----------------------------------------------------------------------------
-- Ilovada qidiruv `ILIKE '%matn%'` ko'rinishida ishlaydi. Oddiy B-tree indeks
-- bunday shartga YORDAM BERMAYDI (chunki naqsh boshida `%` turibdi).
-- `pg_trgm` kengaytmasi matnni uch harfli bo'laklarga bo'lib indekslaydi va
-- `ILIKE '%...%'` so'rovlarini tezlashtiradi.
CREATE EXTENSION IF NOT EXISTS pg_trgm;

CREATE INDEX IF NOT EXISTS idx_products_name_trgm
  ON products USING gin (name gin_trgm_ops);

CREATE INDEX IF NOT EXISTS idx_products_sku_trgm
  ON products USING gin (sku gin_trgm_ops);

CREATE INDEX IF NOT EXISTS idx_customers_name_trgm
  ON customers USING gin (full_name gin_trgm_ops);

CREATE INDEX IF NOT EXISTS idx_suppliers_name_trgm
  ON suppliers USING gin (name gin_trgm_ops);

-- -----------------------------------------------------------------------------
-- ADR-15/16 — tariflar/obunalar/Payme jadvallari (`33-subscriptions.sql`)
-- -----------------------------------------------------------------------------
CREATE INDEX IF NOT EXISTS idx_store_subscriptions_tariff ON store_subscriptions (tariff_id);
CREATE INDEX IF NOT EXISTS idx_store_subscriptions_status_period_end ON store_subscriptions (status, period_end);
CREATE INDEX IF NOT EXISTS idx_subscription_invoices_store ON subscription_invoices (store_id);
CREATE INDEX IF NOT EXISTS idx_subscription_invoices_tariff ON subscription_invoices (tariff_id);
CREATE INDEX IF NOT EXISTS idx_payme_transactions_store ON payme_transactions (store_id);
CREATE INDEX IF NOT EXISTS idx_payme_transactions_invoice ON payme_transactions (invoice_id);
CREATE INDEX IF NOT EXISTS idx_payme_transactions_create_time ON payme_transactions (create_time);

-- -----------------------------------------------------------------------------
-- 5. Statistikani yangilash
-- -----------------------------------------------------------------------------
-- Yangi indekslardan so'ng rejalashtiruvchi (planner) yangi statistikaga
-- ega bo'lishi uchun.
ANALYZE;

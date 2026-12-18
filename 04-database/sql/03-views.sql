-- =============================================================================
-- BINOKOR — ko'rinishlar (VIEW)
-- =============================================================================
--
-- Bu ko'rinishlar ilova kodi uchun emas, balki ikki maqsadda yozilgan:
--
--   1. HISOBOTLAR VA TEKSHIRUV. Baza bilan to'g'ridan-to'g'ri ishlaganda
--      (psql, pgAdmin, Excel ga eksport) murakkab JOIN larni qayta yozmaslik.
--
--   2. MA'LUMOT IZCHILLIGINI NAZORAT QILISH. `v_stock_consistency` ombor
--      qoldig'i harakatlar jurnaliga mos kelishini tekshiradi — bu loyihaning
--      eng muhim invarianti.
--
-- Ishga tushirish:
--   psql -h 127.0.0.1 -U postgres -d binokor_db -f 04-database/sql/03-views.sql
-- =============================================================================

-- -----------------------------------------------------------------------------
-- 1. Ombor qoldiqlari — to'liq ma'lumot bilan
-- -----------------------------------------------------------------------------
CREATE OR REPLACE VIEW v_stock_overview WITH (security_invoker = true) AS
SELECT
  s.id                AS stock_id,
  p.id                AS product_id,
  p.sku,
  p.name              AS mahsulot,
  c.name              AS kategoriya,
  u.short_name        AS birlik,
  w.id                AS warehouse_id,
  w.name              AS ombor,
  s.quantity          AS qoldiq,
  p.min_stock         AS minimal_qoldiq,
  CASE
    WHEN p.min_stock <= 0                      THEN 'YETARLI'
    WHEN s.quantity  <= p.min_stock            THEN 'KRITIK'
    WHEN s.quantity  <= p.min_stock * 1.25     THEN 'KAM'
    ELSE 'YETARLI'
  END                 AS holat,
  p.purchase_price,
  s.quantity * p.purchase_price AS qiymat,
  s.updated_at
FROM stock s
JOIN products   p ON p.id = s.product_id
JOIN warehouses w ON w.id = s.warehouse_id
JOIN categories c ON c.id = p.category_id
JOIN units      u ON u.id = p.unit_id;

COMMENT ON VIEW v_stock_overview IS
  'Har bir mahsulot-ombor juftligi uchun qoldiq, holat va qiymat. Holat qoidasi backend bilan bir xil (min_stock bitta ombor uchun chegara).';

-- -----------------------------------------------------------------------------
-- 2. Kritik qoldiqlar — darhol choralar ko'rish kerak bo'lganlar
-- -----------------------------------------------------------------------------
CREATE OR REPLACE VIEW v_critical_stock WITH (security_invoker = true) AS
SELECT *
FROM v_stock_overview
WHERE holat = 'KRITIK'
ORDER BY CASE WHEN minimal_qoldiq > 0 THEN qoldiq / minimal_qoldiq ELSE 0 END;

COMMENT ON VIEW v_critical_stock IS
  'Qoldig''i minimal darajadan past mahsulotlar, eng kritiklari birinchi.';

-- -----------------------------------------------------------------------------
-- 3. Sotuvlar — mijoz, ombor va sotuvchi nomlari bilan
-- -----------------------------------------------------------------------------
CREATE OR REPLACE VIEW v_orders_detail WITH (security_invoker = true) AS
SELECT
  o.id,
  o.order_number      AS raqam,
  o.created_at        AS sana,
  cu.full_name        AS mijoz,
  cu.type             AS mijoz_turi,
  w.name              AS ombor,
  us.full_name        AS sotuvchi,
  o.status            AS holat,
  o.payment_status    AS tolov_holati,
  o.subtotal          AS oraliq_summa,
  o.discount          AS chegirma,
  o.total_amount      AS jami_summa,
  o.paid_amount       AS tolangan,
  o.total_amount - o.paid_amount AS qolgan,
  (SELECT count(*) FROM order_items oi WHERE oi.order_id = o.id) AS mahsulot_soni
FROM orders o
JOIN customers  cu ON cu.id = o.customer_id
JOIN warehouses w  ON w.id  = o.warehouse_id
JOIN users      us ON us.id = o.user_id;

COMMENT ON VIEW v_orders_detail IS
  'Sotuvlar ro''yxati bog''langan jadvallardan olingan nomlar bilan.';

-- -----------------------------------------------------------------------------
-- 4. Mijozlar qarzi
-- -----------------------------------------------------------------------------
CREATE OR REPLACE VIEW v_customer_debt WITH (security_invoker = true) AS
SELECT
  c.id,
  c.full_name         AS mijoz,
  c.type              AS turi,
  c.phone             AS telefon,
  count(o.id)                                   AS sotuvlar_soni,
  COALESCE(sum(o.total_amount), 0)              AS jami_xarid,
  COALESCE(sum(o.paid_amount), 0)               AS jami_tolangan,
  COALESCE(sum(o.total_amount - o.paid_amount), 0) AS qarz,
  max(o.created_at)                             AS oxirgi_sotuv
FROM customers c
LEFT JOIN orders o
  ON o.customer_id = c.id
 AND o.status <> 'BEKOR_QILINGAN'   -- bekor qilingan sotuv qarz hosil qilmaydi
GROUP BY c.id, c.full_name, c.type, c.phone;

COMMENT ON VIEW v_customer_debt IS
  'Mijozlar kesimida xarid va qarz. Bekor qilingan sotuvlar hisobga olinmaydi.';

-- -----------------------------------------------------------------------------
-- 5. Oylik sotuv dinamikasi
-- -----------------------------------------------------------------------------
CREATE OR REPLACE VIEW v_monthly_sales WITH (security_invoker = true) AS
SELECT
  to_char(o.created_at, 'YYYY-MM')              AS oy,
  count(*)                                      AS sotuvlar_soni,
  sum(o.total_amount)                           AS tushum,
  sum(o.paid_amount)                            AS tolangan,
  sum(o.total_amount - o.paid_amount)           AS qarz,
  round(avg(o.total_amount))                    AS ortacha_chek
FROM orders o
WHERE o.status <> 'BEKOR_QILINGAN'
GROUP BY to_char(o.created_at, 'YYYY-MM')
ORDER BY oy;

COMMENT ON VIEW v_monthly_sales IS
  'Oylar kesimida tushum, to''lov va o''rtacha chek.';

-- -----------------------------------------------------------------------------
-- 6. Eng ko'p sotilgan mahsulotlar
-- -----------------------------------------------------------------------------
CREATE OR REPLACE VIEW v_top_products WITH (security_invoker = true) AS
SELECT
  p.id                AS product_id,
  p.sku,
  p.name              AS mahsulot,
  c.name              AS kategoriya,
  u.short_name        AS birlik,
  sum(oi.quantity)    AS sotilgan_miqdor,
  sum(oi.total_price) AS tushum,
  sum(oi.quantity * p.purchase_price)                   AS tannarx,
  sum(oi.total_price) - sum(oi.quantity * p.purchase_price) AS foyda
FROM order_items oi
JOIN orders     o ON o.id = oi.order_id AND o.status <> 'BEKOR_QILINGAN'
JOIN products   p ON p.id = oi.product_id
JOIN categories c ON c.id = p.category_id
JOIN units      u ON u.id = p.unit_id
GROUP BY p.id, p.sku, p.name, c.name, u.short_name
ORDER BY tushum DESC;

COMMENT ON VIEW v_top_products IS
  'Mahsulotlar bo''yicha sotuv, tushum va foyda.';

-- -----------------------------------------------------------------------------
-- 7. IZCHILLIK NAZORATI — qoldiq harakatlar jurnaliga mos keladimi?
-- -----------------------------------------------------------------------------
--
-- Loyihaning eng muhim invarianti: `stock.quantity` qiymati shu mahsulot-ombor
-- juftligi uchun barcha harakatlar yig'indisiga teng bo'lishi kerak
-- (KIRIM qo'shiladi, CHIQIM ayiriladi, KORREKSIYA esa `is_increase` bayrog'iga
-- qarab qo'shiladi (`true` — RET-07 musbat korreksiya) yoki ayiriladi
-- (`false`/`NULL` — eski xatti-harakat)).
--
-- Agar bu ko'rinish BIRORTA qator qaytarsa — demak qayerdadir qoldiq
-- harakatsiz o'zgartirilgan va bu jiddiy xato.
--
CREATE OR REPLACE VIEW v_stock_consistency WITH (security_invoker = true) AS
SELECT
  p.sku,
  p.name          AS mahsulot,
  w.name          AS ombor,
  s.quantity      AS jadvaldagi_qoldiq,
  COALESCE(m.hisoblangan, 0) AS harakatlardan_hisoblangan,
  s.quantity - COALESCE(m.hisoblangan, 0) AS farq
FROM stock s
JOIN products   p ON p.id = s.product_id
JOIN warehouses w ON w.id = s.warehouse_id
LEFT JOIN (
  SELECT
    product_id,
    warehouse_id,
    sum(
      CASE
        WHEN type = 'KIRIM' THEN quantity
        WHEN type = 'KORREKSIYA' AND is_increase = true THEN quantity
        ELSE -quantity
      END
    ) AS hisoblangan
  FROM stock_movements
  GROUP BY product_id, warehouse_id
) m ON m.product_id = s.product_id AND m.warehouse_id = s.warehouse_id
WHERE s.quantity <> COALESCE(m.hisoblangan, 0);

COMMENT ON VIEW v_stock_consistency IS
  'NAZORAT: qoldiq harakatlar jurnaliga mos kelmagan qatorlar. Bo''sh bo''lishi kerak.';

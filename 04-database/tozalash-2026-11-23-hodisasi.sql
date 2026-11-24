\set ON_ERROR_STOP on
BEGIN;
CREATE TEMP TABLE art_stores     AS SELECT id FROM stores WHERE id <> 1;
CREATE TEMP TABLE art_users      AS SELECT id FROM users  WHERE created_at >= '2026-11-23';
CREATE TEMP TABLE art_warehouses AS SELECT id FROM warehouses WHERE created_at >= '2026-11-23' OR store_id IN (SELECT id FROM art_stores);
CREATE TEMP TABLE art_products   AS SELECT id FROM products   WHERE created_at >= '2026-11-23' OR store_id IN (SELECT id FROM art_stores);
CREATE TEMP TABLE art_customers  AS SELECT id FROM customers  WHERE created_at >= '2026-11-23' OR store_id IN (SELECT id FROM art_stores);
CREATE TEMP TABLE art_suppliers  AS SELECT id FROM suppliers  WHERE created_at >= '2026-11-23' OR store_id IN (SELECT id FROM art_stores);
CREATE TEMP TABLE art_categories AS SELECT id FROM categories WHERE created_at >= '2026-11-23' OR store_id IN (SELECT id FROM art_stores);
CREATE TEMP TABLE art_orders     AS SELECT id FROM orders     WHERE created_at >= '2026-11-23' OR store_id IN (SELECT id FROM art_stores);
CREATE TEMP TABLE art_supplies   AS SELECT id FROM supplies   WHERE created_at >= '2026-11-23' OR store_id IN (SELECT id FROM art_stores);
CREATE TEMP TABLE art_transfers  AS SELECT id FROM warehouse_transfers WHERE store_id IN (SELECT id FROM art_stores)
   OR from_warehouse_id IN (SELECT id FROM art_warehouses) OR to_warehouse_id IN (SELECT id FROM art_warehouses)
   OR sent_by IN (SELECT id FROM art_users);

\echo '--- bolalar ---'
DELETE FROM order_items              WHERE order_id IN (SELECT id FROM art_orders) OR product_id IN (SELECT id FROM art_products);
DELETE FROM payments                 WHERE order_id IN (SELECT id FROM art_orders) OR user_id IN (SELECT id FROM art_users);
DELETE FROM fiscal_receipts          WHERE order_id IN (SELECT id FROM art_orders) OR store_id IN (SELECT id FROM art_stores) OR created_at >= '2026-11-23';
DELETE FROM warehouse_transfer_items WHERE transfer_id IN (SELECT id FROM art_transfers) OR product_id IN (SELECT id FROM art_products);
DELETE FROM supply_items             WHERE supply_id IN (SELECT id FROM art_supplies) OR product_id IN (SELECT id FROM art_products);
DELETE FROM supplier_payments        WHERE supplier_id IN (SELECT id FROM art_suppliers) OR user_id IN (SELECT id FROM art_users);
DELETE FROM product_prices           WHERE product_id IN (SELECT id FROM art_products);
DELETE FROM unit_conversions         WHERE product_id IN (SELECT id FROM art_products);
DELETE FROM stock                    WHERE product_id IN (SELECT id FROM art_products) OR warehouse_id IN (SELECT id FROM art_warehouses) OR store_id IN (SELECT id FROM art_stores);
DELETE FROM stock_movements          WHERE created_at >= '2026-11-23' OR store_id IN (SELECT id FROM art_stores) OR product_id IN (SELECT id FROM art_products) OR warehouse_id IN (SELECT id FROM art_warehouses) OR user_id IN (SELECT id FROM art_users);
DELETE FROM cash_shifts              WHERE store_id IN (SELECT id FROM art_stores) OR warehouse_id IN (SELECT id FROM art_warehouses) OR opened_by IN (SELECT id FROM art_users) OR closed_by IN (SELECT id FROM art_users);
DELETE FROM audit_logs               WHERE created_at >= '2026-11-23' OR store_id IN (SELECT id FROM art_stores) OR user_id IN (SELECT id FROM art_users);
\echo '--- ota-onalar ---'
DELETE FROM warehouse_transfers      WHERE id IN (SELECT id FROM art_transfers);
DELETE FROM supplies                 WHERE id IN (SELECT id FROM art_supplies);
DELETE FROM orders                   WHERE id IN (SELECT id FROM art_orders);
DELETE FROM order_number_counters    WHERE store_id IN (SELECT id FROM art_stores);
DELETE FROM user_stores              WHERE user_id IN (SELECT id FROM art_users) OR store_id IN (SELECT id FROM art_stores);
DELETE FROM products                 WHERE id IN (SELECT id FROM art_products);
DELETE FROM customers                WHERE id IN (SELECT id FROM art_customers);
DELETE FROM warehouses               WHERE id IN (SELECT id FROM art_warehouses);
DELETE FROM categories               WHERE id IN (SELECT id FROM art_categories);
DELETE FROM suppliers                WHERE id IN (SELECT id FROM art_suppliers);
DELETE FROM users                    WHERE id IN (SELECT id FROM art_users);
DELETE FROM stores                   WHERE id IN (SELECT id FROM art_stores);
\echo '--- yetim test birliklari ---'
DELETE FROM units u WHERE (u.name ~* '(e2e|mt-a|mt-b|mt10)' OR u.short_name ~* '(e2e|mt10)')
  AND NOT EXISTS (SELECT 1 FROM products p WHERE p.unit_id=u.id OR p.base_unit_id=u.id)
  AND NOT EXISTS (SELECT 1 FROM order_items oi WHERE oi.unit_id=u.id)
  AND NOT EXISTS (SELECT 1 FROM unit_conversions uc WHERE uc.unit_id=u.id);

\echo '=== TOZALASHDAN KEYINGI HOLAT ==='
SELECT (SELECT count(*) FROM products)||'/'||(SELECT count(*) FROM customers)||'/'||(SELECT count(*) FROM orders)||'/'||(SELECT count(*) FROM payments) AS invariant_products_customers_orders_payments;
SELECT 'warehouses' t, count(*) FROM warehouses UNION ALL SELECT 'users', count(*) FROM users
UNION ALL SELECT 'stores', count(*) FROM stores UNION ALL SELECT 'categories', count(*) FROM categories
UNION ALL SELECT 'suppliers', count(*) FROM suppliers UNION ALL SELECT 'stock_movements', count(*) FROM stock_movements
UNION ALL SELECT 'units', count(*) FROM units ORDER BY 1;

COMMIT;

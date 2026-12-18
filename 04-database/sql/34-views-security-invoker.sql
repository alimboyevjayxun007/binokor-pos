-- =============================================================================
-- BINOKOR — 34-views-security-invoker.sql
-- Review finding (2026-12-18): the seven SQL views were created without
-- `security_invoker`, so a read through a view ran with the view owner's rights
-- and sidestepped the row level security of the tables underneath. With
-- `security_invoker = true` the caller's RLS context (`app.current_store_id`)
-- applies. The API does not read the views today; this closes the door for the
-- day it does and for anybody holding SELECT on them.
-- Idempotent: safe to run twice. No table, column or permission change.
-- =============================================================================
BEGIN;
ALTER VIEW v_stock_overview     SET (security_invoker = true);
ALTER VIEW v_critical_stock     SET (security_invoker = true);
ALTER VIEW v_orders_detail      SET (security_invoker = true);
ALTER VIEW v_customer_debt      SET (security_invoker = true);
ALTER VIEW v_monthly_sales      SET (security_invoker = true);
ALTER VIEW v_top_products       SET (security_invoker = true);
ALTER VIEW v_stock_consistency  SET (security_invoker = true);
COMMIT;

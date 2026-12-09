-- =============================================================================
-- BINOKOR — 30-omborchi-no-customers-read.sql
-- ADR-12 — the warehouse keeper (OMBORCHI) has no customers section: the
-- default `customers.read` grant is removed from that role.
-- =============================================================================
--
-- Orders still embed customer id / full_name / type for any caller who can read
-- orders (ADR-11); only the standalone `/customers` endpoints close for OMBORCHI.
-- Per-user overrides (`user_permissions`) are untouched.
--
-- Idempotent — deleting an already-missing row is a no-op. Exactly one row is
-- affected on a database seeded before this migration (126 -> 125 rows).
--
-- Usage:
--   psql -h 127.0.0.1 -U postgres -d binokor_db   -f 30-omborchi-no-customers-read.sql
--   psql -h 127.0.0.1 -U postgres -d binokor_test -f 30-omborchi-no-customers-read.sql
-- =============================================================================

BEGIN;

DELETE FROM role_permissions
WHERE role = 'OMBORCHI' AND permission_code = 'customers.read';

COMMIT;

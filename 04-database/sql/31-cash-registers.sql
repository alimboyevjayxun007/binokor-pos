-- =============================================================================
-- BINOKOR — 31-cash-registers.sql
-- ADR-13 — cash registers per store and warehouse; a cash shift is bound to a
-- register.
-- =============================================================================
--
-- 1) `cash_registers` (store-scoped, RLS): warehouse, name (unique inside the
--    warehouse), printer connection (`BROWSER` | `NETWORK` | `USB`), network
--    printer host/port (RAW/JetDirect ports 9100-9109 only), OS printer name
--    for USB, paper width (58 | 80), serial
--    number, fiscal module number, `is_active`. Registers are never deleted,
--    only deactivated.
-- 2) `cash_shifts.cash_register_id` (nullable, FK RESTRICT).
--    * `uq_cash_shifts_one_open_per_warehouse` now covers shifts WITHOUT a
--      register only (same name, `AND cash_register_id IS NULL` added);
--    * `uq_cash_shifts_one_open_per_register` — one open shift per register;
--    * `uq_cash_shifts_one_open_per_user` — one open shift per user.
-- 3) Permission codes `cash_registers.read` (ADMIN, MENEJER, SOTUVCHI),
--    `cash_registers.manage` (ADMIN), `stores.requisites.manage` (ADMIN):
--    permissions 50 -> 53, role_permissions 125 -> 130.
--
-- DATA WARNING: `uq_cash_shifts_one_open_per_user` cannot be created while one
-- user holds two or more OPEN shifts (possible before this migration: one open
-- shift per warehouse was the only rule). The whole transaction then fails with
-- 23505 and nothing changes. Check before applying:
--   SELECT opened_by, count(*) FROM cash_shifts WHERE status = 'OCHIQ'
--   GROUP BY opened_by HAVING count(*) > 1;
-- and close the extra shifts (`POST /cash-shifts/:id/force-close`) first.
--
-- Idempotent — IF NOT EXISTS / pg_constraint / pg_policies checks,
-- `ON CONFLICT DO NOTHING`; the replaced partial index is dropped and recreated
-- inside the same transaction.
--
-- Usage:
--   psql -h 127.0.0.1 -U postgres -d binokor_db   -f 31-cash-registers.sql
--   psql -h 127.0.0.1 -U postgres -d binokor_test -f 31-cash-registers.sql
-- =============================================================================

BEGIN;

-- -----------------------------------------------------------------------------
-- 1) cash_registers
-- -----------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS cash_registers (
    id integer GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    store_id integer NOT NULL,
    warehouse_id integer NOT NULL,
    name character varying(100) NOT NULL,
    printer_connection character varying(10) NOT NULL DEFAULT 'BROWSER',
    printer_host character varying(255),
    printer_port integer,
    printer_name character varying(100),
    paper_width smallint NOT NULL DEFAULT 80,
    serial_number character varying(50),
    fiscal_module_number character varying(50),
    is_active boolean NOT NULL DEFAULT true,
    created_at timestamptz NOT NULL DEFAULT now(),
    updated_at timestamptz NOT NULL DEFAULT now()
);

DO $$ BEGIN
    IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'fk_cash_registers_store') THEN
        ALTER TABLE cash_registers ADD CONSTRAINT fk_cash_registers_store
            FOREIGN KEY (store_id) REFERENCES stores(id) ON DELETE RESTRICT;
    END IF;
    IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'fk_cash_registers_warehouse') THEN
        ALTER TABLE cash_registers ADD CONSTRAINT fk_cash_registers_warehouse
            FOREIGN KEY (warehouse_id) REFERENCES warehouses(id) ON DELETE RESTRICT;
    END IF;
    IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'uq_cash_registers_warehouse_name') THEN
        ALTER TABLE cash_registers ADD CONSTRAINT uq_cash_registers_warehouse_name UNIQUE (warehouse_id, name);
    END IF;
    IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'chk_cash_registers_printer_connection') THEN
        ALTER TABLE cash_registers ADD CONSTRAINT chk_cash_registers_printer_connection
            CHECK (printer_connection IN ('BROWSER', 'NETWORK', 'USB'));
    END IF;
    IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'chk_cash_registers_printer_port') THEN
        ALTER TABLE cash_registers ADD CONSTRAINT chk_cash_registers_printer_port
            CHECK (printer_port BETWEEN 9100 AND 9109);
    END IF;
    IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'chk_cash_registers_network_target') THEN
        ALTER TABLE cash_registers ADD CONSTRAINT chk_cash_registers_network_target
            CHECK (printer_connection <> 'NETWORK' OR (printer_host IS NOT NULL AND printer_port IS NOT NULL));
    END IF;
    IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'chk_cash_registers_usb_name') THEN
        ALTER TABLE cash_registers ADD CONSTRAINT chk_cash_registers_usb_name
            CHECK (printer_connection <> 'USB' OR printer_name IS NOT NULL);
    END IF;
    IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'chk_cash_registers_paper_width') THEN
        ALTER TABLE cash_registers ADD CONSTRAINT chk_cash_registers_paper_width
            CHECK (paper_width IN (58, 80));
    END IF;
END $$;

-- One index per foreign key column (structural invariant 6.2).
CREATE INDEX IF NOT EXISTS idx_cash_registers_store ON cash_registers (store_id);
CREATE INDEX IF NOT EXISTS idx_cash_registers_warehouse ON cash_registers (warehouse_id);

COMMENT ON TABLE cash_registers IS
    'ADR-13 — kassa apparati (do''kon va ombor bo''yicha). O''chirilmaydi, faqat nofaol qilinadi.';

-- RLS — same `store_isolation` policy as every store-scoped table.
ALTER TABLE cash_registers ENABLE ROW LEVEL SECURITY;
ALTER TABLE cash_registers FORCE ROW LEVEL SECURITY;
DO $$ BEGIN
    IF NOT EXISTS (
        SELECT 1 FROM pg_policies WHERE schemaname = 'public' AND tablename = 'cash_registers'
          AND policyname = 'store_isolation'
    ) THEN
        CREATE POLICY store_isolation ON cash_registers USING (
            current_setting('app.bypass_rls', true) = 'on' OR
            store_id = NULLIF(current_setting('app.current_store_id', true), '')::int
        );
    END IF;
END $$;

-- -----------------------------------------------------------------------------
-- 2) cash_shifts.cash_register_id + open-shift uniqueness
-- -----------------------------------------------------------------------------
ALTER TABLE cash_shifts ADD COLUMN IF NOT EXISTS cash_register_id integer;
DO $$ BEGIN
    IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'fk_cash_shifts_cash_register') THEN
        ALTER TABLE cash_shifts ADD CONSTRAINT fk_cash_shifts_cash_register
            FOREIGN KEY (cash_register_id) REFERENCES cash_registers(id) ON DELETE RESTRICT;
    END IF;
END $$;
CREATE INDEX IF NOT EXISTS idx_cash_shifts_cash_register ON cash_shifts (cash_register_id);

-- The per-warehouse rule stays for shifts without a register only.
DROP INDEX IF EXISTS uq_cash_shifts_one_open_per_warehouse;
CREATE UNIQUE INDEX uq_cash_shifts_one_open_per_warehouse
    ON cash_shifts (warehouse_id) WHERE status = 'OCHIQ' AND cash_register_id IS NULL;
CREATE UNIQUE INDEX IF NOT EXISTS uq_cash_shifts_one_open_per_register
    ON cash_shifts (cash_register_id) WHERE status = 'OCHIQ' AND cash_register_id IS NOT NULL;
CREATE UNIQUE INDEX IF NOT EXISTS uq_cash_shifts_one_open_per_user
    ON cash_shifts (opened_by) WHERE status = 'OCHIQ';

-- -----------------------------------------------------------------------------
-- 3) Permissions
-- -----------------------------------------------------------------------------
INSERT INTO permissions (code, description) VALUES
    ('cash_registers.read', 'Kassa apparatlari ro''yxati va tafsiloti'),
    ('cash_registers.manage', 'Kassa apparatini qo''shish/tahrirlash/nofaol qilish, printer sinovi'),
    ('stores.requisites.manage', 'Do''kon rekvizitlarini (rasmiy nomi, STIR/JSHSHIR, manzil, telefon) tahrirlash')
ON CONFLICT (code) DO NOTHING;

INSERT INTO role_permissions (role, permission_code)
SELECT role::users_role_enum, code FROM (VALUES
    ('ADMIN','cash_registers.read'),('MENEJER','cash_registers.read'),('SOTUVCHI','cash_registers.read'),
    ('ADMIN','cash_registers.manage'),
    ('ADMIN','stores.requisites.manage')
) AS seed(role, code)
ON CONFLICT (role, permission_code) DO NOTHING;

-- -----------------------------------------------------------------------------
-- 4) binokor_app grants (explicit, like 28-permissions-model.sql)
-- -----------------------------------------------------------------------------
DO $$ BEGIN
    IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'binokor_app') THEN
        GRANT SELECT, INSERT, UPDATE, DELETE, TRUNCATE ON cash_registers TO binokor_app;
        GRANT USAGE, SELECT ON cash_registers_id_seq TO binokor_app;
    END IF;
END $$;

COMMIT;

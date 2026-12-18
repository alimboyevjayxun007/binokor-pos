-- =============================================================================
-- BINOKOR — 33-subscriptions.sql
-- ADR-15 (tariffs) + ADR-16 (store subscriptions, Payme payments, access
-- restriction) + ADR-17 permission (`reports.abc`).
-- =============================================================================
--
-- 1) `tariffs` (GLOBAL — no store_id, no RLS): price in UZS, period, trial,
--    limits (NULL = unlimited), features. Never deleted, only deactivated.
-- 2) `store_subscriptions` (RLS): exactly one row per store.
-- 3) `subscription_invoices` (RLS): PENDING/PAID/CANCELLED invoices; the Payme
--    `account` is {"invoice_id": "<id>"}.
-- 4) `payme_transactions` (RLS): Payme Merchant API transactions
--    (state 1 created, 2 performed, -1 cancelled, -2 refunded; times in ms).
-- 5) `stores.access_restricted / restricted_reason / restricted_at`.
-- 6) Default tariff `trial` (price 0, 30 days) and a 30-day TRIAL for every
--    existing store, so that nobody is suddenly locked out.
-- 7) Permissions: `platform.tariffs.manage`, `platform.subscriptions.manage`
--    (SUPERADMIN), `subscription.read` (ADMIN, MENEJER), `subscription.pay`
--    (ADMIN), `reports.abc` (ADMIN, MENEJER): permissions 53 -> 58,
--    role_permissions 130 -> 137.
--
-- Idempotent: IF NOT EXISTS / pg_constraint / pg_policies checks,
-- `ON CONFLICT DO NOTHING`.
--
-- Usage:
--   psql -h 127.0.0.1 -U postgres -d binokor_db   -f 33-subscriptions.sql
--   psql -h 127.0.0.1 -U postgres -d binokor_test -f 33-subscriptions.sql
-- =============================================================================

BEGIN;

-- -----------------------------------------------------------------------------
-- 1) tariffs
-- -----------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS tariffs (
    id integer GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    code character varying(50) NOT NULL,
    name character varying(150) NOT NULL,
    description text,
    price numeric(14,2) NOT NULL DEFAULT 0,
    period_days integer NOT NULL,
    trial_days integer NOT NULL DEFAULT 0,
    max_users integer,
    max_warehouses integer,
    max_products integer,
    features jsonb NOT NULL DEFAULT '{}'::jsonb,
    is_active boolean NOT NULL DEFAULT true,
    sort_order integer NOT NULL DEFAULT 0,
    created_at timestamptz NOT NULL DEFAULT now(),
    updated_at timestamptz NOT NULL DEFAULT now()
);

DO $$ BEGIN
    IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'uq_tariffs_code') THEN
        ALTER TABLE tariffs ADD CONSTRAINT uq_tariffs_code UNIQUE (code);
    END IF;
    IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'chk_tariffs_price') THEN
        ALTER TABLE tariffs ADD CONSTRAINT chk_tariffs_price CHECK (price >= 0);
    END IF;
    IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'chk_tariffs_period_days') THEN
        ALTER TABLE tariffs ADD CONSTRAINT chk_tariffs_period_days CHECK (period_days > 0);
    END IF;
    IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'chk_tariffs_trial_days') THEN
        ALTER TABLE tariffs ADD CONSTRAINT chk_tariffs_trial_days CHECK (trial_days >= 0);
    END IF;
    IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'chk_tariffs_limits') THEN
        ALTER TABLE tariffs ADD CONSTRAINT chk_tariffs_limits CHECK (
            (max_users IS NULL OR max_users > 0)
            AND (max_warehouses IS NULL OR max_warehouses > 0)
            AND (max_products IS NULL OR max_products > 0)
        );
    END IF;
END $$;

COMMENT ON TABLE tariffs IS
    'ADR-15 — tariflar (global, RLS yo''q). O''chirilmaydi, faqat nofaol qilinadi. NULL limit = cheksiz.';

-- -----------------------------------------------------------------------------
-- 2) stores: access restriction columns
-- -----------------------------------------------------------------------------
ALTER TABLE stores ADD COLUMN IF NOT EXISTS access_restricted boolean NOT NULL DEFAULT false;
ALTER TABLE stores ADD COLUMN IF NOT EXISTS restricted_reason character varying(30);
ALTER TABLE stores ADD COLUMN IF NOT EXISTS restricted_at timestamptz;
DO $$ BEGIN
    IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'chk_stores_restricted_reason') THEN
        ALTER TABLE stores ADD CONSTRAINT chk_stores_restricted_reason
            CHECK (restricted_reason IS NULL OR restricted_reason IN ('SUBSCRIPTION_EXPIRED', 'MANUAL'));
    END IF;
END $$;

COMMENT ON COLUMN stores.access_restricted IS
    'ADR-16 — true bo''lsa do''kon xodimlari faqat /subscription va /auth yo''llariga kira oladi (402 SUBSCRIPTION_REQUIRED).';

-- -----------------------------------------------------------------------------
-- 3) store_subscriptions
-- -----------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS store_subscriptions (
    id integer GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    store_id integer NOT NULL,
    tariff_id integer NOT NULL,
    status character varying(10) NOT NULL DEFAULT 'TRIAL',
    trial_ends_at timestamptz,
    period_start timestamptz NOT NULL DEFAULT now(),
    period_end timestamptz NOT NULL,
    last_reminder_days integer,
    expired_at timestamptz,
    created_at timestamptz NOT NULL DEFAULT now(),
    updated_at timestamptz NOT NULL DEFAULT now()
);

DO $$ BEGIN
    IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'uq_store_subscriptions_store') THEN
        ALTER TABLE store_subscriptions ADD CONSTRAINT uq_store_subscriptions_store UNIQUE (store_id);
    END IF;
    IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'fk_store_subscriptions_store') THEN
        ALTER TABLE store_subscriptions ADD CONSTRAINT fk_store_subscriptions_store
            FOREIGN KEY (store_id) REFERENCES stores(id) ON DELETE RESTRICT;
    END IF;
    IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'fk_store_subscriptions_tariff') THEN
        ALTER TABLE store_subscriptions ADD CONSTRAINT fk_store_subscriptions_tariff
            FOREIGN KEY (tariff_id) REFERENCES tariffs(id) ON DELETE RESTRICT;
    END IF;
    IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'chk_store_subscriptions_status') THEN
        ALTER TABLE store_subscriptions ADD CONSTRAINT chk_store_subscriptions_status
            CHECK (status IN ('TRIAL', 'ACTIVE', 'PAST_DUE', 'EXPIRED'));
    END IF;
END $$;

CREATE INDEX IF NOT EXISTS idx_store_subscriptions_tariff ON store_subscriptions (tariff_id);
CREATE INDEX IF NOT EXISTS idx_store_subscriptions_status_period_end ON store_subscriptions (status, period_end);

COMMENT ON TABLE store_subscriptions IS
    'ADR-16 — do''konning joriy obunasi (bitta qator / do''kon).';

-- -----------------------------------------------------------------------------
-- 4) subscription_invoices
-- -----------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS subscription_invoices (
    id integer GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    store_id integer NOT NULL,
    tariff_id integer NOT NULL,
    amount numeric(14,2) NOT NULL,
    period_days integer NOT NULL,
    status character varying(10) NOT NULL DEFAULT 'PENDING',
    paid_at timestamptz,
    created_at timestamptz NOT NULL DEFAULT now(),
    -- Snapshot of the subscription BEFORE this invoice was applied (NULL = no subscription yet),
    -- used to restore it exactly when the payment is refunded. Plain columns (no FK): tariffs are never deleted.
    prev_tariff_id integer,
    prev_status character varying(10),
    prev_period_start timestamptz,
    prev_period_end timestamptz
);

-- Re-running on a table created by an earlier draft of this file.
ALTER TABLE subscription_invoices ADD COLUMN IF NOT EXISTS prev_tariff_id integer;
ALTER TABLE subscription_invoices ADD COLUMN IF NOT EXISTS prev_status character varying(10);
ALTER TABLE subscription_invoices ADD COLUMN IF NOT EXISTS prev_period_start timestamptz;
ALTER TABLE subscription_invoices ADD COLUMN IF NOT EXISTS prev_period_end timestamptz;

DO $$ BEGIN
    IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'fk_subscription_invoices_store') THEN
        ALTER TABLE subscription_invoices ADD CONSTRAINT fk_subscription_invoices_store
            FOREIGN KEY (store_id) REFERENCES stores(id) ON DELETE RESTRICT;
    END IF;
    IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'fk_subscription_invoices_tariff') THEN
        ALTER TABLE subscription_invoices ADD CONSTRAINT fk_subscription_invoices_tariff
            FOREIGN KEY (tariff_id) REFERENCES tariffs(id) ON DELETE RESTRICT;
    END IF;
    IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'chk_subscription_invoices_status') THEN
        ALTER TABLE subscription_invoices ADD CONSTRAINT chk_subscription_invoices_status
            CHECK (status IN ('PENDING', 'PAID', 'CANCELLED'));
    END IF;
    IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'chk_subscription_invoices_amount') THEN
        ALTER TABLE subscription_invoices ADD CONSTRAINT chk_subscription_invoices_amount CHECK (amount >= 0);
    END IF;
END $$;

CREATE INDEX IF NOT EXISTS idx_subscription_invoices_store ON subscription_invoices (store_id);
CREATE INDEX IF NOT EXISTS idx_subscription_invoices_tariff ON subscription_invoices (tariff_id);

COMMENT ON TABLE subscription_invoices IS
    'ADR-16 — obuna uchun hisob-fakturalar; Payme account = {"invoice_id": "<id>"}.';

-- -----------------------------------------------------------------------------
-- 5) payme_transactions
-- -----------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS payme_transactions (
    id integer GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    store_id integer NOT NULL,
    invoice_id integer NOT NULL,
    payme_id character varying(24) NOT NULL,
    payme_time bigint NOT NULL,
    amount_tiyin bigint NOT NULL,
    state smallint NOT NULL,
    reason smallint,
    create_time bigint NOT NULL DEFAULT 0,
    perform_time bigint NOT NULL DEFAULT 0,
    cancel_time bigint NOT NULL DEFAULT 0,
    created_at timestamptz NOT NULL DEFAULT now()
);

DO $$ BEGIN
    IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'uq_payme_transactions_payme_id') THEN
        ALTER TABLE payme_transactions ADD CONSTRAINT uq_payme_transactions_payme_id UNIQUE (payme_id);
    END IF;
    IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'fk_payme_transactions_store') THEN
        ALTER TABLE payme_transactions ADD CONSTRAINT fk_payme_transactions_store
            FOREIGN KEY (store_id) REFERENCES stores(id) ON DELETE RESTRICT;
    END IF;
    IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'fk_payme_transactions_invoice') THEN
        ALTER TABLE payme_transactions ADD CONSTRAINT fk_payme_transactions_invoice
            FOREIGN KEY (invoice_id) REFERENCES subscription_invoices(id) ON DELETE RESTRICT;
    END IF;
    IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'chk_payme_transactions_state') THEN
        ALTER TABLE payme_transactions ADD CONSTRAINT chk_payme_transactions_state
            CHECK (state IN (1, 2, -1, -2));
    END IF;
END $$;

CREATE INDEX IF NOT EXISTS idx_payme_transactions_store ON payme_transactions (store_id);
CREATE INDEX IF NOT EXISTS idx_payme_transactions_invoice ON payme_transactions (invoice_id);
CREATE INDEX IF NOT EXISTS idx_payme_transactions_create_time ON payme_transactions (create_time);

COMMENT ON TABLE payme_transactions IS
    'ADR-16 — Payme Merchant API tranzaksiyalari (vaqtlar millisekundda, 0 = yo''q). Karta ma''lumoti saqlanmaydi.';

-- -----------------------------------------------------------------------------
-- 6) RLS for the three store-scoped tables
-- -----------------------------------------------------------------------------
ALTER TABLE store_subscriptions ENABLE ROW LEVEL SECURITY;
ALTER TABLE store_subscriptions FORCE ROW LEVEL SECURITY;
ALTER TABLE subscription_invoices ENABLE ROW LEVEL SECURITY;
ALTER TABLE subscription_invoices FORCE ROW LEVEL SECURITY;
ALTER TABLE payme_transactions ENABLE ROW LEVEL SECURITY;
ALTER TABLE payme_transactions FORCE ROW LEVEL SECURITY;
DO $$
DECLARE
    t text;
BEGIN
    FOREACH t IN ARRAY ARRAY['store_subscriptions', 'subscription_invoices', 'payme_transactions'] LOOP
        IF NOT EXISTS (
            SELECT 1 FROM pg_policies WHERE schemaname = 'public' AND tablename = t AND policyname = 'store_isolation'
        ) THEN
            EXECUTE format(
                'CREATE POLICY store_isolation ON %I USING (' ||
                'current_setting(''app.bypass_rls'', true) = ''on'' OR ' ||
                'store_id = NULLIF(current_setting(''app.current_store_id'', true), '''')::int)',
                t
            );
        END IF;
    END LOOP;
END $$;

-- -----------------------------------------------------------------------------
-- 7) Default tariff + 30-day TRIAL for every existing store
-- -----------------------------------------------------------------------------
INSERT INTO tariffs (code, name, description, price, period_days, trial_days, sort_order)
VALUES ('trial', 'Sinov (bepul)', 'Yangi do''konlar uchun bepul sinov davri', 0, 30, 30, 0)
ON CONFLICT (code) DO NOTHING;

INSERT INTO store_subscriptions (store_id, tariff_id, status, trial_ends_at, period_start, period_end)
SELECT s.id, t.id, 'TRIAL', now() + interval '30 days', now(), now() + interval '30 days'
FROM stores s CROSS JOIN tariffs t
WHERE t.code = 'trial'
ON CONFLICT (store_id) DO NOTHING;

-- -----------------------------------------------------------------------------
-- 8) Permissions
-- -----------------------------------------------------------------------------
INSERT INTO permissions (code, description) VALUES
    ('platform.tariffs.manage', 'Tariflarni yaratish/tahrirlash/faolsizlantirish (SUPERADMIN)'),
    ('platform.subscriptions.manage', 'Do''kon obunalarini tayinlash, cheklash/ochish, to''lovlarni ko''rish (SUPERADMIN)'),
    ('subscription.read', 'Do''konning joriy obunasi, tariflar va hisob-fakturalar'),
    ('subscription.pay', 'Obuna uchun hisob-faktura yaratish va to''lash (Payme)'),
    ('reports.abc', 'ABC tahlil hisoboti (moliyaviy)')
ON CONFLICT (code) DO NOTHING;

INSERT INTO role_permissions (role, permission_code)
SELECT role::users_role_enum, code FROM (VALUES
    ('SUPERADMIN','platform.tariffs.manage'),
    ('SUPERADMIN','platform.subscriptions.manage'),
    ('ADMIN','subscription.read'),('MENEJER','subscription.read'),
    ('ADMIN','subscription.pay'),
    ('ADMIN','reports.abc'),('MENEJER','reports.abc')
) AS seed(role, code)
ON CONFLICT (role, permission_code) DO NOTHING;

-- -----------------------------------------------------------------------------
-- 9) binokor_app grants (explicit, like 28-permissions-model.sql)
-- -----------------------------------------------------------------------------
DO $$ BEGIN
    IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'binokor_app') THEN
        GRANT SELECT, INSERT, UPDATE, DELETE, TRUNCATE ON
            tariffs, store_subscriptions, subscription_invoices, payme_transactions TO binokor_app;
        GRANT USAGE, SELECT ON
            tariffs_id_seq, store_subscriptions_id_seq, subscription_invoices_id_seq, payme_transactions_id_seq
            TO binokor_app;
    END IF;
END $$;

COMMIT;

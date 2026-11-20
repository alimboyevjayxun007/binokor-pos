-- =============================================================================
-- BINOKOR — 26-stores-and-tenancy.sql
-- MT bo'limi (ACCEPTANCE-2.md, Bosqich 1) — ko'p-do'konlilik (multi-tenant)
-- backbone: `stores`/`user_stores` jadvallari, 12 "to'g'ridan-to'g'ri"
-- jadvalga `store_id`, `order_number`/`order_number_counters`/`categories.slug`/
-- `products.sku` global UNIQUE'larining do'kon-doirali (store-scoped)
-- almashtirilishi, va PostgreSQL Row-Level Security (RLS).
--
-- ACCEPTANCE-2.md A.2dagi retsept bilan AYNAN mos: idempotent (IF NOT
-- EXISTS / DO $$ ... EXCEPTION), bitta tranzaksiya, hajm kichik (48/18/109)
-- — backfill va NOT NULLga o'tish ORALIQ HOLATSIZ.
--
-- MUHIM OGOHLANTIRISH (A.3 — eng muhim qaror, "qolgan muammolar" hisobotida
-- ham qayd etilgan): bu RLS policylari FAQAT ilova SUPERUSER BO'LMAGAN
-- DB-rolidan ulanganda haqiqatan BLOKLAYDI — PostgreSQL semantikasi bo'yicha
-- superuser (va `BYPASSRLS` roli) RLS'ni HAR DOIM, FORCE ROW LEVEL SECURITY
-- bo'lsa ham, chetlab o'tadi. Joriy dev/test muhitida ilova `postgres`
-- (superuser) orqali ulanadi — bu CHEKLOV ISHGA-TUSHIRISH.md'ga ANIQ
-- yozilgan (production uchun alohida, superuser bo'lmagan rol talab
-- qilinadi). Shu sababli bu bosqichda IZOLYATSIYANI HAQIQATDA MAJBURLOVCHI
-- chiziq — ilova darajasidagi `store_id` filtri (A.3 band "d") — RLS esa
-- STRUKTURAVIY zaxira (MT-09 buni tasdiqlaydi) sifatida qo'yiladi.
--
-- Ishlatish:
--   psql -h 127.0.0.1 -U postgres -d binokor_db   -f 26-stores-and-tenancy.sql
--   psql -h 127.0.0.1 -U postgres -d binokor_test -f 26-stores-and-tenancy.sql
-- =============================================================================

BEGIN;

-- -----------------------------------------------------------------------------
-- 1) stores — yuqori daraja (A.1)
-- -----------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS stores (
    id integer GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    name character varying(150) NOT NULL,
    legal_name character varying(200),
    inn character varying(20),
    address text,
    phone character varying(20),
    is_active boolean NOT NULL DEFAULT true,
    created_at timestamptz NOT NULL DEFAULT now(),
    updated_at timestamptz NOT NULL DEFAULT now()
);
COMMENT ON TABLE stores IS
    'MT-01 — mustaqil qurilish mollari do''koni (tenant). warehouses (filial) '
    'BILAN ARALASHTIRILMAYDI (ACCEPTANCE-2.md C.3-band 1).';

-- Mavjud ma'lumotning BARCHASI shu do'konga biriktiriladi (A.2). `name`
-- UNIQUE EMAS (MT-01 chekka holati) — shuning uchun `ON CONFLICT` emas,
-- `WHERE NOT EXISTS` bilan idempotent qilinadi: qayta ishga tushirilganda
-- ikkinchi "Asosiy do'kon" qatori QO'SHILMAYDI (MT-08 chekka holati).
INSERT INTO stores (name, legal_name)
SELECT 'Asosiy do''kon', 'Asosiy do''kon MChJ'
WHERE NOT EXISTS (SELECT 1 FROM stores WHERE name = 'Asosiy do''kon');

-- -----------------------------------------------------------------------------
-- 2) user_stores — foydalanuvchi <-> do'kon ko'prigi (A.6)
-- -----------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS user_stores (
    id integer GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    user_id integer NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    store_id integer NOT NULL REFERENCES stores(id) ON DELETE CASCADE,
    assigned_at timestamptz NOT NULL DEFAULT now(),
    assigned_by integer,
    CONSTRAINT uq_user_stores_user_store UNIQUE (user_id, store_id)
);
CREATE INDEX IF NOT EXISTS idx_user_stores_user ON user_stores (user_id);
CREATE INDEX IF NOT EXISTS idx_user_stores_store ON user_stores (store_id);

-- Backfill — HAR bir mavjud foydalanuvchi "Asosiy do'kon"ga biriktiriladi
-- (A.2 band 5 — MT-10 bilan BIR XIL "ALL_ENTITIES" tamoyili: bu yerda ham
-- QATTIQ KODLANGAN id YO'Q, nom orqali qidiriladi — MT-08).
INSERT INTO user_stores (user_id, store_id)
SELECT u.id, (SELECT id FROM stores WHERE name = 'Asosiy do''kon')
FROM users u
WHERE NOT EXISTS (
    SELECT 1 FROM user_stores us WHERE us.user_id = u.id
);

-- -----------------------------------------------------------------------------
-- 3) "to'g'ridan-to'g'ri" jadvallarga store_id qo'shish + backfill + NOT NULL
--    + FK + indeks — BARCHASI shu tranzaksiyada (A.2).
-- -----------------------------------------------------------------------------
DO $$
DECLARE
    main_store_id integer;
    tbl text;
    tenant_tables text[] := ARRAY[
        'categories', 'suppliers', 'warehouses', 'products', 'stock',
        'stock_movements', 'customers', 'orders', 'supplies',
        'warehouse_transfers', 'fiscal_receipts', 'cash_shifts'
    ];
BEGIN
    SELECT id INTO main_store_id FROM stores WHERE name = 'Asosiy do''kon';

    FOREACH tbl IN ARRAY tenant_tables LOOP
        EXECUTE format('ALTER TABLE %I ADD COLUMN IF NOT EXISTS store_id integer', tbl);
        EXECUTE format('UPDATE %I SET store_id = $1 WHERE store_id IS NULL', tbl) USING main_store_id;
        EXECUTE format('ALTER TABLE %I ALTER COLUMN store_id SET NOT NULL', tbl);

        IF NOT EXISTS (
            SELECT 1 FROM pg_constraint
            WHERE conname = 'fk_' || tbl || '_store'
        ) THEN
            EXECUTE format(
                'ALTER TABLE %I ADD CONSTRAINT fk_%s_store FOREIGN KEY (store_id) REFERENCES stores(id) ON DELETE RESTRICT',
                tbl, tbl
            );
        END IF;

        EXECUTE format('CREATE INDEX IF NOT EXISTS idx_%s_store ON %I (store_id)', tbl, tbl);
    END LOOP;
END $$;

-- audit_logs — A.1 band 13: to'g'ridan-to'g'ri, lekin NULLABLE (AUD-01/A.7).
ALTER TABLE audit_logs ADD COLUMN IF NOT EXISTS store_id integer;
DO $$ BEGIN
    IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'fk_audit_logs_store') THEN
        ALTER TABLE audit_logs ADD CONSTRAINT fk_audit_logs_store
            FOREIGN KEY (store_id) REFERENCES stores(id) ON DELETE SET NULL;
    END IF;
END $$;
CREATE INDEX IF NOT EXISTS idx_audit_logs_store ON audit_logs (store_id);
-- Mavjud audit yozuvlari — hozirgacha bitta do'kon bo'lgani uchun BARCHASI
-- "Asosiy do'kon"ga tegishli (yangi, Bosqich-1dan keyingi SUPERADMIN
-- platforma amallari esa NULL qoladi — A.7).
UPDATE audit_logs SET store_id = (SELECT id FROM stores WHERE name = 'Asosiy do''kon')
WHERE store_id IS NULL;

-- -----------------------------------------------------------------------------
-- 4) order_number_counters — PK (year) -> (store_id, year) (A.3 ziddiyati)
-- -----------------------------------------------------------------------------
ALTER TABLE order_number_counters ADD COLUMN IF NOT EXISTS store_id integer;
UPDATE order_number_counters SET store_id = (SELECT id FROM stores WHERE name = 'Asosiy do''kon')
WHERE store_id IS NULL;
ALTER TABLE order_number_counters ALTER COLUMN store_id SET NOT NULL;

DO $$ BEGIN
    IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'fk_order_number_counters_store') THEN
        ALTER TABLE order_number_counters ADD CONSTRAINT fk_order_number_counters_store
            FOREIGN KEY (store_id) REFERENCES stores(id) ON DELETE RESTRICT;
    END IF;
END $$;

-- Eski PK (year) ni (store_id, year)ga almashtirish — idempotent: PK nomi
-- oldindan tekshiriladi.
DO $$ BEGIN
    IF EXISTS (
        SELECT 1 FROM pg_constraint
        WHERE conrelid = 'order_number_counters'::regclass AND contype = 'p'
          AND conname = 'order_number_counters_pkey'
    ) THEN
        ALTER TABLE order_number_counters DROP CONSTRAINT order_number_counters_pkey;
    END IF;
    IF NOT EXISTS (
        SELECT 1 FROM pg_constraint
        WHERE conrelid = 'order_number_counters'::regclass AND contype = 'p'
    ) THEN
        ALTER TABLE order_number_counters ADD CONSTRAINT order_number_counters_pkey PRIMARY KEY (store_id, year);
    END IF;
END $$;

COMMENT ON TABLE order_number_counters IS
    'DAT-03/MT-01 — do''kon+yil bo''yicha mustaqil hisoblagich. PK (store_id, year) '
    '— ikki do''kon mustaqil ravishda bir xil "SOT-2026-000001" ishlab chiqarishi mumkin.';

-- -----------------------------------------------------------------------------
-- 5) Global UNIQUE cheklovlarni do'kon-doirali qilish (A.3)
-- -----------------------------------------------------------------------------
-- orders.order_number: UNIQUE(order_number) -> UNIQUE(store_id, order_number)
DO $$ BEGIN
    IF EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'UQ_75eba1c6b1a66b09f2a97e6927b') THEN
        ALTER TABLE orders DROP CONSTRAINT "UQ_75eba1c6b1a66b09f2a97e6927b";
    END IF;
    IF EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'orders_order_number_key') THEN
        ALTER TABLE orders DROP CONSTRAINT orders_order_number_key;
    END IF;
END $$;
DROP INDEX IF EXISTS "IDX_75eba1c6b1a66b09f2a97e6927";
DO $$ BEGIN
    IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'uq_orders_store_order_number') THEN
        ALTER TABLE orders ADD CONSTRAINT uq_orders_store_order_number UNIQUE (store_id, order_number);
    END IF;
END $$;

-- products.sku: UNIQUE(sku) -> UNIQUE(store_id, sku)
DO $$ BEGIN
    IF EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'UQ_c44ac33a05b144dd0d9ddcf9327') THEN
        ALTER TABLE products DROP CONSTRAINT "UQ_c44ac33a05b144dd0d9ddcf9327";
    END IF;
    IF EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'products_sku_key') THEN
        ALTER TABLE products DROP CONSTRAINT products_sku_key;
    END IF;
END $$;
DROP INDEX IF EXISTS "IDX_c44ac33a05b144dd0d9ddcf932";
DO $$ BEGIN
    IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'uq_products_store_sku') THEN
        ALTER TABLE products ADD CONSTRAINT uq_products_store_sku UNIQUE (store_id, sku);
    END IF;
END $$;

-- products.barcode: global qisman UNIQUE -> do'kon-doirali qisman UNIQUE
DROP INDEX IF EXISTS uq_products_barcode;
CREATE UNIQUE INDEX IF NOT EXISTS uq_products_barcode_store
    ON products (store_id, barcode) WHERE barcode IS NOT NULL;

-- categories.slug: UNIQUE(slug) -> UNIQUE(store_id, slug)
DO $$ BEGIN
    IF EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'UQ_420d9f679d41281f282f5bc7d09') THEN
        ALTER TABLE categories DROP CONSTRAINT "UQ_420d9f679d41281f282f5bc7d09";
    END IF;
    IF EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'categories_slug_key') THEN
        ALTER TABLE categories DROP CONSTRAINT categories_slug_key;
    END IF;
END $$;
DROP INDEX IF EXISTS "IDX_420d9f679d41281f282f5bc7d0";
DO $$ BEGIN
    IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'uq_categories_store_slug') THEN
        ALTER TABLE categories ADD CONSTRAINT uq_categories_store_slug UNIQUE (store_id, slug);
    END IF;
END $$;

-- -----------------------------------------------------------------------------
-- 6) PostgreSQL Row-Level Security (MT-06/MT-09) — A.3 variant (c), ikkinchi
--    himoya chizig'i. FORCE bilan — jadval egasi ham chetlanmaydi (faqat
--    SUPERUSER chetlanadi, bu PostgreSQL semantikasi, yuqoridagi
--    ogohlantirishga qarang).
--
--    `app.current_store_id` har so'rov/tranzaksiya boshida `SET LOCAL`
--    orqali o'rnatiladi (`TenancyInterceptor`, 03-backend). O'rnatilmagan
--    bo'lsa `current_setting(..., true)` NULL qaytaradi — `store_id = NULL`
--    HECH QACHON true emas, standart holat "XAVFSIZ BO'SH" (hech narsa
--    qaytmaydi), MAJBURIY emas-"sizish" emas.
-- -----------------------------------------------------------------------------
DO $$
DECLARE
    tbl text;
    -- order_number_counters/user_stores HAM store_id ustuniga ega — MT-09
    -- strukturaviy testi "store_id ustuni bor = RLS yoqilgan" qoidasini
    -- MUSTASNOSIZ qo'llaydi (audit_logs bundan ATAYLAB chetlantirilgan —
    -- pastga izohga qarang).
    rls_tables text[] := ARRAY[
        'categories', 'suppliers', 'warehouses', 'products', 'stock',
        'stock_movements', 'customers', 'orders', 'supplies',
        'warehouse_transfers', 'fiscal_receipts', 'cash_shifts',
        'order_number_counters', 'user_stores'
    ];
BEGIN
    FOREACH tbl IN ARRAY rls_tables LOOP
        EXECUTE format('ALTER TABLE %I ENABLE ROW LEVEL SECURITY', tbl);
        EXECUTE format('ALTER TABLE %I FORCE ROW LEVEL SECURITY', tbl);
        IF NOT EXISTS (
            SELECT 1 FROM pg_policies WHERE schemaname = 'public' AND tablename = tbl
              AND policyname = 'store_isolation'
        ) THEN
            EXECUTE format(
                'CREATE POLICY store_isolation ON %I USING (store_id = current_setting(''app.current_store_id'', true)::int)',
                tbl
            );
        END IF;
    END LOOP;
END $$;

-- `audit_logs` ATAYLAB RLS'DAN CHETLANTIRILGAN (store_id NULLABLE —
-- platforma darajasidagi yozuvlar uchun; AUD-01/02 izolyatsiyasi APP
-- DARAJASIDA, `AuditLogsService.findAll` ichida, SO'ZSIZ qo'llanadi —
-- RLS bilan "store_id IS NULL" qatorlarini SUPERADMIN uchun ko'rsatish
-- `current_setting`ga asoslangan policy bilan ANIQ ifodalab bo'lmaydi).
-- MT-09 strukturaviy testi bu BITTA, HUJJATLASHTIRILGAN istisnoni biladi.

COMMIT;

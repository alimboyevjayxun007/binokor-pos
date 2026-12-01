-- =============================================================================
-- BINOKOR — 27-rls-enforcement-role.sql
-- Nachalnik ko'rigi (MT-06, ACCEPTANCE-2.md) — TOPILGAN NUQSON TUZATISHI:
-- `26-stores-and-tenancy.sql` RLS siyosatlarini yozgan, LEKIN (1) ilova
-- `.env`dagi `DB_USER=postgres` (SUPERUSER, `rolbypassrls=t`) orqali
-- ulanadi — PostgreSQL semantikasi bo'yicha superuser `FORCE ROW LEVEL
-- SECURITY` bo'lsa HAM RLS'ni SO'ZSIZ chetlab o'tadi (tasdiqlangan:
-- `SELECT rolbypassrls FROM pg_roles WHERE rolname='postgres'` -> true);
-- (2) HECH QAYERDA `app.current_store_id`ni o'rnatadigan interceptor/kod
-- YO'Q edi. Natijada RLS "qog'ozda bor, amalda ishlamaydi" edi — izolyatsiya
-- FAQAT ilova darajasidagi `WHERE store_id=...` filtriga tayangan (A.3
-- band "d" YOLG'IZ holda — aynan shu naqsh loyihada 6 marta teshilgan,
-- ACCEPTANCE-2.md A.3).
--
-- Bu fayl:
--   1) Ilova uchun cheklangan (`NOSUPERUSER NOBYPASSRLS`) DB-rol
--      (`binokor_app`) yaratadi va kerakli DML huquqlarini beradi.
--   2) `store_isolation` siyosatlariga ANIQ, ko'rinadigan bypass-shart
--      qo'shadi (`app.bypass_rls = 'on'`) — standalone skriptlar
--      (`withSuperadminContext()`, 03-backend) va platforma darajasidagi
--      yozuvlar (masalan ro'yxatdan o'tishda standart do'konga biriktirish)
--      uchun, RLS cheklamasligi kerak bo'lgan holatlar ANIQ, qidirib
--      topish oson joydan kelishi uchun (A.3 — "hech qachon unutilgan
--      yo'l bilan EMAS").
--   3) `03-backend/src/common/tenancy/{tenant-context,pg-rls.patch}.ts` +
--      `TenancyInterceptor` endi HAR bir pool-checkout'da
--      `app.current_store_id`/`app.bypass_rls`ni sessiya darajasida
--      o'rnatadi — shu bilan bu rol CHINDAN RLS tomonidan cheklanadi.
--
-- MUHIM: bu fayl `binokor_app` rolini yaratadi, LEKIN `.env`dagi
-- `DB_USER`ni O'ZI o'zgartirmaydi — buni ISHGA-TUSHIRISH.md bo'yicha
-- operator/DevOps ANIQ qiladi (parolni almashtirgandan keyin). Dev/test
-- muhitida nachalnik ko'rigi `.env`/`.env.example`ni shu rolga o'tkazdi
-- va to'liq test to'plami (unit/e2e/integratsiya) shu rol bilan
-- QAYTA SINALDI (hisobotga qarang).
--
-- Ishlatish:
--   psql -h 127.0.0.1 -U postgres -d binokor_db   -f 27-rls-enforcement-role.sql
--   psql -h 127.0.0.1 -U postgres -d binokor_test -f 27-rls-enforcement-role.sql
-- =============================================================================

BEGIN;

-- -----------------------------------------------------------------------------
-- 1) Cheklangan ilova roli — idempotent (DO $$ ... IF NOT EXISTS).
--    The password is never stored here (see the note below the block).
-- -----------------------------------------------------------------------------
DO $$
BEGIN
    IF NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'binokor_app') THEN
        CREATE ROLE binokor_app LOGIN
            NOSUPERUSER NOCREATEDB NOCREATEROLE NOREPLICATION NOBYPASSRLS;
    END IF;
END $$;

-- No password is committed. Set it while applying this file
-- (`psql -v app_password=... -f <file>`) or later with
-- `ALTER ROLE binokor_app PASSWORD '...'`. An existing role keeps its password.
\if :{?app_password}
ALTER ROLE binokor_app PASSWORD :'app_password';
\endif


COMMENT ON ROLE binokor_app IS
    'MT-06 (ACCEPTANCE-2.md) — ilovaning HTTP so''rovlari uchun DB-roli. '
    'ATAYLAB superuser/BYPASSRLS EMAS — shu rol orqali ulanganda RLS '
    '(26-stores-and-tenancy.sql) AMALDA bloklaydi. `postgres` (superuser) '
    'rolidan FARQLI — shuning uchun bu rolni ishlatish MT-06ning ASOSIY '
    'qabul mezoni.';

-- `current_database()` orqali DINAMIK — fayl o'zgarishsiz ikkala bazaga
-- (`binokor_db`, `binokor_test`) ham qo'llanadi (`GRANT ... ON DATABASE`
-- identifikator talab qiladi, shuning uchun `EXECUTE format()` ichida).
DO $$ BEGIN
    EXECUTE format('GRANT CONNECT ON DATABASE %I TO binokor_app', current_database());
END $$;
GRANT USAGE ON SCHEMA public TO binokor_app;
GRANT SELECT, INSERT, UPDATE, DELETE, TRUNCATE ON ALL TABLES IN SCHEMA public TO binokor_app;
GRANT USAGE, SELECT ON ALL SEQUENCES IN SCHEMA public TO binokor_app;
-- Kelajakdagi migratsiyalar yangi jadval/sequence qo'shsa, ular HAM
-- avtomatik granted bo'lishi uchun (drift bo'lmasligi, MT-10 bilan BIR XIL
-- tamoyil — "yangi narsa qo'shilsa unutilmaydi").
ALTER DEFAULT PRIVILEGES IN SCHEMA public GRANT SELECT, INSERT, UPDATE, DELETE, TRUNCATE ON TABLES TO binokor_app;
ALTER DEFAULT PRIVILEGES IN SCHEMA public GRANT USAGE, SELECT ON SEQUENCES TO binokor_app;

-- -----------------------------------------------------------------------------
-- 2) `store_isolation` siyosatlariga ANIQ bypass-shart qo'shish
--    (`ALTER POLICY` — `CREATE POLICY`dan farqli, idempotent: qayta-qayta
--    ishga tushirilsa xato bermaydi, shunchaki qoidani qayta yozadi).
-- -----------------------------------------------------------------------------
DO $$
DECLARE
    tbl text;
    rls_tables text[] := ARRAY[
        'categories', 'suppliers', 'warehouses', 'products', 'stock',
        'stock_movements', 'customers', 'orders', 'supplies',
        'warehouse_transfers', 'fiscal_receipts', 'cash_shifts',
        'order_number_counters', 'user_stores'
    ];
BEGIN
    FOREACH tbl IN ARRAY rls_tables LOOP
        IF EXISTS (
            SELECT 1 FROM pg_policies WHERE schemaname = 'public' AND tablename = tbl
              AND policyname = 'store_isolation'
        ) THEN
            EXECUTE format(
                'ALTER POLICY store_isolation ON %I USING (' ||
                'current_setting(''app.bypass_rls'', true) = ''on'' OR ' ||
                'store_id = NULLIF(current_setting(''app.current_store_id'', true), '''')::int)',
                tbl
            );
        ELSE
            EXECUTE format(
                'CREATE POLICY store_isolation ON %I USING (' ||
                'current_setting(''app.bypass_rls'', true) = ''on'' OR ' ||
                'store_id = NULLIF(current_setting(''app.current_store_id'', true), '''')::int)',
                tbl
            );
        END IF;
    END LOOP;
END $$;

COMMIT;

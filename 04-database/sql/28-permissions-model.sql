-- =============================================================================
-- BINOKOR — 28-permissions-model.sql
-- PRM bo'limi (ACCEPTANCE-2.md, A.4/A.5; docs/ishlar/PRM-RUXSATLAR.md) —
-- ruxsatlar (permission) modeli: SUPERADMIN roli + `permissions`/
-- `role_permissions`/`user_permissions` jadvallari + seed + RLS.
--
-- PRM-01/A.5 — "rol standart beradi" qatlami DATA sifatida: `role_permissions`
-- mavjud `@Roles()` dekorator matritsasini AYNAN ko'chiradi (`@Roles`
-- dekoratorining O'ZI O'ZGARMAYDI, `RolesGuard` bu jadvaldan UMUMAN
-- O'QIMAYDI — ikki tizim parallel, PRM-08 backlog). `permission_code`
-- soni — `docs/ishlar/PRM-RUXSATLAR.md` B.1 jadvalidan: haqiqiy
-- hisoblashda (78 endpoint, 18 controller) **50** kod chiqdi — hujjat
-- xulosasidagi "49" (45+4) bilan 1 taga farq qiladi (hujjat o'zi B.1
-- jadvalida 46 mavjud kodni sanab o'tgan, lekin xulosada "45" deb
-- yozilgan — oddiy hisob xatosi); bu yerda AYNAN kodga (haqiqat manbasi)
-- mos 46+4=50 kod ishlatiladi, hujjatning o'zi emas.
--
-- MUHIM — `ALTER TYPE ... ADD VALUE` (0-band) ATAYLAB ASOSIY `BEGIN/COMMIT`
-- blokidan TASHQARIDA, O'Z avtomatik-committed tranzaksiyasida: PostgreSQL
-- (shu jumladan joriy PG 18) yangi qo'shilgan enum qiymatini uni QO'SHGAN
-- tranzaksiyaning O'ZIDA ishlatishga (masalan pastdagi seed INSERT'da
-- `role_permissions.role='SUPERADMIN'`) yo'l QO'YMAYDI — "unsafe use of
-- new value ... must be committed before they can be used" (sinab
-- ko'rilgan, haqiqiy xato matni; vazifa topshirig'idagi ogohlantirish
-- aynan shu haqida). Shuning uchun fayl IKKI qadamli: (1) ALTER TYPE —
-- avtomatik commit, (2) qolgan HAMMA narsa — BITTA BEGIN/COMMIT (A.2
-- uslubi, ikkinchi qadamning ICHIDA oraliq holatsiz).
--
-- Ishlatish:
--   psql -h 127.0.0.1 -U postgres -d binokor_db   -f 28-permissions-model.sql
--   psql -h 127.0.0.1 -U postgres -d binokor_test -f 28-permissions-model.sql
-- =============================================================================

-- -----------------------------------------------------------------------------
-- 0) A.4 — SUPERADMIN roli. Haqiqiy PG enum nomi `users_role_enum`
--    (TypeORM avtomatik nomlagan, `01-schema.sql:86`) — vazifa
--    topshirig'idagi "user_role" ADASHGAN qisqartma, HAQIQIY nom shu.
--    (Nega BEGIN'dan tashqarida — yuqoridagi fayl boshidagi izohga qarang.)
-- -----------------------------------------------------------------------------
ALTER TYPE users_role_enum ADD VALUE IF NOT EXISTS 'SUPERADMIN';

BEGIN;

-- -----------------------------------------------------------------------------
-- 1) permissions — ruxsat kataloogi (global, store_id YO'Q — RLS kerak emas).
-- -----------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS permissions (
    code character varying(60) PRIMARY KEY,
    description text NOT NULL,
    created_at timestamptz NOT NULL DEFAULT now()
);

-- -----------------------------------------------------------------------------
-- 2) role_permissions — rol standart to'plami (global).
-- -----------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS role_permissions (
    role users_role_enum NOT NULL,
    permission_code character varying(60) NOT NULL REFERENCES permissions(code) ON DELETE RESTRICT,
    PRIMARY KEY (role, permission_code)
);
CREATE INDEX IF NOT EXISTS idx_role_permissions_permission_code ON role_permissions (permission_code);

-- -----------------------------------------------------------------------------
-- 3) user_permissions — foydalanuvchi darajasidagi override (PRM-02).
--    `store_id` BOR — KRITIK shart (vazifa topshirig'i): bu jadval RLS
--    ro'yxatiga QO'SHILADI (6-bandga qarang).
-- -----------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS user_permissions (
    id integer GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    user_id integer NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    store_id integer NOT NULL REFERENCES stores(id) ON DELETE CASCADE,
    permission_code character varying(60) NOT NULL REFERENCES permissions(code) ON DELETE RESTRICT,
    granted boolean NOT NULL,
    granted_by integer REFERENCES users(id) ON DELETE SET NULL,
    granted_at timestamptz NOT NULL DEFAULT now(),
    CONSTRAINT uq_user_permissions_user_store_code UNIQUE (user_id, store_id, permission_code)
);
-- Har bir FK ustuni uchun ALOHIDA indeks (6.2 strukturaviy invariant —
-- `UNIQUE(user_id, store_id, permission_code)`ning birinchi ustuni FAQAT
-- `user_id`ni qamrab oladi, `store_id`/`permission_code`/`granted_by`
-- FK'lari o'z indeksisiz qolib ketardi — `user_stores`dagi
-- `idx_user_stores_user`/`idx_user_stores_store` bilan BIR XIL naqsh).
CREATE INDEX IF NOT EXISTS idx_user_permissions_user ON user_permissions (user_id);
CREATE INDEX IF NOT EXISTS idx_user_permissions_store ON user_permissions (store_id);
CREATE INDEX IF NOT EXISTS idx_user_permissions_permission_code ON user_permissions (permission_code);
CREATE INDEX IF NOT EXISTS idx_user_permissions_granted_by ON user_permissions (granted_by);

-- -----------------------------------------------------------------------------
-- 4) Seed — permissions (50 kod: 46 mavjud `@Roles()`dan + 4 SUPERADMIN-only
--    platforma kodi, `docs/ishlar/PRM-RUXSATLAR.md` B.1).
-- -----------------------------------------------------------------------------
INSERT INTO permissions (code, description) VALUES
    ('categories.read', 'Kategoriyalar ro''yxatini ko''rish'),
    ('categories.manage', 'Kategoriya yaratish/tahrirlash/o''chirish'),
    ('units.read', 'O''lchov birliklari ro''yxati'),
    ('warehouses.read', 'Omborlar ro''yxati va tafsiloti'),
    ('warehouses.manage', 'Ombor yaratish/tahrirlash/o''chirish'),
    ('suppliers.read', 'Yetkazib beruvchilar ro''yxati va tafsiloti (SEC-03 — PII)'),
    ('suppliers.manage', 'Yetkazib beruvchi yaratish/tahrirlash/o''chirish'),
    ('suppliers.payments.create', 'Yetkazib beruvchiga to''lov qilish (FIFO fakturalarni yopadi)'),
    ('suppliers.statement.read', 'Akt sverka — ta''minotchi bo''yicha hisobot'),
    ('supplies.manage', 'Ta''minotchi fakturalari (kirim hujjatlari) bilan ishlash'),
    ('products.read', 'Mahsulotlar ro''yxati va tafsiloti'),
    ('products.create', 'Yangi mahsulot yaratish'),
    ('products.update', 'Mahsulotni tahrirlash'),
    ('products.delete', 'Mahsulotni o''chirish'),
    ('stock.read', 'Ombor qoldiqlari (xulosa va ro''yxat)'),
    ('stock_movements.read', 'Ombor harakatlari (kirim/chiqim/korreksiya) jurnali'),
    ('stock_movements.create', 'Yangi ombor harakati yaratish'),
    ('warehouse_transfers.manage', 'Filiallararo tovar ko''chirish'),
    ('customers.read', 'Mijozlar ro''yxati va tafsiloti (PII maydon darajasida niqoblanadi)'),
    ('customers.create', 'Yangi mijoz yaratish'),
    ('customers.update', 'Mijoz ma''lumotlarini tahrirlash'),
    ('customers.delete', 'Mijozni o''chirish'),
    ('customers.anonymize', 'Mijozni anonimlashtirish (O''RQ-547)'),
    ('customers.payments.create', 'Mijozning umumiy qarzini yopish (FIFO)'),
    ('orders.delivery_candidates.read', 'Yetkazishga tayinlash uchun xodimlar ro''yxati'),
    ('orders.read', 'Sotuvlar ro''yxati va tafsiloti'),
    ('orders.create', 'Yangi sotuv yaratish'),
    ('orders.update_status', 'Sotuv holatini o''zgartirish'),
    ('orders.payments.create', 'Sotuvga to''lov qo''shish'),
    ('orders.delivery.assign', 'Buyurtmani yetkazishga tayinlash'),
    ('orders.delivery.complete', 'Yetkazishni yakunlash'),
    ('reports.dashboard', 'Boshqaruv paneli statistikasi'),
    ('reports.sales', 'Sotuv hisoboti (moliyaviy)'),
    ('reports.stock', 'Ombor hisoboti (moliyaviy, tannarx tahlili)'),
    ('reports.top_products', 'Eng ko''p sotilgan mahsulotlar (moliyaviy)'),
    ('audit_logs.read', 'Audit jurnalini ko''rish (maxfiy, do''kon darajasida)'),
    ('cash_shifts.read', 'Kassa smenalari to''liq tarixi'),
    ('cash_shifts.current.read', 'Joriy ochiq kassa smenasi (X-hisobot)'),
    ('cash_shifts.open', 'Kassa smenasini ochish'),
    ('cash_shifts.close', 'Kassa smenasini yopish (Z-hisobot)'),
    ('cash_shifts.force_close', 'Ochiq qolgan kassa smenasini majburan yopish'),
    ('fiscal.offline_warnings.read', 'Muddati o''tgan fiskallanmagan sotuvlar ro''yxati'),
    ('fiscal.status.read', 'Sotuvning fiskal holati va urinishlar tarixi'),
    ('fiscal.retry', 'Fiskal operatorga qayta urinish'),
    ('shop_config.read', 'Chek rekvizitlari (do''kon STIR/INN, manzil, telefon)'),
    ('users.manage', 'Foydalanuvchilarni boshqarish (do''kon darajasida)'),
    ('platform.stores.manage', 'Do''konlarni platforma darajasida boshqarish (SUPERADMIN, SA bosqichi — hali yozilmagan)'),
    ('platform.users.manage', 'Platformadagi barcha foydalanuvchilarni ko''rish/boshqarish (SUPERADMIN, SA bosqichi — hali yozilmagan)'),
    ('platform.permissions.manage', 'Foydalanuvchi darajasidagi granular ruxsatlarni boshqarish (PRM-02/06)'),
    ('platform.audit.read', 'To''liq platformalararo audit jurnali (SUPERADMIN, AUD bosqichi — hali yozilmagan)')
ON CONFLICT (code) DO NOTHING;

-- -----------------------------------------------------------------------------
-- 5) Seed — role_permissions (46 mavjud kod uchun `@Roles()` matritsasidan
--    AYNAN ko'chirilgan nisbat + 4 yangi kod SUPERADMINga).
--    `role-permissions-consistency.spec.ts` bu nisbatni kod bilan avtomatik
--    solishtiradi — shu yerda xato bo'lsa, shu test QIZARADI.
-- -----------------------------------------------------------------------------
INSERT INTO role_permissions (role, permission_code)
SELECT role::users_role_enum, code FROM (VALUES
    -- categories
    ('ADMIN','categories.read'),('MENEJER','categories.read'),('OMBORCHI','categories.read'),('SOTUVCHI','categories.read'),
    ('ADMIN','categories.manage'),('MENEJER','categories.manage'),
    -- units
    ('ADMIN','units.read'),('MENEJER','units.read'),('OMBORCHI','units.read'),('SOTUVCHI','units.read'),
    -- warehouses
    ('ADMIN','warehouses.read'),('MENEJER','warehouses.read'),('OMBORCHI','warehouses.read'),('SOTUVCHI','warehouses.read'),
    ('ADMIN','warehouses.manage'),
    -- suppliers
    ('ADMIN','suppliers.read'),('MENEJER','suppliers.read'),
    ('ADMIN','suppliers.manage'),('MENEJER','suppliers.manage'),
    ('ADMIN','suppliers.payments.create'),('MENEJER','suppliers.payments.create'),
    ('ADMIN','suppliers.statement.read'),('MENEJER','suppliers.statement.read'),
    -- supplies
    ('ADMIN','supplies.manage'),('MENEJER','supplies.manage'),
    -- products
    ('ADMIN','products.read'),('MENEJER','products.read'),('OMBORCHI','products.read'),('SOTUVCHI','products.read'),
    ('ADMIN','products.create'),('MENEJER','products.create'),
    ('ADMIN','products.update'),('MENEJER','products.update'),
    ('ADMIN','products.delete'),('MENEJER','products.delete'),
    -- stock
    ('ADMIN','stock.read'),('MENEJER','stock.read'),('OMBORCHI','stock.read'),('SOTUVCHI','stock.read'),
    ('ADMIN','stock_movements.read'),('MENEJER','stock_movements.read'),('OMBORCHI','stock_movements.read'),('SOTUVCHI','stock_movements.read'),
    ('ADMIN','stock_movements.create'),('MENEJER','stock_movements.create'),('OMBORCHI','stock_movements.create'),
    -- warehouse_transfers
    ('ADMIN','warehouse_transfers.manage'),('MENEJER','warehouse_transfers.manage'),('OMBORCHI','warehouse_transfers.manage'),
    -- customers
    ('ADMIN','customers.read'),('MENEJER','customers.read'),('OMBORCHI','customers.read'),('SOTUVCHI','customers.read'),
    ('ADMIN','customers.create'),('MENEJER','customers.create'),('SOTUVCHI','customers.create'),
    ('ADMIN','customers.update'),('MENEJER','customers.update'),('SOTUVCHI','customers.update'),
    ('ADMIN','customers.delete'),('MENEJER','customers.delete'),
    ('ADMIN','customers.anonymize'),('MENEJER','customers.anonymize'),
    ('ADMIN','customers.payments.create'),('MENEJER','customers.payments.create'),('SOTUVCHI','customers.payments.create'),
    -- orders
    ('ADMIN','orders.delivery_candidates.read'),('MENEJER','orders.delivery_candidates.read'),
    ('ADMIN','orders.read'),('MENEJER','orders.read'),('OMBORCHI','orders.read'),('SOTUVCHI','orders.read'),
    ('ADMIN','orders.create'),('MENEJER','orders.create'),('SOTUVCHI','orders.create'),
    ('ADMIN','orders.update_status'),('MENEJER','orders.update_status'),
    ('ADMIN','orders.payments.create'),('MENEJER','orders.payments.create'),('SOTUVCHI','orders.payments.create'),
    ('ADMIN','orders.delivery.assign'),('MENEJER','orders.delivery.assign'),
    ('ADMIN','orders.delivery.complete'),('MENEJER','orders.delivery.complete'),('OMBORCHI','orders.delivery.complete'),
    -- reports
    ('ADMIN','reports.dashboard'),('MENEJER','reports.dashboard'),('OMBORCHI','reports.dashboard'),('SOTUVCHI','reports.dashboard'),
    ('ADMIN','reports.sales'),('MENEJER','reports.sales'),
    ('ADMIN','reports.stock'),('MENEJER','reports.stock'),
    ('ADMIN','reports.top_products'),('MENEJER','reports.top_products'),
    -- audit_logs
    ('ADMIN','audit_logs.read'),
    -- cash_shifts
    ('ADMIN','cash_shifts.read'),('MENEJER','cash_shifts.read'),
    ('ADMIN','cash_shifts.current.read'),('MENEJER','cash_shifts.current.read'),('SOTUVCHI','cash_shifts.current.read'),
    ('ADMIN','cash_shifts.open'),('MENEJER','cash_shifts.open'),('SOTUVCHI','cash_shifts.open'),
    ('ADMIN','cash_shifts.close'),('MENEJER','cash_shifts.close'),('SOTUVCHI','cash_shifts.close'),
    ('ADMIN','cash_shifts.force_close'),
    -- fiscal
    ('ADMIN','fiscal.offline_warnings.read'),('MENEJER','fiscal.offline_warnings.read'),
    ('ADMIN','fiscal.status.read'),('MENEJER','fiscal.status.read'),('SOTUVCHI','fiscal.status.read'),
    ('ADMIN','fiscal.retry'),('MENEJER','fiscal.retry'),('SOTUVCHI','fiscal.retry'),
    -- shop_config
    ('ADMIN','shop_config.read'),('MENEJER','shop_config.read'),('OMBORCHI','shop_config.read'),('SOTUVCHI','shop_config.read'),
    -- users
    ('ADMIN','users.manage'),
    -- SUPERADMIN-only platforma kodlari (B.1 — hali SA/AUD kod yo'q, lekin
    -- kod maydoni band qilinadi; `platform.permissions.manage` ESA
    -- amalda ishlatiladi, PRM-02/06).
    ('SUPERADMIN','platform.stores.manage'),
    ('SUPERADMIN','platform.users.manage'),
    ('SUPERADMIN','platform.permissions.manage'),
    ('SUPERADMIN','platform.audit.read')
) AS seed(role, code)
ON CONFLICT (role, permission_code) DO NOTHING;

-- -----------------------------------------------------------------------------
-- 6) RLS — `user_permissions`ni 14-jadvalli ro'yxatga QO'SHISH (KRITIK
--    texnik shart, vazifa topshirig'i #1): `store_id` ustuni bor, demak
--    `rls-policy.e2e-spec.ts` MT-09 testi ENABLE+FORCE+policy talab qiladi.
--    `permissions`/`role_permissions` — GLOBAL (store_id yo'q), RLS KERAK
--    EMAS.
-- -----------------------------------------------------------------------------
ALTER TABLE user_permissions ENABLE ROW LEVEL SECURITY;
ALTER TABLE user_permissions FORCE ROW LEVEL SECURITY;
DO $$ BEGIN
    IF NOT EXISTS (
        SELECT 1 FROM pg_policies WHERE schemaname = 'public' AND tablename = 'user_permissions'
          AND policyname = 'store_isolation'
    ) THEN
        CREATE POLICY store_isolation ON user_permissions USING (
            current_setting('app.bypass_rls', true) = 'on' OR
            store_id = NULLIF(current_setting('app.current_store_id', true), '')::int
        );
    END IF;
END $$;

-- -----------------------------------------------------------------------------
-- 7) binokor_app huquqlari — `27-rls-enforcement-role.sql`dagi
--    `ALTER DEFAULT PRIVILEGES` (shu rol — `postgres` — tomonidan
--    o'rnatilgan) yangi jadvallarga AVTOMATIK qo'llanishi kutiladi,
--    lekin "amalda tekshir" talabiga ko'ra ANIQ, ko'rinadigan GRANT ham
--    qo'yiladi (ikkinchi, zaxira himoya qatlami — ALTER DEFAULT
--    PRIVILEGES semantikasi "shu rol tomonidan KEYIN yaratilgan" obyektga
--    tegishli bo'lgani uchun, agar migratsiya boshqa rol ostida
--    yurgizilsa ham bu GRANT baribir ishlaydi).
-- -----------------------------------------------------------------------------
DO $$ BEGIN
    IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'binokor_app') THEN
        GRANT SELECT, INSERT, UPDATE, DELETE, TRUNCATE ON permissions, role_permissions, user_permissions TO binokor_app;
        GRANT USAGE, SELECT ON user_permissions_id_seq TO binokor_app;
    END IF;
END $$;

COMMIT;

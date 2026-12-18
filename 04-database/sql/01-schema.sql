-- =============================================================================
-- BINOKOR — ma'lumotlar bazasi sxemasi
-- =============================================================================
--
-- Qurilish materiallarini sotish va ombor hisobini yuritish tizimi.
-- PostgreSQL 18.
--
-- Bu fayl TypeORM entity'laridan hosil qilingan haqiqiy sxemaning to'liq
-- nusxasi (`pg_dump --schema-only`). Entity'lar — manba, bu fayl esa
-- hujjat va boshqa muhitda bazani noldan tiklash uchun.
--
-- Noldan yaratish:
--   createdb -h 127.0.0.1 -U postgres binokor_db
--   psql -h 127.0.0.1 -U postgres -d binokor_db -f 01-schema.sql
--   psql -h 127.0.0.1 -U postgres -d binokor_db -f 02-indexes.sql
--   psql -h 127.0.0.1 -U postgres -d binokor_db -f 03-views.sql
--   cd ../../03-backend && npm run seed -- --force
--
-- Jadvallar (23 ta, 2026-11-15 holatiga — SEC/DAT/RET/POS/SYS 25 vazifa
-- bajarilgandan keyin; dastlabki 12 tadan 11 tasi qo'shildi):
--   users · categories · units · suppliers · warehouses · products
--   stock · stock_movements · customers · orders · order_items · payments
--   audit_logs · order_number_counters · unit_conversions · product_prices ·
--   supplies · supply_items · supplier_payments · warehouse_transfers ·
--   warehouse_transfer_items · cash_shifts · fiscal_receipts
-- To'liq ro'yxat va ketma-ketlik: 04-25 raqamli migratsiya fayllari
-- (04-audit-log.sql ... 25-missing-fk-indexes.sql — oxirgisi yangi jadval
-- qo'shmaydi, faqat 7 ta tashqi kalit ustunidagi yo'qolgan indekslarni to'ldiradi).
-- =============================================================================

SET statement_timeout = 0;
SET lock_timeout = 0;
SET idle_in_transaction_session_timeout = 0;
SET transaction_timeout = 0;
SET client_encoding = 'UTF8';
SET standard_conforming_strings = on;
-- MUHIM TUZATISH (2026-11-14, SXEMA agenti): asl `pg_dump` chiqishi
-- `SELECT pg_catalog.set_config('search_path', '', false);` edi — bu FAQAT
-- barcha obyektlar `public.jadval` kabi sxema bilan TO'LIQ YOZILGANDA
-- xavfsiz. Bu faylda (qo'lda qo'shilgan bo'limlarda ham) jadval nomlari
-- SXEMASIZ (`CREATE TABLE categories`, `ALTER TABLE orders ...`) yozilgan,
-- shuning uchun bo'sh `search_path` bilan `psql -f` TO'G'RIDAN-TO'G'RI
-- ishlatilganda "no schema has been selected to create in" xatosi bilan
-- BUTUNLAY ishlamay qoladi (BASELINE.md da qayd etilgan muammo). Shuning
-- uchun `search_path` `public`ga o'rnatiladi — natija bir xil (bazada
-- faqat `public` sxema bor), lekin fayl endi hujjatlashtirilgan retsept
-- (`psql -f 01-schema.sql`) bilan hech qanday qo'shimcha sozlashsiz ishlaydi.
SET search_path = public;
SET check_function_bodies = false;
SET xmloption = content;
SET client_min_messages = warning;
SET row_security = off;
CREATE EXTENSION IF NOT EXISTS pg_trgm WITH SCHEMA public;
COMMENT ON EXTENSION pg_trgm IS 'text similarity measurement and index searching based on trigrams';
CREATE TYPE customers_type_enum AS ENUM (
    'JISMONIY',
    'YURIDIK'
);
CREATE TYPE orders_payment_status_enum AS ENUM (
    'TOLANMAGAN',
    'QISMAN',
    'TOLANGAN'
);
CREATE TYPE orders_status_enum AS ENUM (
    'YANGI',
    'TASDIQLANGAN',
    'YETKAZILGAN',
    'BEKOR_QILINGAN'
);
CREATE TYPE payments_method_enum AS ENUM (
    'NAQD',
    'PLASTIK',
    'OTKAZMA'
);
CREATE TYPE stock_movements_reference_type_enum AS ENUM (
    'ORDER',
    'SUPPLY',
    'MANUAL',
    'TRANSFER'
);
CREATE TYPE stock_movements_type_enum AS ENUM (
    'KIRIM',
    'CHIQIM',
    'KORREKSIYA'
);
-- PRM/A.4 (ACCEPTANCE-2.md) — `SUPERADMIN` 5-qiymat sifatida TO'G'RIDAN-TO'G'RI
-- shu ro'yxatga kiritilgan (production bazada bu qiymat `28-permissions-
-- model.sql`dagi `ALTER TYPE ... ADD VALUE` bilan QO'SHILGAN — u yerda bu
-- USUL SHART, chunki enum ALLAQACHON mavjud va yangi qiymat BIR XIL
-- tranzaksiyada ishlatilmasligi kerak (PostgreSQL cheklovi). Bu faylda enum
-- ENDIGINA yaratilyapti — ikkinchi, murakkabroq usulni takrorlashga HOJAT
-- yo'q, natija AYNAN BIR XIL enum qiymatlar to'plami).
CREATE TYPE users_role_enum AS ENUM (
    'ADMIN',
    'MENEJER',
    'OMBORCHI',
    'SOTUVCHI',
    'SUPERADMIN'
);
SET default_tablespace = '';
SET default_table_access_method = heap;
CREATE TABLE categories (
    id integer NOT NULL,
    name character varying(100) NOT NULL,
    slug character varying(120) NOT NULL,
    parent_id integer,
    description text,
    created_at timestamp with time zone DEFAULT now() NOT NULL
);
CREATE SEQUENCE categories_id_seq
    AS integer
    START WITH 1
    INCREMENT BY 1
    NO MINVALUE
    NO MAXVALUE
    CACHE 1;
ALTER SEQUENCE categories_id_seq OWNED BY categories.id;
CREATE TABLE customers (
    id integer NOT NULL,
    full_name character varying(150) NOT NULL,
    type customers_type_enum DEFAULT 'JISMONIY'::customers_type_enum NOT NULL,
    phone character varying(20),
    email character varying(160),
    address text,
    inn character varying(20),
    debt numeric(14,2) DEFAULT '0'::numeric NOT NULL,
    created_at timestamp with time zone DEFAULT now() NOT NULL,
    updated_at timestamp with time zone DEFAULT now() NOT NULL,
    is_anonymized boolean DEFAULT false NOT NULL
);
CREATE SEQUENCE customers_id_seq
    AS integer
    START WITH 1
    INCREMENT BY 1
    NO MINVALUE
    NO MAXVALUE
    CACHE 1;
ALTER SEQUENCE customers_id_seq OWNED BY customers.id;
CREATE TABLE order_items (
    id integer NOT NULL,
    order_id integer NOT NULL,
    product_id integer NOT NULL,
    quantity numeric(14,3) NOT NULL,
    unit_price numeric(14,2) NOT NULL,
    total_price numeric(14,2) NOT NULL,
    -- DAT-02 (2026-11-11, 08-cogs.sql bilan bir xil) — sotuv paytidagi
    -- tannarx snapshoti. Eski yozuvlarda 0 (tarix tiklanmaydi).
    purchase_price numeric(14,2) DEFAULT '0'::numeric NOT NULL,
    CONSTRAINT "CHK_b3b6503b13c66d4e90598ad46d" CHECK ((quantity > (0)::numeric))
);
CREATE SEQUENCE order_items_id_seq
    AS integer
    START WITH 1
    INCREMENT BY 1
    NO MINVALUE
    NO MAXVALUE
    CACHE 1;
ALTER SEQUENCE order_items_id_seq OWNED BY order_items.id;
CREATE TABLE orders (
    id integer NOT NULL,
    order_number character varying(24) NOT NULL,
    customer_id integer NOT NULL,
    warehouse_id integer NOT NULL,
    user_id integer NOT NULL,
    status orders_status_enum DEFAULT 'YANGI'::orders_status_enum NOT NULL,
    payment_status orders_payment_status_enum DEFAULT 'TOLANMAGAN'::orders_payment_status_enum NOT NULL,
    subtotal numeric(14,2) DEFAULT '0'::numeric NOT NULL,
    discount numeric(14,2) DEFAULT '0'::numeric NOT NULL,
    total_amount numeric(14,2) DEFAULT '0'::numeric NOT NULL,
    paid_amount numeric(14,2) DEFAULT '0'::numeric NOT NULL,
    note text,
    created_at timestamp with time zone DEFAULT now() NOT NULL,
    updated_at timestamp with time zone DEFAULT now() NOT NULL
);
CREATE SEQUENCE orders_id_seq
    AS integer
    START WITH 1
    INCREMENT BY 1
    NO MINVALUE
    NO MAXVALUE
    CACHE 1;
ALTER SEQUENCE orders_id_seq OWNED BY orders.id;
CREATE TABLE payments (
    id integer NOT NULL,
    order_id integer NOT NULL,
    amount numeric(14,2) NOT NULL,
    method payments_method_enum NOT NULL,
    user_id integer NOT NULL,
    paid_at timestamp with time zone DEFAULT now() NOT NULL,
    note text,
    CONSTRAINT "CHK_3ced2a23005e13d7a988b92a17" CHECK ((amount > (0)::numeric))
);
CREATE SEQUENCE payments_id_seq
    AS integer
    START WITH 1
    INCREMENT BY 1
    NO MINVALUE
    NO MAXVALUE
    CACHE 1;
ALTER SEQUENCE payments_id_seq OWNED BY payments.id;
CREATE TABLE products (
    id integer NOT NULL,
    sku character varying(40) NOT NULL,
    name character varying(180) NOT NULL,
    category_id integer NOT NULL,
    unit_id integer NOT NULL,
    supplier_id integer,
    purchase_price numeric(14,2) DEFAULT '0'::numeric NOT NULL,
    sale_price numeric(14,2) DEFAULT '0'::numeric NOT NULL,
    min_stock numeric(14,3) DEFAULT '0'::numeric NOT NULL,
    description text,
    image_url character varying(500),
    is_active boolean DEFAULT true NOT NULL,
    created_at timestamp with time zone DEFAULT now() NOT NULL,
    updated_at timestamp with time zone DEFAULT now() NOT NULL,
    CONSTRAINT "CHK_2b2bbe4c7b84308919435bdfdd" CHECK (((sale_price >= (0)::numeric) AND (purchase_price >= (0)::numeric)))
);
CREATE SEQUENCE products_id_seq
    AS integer
    START WITH 1
    INCREMENT BY 1
    NO MINVALUE
    NO MAXVALUE
    CACHE 1;
ALTER SEQUENCE products_id_seq OWNED BY products.id;
CREATE TABLE stock (
    id integer NOT NULL,
    product_id integer NOT NULL,
    warehouse_id integer NOT NULL,
    quantity numeric(14,3) DEFAULT '0'::numeric NOT NULL,
    updated_at timestamp with time zone DEFAULT now() NOT NULL,
    CONSTRAINT "CHK_335e6ff33e08b25e3fbcdf20d0" CHECK ((quantity >= (0)::numeric))
);
CREATE SEQUENCE stock_id_seq
    AS integer
    START WITH 1
    INCREMENT BY 1
    NO MINVALUE
    NO MAXVALUE
    CACHE 1;
ALTER SEQUENCE stock_id_seq OWNED BY stock.id;
CREATE TABLE stock_movements (
    id integer NOT NULL,
    product_id integer NOT NULL,
    warehouse_id integer NOT NULL,
    type stock_movements_type_enum NOT NULL,
    quantity numeric(14,3) NOT NULL,
    unit_price numeric(14,2) DEFAULT '0'::numeric NOT NULL,
    reference_type stock_movements_reference_type_enum,
    reference_id integer,
    note text,
    user_id integer NOT NULL,
    created_at timestamp with time zone DEFAULT now() NOT NULL,
    -- RET-07 (2026-11-13, 17-stock-movements-increase.sql bilan bir xil) —
    -- faqat KORREKSIYA uchun: true=qoldiq oshadi, false/NULL=kamayadi.
    is_increase boolean,
    CONSTRAINT "CHK_e48ff52e432dac6430ad1dfed7" CHECK ((quantity > (0)::numeric))
);
CREATE SEQUENCE stock_movements_id_seq
    AS integer
    START WITH 1
    INCREMENT BY 1
    NO MINVALUE
    NO MAXVALUE
    CACHE 1;
ALTER SEQUENCE stock_movements_id_seq OWNED BY stock_movements.id;
CREATE TABLE suppliers (
    id integer NOT NULL,
    name character varying(150) NOT NULL,
    contact_person character varying(120),
    phone character varying(20),
    email character varying(160),
    address text,
    inn character varying(20),
    is_active boolean DEFAULT true NOT NULL,
    created_at timestamp with time zone DEFAULT now() NOT NULL
);
CREATE SEQUENCE suppliers_id_seq
    AS integer
    START WITH 1
    INCREMENT BY 1
    NO MINVALUE
    NO MAXVALUE
    CACHE 1;
ALTER SEQUENCE suppliers_id_seq OWNED BY suppliers.id;
CREATE TABLE units (
    id integer NOT NULL,
    name character varying(50) NOT NULL,
    short_name character varying(12) NOT NULL
);
CREATE SEQUENCE units_id_seq
    AS integer
    START WITH 1
    INCREMENT BY 1
    NO MINVALUE
    NO MAXVALUE
    CACHE 1;
ALTER SEQUENCE units_id_seq OWNED BY units.id;
CREATE TABLE users (
    id integer NOT NULL,
    full_name character varying(120) NOT NULL,
    email character varying(160) NOT NULL,
    password_hash character varying(255) NOT NULL,
    role users_role_enum DEFAULT 'SOTUVCHI'::users_role_enum NOT NULL,
    phone character varying(20),
    is_active boolean DEFAULT true NOT NULL,
    created_at timestamp with time zone DEFAULT now() NOT NULL,
    updated_at timestamp with time zone DEFAULT now() NOT NULL
);
CREATE SEQUENCE users_id_seq
    AS integer
    START WITH 1
    INCREMENT BY 1
    NO MINVALUE
    NO MAXVALUE
    CACHE 1;
ALTER SEQUENCE users_id_seq OWNED BY users.id;
CREATE TABLE warehouses (
    id integer NOT NULL,
    name character varying(120) NOT NULL,
    address text,
    manager_id integer,
    is_active boolean DEFAULT true NOT NULL,
    created_at timestamp with time zone DEFAULT now() NOT NULL
);
CREATE SEQUENCE warehouses_id_seq
    AS integer
    START WITH 1
    INCREMENT BY 1
    NO MINVALUE
    NO MAXVALUE
    CACHE 1;
ALTER SEQUENCE warehouses_id_seq OWNED BY warehouses.id;
ALTER TABLE ONLY categories ALTER COLUMN id SET DEFAULT nextval('categories_id_seq'::regclass);
ALTER TABLE ONLY customers ALTER COLUMN id SET DEFAULT nextval('customers_id_seq'::regclass);
ALTER TABLE ONLY order_items ALTER COLUMN id SET DEFAULT nextval('order_items_id_seq'::regclass);
ALTER TABLE ONLY orders ALTER COLUMN id SET DEFAULT nextval('orders_id_seq'::regclass);
ALTER TABLE ONLY payments ALTER COLUMN id SET DEFAULT nextval('payments_id_seq'::regclass);
ALTER TABLE ONLY products ALTER COLUMN id SET DEFAULT nextval('products_id_seq'::regclass);
ALTER TABLE ONLY stock ALTER COLUMN id SET DEFAULT nextval('stock_id_seq'::regclass);
ALTER TABLE ONLY stock_movements ALTER COLUMN id SET DEFAULT nextval('stock_movements_id_seq'::regclass);
ALTER TABLE ONLY suppliers ALTER COLUMN id SET DEFAULT nextval('suppliers_id_seq'::regclass);
ALTER TABLE ONLY units ALTER COLUMN id SET DEFAULT nextval('units_id_seq'::regclass);
ALTER TABLE ONLY users ALTER COLUMN id SET DEFAULT nextval('users_id_seq'::regclass);
ALTER TABLE ONLY warehouses ALTER COLUMN id SET DEFAULT nextval('warehouses_id_seq'::regclass);
ALTER TABLE ONLY order_items
    ADD CONSTRAINT "PK_005269d8574e6fac0493715c308" PRIMARY KEY (id);
ALTER TABLE ONLY products
    ADD CONSTRAINT "PK_0806c755e0aca124e67c0cf6d7d" PRIMARY KEY (id);
ALTER TABLE ONLY stock
    ADD CONSTRAINT "PK_092bc1fc7d860426a1dec5aa8e9" PRIMARY KEY (id);
ALTER TABLE ONLY customers
    ADD CONSTRAINT "PK_133ec679a801fab5e070f73d3ea" PRIMARY KEY (id);
ALTER TABLE ONLY payments
    ADD CONSTRAINT "PK_197ab7af18c93fbb0c9b28b4a59" PRIMARY KEY (id);
ALTER TABLE ONLY categories
    ADD CONSTRAINT "PK_24dbc6126a28ff948da33e97d3b" PRIMARY KEY (id);
ALTER TABLE ONLY warehouses
    ADD CONSTRAINT "PK_56ae21ee2432b2270b48867e4be" PRIMARY KEY (id);
ALTER TABLE ONLY stock_movements
    ADD CONSTRAINT "PK_57a26b190618550d8e65fb860e7" PRIMARY KEY (id);
ALTER TABLE ONLY units
    ADD CONSTRAINT "PK_5a8f2f064919b587d93936cb223" PRIMARY KEY (id);
ALTER TABLE ONLY orders
    ADD CONSTRAINT "PK_710e2d4957aa5878dfe94e4ac2f" PRIMARY KEY (id);
ALTER TABLE ONLY users
    ADD CONSTRAINT "PK_a3ffb1c0c8416b9fc6f907b7433" PRIMARY KEY (id);
ALTER TABLE ONLY suppliers
    ADD CONSTRAINT "PK_b70ac51766a9e3144f778cfe81e" PRIMARY KEY (id);
ALTER TABLE ONLY categories
    ADD CONSTRAINT "UQ_420d9f679d41281f282f5bc7d09" UNIQUE (slug);
ALTER TABLE ONLY orders
    ADD CONSTRAINT "UQ_75eba1c6b1a66b09f2a97e6927b" UNIQUE (order_number);
ALTER TABLE ONLY users
    ADD CONSTRAINT "UQ_97672ac88f789774dd47f7c8be3" UNIQUE (email);
ALTER TABLE ONLY products
    ADD CONSTRAINT "UQ_c44ac33a05b144dd0d9ddcf9327" UNIQUE (sku);
ALTER TABLE ONLY stock
    ADD CONSTRAINT uq_stock_product_warehouse UNIQUE (product_id, warehouse_id);
CREATE UNIQUE INDEX "IDX_420d9f679d41281f282f5bc7d0" ON categories USING btree (slug);
CREATE INDEX "IDX_4c9fb58de893725258746385e1" ON products USING btree (name);
CREATE UNIQUE INDEX "IDX_75eba1c6b1a66b09f2a97e6927" ON orders USING btree (order_number);
CREATE INDEX "IDX_775c9f06fc27ae3ff8fb26f2c4" ON orders USING btree (status);
CREATE INDEX "IDX_892cef7cd3962597f0a1c00679" ON orders USING btree (payment_status);
CREATE UNIQUE INDEX "IDX_97672ac88f789774dd47f7c8be" ON users USING btree (email);
CREATE INDEX "IDX_b2da8647ef82e50376cfc1ae7f" ON stock_movements USING btree (created_at);
CREATE INDEX "IDX_bf14b22e55d577d5834fcf886b" ON customers USING btree (full_name);
CREATE UNIQUE INDEX "IDX_c44ac33a05b144dd0d9ddcf932" ON products USING btree (sku);
CREATE INDEX "IDX_c884e321f927d5b86aac7c8f9e" ON orders USING btree (created_at);
CREATE INDEX "IDX_cca7634960c09010c40b6490a1" ON stock_movements USING btree (type);
CREATE INDEX idx_categories_parent ON categories USING btree (parent_id);
CREATE INDEX idx_customers_name_trgm ON customers USING gin (full_name gin_trgm_ops);
CREATE INDEX idx_movements_product ON stock_movements USING btree (product_id);
CREATE INDEX idx_movements_product_date ON stock_movements USING btree (product_id, created_at DESC);
CREATE INDEX idx_movements_user ON stock_movements USING btree (user_id);
CREATE INDEX idx_movements_warehouse ON stock_movements USING btree (warehouse_id);
CREATE INDEX idx_movements_warehouse_date ON stock_movements USING btree (warehouse_id, created_at DESC);
CREATE INDEX idx_order_items_order ON order_items USING btree (order_id);
CREATE INDEX idx_order_items_product ON order_items USING btree (product_id);
CREATE INDEX idx_orders_customer ON orders USING btree (customer_id);
CREATE INDEX idx_orders_date_status ON orders USING btree (created_at DESC, status);
CREATE INDEX idx_orders_status_date ON orders USING btree (status, created_at DESC);
CREATE INDEX idx_orders_user ON orders USING btree (user_id);
CREATE INDEX idx_orders_warehouse ON orders USING btree (warehouse_id);
CREATE INDEX idx_payments_order ON payments USING btree (order_id);
CREATE INDEX idx_payments_user ON payments USING btree (user_id);
CREATE INDEX idx_products_category ON products USING btree (category_id);
CREATE INDEX idx_products_name_trgm ON products USING gin (name gin_trgm_ops);
CREATE INDEX idx_products_sku_trgm ON products USING gin (sku gin_trgm_ops);
CREATE INDEX idx_products_supplier ON products USING btree (supplier_id);
CREATE INDEX idx_products_unit ON products USING btree (unit_id);
CREATE INDEX idx_stock_low_quantity ON stock USING btree (product_id, warehouse_id) WHERE (quantity < (1000)::numeric);
CREATE INDEX idx_stock_warehouse ON stock USING btree (warehouse_id);
CREATE INDEX idx_suppliers_name_trgm ON suppliers USING gin (name gin_trgm_ops);
CREATE INDEX idx_warehouses_manager ON warehouses USING btree (manager_id);
ALTER TABLE ONLY products
    ADD CONSTRAINT "FK_0b97249dd9e17bbc604a5ba3d07" FOREIGN KEY (unit_id) REFERENCES units(id) ON DELETE RESTRICT;
ALTER TABLE ONLY products
    ADD CONSTRAINT "FK_0ec433c1e1d444962d592d86c86" FOREIGN KEY (supplier_id) REFERENCES suppliers(id) ON DELETE SET NULL;
ALTER TABLE ONLY order_items
    ADD CONSTRAINT "FK_145532db85752b29c57d2b7b1f1" FOREIGN KEY (order_id) REFERENCES orders(id) ON DELETE CASCADE;
ALTER TABLE ONLY stock_movements
    ADD CONSTRAINT "FK_2c1bb05b80ddcc562cd28d826c6" FOREIGN KEY (product_id) REFERENCES products(id) ON DELETE RESTRICT;
ALTER TABLE ONLY stock
    ADD CONSTRAINT "FK_375ba760c8cff338fc8c94b416c" FOREIGN KEY (product_id) REFERENCES products(id) ON DELETE CASCADE;
ALTER TABLE ONLY payments
    ADD CONSTRAINT "FK_427785468fb7d2733f59e7d7d39" FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE RESTRICT;
ALTER TABLE ONLY warehouses
    ADD CONSTRAINT "FK_6c0a3017732f03feb52e47fad96" FOREIGN KEY (manager_id) REFERENCES users(id) ON DELETE SET NULL;
ALTER TABLE ONLY orders
    ADD CONSTRAINT "FK_772d0ce0473ac2ccfa26060dbe9" FOREIGN KEY (customer_id) REFERENCES customers(id) ON DELETE RESTRICT;
ALTER TABLE ONLY categories
    ADD CONSTRAINT "FK_88cea2dc9c31951d06437879b40" FOREIGN KEY (parent_id) REFERENCES categories(id) ON DELETE SET NULL;
ALTER TABLE ONLY order_items
    ADD CONSTRAINT "FK_9263386c35b6b242540f9493b00" FOREIGN KEY (product_id) REFERENCES products(id) ON DELETE RESTRICT;
ALTER TABLE ONLY products
    ADD CONSTRAINT "FK_9a5f6868c96e0069e699f33e124" FOREIGN KEY (category_id) REFERENCES categories(id) ON DELETE RESTRICT;
ALTER TABLE ONLY orders
    ADD CONSTRAINT "FK_a1fd4de5944756bdb80799b00bc" FOREIGN KEY (warehouse_id) REFERENCES warehouses(id) ON DELETE RESTRICT;
ALTER TABLE ONLY orders
    ADD CONSTRAINT "FK_a922b820eeef29ac1c6800e826a" FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE RESTRICT;
ALTER TABLE ONLY stock
    ADD CONSTRAINT "FK_b2be25bd3e78455fe801c45e892" FOREIGN KEY (warehouse_id) REFERENCES warehouses(id) ON DELETE CASCADE;
ALTER TABLE ONLY payments
    ADD CONSTRAINT "FK_b2f7b823a21562eeca20e72b006" FOREIGN KEY (order_id) REFERENCES orders(id) ON DELETE CASCADE;
ALTER TABLE ONLY stock_movements
    ADD CONSTRAINT "FK_d7fedfd6ee0f4a06648c48631c6" FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE RESTRICT;
ALTER TABLE ONLY stock_movements
    ADD CONSTRAINT "FK_e7831147f5a8ee3c42e6eaeee2e" FOREIGN KEY (warehouse_id) REFERENCES warehouses(id) ON DELETE RESTRICT;

-- =============================================================================
-- audit_logs — SYS-02 audit jurnali (PROBLEM_FIX_27_10_2026.md, BOSQICH 4)
--
-- 2026-11-11 qo'shildi. Yuqoridagi 12 jadvaldan farqli o'laroq bu bo'lim
-- pg_dump chiqarmagan, qo'lda yozilgan — lekin `04-audit-log.sql`
-- migratsiyasi bilan AYNAN bir xil va idempotent (`IF NOT EXISTS`), shuning
-- uchun bu faylni noldan boshlab ishga tushirishda ham, mavjud bazaga
-- qo'llashda ham xavfsiz.
-- =============================================================================
CREATE TABLE IF NOT EXISTS audit_logs (
    id integer GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    user_id integer,
    user_role character varying(20),
    action character varying(30) NOT NULL,
    entity character varying(50) NOT NULL,
    entity_id character varying(50),
    method character varying(10) NOT NULL,
    path character varying(255) NOT NULL,
    status_code integer NOT NULL,
    ip_address character varying(64),
    user_agent character varying(500),
    summary text,
    created_at timestamp with time zone DEFAULT now() NOT NULL,
    CONSTRAINT "FK_audit_logs_user_id" FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE SET NULL
);
CREATE INDEX IF NOT EXISTS idx_audit_logs_user_id ON audit_logs USING btree (user_id);
CREATE INDEX IF NOT EXISTS idx_audit_logs_created_at ON audit_logs USING btree (created_at DESC);
-- 2026-11-11 — SYS-02 soha mutaxassisi auditi (A++ 1-band, 07-audit-index.sql
-- bilan bir xil): "shu mahsulot tarixi sana bo'yicha" so'rovi uchun
-- birlashtirilgan indeks. Eski 2-ustunli idx_audit_logs_entity (entity,
-- entity_id) shu indeksning prefiksi bilan qoplangani uchun YARATILMAYDI.
CREATE INDEX IF NOT EXISTS idx_audit_logs_entity_created ON audit_logs USING btree (entity, entity_id, created_at DESC);

-- 2026-11-11 — SYS-02: eski/yangi qiymat (06-audit-old-new.sql bilan bir xil, idempotent).
ALTER TABLE audit_logs
    ADD COLUMN IF NOT EXISTS old_value jsonb,
    ADD COLUMN IF NOT EXISTS new_value jsonb;

-- =============================================================================
-- order_number_counters — DAT-03 yillik sotuv raqami hisoblagichi
-- (2026-11-11, 09-order-number-counters.sql bilan bir xil, idempotent).
-- =============================================================================
CREATE TABLE IF NOT EXISTS order_number_counters (
    year integer PRIMARY KEY,
    last_seq integer NOT NULL DEFAULT 0
);

-- =============================================================================
-- supplies / supply_items — RET-05 ta'minotchi fakturalari (accounts payable)
-- (2026-11-13, 14-supplies.sql bilan bir xil, idempotent).
-- =============================================================================
DO $$ BEGIN
    CREATE TYPE supplies_status_enum AS ENUM ('OCHIQ', 'YOPILGAN');
EXCEPTION
    WHEN duplicate_object THEN NULL;
END $$;

CREATE TABLE IF NOT EXISTS supplies (
    id integer GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    supplier_id integer NOT NULL REFERENCES suppliers(id) ON DELETE RESTRICT,
    warehouse_id integer NOT NULL REFERENCES warehouses(id) ON DELETE RESTRICT,
    invoice_number character varying(60) NOT NULL,
    total_amount numeric(14,2) NOT NULL DEFAULT 0 CHECK (total_amount >= 0),
    paid_amount numeric(14,2) NOT NULL DEFAULT 0 CHECK (paid_amount >= 0),
    status supplies_status_enum NOT NULL DEFAULT 'OCHIQ',
    note text,
    created_by integer NOT NULL REFERENCES users(id) ON DELETE RESTRICT,
    created_at timestamp with time zone DEFAULT now() NOT NULL,
    CONSTRAINT uq_supplies_supplier_invoice UNIQUE (supplier_id, invoice_number)
);
CREATE INDEX IF NOT EXISTS idx_supplies_supplier ON supplies(supplier_id);
CREATE INDEX IF NOT EXISTS idx_supplies_warehouse ON supplies(warehouse_id);
CREATE INDEX IF NOT EXISTS idx_supplies_status ON supplies(status);
CREATE INDEX IF NOT EXISTS idx_supplies_created_at ON supplies(created_at DESC);

CREATE TABLE IF NOT EXISTS supply_items (
    id integer GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    supply_id integer NOT NULL REFERENCES supplies(id) ON DELETE CASCADE,
    product_id integer NOT NULL REFERENCES products(id) ON DELETE RESTRICT,
    quantity numeric(14,3) NOT NULL CHECK (quantity > 0),
    purchase_price numeric(14,2) NOT NULL CHECK (purchase_price >= 0),
    total_price numeric(14,2) NOT NULL CHECK (total_price >= 0)
);
CREATE INDEX IF NOT EXISTS idx_supply_items_supply ON supply_items(supply_id);
CREATE INDEX IF NOT EXISTS idx_supply_items_product ON supply_items(product_id);

-- =============================================================================
-- supplier_payments — RET-05 ta'minotchiga qilingan to'lovlar
-- (2026-11-13, 15-supplier-payments.sql bilan bir xil, idempotent).
-- =============================================================================
CREATE TABLE IF NOT EXISTS supplier_payments (
    id integer GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    supplier_id integer NOT NULL REFERENCES suppliers(id) ON DELETE RESTRICT,
    amount numeric(14,2) NOT NULL CHECK (amount > 0),
    user_id integer NOT NULL REFERENCES users(id) ON DELETE RESTRICT,
    paid_at timestamp with time zone DEFAULT now() NOT NULL,
    note text
);
CREATE INDEX IF NOT EXISTS idx_supplier_payments_supplier ON supplier_payments(supplier_id);
CREATE INDEX IF NOT EXISTS idx_supplier_payments_paid_at ON supplier_payments(paid_at DESC);

-- =============================================================================
-- warehouse_transfers / warehouse_transfer_items — RET-06 filiallararo
-- ko'chirish (2026-11-13, 16-warehouse-transfers.sql bilan bir xil, idempotent).
--
-- NACHALNIK KO'RIGI (2026-11-14) — `YOLDA` qiymati enumda saqlanadi, LEKIN
-- hech bir servis o'tishi uni yozmaydi: `YUBORILDI` CHIQIM bilan birga
-- darhol yoziladigani uchun allaqachon "yo'lda" holatini bildiradi
-- (tafsilot: 16-warehouse-transfers.sql).
-- =============================================================================
DO $$ BEGIN
    CREATE TYPE warehouse_transfers_status_enum AS ENUM ('YUBORILDI', 'YOLDA', 'QABUL_QILINDI', 'BEKOR_QILINGAN');
EXCEPTION
    WHEN duplicate_object THEN NULL;
END $$;

CREATE TABLE IF NOT EXISTS warehouse_transfers (
    id integer GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    from_warehouse_id integer NOT NULL REFERENCES warehouses(id) ON DELETE RESTRICT,
    to_warehouse_id integer NOT NULL REFERENCES warehouses(id) ON DELETE RESTRICT,
    status warehouse_transfers_status_enum NOT NULL DEFAULT 'YUBORILDI',
    sent_by integer NOT NULL REFERENCES users(id) ON DELETE RESTRICT,
    received_by integer REFERENCES users(id) ON DELETE RESTRICT,
    sent_at timestamp with time zone DEFAULT now() NOT NULL,
    received_at timestamp with time zone,
    note text,
    CONSTRAINT chk_transfer_different_warehouse CHECK (from_warehouse_id <> to_warehouse_id)
);
CREATE INDEX IF NOT EXISTS idx_transfers_from ON warehouse_transfers(from_warehouse_id);
CREATE INDEX IF NOT EXISTS idx_transfers_to ON warehouse_transfers(to_warehouse_id);
CREATE INDEX IF NOT EXISTS idx_transfers_status ON warehouse_transfers(status);
CREATE INDEX IF NOT EXISTS idx_transfers_sent_at ON warehouse_transfers(sent_at DESC);

CREATE TABLE IF NOT EXISTS warehouse_transfer_items (
    id integer GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    transfer_id integer NOT NULL REFERENCES warehouse_transfers(id) ON DELETE CASCADE,
    product_id integer NOT NULL REFERENCES products(id) ON DELETE RESTRICT,
    quantity numeric(14,3) NOT NULL CHECK (quantity > 0),
    received_quantity numeric(14,3) CHECK (received_quantity >= 0)
);
CREATE INDEX IF NOT EXISTS idx_transfer_items_transfer ON warehouse_transfer_items(transfer_id);
CREATE INDEX IF NOT EXISTS idx_transfer_items_product ON warehouse_transfer_items(product_id);

-- =============================================================================
-- D bo'limi — RET-01/02/03/08 (2026-11-13, 10-13-*.sql bilan bir xil, idempotent).
-- =============================================================================

-- RET-01 — ko'p o'lchov birligi (10-unit-conversions.sql).
ALTER TABLE products ADD COLUMN IF NOT EXISTS base_unit_id integer REFERENCES units(id);
UPDATE products SET base_unit_id = unit_id WHERE base_unit_id IS NULL;
ALTER TABLE products ALTER COLUMN base_unit_id SET NOT NULL;
CREATE INDEX IF NOT EXISTS idx_products_base_unit ON products (base_unit_id);

CREATE TABLE IF NOT EXISTS unit_conversions (
    id SERIAL PRIMARY KEY,
    product_id integer NOT NULL REFERENCES products(id) ON DELETE CASCADE,
    unit_id integer NOT NULL REFERENCES units(id) ON DELETE RESTRICT,
    factor_to_base numeric(14,6) NOT NULL CHECK (factor_to_base > 0),
    UNIQUE (product_id, unit_id)
);
CREATE INDEX IF NOT EXISTS idx_unit_conversions_product ON unit_conversions (product_id);

ALTER TABLE order_items ADD COLUMN IF NOT EXISTS unit_id integer REFERENCES units(id);
UPDATE order_items oi SET unit_id = p.base_unit_id
  FROM products p WHERE oi.product_id = p.id AND oi.unit_id IS NULL;
ALTER TABLE order_items ALTER COLUMN unit_id SET NOT NULL;
CREATE INDEX IF NOT EXISTS idx_order_items_unit ON order_items (unit_id);

-- RET-02 — narx darajalari (11-price-tiers.sql).
ALTER TABLE customers ADD COLUMN IF NOT EXISTS price_type varchar(20) NOT NULL DEFAULT 'CHAKANA';
DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'chk_customers_price_type') THEN
    ALTER TABLE customers
      ADD CONSTRAINT chk_customers_price_type CHECK (price_type IN ('CHAKANA', 'USTA', 'ULGURJI'));
  END IF;
END $$;

CREATE TABLE IF NOT EXISTS product_prices (
    id SERIAL PRIMARY KEY,
    product_id integer NOT NULL REFERENCES products(id) ON DELETE CASCADE,
    price_type varchar(20) NOT NULL,
    price numeric(14,2) NOT NULL CHECK (price >= 0),
    UNIQUE (product_id, price_type)
);
DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'chk_product_prices_type') THEN
    ALTER TABLE product_prices
      ADD CONSTRAINT chk_product_prices_type CHECK (price_type IN ('CHAKANA', 'USTA', 'ULGURJI'));
  END IF;
END $$;
CREATE INDEX IF NOT EXISTS idx_product_prices_product ON product_prices (product_id);

-- RET-03 — qarz limiti va to'lov muddati (12-debt-limit.sql).
ALTER TABLE customers ADD COLUMN IF NOT EXISTS debt_limit numeric(14,2) NOT NULL DEFAULT 0;
ALTER TABLE customers ADD COLUMN IF NOT EXISTS default_payment_days integer NOT NULL DEFAULT 15;
DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'chk_customers_debt_limit') THEN
    ALTER TABLE customers ADD CONSTRAINT chk_customers_debt_limit CHECK (debt_limit >= 0);
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'chk_customers_payment_days') THEN
    ALTER TABLE customers ADD CONSTRAINT chk_customers_payment_days CHECK (default_payment_days > 0);
  END IF;
END $$;
ALTER TABLE orders ADD COLUMN IF NOT EXISTS due_date timestamptz;
CREATE INDEX IF NOT EXISTS idx_orders_due_date ON orders (due_date) WHERE due_date IS NOT NULL;

-- RET-08 — sotuv bekor qilinganda pul qaytarish (13-refund-payments.sql).
ALTER TABLE payments ADD COLUMN IF NOT EXISTS type varchar(12) NOT NULL DEFAULT 'TOLOV';
DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'chk_payments_type') THEN
    ALTER TABLE payments ADD CONSTRAINT chk_payments_type CHECK (type IN ('TOLOV', 'QAYTARISH'));
  END IF;
END $$;
CREATE INDEX IF NOT EXISTS idx_payments_type ON payments (type);

-- D3 — yetkazishga tayinlash (2026-11-14, 18-delivery-assignment.sql bilan
-- bir xil, idempotent). `orders.status` bilan ARALASHTIRILMAYDI.
DO $$ BEGIN
    CREATE TYPE orders_delivery_status_enum AS ENUM ('TAYINLANMAGAN', 'TAYINLANDI', 'YETKAZILDI');
EXCEPTION
    WHEN duplicate_object THEN NULL;
END $$;
ALTER TABLE orders ADD COLUMN IF NOT EXISTS delivery_user_id integer REFERENCES users(id) ON DELETE RESTRICT;
ALTER TABLE orders ADD COLUMN IF NOT EXISTS delivery_status orders_delivery_status_enum NOT NULL DEFAULT 'TAYINLANMAGAN';
ALTER TABLE orders ADD COLUMN IF NOT EXISTS delivery_assigned_at timestamptz;
ALTER TABLE orders ADD COLUMN IF NOT EXISTS delivery_completed_at timestamptz;
CREATE INDEX IF NOT EXISTS idx_orders_delivery_user ON orders (delivery_user_id);
CREATE INDEX IF NOT EXISTS idx_orders_delivery_status ON orders (delivery_status);

-- E bo'limi — POS-04/POS-05 (2026-11-14, 19-pos-tax.sql/20-fiscal.sql bilan
-- bir xil, idempotent).
ALTER TABLE products ADD COLUMN IF NOT EXISTS mxik_code varchar(17);
ALTER TABLE products ADD COLUMN IF NOT EXISTS package_code varchar(10);
ALTER TABLE products ADD COLUMN IF NOT EXISTS vat_percent numeric(5,2) NOT NULL DEFAULT 12;
ALTER TABLE products ADD COLUMN IF NOT EXISTS price_includes_vat boolean NOT NULL DEFAULT true;
DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'chk_products_vat_percent') THEN
    ALTER TABLE products ADD CONSTRAINT chk_products_vat_percent CHECK (vat_percent >= 0 AND vat_percent <= 100);
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'chk_products_mxik_code') THEN
    ALTER TABLE products ADD CONSTRAINT chk_products_mxik_code CHECK (mxik_code IS NULL OR mxik_code ~ '^\d{17}$');
  END IF;
END $$;
ALTER TABLE order_items ADD COLUMN IF NOT EXISTS vat_percent numeric(5,2) NOT NULL DEFAULT 0;
ALTER TABLE order_items ADD COLUMN IF NOT EXISTS vat_amount numeric(14,2) NOT NULL DEFAULT 0;
ALTER TABLE orders ADD COLUMN IF NOT EXISTS vat_total numeric(14,2) NOT NULL DEFAULT 0;

ALTER TABLE orders ADD COLUMN IF NOT EXISTS fiscal_status varchar(20) NOT NULL DEFAULT 'SOZLANMAGAN';
DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'chk_orders_fiscal_status') THEN
    ALTER TABLE orders ADD CONSTRAINT chk_orders_fiscal_status
      CHECK (fiscal_status IN ('SOZLANMAGAN', 'KUTILMOQDA', 'MUVAFFAQIYATLI', 'XATOLIK'));
  END IF;
END $$;
CREATE INDEX IF NOT EXISTS idx_orders_fiscal_status ON orders (fiscal_status);

CREATE TABLE IF NOT EXISTS fiscal_receipts (
    id SERIAL PRIMARY KEY,
    order_id integer NOT NULL REFERENCES orders(id) ON DELETE CASCADE,
    status varchar(20) NOT NULL,
    fiscal_sign varchar(100),
    qr_url varchar(500),
    receipt_number varchar(60),
    error_message text,
    attempt_count integer NOT NULL DEFAULT 0,
    total_amount numeric(14,2) NOT NULL DEFAULT 0,
    created_at timestamptz NOT NULL DEFAULT now(),
    updated_at timestamptz NOT NULL DEFAULT now()
);
DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'chk_fiscal_receipts_status') THEN
    ALTER TABLE fiscal_receipts ADD CONSTRAINT chk_fiscal_receipts_status
      CHECK (status IN ('SOZLANMAGAN', 'KUTILMOQDA', 'MUVAFFAQIYATLI', 'XATOLIK'));
  END IF;
END $$;
CREATE INDEX IF NOT EXISTS idx_fiscal_receipts_order ON fiscal_receipts (order_id);

-- =============================================================================
-- POS-01 — shtrix-kod (2026-11-14, 21-barcode.sql bilan bir xil, idempotent).
--
-- `products.barcode` MAJBURIY EMAS, lekin berilganda boshqa mahsulot bilan
-- TAKRORLANMASLIGI kerak — qisman (partial) UNIQUE indeks faqat
-- `barcode IS NOT NULL` qiymatlar uchun ishlaydi (bir nechta mahsulot
-- shtrix-kodsiz, NULL, qolishi mumkin). Shu indeks tez qidiruv
-- (`GET /products/barcode/:code`) uchun ham ishlatiladi.
-- =============================================================================
ALTER TABLE products ADD COLUMN IF NOT EXISTS barcode varchar(64);
CREATE UNIQUE INDEX IF NOT EXISTS uq_products_barcode ON products (barcode) WHERE barcode IS NOT NULL;
COMMENT ON COLUMN products.barcode IS
  'POS-01 — skanerdan o''qiladigan tashqi shtrix-kod (EAN-8/13, UPC). NULL — hali kiritilmagan. '
  'sku (ichki BINOKOR kodi) bilan ARALASHTIRILMAYDI.';

-- =============================================================================
-- POS-03 — kassa smenasi (Shift / X-Z hisobot) (2026-11-14, 22-cash-shifts.sql
-- bilan bir xil, idempotent).
--
-- Bir ombor uchun bir vaqtda faqat BITTA ochiq smena bo'lishini DB
-- darajasida kafolatlaydigan qisman UNIQUE indeks (`warehouse_id` +
-- `status='OCHIQ'`). `expected_cash`/`actual_cash`/`difference` FAQAT
-- yopilganda (Z-hisobot) yoziladi. `is_forced` — ADMIN boshqa kassirning
-- ochiq qolgan smenasini majburan yopganda `true`.
-- =============================================================================
CREATE TABLE IF NOT EXISTS cash_shifts (
    id SERIAL PRIMARY KEY,
    warehouse_id integer NOT NULL REFERENCES warehouses(id) ON DELETE RESTRICT,
    opened_by integer NOT NULL REFERENCES users(id) ON DELETE RESTRICT,
    opened_at timestamptz NOT NULL DEFAULT now(),
    starting_cash numeric(14,2) NOT NULL DEFAULT 0,
    closed_by integer REFERENCES users(id) ON DELETE RESTRICT,
    closed_at timestamptz,
    expected_cash numeric(14,2),
    actual_cash numeric(14,2),
    difference numeric(14,2),
    status varchar(10) NOT NULL DEFAULT 'OCHIQ',
    is_forced boolean NOT NULL DEFAULT false,
    -- ADR-13: FK to cash_registers is added in the ADR-13 section at the end of this file.
    cash_register_id integer
);
DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'chk_cash_shifts_status') THEN
    ALTER TABLE cash_shifts ADD CONSTRAINT chk_cash_shifts_status CHECK (status IN ('OCHIQ', 'YOPIQ'));
  END IF;
END $$;
-- ADR-13: the per-warehouse rule covers shifts without a register only.
CREATE UNIQUE INDEX IF NOT EXISTS uq_cash_shifts_one_open_per_warehouse
  ON cash_shifts (warehouse_id) WHERE status = 'OCHIQ' AND cash_register_id IS NULL;
CREATE INDEX IF NOT EXISTS idx_cash_shifts_warehouse ON cash_shifts (warehouse_id);
CREATE INDEX IF NOT EXISTS idx_cash_shifts_status ON cash_shifts (status);
COMMENT ON TABLE cash_shifts IS
  'POS-03 — kassa smenasi (X/Z hisobot). Bir ombor uchun bir vaqtda faqat bitta OCHIQ smena.';
COMMENT ON COLUMN cash_shifts.expected_cash IS
  'Z-hisobot: starting_cash + Sigma(naqd TOLOV) - Sigma(naqd QAYTARISH). Faqat yopilganda yoziladi.';
COMMENT ON COLUMN cash_shifts.is_forced IS
  'true — ADMIN boshqa kassirning smenasini majburan yopgan (actual_cash/difference NULL, "tasdiqlanmagan").';

-- =============================================================================
-- E1 — fiskal fon-job qayta urinishi (2026-11-14, 23-fiscal-retry.sql bilan
-- bir xil, idempotent).
--
-- `fiscal:retry` fon-job skripti har safar qayta urinishda
-- `fiscal_retry_count`ni oshiradi; chegaradan (`FISCAL_MAX_BACKGROUND_RETRIES`)
-- oshgan sotuv `URINISH_TUGADI` holatiga o'tadi — operator ANIQ rad etgan
-- `XATOLIK` bilan ARALASHTIRILMAYDI. Shu sababli `chk_orders_fiscal_status`
-- qayta yaratiladi — `URINISH_TUGADI` ham qabul qilinadi.
-- =============================================================================
ALTER TABLE orders ADD COLUMN IF NOT EXISTS fiscal_retry_count integer NOT NULL DEFAULT 0;
ALTER TABLE orders ADD COLUMN IF NOT EXISTS fiscal_last_retry_at timestamptz;
DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'chk_orders_fiscal_status') THEN
    ALTER TABLE orders DROP CONSTRAINT chk_orders_fiscal_status;
  END IF;
  ALTER TABLE orders ADD CONSTRAINT chk_orders_fiscal_status
    CHECK (fiscal_status IN ('SOZLANMAGAN', 'KUTILMOQDA', 'MUVAFFAQIYATLI', 'XATOLIK', 'URINISH_TUGADI'));
END $$;
COMMENT ON COLUMN orders.fiscal_retry_count IS
  'E1 — fiscal:retry fon-job skripti necha marta qayta uringanini sanaydi (ichki avtomatik 3 urinish bilan aralashtirilmaydi).';
COMMENT ON COLUMN orders.fiscal_last_retry_at IS
  'E1 — fiscal:retry fon-job skriptining oxirgi urinish vaqti.';
COMMENT ON COLUMN orders.fiscal_status IS
  'POS-05 — fiskal holati. SOZLANMAGAN (standart) | KUTILMOQDA | MUVAFFAQIYATLI | XATOLIK | '
  'URINISH_TUGADI (fon-job chegaradan oshib urinishni to''xtatdi). NullFiscalAdapter hech qachon MUVAFFAQIYATLI qaytarmaydi.';

-- DE-FIX band 3 (2026-11-14, D/E-bo'lim soha mutaxassisi qabul auditi,
-- 24-order-items-list-price.sql bilan bir xil, idempotent) — RET-02/SYS-02:
-- kassir qo'lda o'zgartirgan narxni "standart narx"dan ajratish uchun.
ALTER TABLE order_items ADD COLUMN IF NOT EXISTS list_price numeric(14,2) NOT NULL DEFAULT 0;
UPDATE order_items SET list_price = unit_price WHERE list_price = 0;

-- =============================================================================
-- MT bo'limi (ACCEPTANCE-2.md, Bosqich 1) — ko'p-do'konlilik backbone
-- (2026-11-15, 26-stores-and-tenancy.sql bilan bir xil, idempotent).
--
-- `stores`/`user_stores`, 12 jadvalga `store_id`, global UNIQUE'larning
-- do'kon-doirali almashtirilishi (order_number/sku/slug/barcode) va
-- PostgreSQL RLS. OGOHLANTIRISH (A.3): RLS faqat ilova superuser BO'LMAGAN
-- DB-rolidan ulanganda haqiqatan bloklaydi — joriy dev muhitda `postgres`
-- (superuser) RLSni har doim chetlab o'tadi, bu PostgreSQL semantikasi
-- (`docs/ISHGA-TUSHIRISH.md`ga yozilgan). Ilova-darajasidagi `store_id`
-- filtri (TenancyInterceptor + har servisdagi aniq WHERE) bu bosqichda
-- IZOLYATSIYANI MAJBURLOVCHI asosiy chiziq.
-- =============================================================================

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
--    `app.current_store_id` har so'rov/tranzaksiya boshida pool-checkout
--    darajasida o'rnatiladi (`TenancyInterceptor` + `pg-rls.patch.ts`,
--    03-backend — nachalnik ko'rigi, MT-06 tuzatishi: ILGARI bu izoh
--    "`SET LOCAL`" derdi, lekin HECH QANDAY kod buni bajarmasdi — RLS
--    siyosatlari yozilgan, lekin ilova ULANADIGAN `postgres` roli
--    SUPERUSER/`BYPASSRLS` bo'lgani uchun AMALDA HECH QACHON ishlamasdi,
--    tasdiq: `27-rls-enforcement-role.sql`). O'rnatilmagan bo'lsa
--    `current_setting(..., true)` NULL qaytaradi — `store_id = NULL`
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
            -- `app.bypass_rls = 'on'` — ANIQ, ko'rinadigan chetlab o'tish
            -- (`withSuperadminContext()`, 03-backend uchun) — A.3 invarianti
            -- ("hech qachon unutilgan yo'l bilan EMAS").
            EXECUTE format(
                'CREATE POLICY store_isolation ON %I USING (' ||
                'current_setting(''app.bypass_rls'', true) = ''on'' OR ' ||
                'store_id = NULLIF(current_setting(''app.current_store_id'', true), '''')::int)',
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

-- -----------------------------------------------------------------------------
-- 7) Ilova uchun cheklangan DB-rol (MT-06 — RLS'ni AMALDA majburlash,
--    `27-rls-enforcement-role.sql` bilan AYNAN bir xil, toza o'rnatishda
--    alohida fayl kerak bo'lmasligi uchun shu yerga ham ko'chirilgan).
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
    'ATAYLAB superuser/BYPASSRLS EMAS.';
DO $$ BEGIN
    EXECUTE format('GRANT CONNECT ON DATABASE %I TO binokor_app', current_database());
END $$;
GRANT USAGE ON SCHEMA public TO binokor_app;
GRANT SELECT, INSERT, UPDATE, DELETE, TRUNCATE ON ALL TABLES IN SCHEMA public TO binokor_app;
GRANT USAGE, SELECT ON ALL SEQUENCES IN SCHEMA public TO binokor_app;
ALTER DEFAULT PRIVILEGES IN SCHEMA public GRANT SELECT, INSERT, UPDATE, DELETE, TRUNCATE ON TABLES TO binokor_app;
ALTER DEFAULT PRIVILEGES IN SCHEMA public GRANT USAGE, SELECT ON SEQUENCES TO binokor_app;

-- =============================================================================
-- PRM bo'limi (ACCEPTANCE-2.md, A.4/A.5; docs/ishlar/PRM-RUXSATLAR.md) —
-- ruxsatlar (permission) modeli: `permissions`/`role_permissions`/
-- `user_permissions` jadvallari + seed + RLS (2026-11-24, `28-permissions-
-- model.sql` bilan AYNAN mos, idempotent — nachalnik ko'rigi: toza
-- o'rnatish bu uchta jadvalni ham, `SUPERADMIN` enum qiymatini ham
-- QAMRAMAGANI aniqlangan edi, `SUPERADMIN` yuqorida tuzatildi, bu blok
-- qolgan uchtasini yopadi). `SUPERADMIN` enum qiymati bu faylda ALLAQACHON
-- boshida (`CREATE TYPE users_role_enum`) qo'shilgan — bu yerda qayta
-- ALTER TYPE qilish SHART emas.
-- =============================================================================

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
--    `store_id` BOR — KRITIK shart: bu jadval RLS ro'yxatiga QO'SHILADI
--    (5-bandga qarang).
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
CREATE INDEX IF NOT EXISTS idx_user_permissions_user ON user_permissions (user_id);
CREATE INDEX IF NOT EXISTS idx_user_permissions_store ON user_permissions (store_id);
CREATE INDEX IF NOT EXISTS idx_user_permissions_permission_code ON user_permissions (permission_code);
CREATE INDEX IF NOT EXISTS idx_user_permissions_granted_by ON user_permissions (granted_by);

-- -----------------------------------------------------------------------------
-- 4) Seed — permissions (53 kod) + role_permissions (130 bog'lanish; ADR-15/16 yana 5 + 7 qo'shadi — oxirgi bo'limga qarang) —
--    `28-permissions-model.sql` bilan AYNAN bir xil ro'yxat.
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
    -- ADR-13 (31-cash-registers.sql)
    ('cash_registers.read', 'Kassa apparatlari ro''yxati va tafsiloti'),
    ('cash_registers.manage', 'Kassa apparatini qo''shish/tahrirlash/nofaol qilish, printer sinovi'),
    ('stores.requisites.manage', 'Do''kon rekvizitlarini (rasmiy nomi, STIR/JSHSHIR, manzil, telefon) tahrirlash'),
    ('platform.stores.manage', 'Do''konlarni platforma darajasida boshqarish (SUPERADMIN, SA bosqichi — hali yozilmagan)'),
    ('platform.users.manage', 'Platformadagi barcha foydalanuvchilarni ko''rish/boshqarish (SUPERADMIN, SA bosqichi — hali yozilmagan)'),
    ('platform.permissions.manage', 'Foydalanuvchi darajasidagi granular ruxsatlarni boshqarish (PRM-02/06)'),
    ('platform.audit.read', 'To''liq platformalararo audit jurnali (SUPERADMIN, AUD bosqichi — hali yozilmagan)')
ON CONFLICT (code) DO NOTHING;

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
    ('ADMIN','customers.read'),('MENEJER','customers.read'),('SOTUVCHI','customers.read'),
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
    -- audit_logs — AUD-02 (ACCEPTANCE-2.md, A.7, 29-audit-superadmin-permission.sql):
    -- SUPERADMIN shares this code with the store ADMIN (not `platform.audit.read`),
    -- because `AuditLogsController` requires `audit_logs.read` from both.
    ('ADMIN','audit_logs.read'),('SUPERADMIN','audit_logs.read'),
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
    -- ADR-13 (31-cash-registers.sql)
    ('ADMIN','cash_registers.read'),('MENEJER','cash_registers.read'),('SOTUVCHI','cash_registers.read'),
    ('ADMIN','cash_registers.manage'),
    ('ADMIN','stores.requisites.manage'),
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
-- 5) RLS — `user_permissions` (MT-09 qoidasi: `store_id` ustuni bor = RLS
--    yoqilgan). `permissions`/`role_permissions` — GLOBAL (store_id yo'q),
--    RLS kerak emas.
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
-- 6) binokor_app huquqlari — yuqoridagi "ALL TABLES IN SCHEMA public" GRANT
--    bu uchta jadval YARATILGANDAN OLDIN ishga tushgani uchun ularni
--    O'Z ICHIGA OLMAYDI (`ALTER DEFAULT PRIVILEGES` ham FAQAT shu buyruqni
--    bergan rol KEYIN yaratadigan obyektlarga tegishli — agar fayl boshqa
--    rol ostida yurgizilsa bu ham yetarli bo'lmasligi mumkin). Shuning uchun
--    bu uch jadval uchun ANIQ, ko'rinadigan GRANT qayta beriladi — zaxira
--    himoya qatlami, `28-permissions-model.sql` bilan bir xil.
-- -----------------------------------------------------------------------------
DO $$ BEGIN
    IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'binokor_app') THEN
        GRANT SELECT, INSERT, UPDATE, DELETE, TRUNCATE ON permissions, role_permissions, user_permissions TO binokor_app;
        GRANT USAGE, SELECT ON user_permissions_id_seq TO binokor_app;
    END IF;
END $$;

-- =============================================================================
-- ADR-13 — kassa apparatlari (`31-cash-registers.sql` bilan AYNAN mos,
-- idempotent). Ruxsat kodlari (`cash_registers.*`, `stores.requisites.manage`)
-- yuqoridagi PRM seed ro'yxatlariga qo'shilgan.
-- =============================================================================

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

-- `uq_cash_shifts_one_open_per_warehouse` is created in its final form (only
-- shifts without a register) next to the cash_shifts table above.
CREATE UNIQUE INDEX IF NOT EXISTS uq_cash_shifts_one_open_per_register
    ON cash_shifts (cash_register_id) WHERE status = 'OCHIQ' AND cash_register_id IS NOT NULL;
CREATE UNIQUE INDEX IF NOT EXISTS uq_cash_shifts_one_open_per_user
    ON cash_shifts (opened_by) WHERE status = 'OCHIQ';

-- -----------------------------------------------------------------------------
-- 4) binokor_app grants (explicit, like 28-permissions-model.sql)
-- -----------------------------------------------------------------------------
DO $$ BEGIN
    IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'binokor_app') THEN
        GRANT SELECT, INSERT, UPDATE, DELETE, TRUNCATE ON cash_registers TO binokor_app;
        GRANT USAGE, SELECT ON cash_registers_id_seq TO binokor_app;
    END IF;
END $$;

-- =============================================================================
-- ADR-14 — fiskal so'rov to'liqligi (`32-fiscal-payload.sql` bilan AYNAN mos,
-- idempotent). Yangi tashqi kalitlarning indekslari `02-indexes.sql` da.
-- =============================================================================

-- 1) orders.cash_register_id — server sotuvchining o'z ochiq smenasi kassasidan qo'yadi.
ALTER TABLE orders ADD COLUMN IF NOT EXISTS cash_register_id integer;
DO $$ BEGIN
    IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'fk_orders_cash_register') THEN
        ALTER TABLE orders ADD CONSTRAINT fk_orders_cash_register
            FOREIGN KEY (cash_register_id) REFERENCES cash_registers(id) ON DELETE RESTRICT;
    END IF;
END $$;

COMMENT ON COLUMN orders.cash_register_id IS
    'ADR-14 — sotuv qaysi kassada urilgan (sotuvchining shu ombordagi o''z ochiq smenasi kassasi). Server qo''yadi, mijozdan olinmaydi.';

-- 2) fiscal_receipts.receipt_type + refund_of_receipt_id
ALTER TABLE fiscal_receipts ADD COLUMN IF NOT EXISTS receipt_type varchar(10) NOT NULL DEFAULT 'SALE';
ALTER TABLE fiscal_receipts ADD COLUMN IF NOT EXISTS refund_of_receipt_id integer;
DO $$ BEGIN
    IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'chk_fiscal_receipts_receipt_type') THEN
        ALTER TABLE fiscal_receipts ADD CONSTRAINT chk_fiscal_receipts_receipt_type
            CHECK (receipt_type IN ('SALE', 'REFUND'));
    END IF;
    IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'fk_fiscal_receipts_refund_of') THEN
        ALTER TABLE fiscal_receipts ADD CONSTRAINT fk_fiscal_receipts_refund_of
            FOREIGN KEY (refund_of_receipt_id) REFERENCES fiscal_receipts(id);
    END IF;
END $$;

COMMENT ON COLUMN fiscal_receipts.receipt_type IS
    'ADR-14 — SALE (sotuv cheki) yoki REFUND (fiskallangan sotuv bekor qilinganda qaytarish cheki).';
COMMENT ON COLUMN fiscal_receipts.refund_of_receipt_id IS
    'ADR-14 — REFUND urinishi qaytaradigan MUVAFFAQIYATLI SALE cheki; SALE da NULL.';

-- =============================================================================
-- ADR-15/16 — tariflar, do'kon obunalari, Payme to'lovlari, kirishni cheklash
-- (`33-subscriptions.sql` bilan AYNAN mos, idempotent). Tashqi kalit indekslari
-- `02-indexes.sql` da. Ruxsat kodlari (53 -> 58 kod, 130 -> 137 bog'lanish)
-- shu bo'limda qo'shiladi.
-- =============================================================================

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

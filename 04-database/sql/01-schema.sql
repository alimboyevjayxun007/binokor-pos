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
CREATE TYPE users_role_enum AS ENUM (
    'ADMIN',
    'MENEJER',
    'OMBORCHI',
    'SOTUVCHI'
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
    is_forced boolean NOT NULL DEFAULT false
);
DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'chk_cash_shifts_status') THEN
    ALTER TABLE cash_shifts ADD CONSTRAINT chk_cash_shifts_status CHECK (status IN ('OCHIQ', 'YOPIQ'));
  END IF;
END $$;
CREATE UNIQUE INDEX IF NOT EXISTS uq_cash_shifts_one_open_per_warehouse
  ON cash_shifts (warehouse_id) WHERE status = 'OCHIQ';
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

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
-- Jadvallar (12 ta):
--   users · categories · units · suppliers · warehouses · products
--   stock · stock_movements · customers · orders · order_items · payments
-- =============================================================================

SET statement_timeout = 0;
SET lock_timeout = 0;
SET idle_in_transaction_session_timeout = 0;
SET transaction_timeout = 0;
SET client_encoding = 'UTF8';
SET standard_conforming_strings = on;
SELECT pg_catalog.set_config('search_path', '', false);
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
    'MANUAL'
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
    updated_at timestamp with time zone DEFAULT now() NOT NULL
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

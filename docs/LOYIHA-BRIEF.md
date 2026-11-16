# LOYIHA BRIEF — yagona haqiqat manbasi

> **MUHIM:** Bu hujjat loyihaning 4 bosqichi uchun yagona kelishuv (contract).
> Har qanday agent/ishchi kod yozishdan oldin shu hujjatni o'qiydi va **undan chetga chiqmaydi**.
> Nomlar, ranglar, maydonlar, status qiymatlari — hammasi aynan shu yerda yozilganidek bo'lishi shart.

---

## 1. Loyiha pasporti

| Maydon | Qiymat |
|---|---|
| **Mavzu** | Qurilish materiallarini sotish va ombor hisobini yuritish web ilovasini ishlab chiqish |
| **Brend nomi** | BINOKOR |
| **Qisqa ta'rif** | Qurilish materiallari savdosi, ombor qoldiqlari, kirim-chiqim harakatlari, mijozlar va to'lovlarni yuritish uchun web ERP tizimi |
| **Fan** | Dasturiy ta'minot qurilmasi va evolyutsiyasi |
| **Interfeys tili** | O'zbek (lotin) — barcha UI matnlari o'zbekcha |
| **Kod tili** | Inglizcha (o'zgaruvchi, funksiya, jadval, API nomlari) |

### Texnologiya stack (qat'iy)

| Qatlam | Texnologiya |
|---|---|
| Dizayn | Figma (HTML maket → `html.to.design` import) |
| Frontend | React 19 + TypeScript (`.tsx`) + Vite + TailwindCSS v4 + React Router v7 + TanStack Query v5 + React Hook Form + Zod + Recharts |
| Backend | NestJS 12 + TypeScript + TypeORM + Passport JWT + class-validator + Swagger |
| Ma'lumotlar bazasi | PostgreSQL 18.6 (mahalliy server) |
| Test | Backend: Vitest (unit + e2e) — NestJS 12 skeleti shuni ishlatadi. Frontend: Vitest + React Testing Library |

### Mahalliy muhit (shu kompyuterda aniqlangan)

```
Node.js       v24.18.0
npm           12.0.1
PostgreSQL    18.6  (127.0.0.1:5432)
DB user       postgres
DB parol      1234
DB nomi       binokor_db
Backend port  3000   → API prefix: /api/v1,  Swagger: /api/docs
Frontend port 5173
```

---

## 2. Papka tuzilmasi

```
amaliyotlar/
├── docs/
│   ├── LOYIHA-BRIEF.md          ← shu fayl (yagona manba)
│   └── EVOLYUTSIYA-HISOBOTI.md  ← 4-bosqichdan keyin
├── 01-figma-dizayn/             ← 1-bosqich
│   ├── README.md                   Figma'ga import qo'llanmasi
│   ├── DESIGN-SYSTEM.md            dizayn tizimi hujjati
│   ├── tokens/design-tokens.json   rang/shrift/spacing tokenlari
│   ├── tokens/tokens.css           CSS o'zgaruvchilar (frontend ham ishlatadi)
│   ├── frames/*.html               har bir sahifa maketi
│   └── export/*.png                PNG eksportlar
├── 02-frontend/                 ← 2-bosqich (React + TS)
├── 03-backend/                  ← 3-bosqich (NestJS)
└── 04-database/                 ← 4-bosqich
    ├── sql/                        schema, seed, view, index
    ├── erd/                        ER diagramma
    └── hisobotlar/                 test natijalari
```

---

## 3. Foydalanuvchi rollari

| Rol (kodda) | O'zbekcha nom | Huquqlari |
|---|---|---|
| `ADMIN` | Administrator | Hamma narsa + foydalanuvchilarni boshqarish |
| `MENEJER` | Menejer | Mahsulot, kategoriya, mijoz, yetkazib beruvchi, hisobotlar |
| `OMBORCHI` | Omborchi | Ombor kirim/chiqim, qoldiqlar, inventarizatsiya |
| `SOTUVCHI` | Sotuvchi | Sotuv yaratish, mijozlarni ko'rish, o'z sotuvlari |

---

## 4. Ma'lumotlar modeli (12 jadval)

> Minimal talab 4 ta bog'langan jadval — bizda 12 ta. Barcha nomlar `snake_case`, jadvallar **ko'plikda**.

### 4.1 `users` — foydalanuvchilar
| Ustun | Tip | Izoh |
|---|---|---|
| `id` | `SERIAL PK` | |
| `full_name` | `VARCHAR(120) NOT NULL` | F.I.Sh. |
| `email` | `VARCHAR(160) UNIQUE NOT NULL` | login |
| `password_hash` | `VARCHAR(255) NOT NULL` | bcrypt, 10 round |
| `role` | `user_role NOT NULL DEFAULT 'SOTUVCHI'` | ENUM |
| `phone` | `VARCHAR(20)` | +998XXXXXXXXX |
| `is_active` | `BOOLEAN NOT NULL DEFAULT true` | |
| `created_at` / `updated_at` | `TIMESTAMPTZ` | |

### 4.2 `categories` — kategoriyalar (ierarxik, o'ziga FK)
`id`, `name VARCHAR(100) NOT NULL`, `slug VARCHAR(120) UNIQUE`, `parent_id INT NULL → categories(id) ON DELETE SET NULL`, `description TEXT`, `created_at`

### 4.3 `units` — o'lchov birliklari
`id`, `name VARCHAR(50) NOT NULL` (dona, kilogramm, kvadrat metr, kub metr, qop, tonna, metr, litr), `short_name VARCHAR(12) NOT NULL` (dona, kg, m², m³, qop, t, m, l)

### 4.4 `suppliers` — yetkazib beruvchilar
`id`, `name VARCHAR(150) NOT NULL`, `contact_person VARCHAR(120)`, `phone VARCHAR(20)`, `email VARCHAR(160)`, `address TEXT`, `inn VARCHAR(20)`, `is_active BOOLEAN DEFAULT true`, `created_at`

### 4.5 `warehouses` — omborlar
`id`, `name VARCHAR(120) NOT NULL`, `address TEXT`, `manager_id INT NULL → users(id) ON DELETE SET NULL`, `is_active BOOLEAN DEFAULT true`, `created_at`

### 4.6 `products` — mahsulotlar (qurilish materiallari)
| Ustun | Tip |
|---|---|
| `id` | `SERIAL PK` |
| `sku` | `VARCHAR(40) UNIQUE NOT NULL` |
| `name` | `VARCHAR(180) NOT NULL` |
| `category_id` | `INT NOT NULL → categories(id) ON DELETE RESTRICT` |
| `unit_id` | `INT NOT NULL → units(id) ON DELETE RESTRICT` |
| `supplier_id` | `INT NULL → suppliers(id) ON DELETE SET NULL` |
| `purchase_price` | `NUMERIC(14,2) NOT NULL DEFAULT 0` (so'm) |
| `sale_price` | `NUMERIC(14,2) NOT NULL DEFAULT 0` (so'm) |
| `min_stock` | `NUMERIC(14,3) NOT NULL DEFAULT 0` — kritik qoldiq |
| `description` | `TEXT` |
| `image_url` | `VARCHAR(500)` |
| `is_active` | `BOOLEAN DEFAULT true` |
| `created_at` / `updated_at` | `TIMESTAMPTZ` |
| CHECK | `sale_price >= 0 AND purchase_price >= 0` |

### 4.7 `stock` — ombor qoldiqlari
`id`, `product_id INT NOT NULL → products(id) ON DELETE CASCADE`, `warehouse_id INT NOT NULL → warehouses(id) ON DELETE CASCADE`, `quantity NUMERIC(14,3) NOT NULL DEFAULT 0 CHECK (quantity >= 0)`, `updated_at`
**`UNIQUE (product_id, warehouse_id)`**

### 4.8 `stock_movements` — ombor harakatlari (kirim/chiqim jurnali)
`id`, `product_id INT NOT NULL → products(id)`, `warehouse_id INT NOT NULL → warehouses(id)`, `type movement_type NOT NULL` (`KIRIM` | `CHIQIM` | `KORREKSIYA`), `quantity NUMERIC(14,3) NOT NULL CHECK (quantity > 0)`, `unit_price NUMERIC(14,2) DEFAULT 0`, `reference_type VARCHAR(30)` (`ORDER` | `SUPPLY` | `MANUAL`), `reference_id INT`, `note TEXT`, `user_id INT NOT NULL → users(id)`, `created_at`

### 4.9 `customers` — mijozlar
`id`, `full_name VARCHAR(150) NOT NULL`, `type customer_type NOT NULL DEFAULT 'JISMONIY'` (`JISMONIY` | `YURIDIK`), `phone VARCHAR(20)`, `email VARCHAR(160)`, `address TEXT`, `inn VARCHAR(20)`, `debt NUMERIC(14,2) NOT NULL DEFAULT 0` — qarzi, `created_at`, `updated_at`

### 4.10 `orders` — sotuvlar
| Ustun | Tip |
|---|---|
| `id` | `SERIAL PK` |
| `order_number` | `VARCHAR(24) UNIQUE NOT NULL` — format: `SOT-2026-000001` |
| `customer_id` | `INT NOT NULL → customers(id) ON DELETE RESTRICT` |
| `warehouse_id` | `INT NOT NULL → warehouses(id) ON DELETE RESTRICT` |
| `user_id` | `INT NOT NULL → users(id) ON DELETE RESTRICT` — sotuvchi |
| `status` | `order_status NOT NULL DEFAULT 'YANGI'` (`YANGI` \| `TASDIQLANGAN` \| `YETKAZILGAN` \| `BEKOR_QILINGAN`) |
| `payment_status` | `payment_status NOT NULL DEFAULT 'TOLANMAGAN'` (`TOLANMAGAN` \| `QISMAN` \| `TOLANGAN`) |
| `subtotal` | `NUMERIC(14,2) NOT NULL DEFAULT 0` |
| `discount` | `NUMERIC(14,2) NOT NULL DEFAULT 0` |
| `total_amount` | `NUMERIC(14,2) NOT NULL DEFAULT 0` |
| `paid_amount` | `NUMERIC(14,2) NOT NULL DEFAULT 0` |
| `note` | `TEXT` |
| `created_at` / `updated_at` | `TIMESTAMPTZ` |

### 4.11 `order_items` — sotuv tarkibi
`id`, `order_id INT NOT NULL → orders(id) ON DELETE CASCADE`, `product_id INT NOT NULL → products(id) ON DELETE RESTRICT`, `quantity NUMERIC(14,3) NOT NULL CHECK (quantity > 0)`, `unit_price NUMERIC(14,2) NOT NULL`, `total_price NUMERIC(14,2) NOT NULL`

### 4.12 `payments` — to'lovlar
`id`, `order_id INT NOT NULL → orders(id) ON DELETE CASCADE`, `amount NUMERIC(14,2) NOT NULL CHECK (amount > 0)`, `method payment_method NOT NULL` (`NAQD` | `PLASTIK` | `OTKAZMA`), `user_id INT NOT NULL → users(id)`, `paid_at TIMESTAMPTZ DEFAULT now()`, `note TEXT`

### PostgreSQL ENUM tiplari
```sql
user_role       : 'ADMIN' | 'MENEJER' | 'OMBORCHI' | 'SOTUVCHI'
movement_type   : 'KIRIM' | 'CHIQIM' | 'KORREKSIYA'
                  KIRIM      — qoldiqni OSHIRADI (yetkazib berish, sotuv bekor qilinishi)
                  CHIQIM     — qoldiqni KAMAYTIRADI (sotuv)
                  KORREKSIYA — qoldiqni KAMAYTIRADI (inventarizatsiya farqi, yaroqsizlik)
                  Invariant: quantity = Σ(KIRIM) − Σ(CHIQIM) − Σ(KORREKSIYA)
customer_type   : 'JISMONIY' | 'YURIDIK'
order_status    : 'YANGI' | 'TASDIQLANGAN' | 'YETKAZILGAN' | 'BEKOR_QILINGAN'
payment_status  : 'TOLANMAGAN' | 'QISMAN' | 'TOLANGAN'
payment_method  : 'NAQD' | 'PLASTIK' | 'OTKAZMA'
```

### Bog'lanishlar xaritasi
```
users ──1:N──> stock_movements          users ──1:N──> orders
users ──1:N──> payments                 users ──1:N──> warehouses (manager)
categories ──1:N──> categories (parent) categories ──1:N──> products
units ──1:N──> products                 suppliers ──1:N──> products
products ──1:N──> stock <──N:1── warehouses     (M:N ko'prik)
products ──1:N──> stock_movements <──N:1── warehouses
products ──1:N──> order_items
customers ──1:N──> orders ──1:N──> order_items
orders ──1:N──> payments
```

---

## 5. Biznes-qoidalar (muhim!)

1. **Sotuv yaratilganda** `orders` + `order_items` yoziladi, har bir qator uchun `stock.quantity` **kamayadi** va `stock_movements`ga `CHIQIM` yoziladi. Hammasi bitta **tranzaksiya** ichida.
2. **Qoldiq yetarli bo'lmasa** sotuvga ruxsat berilmaydi → `409 Conflict`, xabar: `"Omborda yetarli qoldiq yo'q: {mahsulot nomi}"`.
3. **Sotuv bekor qilinganda** qoldiq ortga qaytariladi — `KIRIM` harakati yoziladi
   (`reference_type: ORDER`, izoh: `"{raqam} bekor qilindi"`). Mahsulot jismonan
   omborga qaytgani uchun bu kirim.
   *Eslatma: dastlab bu yerda `KORREKSIYA` ko'rsatilgan edi, lekin bu invariantni
   buzardi — `quantity` ustuni ishorasiz (`CHECK > 0`), demak yo'nalishni harakat
   TURI aniqlaydi. 4-bosqichdagi integratsiya testi buni aniqladi.*
4. `total_amount = subtotal - discount`, `subtotal = Σ order_items.total_price`.
5. **To'lov qo'shilganda** `orders.paid_amount` ortadi va `payment_status` avtomatik hisoblanadi:
   `paid_amount = 0 → TOLANMAGAN`, `0 < paid_amount < total_amount → QISMAN`, `paid_amount >= total_amount → TOLANGAN`.
6. `customers.debt` = o'sha mijozning `Σ(total_amount - paid_amount)` (bekor qilinganlar hisobga olinmaydi).
7. **Kritik qoldiq**: `stock.quantity <= products.min_stock` bo'lsa dashboardda ogohlantirish.
8. Narxlar **so'm**da, formatlash: `1 250 000 so'm` (bo'sh joy bilan ajratish, `uz-UZ` locale).
9. Barcha `DELETE` — **soft delete emas**, lekin `RESTRICT` tufayli bog'langan yozuv bo'lsa o'chirilmaydi → `409` va tushunarli xabar.

---

## 6. API shartnomasi (backend 3-bosqich)

**Base URL:** `http://localhost:3000/api/v1`
**Auth:** `Authorization: Bearer <access_token>`

### Javob formati (qat'iy)
Muvaffaqiyat (ro'yxat):
```json
{ "data": [...], "meta": { "page": 1, "limit": 20, "total": 134, "totalPages": 7 } }
```
Muvaffaqiyat (bitta obyekt): `{ "data": { ... } }`
Xato:
```json
{ "statusCode": 409, "message": "Omborda yetarli qoldiq yo'q: Sement M400", "error": "Conflict", "path": "/api/v1/orders", "timestamp": "2026-10-09T10:00:00.000Z" }
```

### Endpointlar
| Metod | Yo'l | Rol | Vazifa |
|---|---|---|---|
| POST | `/auth/register` | — | Ro'yxatdan o'tish |
| POST | `/auth/login` | — | Kirish → `access_token` + `refresh_token` |
| POST | `/auth/refresh` | — | Tokenni yangilash |
| POST | `/auth/logout` | auth | Chiqish |
| GET | `/auth/me` | auth | Joriy foydalanuvchi |
| GET/POST/PATCH/DELETE | `/users` `/users/:id` | ADMIN | Foydalanuvchilar CRUD |
| GET/POST/PATCH/DELETE | `/categories` | auth / MENEJER+ | Kategoriyalar CRUD |
| GET | `/units` | auth | O'lchov birliklari |
| GET/POST/PATCH/DELETE | `/suppliers` | auth / MENEJER+ | Yetkazib beruvchilar CRUD |
| GET/POST/PATCH/DELETE | `/warehouses` | auth / ADMIN | Omborlar CRUD |
| GET/POST/PATCH/DELETE | `/products` | auth / MENEJER+ | Mahsulotlar CRUD |
| GET | `/products/low-stock` | auth | Kritik qoldiqdagi mahsulotlar |
| GET | `/stock` | auth | Qoldiqlar (filtr: warehouse, product, qidiruv) |
| GET/POST | `/stock-movements` | auth / OMBORCHI+ | Harakatlar jurnali + kirim/chiqim yaratish |
| GET/POST/PATCH/DELETE | `/customers` | auth | Mijozlar CRUD |
| GET/POST | `/orders` | auth | Sotuvlar ro'yxati / yangi sotuv |
| GET | `/orders/:id` | auth | Sotuv tafsiloti (items bilan) |
| PATCH | `/orders/:id/status` | MENEJER+ | Statusni o'zgartirish |
| POST | `/orders/:id/payments` | auth | To'lov qo'shish |
| GET | `/reports/dashboard` | auth | Dashboard statistikasi |
| GET | `/reports/sales` | MENEJER+ | Sotuv hisoboti (sana oralig'i) |
| GET | `/reports/stock` | MENEJER+ | Ombor hisoboti |
| GET | `/reports/top-products` | MENEJER+ | Eng ko'p sotilgan mahsulotlar |

### Umumiy query parametrlari (ro'yxat endpointlari)
`?page=1&limit=20&search=sement&sortBy=created_at&sortOrder=DESC` + resursga xos filtrlar.

---

## 7. Sahifalar ro'yxati (Figma + Frontend uchun bir xil)

> Minimal talab 5 ta — bizda **12 ta** sahifa/freym.

| № | Marshrut | Sahifa nomi (UI) | Izoh |
|---|---|---|---|
| 01 | `/login` | Tizimga kirish | Split-screen: chapda brend, o'ngda forma |
| 02 | `/register` | Ro'yxatdan o'tish | F.I.Sh, email, telefon, parol, rol |
| 03 | `/` | Boshqaruv paneli | 4 KPI karta, sotuv grafigi, kritik qoldiq, oxirgi sotuvlar |
| 04 | `/products` | Mahsulotlar | Jadval + filtr + qidiruv + CRUD modal |
| 05 | `/products/:id` | Mahsulot tafsiloti | Rasm, narxlar, omborlar bo'yicha qoldiq, harakatlar |
| 06 | `/warehouse` | Ombor qoldiqlari | Ombor tanlash, qoldiqlar jadvali, kritik belgisi |
| 07 | `/warehouse/movements` | Kirim / Chiqim | Harakatlar jurnali + yangi harakat formasi |
| 08 | `/orders` | Sotuvlar | Status bo'yicha filtr, summa, to'lov holati |
| 09 | `/orders/new` | Yangi sotuv | POS uslubi: mahsulot qidirish, savat, jami, to'lov |
| 10 | `/customers` | Mijozlar | Jadval + qarz ustuni + CRUD |
| 11 | `/reports` | Hisobotlar | Sana oralig'i, grafiklar, top mahsulotlar, eksport |
| 12 | `/profile` | Profil va sozlamalar | Shaxsiy ma'lumot, parol almashtirish |

Qo'shimcha (frontend'da bo'ladi, Figma'da shart emas): `/suppliers`, `/categories`, `/users`, `/404`.

---

## 8. DIZAYN TIZIMI — tokenlar (qat'iy, 1→2-bosqichda bir xil)

### Ranglar
```
--brand-50 : #EFF6FF     --brand-500: #2563EB     --brand-900: #1C3375
--brand-100: #DBEAFE     --brand-600: #1D4ED8     --brand-950: #172554
--brand-200: #BFDBFE     --brand-700: #1E40AF
--brand-300: #93C5FD     --brand-800: #1E3A8A
--brand-400: #60A5FA

--accent-50 : #FFFBEB    --accent-400: #FBBF24    --accent-600: #D97706
--accent-100: #FEF3C7    --accent-500: #F59E0B    --accent-700: #B45309

--neutral-0  : #FFFFFF   --neutral-400: #94A3B8   --neutral-800: #1E293B
--neutral-50 : #F8FAFC   --neutral-500: #64748B   --neutral-900: #0F172A
--neutral-100: #F1F5F9   --neutral-600: #475569   --neutral-950: #020617
--neutral-200: #E2E8F0   --neutral-700: #334155
--neutral-300: #CBD5E1

--success-500: #16A34A   --success-50: #F0FDF4
--warning-500: #F59E0B   --warning-50: #FFFBEB
--danger-500 : #DC2626   --danger-50 : #FEF2F2
--info-500   : #0891B2   --info-50   : #ECFEFF
```
**Semantik:** `--bg-page: var(--neutral-50)`, `--bg-surface: var(--neutral-0)`, `--bg-sidebar: var(--neutral-900)`,
`--text-primary: var(--neutral-900)`, `--text-secondary: var(--neutral-500)`, `--border: var(--neutral-200)`,
`--primary: var(--brand-600)`, `--primary-hover: var(--brand-700)`.

### Shrift
- Asosiy: **Inter** (400 / 500 / 600 / 700). Fallback: `system-ui, -apple-system, "Segoe UI", sans-serif`
- Raqamlar: `font-variant-numeric: tabular-nums` (jadvallarda majburiy)

| Token | O'lcham / qalinlik / line-height |
|---|---|
| `display` | 32px / 700 / 40px |
| `h1` | 24px / 700 / 32px |
| `h2` | 20px / 600 / 28px |
| `h3` | 16px / 600 / 24px |
| `body` | 14px / 400 / 20px |
| `body-strong` | 14px / 600 / 20px |
| `small` | 13px / 400 / 18px |
| `caption` | 12px / 500 / 16px |
| `overline` | 11px / 600 / 16px, `letter-spacing: 0.06em`, UPPERCASE |

### Masshtab va shakl
```
Spacing (4px bazis): 4 8 12 16 20 24 32 40 48 64
Radius: --r-sm 6px | --r-md 8px | --r-lg 12px | --r-xl 16px | --r-full 9999px
Shadow:
  --sh-sm: 0 1px 2px 0 rgba(15,23,42,.06)
  --sh-md: 0 4px 12px -2px rgba(15,23,42,.08), 0 2px 4px -2px rgba(15,23,42,.04)
  --sh-lg: 0 12px 32px -8px rgba(15,23,42,.14)
```

### Layout
```
Sidebar kengligi: 260px (yopilganda 72px)   Topbar balandligi: 64px
Kontent max-width: 1440px,  padding: 24px   Freym o'lchami (Figma): 1440 × 1024
Mobil breakpointlar: sm 640 | md 768 | lg 1024 | xl 1280
```

### Komponentlar (hammasida bir xil bo'lishi shart)
- **Button**: `primary` (brand-600 fon, oq matn), `secondary` (oq fon, neutral-200 border), `ghost`, `danger`. O'lchamlar: `sm` 32px, `md` 40px, `lg` 48px. Radius `--r-md`.
- **Input / Select / Textarea**: balandlik 40px, border `--neutral-300`, fokusda `--brand-500` + 3px `--brand-100` halqa, xatoda `--danger-500` + pastda 13px qizil matn.
- **Table**: sarlavha `--neutral-50` fon + `overline` uslub, qator balandligi 52px, hover `--neutral-50`, zebra YO'Q, pastda pagination.
- **Badge**: `--r-full`, 12px/500, 2px 10px padding. Status ranglari:
  `YANGI`→info, `TASDIQLANGAN`→brand, `YETKAZILGAN`→success, `BEKOR_QILINGAN`→danger,
  `TOLANGAN`→success, `QISMAN`→warning, `TOLANMAGAN`→danger,
  `KIRIM`→success, `CHIQIM`→danger, `KORREKSIYA`→warning.
- **Card**: oq fon, 1px `--border`, `--r-lg`, padding 20px, `--sh-sm`.
- **KPI karta**: ikonka (40×40, rangli yumshoq fon), ustida `caption` label, ostida `display` qiymat, pastda o'zgarish foizi (yashil/qizil).
- **Sidebar**: `--neutral-900` fon, aktiv element `--brand-600` fon + oq matn + `--r-md`, ikonka 20px, matn 14px/500.
- **Modal**: markazda, max-width 560px, `--r-xl`, `--sh-lg`, orqa fon `rgba(2,6,23,.5)`.
- **Toast**: o'ng yuqori, 4 tip (success/warning/danger/info), chap chetida 3px rangli chiziq.

---

## 9. Demo ma'lumotlar (seed) — barcha bosqichlarda bir xil

**Foydalanuvchilar** (parol hammasida `Parol123!`):
| Email | Rol | F.I.Sh |
|---|---|---|
| `admin@binokor.uz` | ADMIN | Alimboyev Jayxun |
| `menejer@binokor.uz` | MENEJER | Qodirova Dilnoza |
| `omborchi@binokor.uz` | OMBORCHI | Toshmatov Bekzod |
| `sotuvchi@binokor.uz` | SOTUVCHI | Karimova Nilufar |

**Kategoriyalar:** Qurilish aralashmalari (Sement, Gips, Qum-shag'al) · G'isht va bloklar (Pishiq g'isht, Gazoblok, Keramzit blok) · Metall buyumlar (Armatura, Profil quvur, Mix) · Yog'och materiallar (Taxta, Brus, Fanera) · Tom yopish (Shifer, Metalloprofil, Soft tom) · Pardozlash (Bo'yoq, Shpaklyovka, Kafel) · Izolyatsiya (Penoplast, Mineral vata) · Sanitariya-tex. (Quvur, Kran, Fitting)

**Omborlar:** `Markaziy ombor` (Toshkent, Sergeli) · `Yunusobod filiali` · `Chilonzor filiali`

**Yetkazib beruvchilar:** `Qizilqum Sement AJ` · `Toshkent Metall Zavodi` · `Angren Gazoblok MChJ` · `Yog'och Savdo MChJ` · `Pardoz Plus MChJ`

**Mahsulotlar:** kamida **40 ta** real qurilish materiali real narxlar bilan. Misollar:
`Sement M400 50kg qop — 48 000 so'm/qop` · `Pishiq g'isht M150 — 1 200 so'm/dona` ·
`Gazoblok 600×300×200 — 28 000 so'm/dona` · `Armatura A500C ⌀12 — 14 500 so'm/m` ·
`Qum (yuvilgan) — 180 000 so'm/m³` · `Shifer 8 to'lqinli — 62 000 so'm/dona`

**Mijozlar:** kamida 15 ta (jismoniy + yuridik, bir nechtasida qarz)
**Sotuvlar:** kamida 30 ta, oxirgi 6 oyga taqsimlangan, turli status va to'lov holati bilan
**Harakatlar:** kamida 80 ta kirim/chiqim yozuvi

---

## 10. Git strategiyasi (evolyutsiyani ko'rsatish uchun)

Har bosqich bir yoki bir nechta mazmunli commit bilan yakunlanadi. Commit formati:

```
<bosqich>(<qism>): <o'zbekcha qisqa izoh>

Masalan:
figma(design-system): rang, shrift va komponent tokenlari qo'shildi
figma(frames): 12 ta sahifa maketi yaratildi
frontend(auth): kirish va ro'yxatdan o'tish sahifalari
backend(orders): sotuv yaratish tranzaksiyasi va qoldiq nazorati
db(schema): 12 jadval, ENUM tiplari va indekslar
```

Teglar: `v0.1-figma` → `v0.2-frontend` → `v0.3-backend` → `v1.0-integratsiya`

---

## 11. Bosqichlar va qabul mezonlari

| Bosqich | Deliverable | Qabul mezoni (tekshiriladi) |
|---|---|---|
| **1. Figma** | `01-figma-dizayn/` | 12 freym HTML, DESIGN-SYSTEM.md, tokens.css + .json, PNG eksport, Figma import qo'llanmasi |
| **2. Frontend** | `02-frontend/` | `npm run build` xatosiz, 12+ sahifa marshruti, responsive, mock API bilan ishlaydi, `npm run lint` toza |
| **3. Backend** | `03-backend/` | `npm run build` xatosiz, Swagger ochiladi, JWT auth, 12 modul CRUD, unit+e2e testlar o'tadi |
| **4. DB + integratsiya** | `04-database/` | `binokor_db` yaratilgan, 12 jadval + FK + indeks, seed yuklangan, frontend↔backend↔DB uchidan-uchiga ishlaydi, ERD, test hisoboti |

> **Qoida:** oldingi bosqich qabul mezonlaridan o'tmaguncha keyingi bosqich boshlanmaydi.

---

## 12. Moslik jadvali (2026-11-15 holatiga, hujjatlashtiruvchi agent qo'shdi)

> **Eslatma:** bu bo'lim yuqoridagi talablarni **o'zgartirmaydi** — faqat 4-bosqich
> qabulidan keyingi ikkinchi evolyutsiya davri (`PROBLEM_FIX_27_10_2026.md`, 25
> vazifa) natijasida talablarning qaysi biri qanday bajarilganini ko'rsatadi.
> Dalil manbasi: `docs/ishlar/HOLAT.md`.

| Talab (shu hujjatdan) | Bajarilganmi | Izoh |
|---|---|---|
| 4-band: Ma'lumotlar modeli — 12 jadval | ✅ keng kengaytirildi | Hozir **23 jadval** (11 yangisi — audit, buyurtma raqami hisoblagichi, birlik konvertatsiyasi, narx darajalari, ta'minotchi fakturalari/to'lovlari, filiallararo ko'chirish, kassa smenasi, fiskal cheklar) |
| 5-band: Biznes-qoidalar (sotuv tranzaksiyasi, qoldiq, to'lov holati, qarz) | ✅ | Barcha qoidalar saqlangan; ustiga qarz limiti (RET-03), FIFO to'lov yopish (RET-04), pul qaytarish yozuvi (RET-08) qo'shildi |
| 6-band: API shartnomasi — javob formati, endpointlar | ✅ asosiy shartnoma buzilmadi | Javob formati (`{data, meta}` / xato obyekti) o'zgarmadi; yangi modullar uchun yangi endpointlar qo'shildi, mavjudlari o'zgarmadi |
| 3-band: 4 rol (ADMIN/MENEJER/OMBORCHI/SOTUVCHI) | ✅ | Ruxsat matritsasi to'liq amalga oshirilgan va ikki marta (B-bo'lim, UX audit) qayta tekshirilgan — `ACCEPTANCE.md` B-bo'limiga qarang |
| 7-band: 12 sahifa (Figma + Frontend) | ✅ o'zgarmadi | Yangi funksiyalar (kassa smenasi, ta'minotchi tafsiloti, filiallararo ko'chirish) mavjud sahifalar ichiga qo'shildi, yangi marshrut sxemasi buzilmadi |
| 8-band: Dizayn tizimi tokenlari | ✅ o'zgarmadi | Yangi UI elementlari (fiskal holat belgisi, kassa smenasi kartasi) mavjud token/komponent naqshlaridan foydalanadi |
| 9-band: Demo ma'lumotlar (40+ mahsulot, 15+ mijoz, 30+ sotuv, 80+ harakat) | ✅ saqlanib qoldi | `binokor_db`: 48 mahsulot / 18 mijoz / 109 sotuv — butun ikkinchi evolyutsiya davomida o'zgarmagan (barcha yangi ish `binokor_test`da) |
| 10-band: Git strategiyasi (bosqichli commit, teglar) | 🟡 qisman | 1-4 bosqich uchun 6 teg mavjud; 25-vazifalik ikkinchi evolyutsiya davri loyiha qoidasiga ko'ra hali **commit qilinmagan** (`docs/ishlar/HOLAT.md`: "Git commit/push qilinmaydi") |
| 11-band: Bosqichlar qabul mezonlari | ✅ 1-4 bosqich uchun to'liq | Ikkinchi evolyutsiya davri uchun alohida qabul mezonlari `docs/ishlar/ACCEPTANCE.md`da belgilangan (bu hujjat qamrovidan tashqari, lekin unga asoslangan) |

**Qo'shimcha, bu hujjatda talab qilinmagan, lekin bajarilgan:** xavfsizlik
(rate-limit, audit jurnali), O'zbekiston soliq talablari (QQS, MXIK, fiskal
operator adapteri), savdo sohasiga xos funksiyalar (o'lchov birligi
konvertatsiyasi, narx darajalari, qarz nazorati, ta'minotchi balansi,
filiallararo ko'chirish, kassa smenasi). Bularning barchasi
`PROBLEM_FIX_27_10_2026.md`dan kelib chiqqan — bu hujjat ularni talab
qilmagan, chunki ular 2026-10-27dagi qo'shimcha auditdan keyin aniqlangan.

### 12.1 Dizayn-moslik audit natijalari (FIGMA-FIX, 2026-11-16)

> 12 freymni amaldagi frontend bilan token darajasida solishtirgan dizayn-moslik
> auditidan keyin **manager qarori bilan qasddan qoldirilgan/moslashtirilgan**
> chetlanishlar — qoida 12-bo'limning yuqoridagi muqaddimasiga ko'ra bu yerda
> hujjatlashtiriladi, jim qoldirilmaydi.

| Soha | Maketda | Amalda | Qaror va sabab |
|---|---|---|---|
| 8-band: narx formati (tor KPI kartalar) | To'liq format (`712 300 000 so'm`) | `StockPage.tsx` ombor-summary kartalarida qisqartirilgan (`formatMoneyShort`, masalan `783,9 mln`) | **Murosa:** tor kartada qisqartirilgan ko'rinish qoladi (funksional asos bor — joy yetarli emas), lekin endi `title` va `aria-label` orqali **to'liq qiymat** majburiy ko'rsatiladi (hover/ekran o'quvchi uchun) |
| 6-band/7-band (02-sahifa): ro'yxatdan o'tish — "Rol", "Ombor" maydonlari | Bor | Yo'q | **Ataylab olib tashlangan (SEC-01):** mijoz o'ziga rol tanlab ADMIN bo'lib ololmasligi uchun; rol serverda belgilanadi, prod ADMIN tasdig'ini kutadi. Freym fayli (1-bosqich tarixiy deliverable) o'zgartirilmagan, kod ham o'zgartirilmagan — faqat shu yerda izohlangan |
| Profil sahifasi: "Ombor" (uy-ombori) selecti | Bor | Yo'q | **Doiradan tashqari:** `users` jadvalida/entity'sida xodimning "uy-ombori" maydoni **umuman yo'q** (faqat teskari `managed_warehouses` — ombor menejerni ko'rsatadi, aksincha emas). Yangi ustun ma'lumotlar modeliga tegishli o'zgarish talab qiladi → backlog: `docs/KELGUSI-BOSQICH.md` |
| Mahsulotlar sahifasi filtri | Ombor bo'yicha filtr | Stok-daraja (KRITIK/KAM/YETARLI) bo'yicha filtr | **Oqilona almashtirish:** ikkinchi evolyutsiya davrida qo'shilgan, ombor emas — qoldiq holati bo'yicha nazorat ustuvor ko'rildi |
| Sotuvlar sahifasi filtri | Xodim (sotuvchi) bo'yicha filtr | To'lov holati bo'yicha filtr + ustunda "Sotuvchi" bor | **Oqilona almashtirish:** to'lov holati RET-04/08 uchun operatsion jihatdan muhimroq; xodim ma'lumoti jadval ustunida saqlanib qoldi |
| Mijozlar sahifasi | — | Qo'shimcha "Narx turi" ustuni | **Yangi funksiya (RET-02):** mijoz toifasiga qarab narx darajasi — maketda yo'q edi, chunki RET-02 2026-10-27dagi qo'shimcha auditdan keyin aniqlangan |
| Kirim-chiqim sahifasi | 2 tugma (Kirim/Chiqim) | 3-chi "Korreksiya" tugmasi qo'shilgan | **Yangi funksiya (RET-07):** inventarizatsiya farqini qayd etish uchun — biznes-qoida 4-band/RET-07ga bog'liq |
| Mahsulot tafsiloti | — | MXIK/IKPU kodi va QQS stavkasi bloki | **Yangi funksiya (POS-04):** O'zbekiston soliq talablari — maketda yo'q edi, qonunchilik talabi sifatida ikkinchi evolyutsiya davrida qo'shildi |
| Boshqaruv paneli: "Kritik qoldiqlar" ro'yxatida ombor nomi | Qisqa nom ("MARKAZIY") | To'liq nom ("Markaziy ombor" va h.k.) | **Kuzatuv, tuzatish shart emas:** ustun allaqachon `truncate` (overflow:hidden + ellipsis) bilan himoyalangan — uzun nom jadval kengligini buzmaydi, faqat vizual farq |

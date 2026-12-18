# 4-bosqich — Ma'lumotlar bazasi va integratsiya

> **Mavzu:** Qurilish materiallarini sotish va ombor hisobini yuritish web ilovasi (BINOKOR)
> **Maqsad:** PostgreSQL bazasini loyihalash, backendni bazaga, frontendni esa backend
> API orqali tizimga ulash va ma'lumot qo'shish / o'qish / tahrirlash / o'chirishni
> amalda tekshirish.

---

## Ma'lumotlar bazasi

| Ko'rsatkich | Qiymat |
|---|---|
| DBMS | PostgreSQL 18 |
| Baza nomi | `binokor_db` (testlar: `binokor_test`) |
| Jadvallar | **33 ta** (minimal talab — 4 ta) |
| Tashqi kalitlar | 62 ta, hammasi indekslangan |
| ENUM tiplari | 7 ta |
| Ko'rinishlar (VIEW) | 7 ta |
| RLS yoqilgan jadvallar | 15 ta |
| Kodlash | UTF-8 |

### Jadvallar va ularning vazifasi

| Guruh | Jadval | Vazifasi |
|---|---|---|
| Foydalanuvchi va do'kon | `users` | Foydalanuvchilar va rollari |
| | `stores` | Do'konlar |
| | `user_stores` | Xodimning do'konga biriktirilishi |
| Ruxsatlar | `permissions` | Ruxsat kodlari katalogi |
| | `role_permissions` | Rolning standart ruxsatlari |
| | `user_permissions` | Xodimga qo'shilgan yoki olib qo'yilgan ruxsat |
| Ma'lumotnoma | `categories` | Kategoriyalar (ierarxik) |
| | `units` | O'lchov birliklari |
| | `unit_conversions` | Birliklar orasidagi koeffitsient |
| | `products` | Qurilish materiallari |
| | `product_prices` | Narx darajalari |
| Ta'minot | `suppliers` | Yetkazib beruvchilar |
| | `supplies` · `supply_items` | Kirim fakturalari va tarkibi |
| | `supplier_payments` | Yetkazib beruvchiga to'lovlar |
| Ombor | `warehouses` | Omborlar va filiallar |
| | `stock` | Qoldiqlar |
| | `stock_movements` | Kirim/chiqim jurnali |
| | `warehouse_transfers` · `warehouse_transfer_items` | Filiallararo ko'chirish |
| Savdo | `customers` | Mijozlar va qarzi |
| | `orders` · `order_items` | Sotuvlar va tarkibi |
| | `order_number_counters` | Sotuv raqami hisoblagichi |
| | `payments` | To'lov va pul qaytarish |
| | `cash_shifts` | Kassa smenalari |
| | `fiscal_receipts` | Fiskal chek urinishlari |
| Nazorat | `audit_logs` | Audit jurnali |

### Do'konlarni ajratish (RLS)

`store_isolation` siyosati faqat cheklangan `binokor_app` roli uchun ta'sir qiladi: baza
egasi yoki superuser RLS ni chetlab o'tadi, shuning uchun ilova `DB_APP_USER=binokor_app`
bilan ulanishi shart. `audit_logs` da `store_id` bor, lekin RLS ataylab yoqilmagan.

### ER diagramma

> Diagramma manbalari (`erd.mmd`, `erd.html`) 33 jadval va 73 tashqi kalit bo'yicha qayta yaratilgan; `erd.png` rasmi hali eski (28/62) — uni `erd.html` dan qayta olish kerak; u `sql/01-schema.sql` dan
> `python3 04-database/erd/generate-erd.py` bilan yaratiladi. `erd.png` — `erd.html` ning
> brauzerdagi tasviri.

![ER diagramma](erd/erd.png)

Manba fayllar: [`erd/erd.mmd`](erd/erd.mmd) (Mermaid) · [`erd/erd.html`](erd/erd.html) (brauzerda ko'rish)

---

## SQL fayllar

| Fayl | Tavsifi |
|---|---|
| [`sql/01-schema.sql`](sql/01-schema.sql) | To'liq sxema: jadvallar, ENUM tiplari, cheklovlar, tashqi kalitlar |
| [`sql/02-indexes.sql`](sql/02-indexes.sql) | Unumdorlik indekslari |
| [`sql/03-views.sql`](sql/03-views.sql) | Hisobot va nazorat ko'rinishlari |
| `sql/04-…` — `sql/30-…` | Eski o'rnatishni yangilash migratsiyalari (mazmuni `01–03` da ham bor) |
| [`reset-test-db.sh`](reset-test-db.sh) | `binokor_test` ni o'chirib qayta yaratadi (nom qattiq yozilgan) |

**Yangilash:** avval `pg_dump` bilan zaxira oling, so'ng faqat hali qo'llanmagan fayllarni
raqam tartibida qo'llang. Toza bazaga `04–33` qo'llanmaydi.

### Nega alohida indeks fayli kerak bo'ldi

PostgreSQL birlamchi kalit va `UNIQUE` cheklovlarni avtomatik indekslaydi, lekin
**tashqi kalit ustunlarini indekslamaydi**. 4-bosqichda **16 ta indekssiz tashqi
kalit** aniqlandi. Bu ikki muammoga olib keladi:

1. **JOIN sekinlashadi** — masalan bitta mijozning sotuvlarini topish uchun butun
   `orders` jadvali ko'rib chiqilardi.
2. **O'chirish sekinlashadi** — ota yozuvni o'chirishdan oldin PostgreSQL bog'langan
   bolalarni qidiradi; indeks bo'lmasa bu to'liq skanerlash.

Bundan tashqari qo'shilgan:

- **Qo'shma indekslar** — tez-tez birga ishlatiladigan ustunlar uchun
  (`stock_movements(warehouse_id, created_at DESC)` kabi)
- **Qisman (partial) indeks** — faqat kritik qoldiqli qatorlar uchun
- **Trigram indekslar** (`pg_trgm`) — `ILIKE '%matn%'` qidiruvini tezlashtiradi.
  Oddiy B-tree indeks bunday shartga yordam bermaydi, chunki naqsh `%` bilan boshlanadi.

### Ko'rinishlar (VIEW)

`v_stock_overview` · `v_critical_stock` · `v_orders_detail` · `v_customer_debt` ·
`v_monthly_sales` · `v_top_products` · **`v_stock_consistency`**

Oxirgisi — **nazorat ko'rinishi**. U loyihaning eng muhim invariantini tekshiradi:
ombor qoldig'i harakatlar jurnaliga mos kelishi kerak. Agar u birorta qator
qaytarsa, demak qayerdadir qoldiq harakatsiz o'zgartirilgan.

```sql
SELECT * FROM v_stock_consistency;   -- bo'sh bo'lishi kerak
```

---

## Noldan tiklash

```bash
# 1. Bazani yaratish
createdb -h 127.0.0.1 -U postgres binokor_db

# 2. Sxema, indekslar va ko'rinishlar. APP_PASSWORD — `binokor_app` roli paroli
psql -h 127.0.0.1 -U postgres -d binokor_db -v app_password="${APP_PASSWORD:?APP_PASSWORD ni o'rnating}" -f 04-database/sql/01-schema.sql
psql -h 127.0.0.1 -U postgres -d binokor_db -f 04-database/sql/02-indexes.sql
psql -h 127.0.0.1 -U postgres -d binokor_db -f 04-database/sql/03-views.sql

# 3. Demo ma'lumotlar (avval 03-backend/.env to'ldiriladi)
cd 03-backend && npm install && npm run build && npm run seed -- --force
```

> Bazada ma'lumot bo'lsa `seed` rad etadi; ataylab o'chirib qayta yozish:
> `--force --wipe=<baza nomi>`.
>
> `DB_SYNCHRONIZE=true` ni ishlatmang: TypeORM entity'da e'lon qilinmagan indekslarni
> o'chirib yuboradi. Sxema faqat SQL fayllar bilan yaratiladi.

---

## Integratsiya

```
┌──────────────┐    HTTP/REST     ┌──────────────┐    TypeORM     ┌──────────────┐
│   Frontend   │ ───────────────► │   Backend    │ ─────────────► │  PostgreSQL  │
│  React 19    │  /api/v1/...     │  NestJS 12   │   SQL          │      18      │
│  :5173       │ ◄─────────────── │  :3000       │ ◄───────────── │   :5432      │
└──────────────┘  {data, meta}    └──────────────┘                └──────────────┘
```

2-bosqichda frontend **MSW mock API** bilan ishlagan edi. Mock API brief
6-bo'limidagi shartnomaga aynan amal qilgani uchun, haqiqiy backendga o'tish
uchun bitta o'zgaruvchi yetarli:

```bash
# 02-frontend/.env
VITE_USE_MOCK=false
```

4-bosqichda bu o'tish frontend kodiga **bitta qator ham o'zgarishsiz** amalga oshdi.

### Ishga tushirish tartibi

```bash
# 1-terminal: backend
cd 03-backend && npm run start:dev

# 2-terminal: frontend
cd 02-frontend && npm run dev
```

| Manzil | Tavsif |
|---|---|
| <http://localhost:5173> | Ilova |
| <http://localhost:3000/api/v1> | REST API |
| <http://localhost:3000/api/docs> | Swagger |

### Demo hisoblar

| Rol | Email | Parol |
|---|---|---|
| Administrator | `admin@binokor.uz` | `Parol123!` |
| Menejer | `menejer@binokor.uz` | `Parol123!` |
| Omborchi | `omborchi@binokor.uz` | `Parol123!` |
| Sotuvchi | `sotuvchi@binokor.uz` | `Parol123!` |

---

## Testlash

Integratsiya skripti darvoza orqali yuritiladi, u `binokor_test` ni tayyorlaydi va serverni
shu bazaga ulaydi (3000-port bo'sh bo'lishi kerak):

```bash
./tekshiruvlar.sh --integratsiya 1
```

`testlar/integratsiya-test.py` ning standart bazasi — `binokor_test`. Skript birorta yozishdan
oldin ikki narsani tekshiradi va mos kelmasa so'rov yubormasdan to'xtaydi:

1. `PG_DB` oddiy baza nomi bo'lishi va unda `test` so'zi uchrashi shart.
2. 3000-portdagi server aynan shu bazaga ulangan bo'lishi shart. Skript buni ochiq, faqat o'qiladigan
   `GET /api/v1/health/database` dan oladi (`current_database()`). Endpoint `NODE_ENV=production`
   da 404 qaytaradi, shuning uchun production serveriga qarshi skript yurmaydi. Eski build yoki
   javob bermagan server ham rad etiladi.

> ⚠️ Serverni test bazasida ko'taring: `DB_NAME=binokor_test npm run start:dev`. `.env` dagi
> `binokor_db` bilan ko'tarilgan server bo'lsa skript to'xtaydi. Baribir uni `tekshiruvlar.sh`
> orqali yuriting, u hamma narsani o'zi tayyorlaydi.

Himoyaning tekshiruvi (server ham, baza ham kerak emas; HTTP va `psql` soxta). Darvoza uni
`--integratsiya` bosqichi oldidan o'zi yuritadi:

```bash
python3 04-database/testlar/test_db_guard.py
```

[`hisobotlar/`](hisobotlar/) dagi fayllar 4-bosqich (2026-10-14, 37/37) natijasi. Hozir
skriptda 174 ta tekshiruv bor.

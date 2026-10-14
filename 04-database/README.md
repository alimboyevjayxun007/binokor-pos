# 4-bosqich — Ma'lumotlar bazasi va integratsiya

> **Mavzu:** Qurilish materiallarini sotish va ombor hisobini yuritish web ilovasi (BINOKOR)
> **Maqsad:** PostgreSQL bazasini loyihalash, backendni bazaga, frontendni esa backend
> API orqali tizimga ulash va ma'lumot qo'shish / o'qish / tahrirlash / o'chirishni
> amalda tekshirish.

---

## Ma'lumotlar bazasi

| Ko'rsatkich | Qiymat |
|---|---|
| DBMS | PostgreSQL 18.6 |
| Baza nomi | `binokor_db` |
| Jadvallar | **12 ta** (minimal talab — 4 ta) |
| Tashqi kalitlar | 17 ta |
| ENUM tiplari | 7 ta |
| Indekslar | 53 ta |
| Ko'rinishlar (VIEW) | 7 ta |
| Kodlash | UTF-8 |

### Jadvallar va ularning vazifasi

| Jadval | Vazifasi | Asosiy bog'lanishlari |
|---|---|---|
| `users` | Tizim foydalanuvchilari va rollari | → orders, payments, stock_movements, warehouses |
| `categories` | Mahsulot kategoriyalari (ierarxik) | → o'ziga (parent_id), products |
| `units` | O'lchov birliklari | → products |
| `suppliers` | Yetkazib beruvchilar | → products |
| `warehouses` | Omborlar va filiallar | → stock, stock_movements, orders |
| `products` | Qurilish materiallari | ← categories, units, suppliers |
| `stock` | Ombor qoldiqlari | products ↔ warehouses ko'prigi |
| `stock_movements` | Kirim/chiqim jurnali | ← products, warehouses, users |
| `customers` | Mijozlar va ularning qarzi | → orders |
| `orders` | Sotuvlar | ← customers, warehouses, users |
| `order_items` | Sotuv tarkibi | ← orders, products |
| `payments` | To'lovlar | ← orders, users |

### ER diagramma

![ER diagramma](erd/erd.png)

Manba fayllar: [`erd/erd.mmd`](erd/erd.mmd) (Mermaid) · [`erd/erd.html`](erd/erd.html) (brauzerda ko'rish)

---

## SQL fayllar

| Fayl | Tavsifi |
|---|---|
| [`sql/01-schema.sql`](sql/01-schema.sql) | To'liq sxema: jadvallar, ENUM tiplari, cheklovlar, tashqi kalitlar |
| [`sql/02-indexes.sql`](sql/02-indexes.sql) | Unumdorlik indekslari |
| [`sql/03-views.sql`](sql/03-views.sql) | Hisobot va nazorat ko'rinishlari |

### Nega alohida indeks fayli kerak bo'ldi

PostgreSQL birlamchi kalit va `UNIQUE` cheklovlarni avtomatik indekslaydi, lekin
**tashqi kalit ustunlarini indekslamaydi**. Loyihada **16 ta indekssiz tashqi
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

# 2. Sxema, indekslar va ko'rinishlar
psql -h 127.0.0.1 -U postgres -d binokor_db -f 04-database/sql/01-schema.sql
psql -h 127.0.0.1 -U postgres -d binokor_db -f 04-database/sql/02-indexes.sql
psql -h 127.0.0.1 -U postgres -d binokor_db -f 04-database/sql/03-views.sql

# 3. Demo ma'lumotlar
cd 03-backend && npm run seed -- --force
```

> Sxemani TypeORM ham avtomatik yarata oladi (`DB_SYNCHRONIZE=true`). SQL fayllar
> hujjat sifatida va boshqa muhitda tiklash uchun saqlanadi.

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

Frontend kodiga **bitta qator ham o'zgarish kiritilmadi**.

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

Test natijalari: [`hisobotlar/`](hisobotlar/)

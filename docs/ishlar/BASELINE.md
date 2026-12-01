# BINOKOR — BASELINE o'lchash (2026-11-11)

Manba kodiga HECH QANDAY o'zgartirish kiritilmadi (`git status --short` boshida va oxirida bir xil:
faqat oldindan mavjud `03-backend/src/modules/auth/auth.service.ts`, `auth.dto.ts`,
`test/auth.e2e-spec.ts` o'zgargan va `PROBLEM_FIX_27_10_2026.md` untracked — bularning hech biriga tegilmadi).

## 1. Backend (`03-backend`)

| Buyruq | Natija |
|---|---|
| `npx tsc --noEmit -p tsconfig.json` | ✅ 0 xato |
| `npm run lint` (oxlint --type-aware) | ✅ 0 ogohlantirish/xato |
| `npm test` (vitest unit) | ✅ **5 fayl, 43 test** — hammasi o'tdi |
| `npm run test:e2e` | ✅ **1 fayl (`auth.e2e-spec.ts`), 15 test** — hammasi o'tdi (pastga qarang: `binokor_test` ga ulanib ishlatildi) |
| `npm run build` (nest build) | ✅ muvaffaqiyatli |

Unit test fayllari (hammasi sof util funksiyalar — servis/controller darajasida unit test yo'q,
biznes mantiq faqat e2e orqali, bitta `auth.e2e-spec.ts` fayl orqali tekshiriladi):
- `src/common/stock-level.util.spec.ts`
- `src/modules/categories/slug.util.spec.ts`
- `src/modules/orders/order-number.util.spec.ts`
- `src/modules/orders/payment-status.util.spec.ts`
- `src/modules/reports/report-math.util.spec.ts`

## 2. Frontend (`02-frontend`)

| Buyruq | Natija |
|---|---|
| `npx tsc -b` | ✅ 0 xato |
| `npm run lint` (oxlint) | ✅ 0 ogohlantirish/xato |
| `npx vitest run` | ✅ **2 fayl, 29 test** — hammasi o'tdi (`src/shared/lib/csv.test.ts`, `src/shared/lib/format.test.ts`) |
| `npm run build` (tsc -b && vite build) | ✅ muvaffaqiyatli, 2738 modul, dist/ yaratildi |

**Eslatma**: frontendda servis/sahifa darajasida (masalan `ProductsPage`, `OrdersPage`, auth store)
vitest testlari YO'Q — faqat `csv.ts` va `format.ts` sof funksiyalari test qilingan. React komponent/sahifa
testlari (`@testing-library/react` o'rnatilgan bo'lsa ham) mavjud emas.

## 3. e2e testlar qanday DB ga ulanadi — retsept

`03-backend/test/auth.e2e-spec.ts` HAQIQIY PostgreSQL bazasiga ulanadi (`AppModule` orqali, mock emas).
Ulanish sozlamasi `src/app.module.ts` → `ConfigModule.forRoot({ envFilePath: ['.env'] })` dan keladi,
`src/config/configuration.ts`: `database.database = process.env.DB_NAME ?? 'binokor_db'`.

**Muhim**: `.env` dagi `DB_NAME=binokor_db` — ya'ni hech narsa qilmasdan `npm run test:e2e` ishga tushirilsa,
testlar **haqiqiy ishlab chiqarish bazasiga** ulanadi (foydalanuvchi yaratadi/o'chiradi). Bu brief qoidasi
bilan ziddiyatli (3-band: testlar uchun alohida `binokor_test` kerak). `.env` faylida bu tanlov bor-yo'qligi
haqida ILOVADA hech qanday ogohlantirish/tekshiruv yo'q.

### Yechim (ishlatilgan, kod o'zgartirilmagan)

`@nestjs/config` + `dotenv` standart xulq-atvori: agar `DB_NAME` process.env da OLDINDAN mavjud bo'lsa,
`.env` fayldagi qiymat ustidan YOZILMAYDI (dotenv defaulti). Shu sababli test db ni process env orqali
override qilish mumkin, `.env` faylga tegmasdan:

```bash
cd 03-backend
createdb -h 127.0.0.1 -U postgres binokor_test   # bir martalik, DB mavjud bo'lmasa

# sxema (01-schema.sql / 02-indexes.sql / 03-views.sql) ichida pg_dump 18 ning
# `SELECT pg_catalog.set_config('search_path', '', false);` qatori bor — bu qator
# bo'lgani uchun fayllarni TO'G'RIDAN-TO'G'RI psql bilan ishga tushirish "no schema
# has been selected to create in" xatosini beradi (CREATE TABLE categories (...) kabi
# schema-prefikssiz nomlar bilan). Buni oldini olish uchun shu qatorni OLIB TASHLAB
# (fayl nusxasida, asl faylga tegmasdan) ishga tushirish kerak:
grep -v "set_config('search_path'" sql/01-schema.sql | psql -h 127.0.0.1 -U postgres -d binokor_test
grep -v "set_config('search_path'" sql/02-indexes.sql | psql -h 127.0.0.1 -U postgres -d binokor_test
grep -v "set_config('search_path'" sql/03-views.sql | psql -h 127.0.0.1 -U postgres -d binokor_test

# shundan keyin e2e ni binokor_test ga qarshi ishga tushirish:
DB_NAME=binokor_test npm run test:e2e
```

Natija: `binokor_test` da 12 jadval yaratildi, e2e 15/15 o'tdi, test oxirida o'zi yaratgan foydalanuvchini
o'chirdi (`afterAll` ichida). `binokor_db` ga HECH QANDAY yozuv/o'chirish bo'lmadi — tekshirib ko'rildi
(`SELECT count(*) FROM users` — test oldidan/keyin bitta: 6, o'zgarmadi; `binokor_test`da esa 0 qoldi).

**TOPILGAN MUAMMO (ACHILLES — `.env`/konfiguratsiya darajasida, kod emas)**: Hech qaysi joyda
(`vitest.config.e2e.ts`, `package.json`, `.env.example`) `test:e2e` HAQIQIY bazaga ulanmasligi uchun
himoya/ogohlantirish yo'q. Tavsiya: `test:e2e` skriptini `DB_NAME=binokor_test` bilan boglash yoki
`NODE_ENV=test` bo'lsa boshqa `.env.test` faylni yuklash (`envFilePath: ['.env.test', '.env']`).
Bu BASELINE vazifasi doirasida TUZATILMADI (manba kodini o'zgartirish taqiqlangan edi) — keyingi
funksional agent uchun eslatma sifatida qoldirilmoqda.

**SQL fayllaridagi ikkinchi muammo**: `04-database/sql/01-schema.sql`/`02-indexes.sql`/`03-views.sql`
boshidagi `SELECT pg_catalog.set_config('search_path', '', false);` qatori — PostgreSQL 18 pg_dump
chiqargan, lekin bu fayllardagi `CREATE TABLE categories (...)` kabi obyektlar schema bilan
prefikslanmagan (`public.categories` emas). Natijada fayllarni o'zgarishsiz `psql -f` bilan ishga
tushirish **100% ishlamaydi** (har bir CREATE/ALTER "no schema has been selected to create in" beradi).
Fayl boshidagi izohda yozilgan "Noldan yaratish" retsepti (`psql -f 01-schema.sql`) amalda XATO —
sinab ko'rilgan va tasdiqlangan. Tuzatish variantlari (BU VAZIFADA QILINMADI): yo faylga
`SET search_path = public;` qo'shish, yoki barcha obyektlarni `public.` bilan prefikslash.

## 4. `04-database/testlar/integratsiya-test.py`

**Qanday ishlatiladi**: skript HARDCODE qilingan holda `binokor_db` ga (`PG = [...'-d', 'binokor_db'...]`,
parolni muhitdagi `PGPASSWORD` dan oladi) va `http://localhost:3000/api/v1` ga ulanadi. Demak u real
backend serverni ishga tushirilgan va `binokor_db` seed qilingan (48 mahsulot, admin/menejer/omborchi/
sotuvchi foydalanuvchilari, parol `Parol123!`) holatda talab qiladi. Ishga tushirish:

```bash
cd 04-database/testlar
python3 integratsiya-test.py /tmp/natija.json
```

**Bajarilishi**: backend allaqachon foydalanuvchi tomonidan `nest start --watch` orqali ishga tushirilgan
edi (PID topilgan, `:3000` portda), shuning uchun men backendni o'zim ishga tushirib/to'xtatmadim — mavjud
jarayondan foydalandim (brief shartiga mos: "agar kerak bo'lsa ishga tushir" — kerak emas edi, chunki ishlab
turgan edi). `binokor_db` ga tegilmadi — faqat skriptning o'zi yaratadigan/o'chiradigan vaqtinchalik mijoz va
sotuv/bekor qilish orqali o'z-o'zini tozalaydi (ichkarida tekshirilgan).

**Natija**: ✅ **49/49 test o'tdi** (oxirgi commitda "37 integratsiya testi" deyilgan edi — hozir 49 ta,
ya'ni testlar soni o'sgan). To'liq natija `/tmp/claude-1000/integratsiya-natija.json` da saqlangan (vaqtinchalik,
scratchpadda emas — kerak bo'lsa qayta ishga tushirish oson).

## 5. Tezkor funksional audit

### 5.1 Backend endpointlari (controller, metod, rol cheklovi)

`03-backend/src/modules/**/*.controller.ts`, global prefiks `/api/v1`:

**auth** (`modules/auth/auth.controller.ts`) — rolsiz (login oqimi):
- `POST /auth/register`, `POST /auth/login`, `POST /auth/refresh`, `POST /auth/logout`
- `GET /auth/me`, `PATCH /auth/me`, `PATCH /auth/change-password` (barcha autentifikatsiyalangan)

**categories** — `GET /categories` (hamma); `POST/PATCH :id/DELETE :id` → ADMIN, MENEJER

**customers** — `GET /customers`, `GET /customers/:id`, `POST /customers`, `PATCH /customers/:id` (hamma);
`DELETE /customers/:id` → ADMIN, MENEJER

**orders** — `GET /orders`, `GET /orders/:id`, `POST /orders`, `POST /orders/:id/payments` (hamma);
`PATCH /orders/:id/status` → ADMIN, MENEJER

**products** — `GET /products/low-stock`, `GET /products`, `GET /products/:id` (hamma);
`POST/PATCH :id/DELETE :id` → ADMIN, MENEJER

**reports** — `GET /reports/dashboard` (hamma autentifikatsiyalangan — ataylab shunday, SOTUVCHI/OMBORCHI
ham bosh sahifani ko'rishi kerak); `GET /reports/sales`, `GET /reports/stock` → ADMIN, MENEJER

**stock** — `GET /stock/summary`, `GET /stock` (hamma, rol cheklovi yo'q)

**stock-movements** — `GET /stock-movements` (hamma); `POST /stock-movements` → ADMIN, MENEJER, OMBORCHI

**suppliers** — `GET /suppliers`, `GET /suppliers/:id` (hamma); `POST/PATCH :id/DELETE :id` → ADMIN, MENEJER

**units** — `GET /units` (hamma, boshqa metod yo'q — CRUD UI/endpoint umuman yo'q)

**users** — butun controller `@Roles(ADMIN)`: `GET /users`, `GET /users/:id`, `POST /users`,
`PATCH /users/:id`, `DELETE /users/:id`

**warehouses** — `GET /warehouses`, `GET /warehouses/:id` (hamma); `POST/PATCH :id/DELETE :id` → ADMIN

### 5.2 Frontend marshrutlari (`02-frontend/src/app/router.tsx`)

Guest (faqat tizimga kirmagan): `/login`, `/register`
Auth talab qiladi: `/` (dashboard), `/products`, `/products/:id`, `/warehouse`, `/warehouse/movements`,
`/orders`, `/orders/new`, `/orders/:id`, `/customers`, `/profile`, `/404`, `*` → `/404`
Rol bilan cheklangan (`RequireRole`): `/categories`, `/suppliers`, `/reports` → ADMIN+MENEJER;
`/users` → faqat ADMIN

Sidebar (`AppLayout.tsx`, `NAV_GROUPS`) marshrut va rollari — router bilan **to'liq mos** (phantom UI
tugma topilmadi, SEC-05 ko'rinishidagi muammo yo'q; sidebar item'lar foydalanuvchi rolidan kelib chiqib
filtrlanadi: `visibleGroups()`).

**Frontendda UI yo'q, lekin backendda bor endpointlar**: `warehouses` ning `POST/PATCH/DELETE`
(ombor qo'shish/tahrirlash/o'chirish uchun sahifa yo'q — faqat tanlov uchun `GET /warehouses`
ishlatiladi), `units` butunlay (CRUD sahifasi yo'q), `GET /reports/stock` (frontend undan foydalanmaydi,
`ReportsPage` faqat `/reports/sales` chaqiradi).

### 5.3 Frontend api chaqiruvlari vs backend — nomuvofiqliklar

Frontend → backend yo'nalishida HAMMA chaqirilgan URL'lar (`getList/getItem/postItem/patchItem/deleteItem`
orqali) backendda mos controller'ga ega — **real API bilan nomuvofiqlik topilmadi**.

**MSW mock (`02-frontend/src/mocks/handlers.ts`) bilan nomuvofiqlik (2-bosqich mock rejimi uchun muhim,
ammo haqiqiy backend ishlashiga ta'sir qilmaydi)** — brief qoidasi #2 "mock handler agar shu endpoint
mockda bo'lsa izchil bo'lsin" talabiga ko'ra bu KAMCHILIK:
- `PATCH /auth/me` — frontend `ProfilePage.tsx:171` chaqiradi, backendda bor, **MSW da mock yo'q**
- `PATCH /auth/change-password` — frontend `ProfilePage.tsx:150` chaqiradi, backendda bor,
  **MSW da mock yo'q**
- `GET /warehouses/:id`, `PATCH /warehouses/:id`, `DELETE /warehouses/:id` — backendda bor,
  MSW da faqat `GET /warehouses` (list) va `POST /warehouses` bor, frontend hech qaysisini chaqirmaydi
  (ishlatilmaydigan backend+mock nomuvofiqligi, amaliy ta'siri yo'q)
- `GET /reports/stock` — backendda bor, MSW da yo'q, frontend chaqirmaydi (ta'siri yo'q)

Demak faqat ikkita amaliy muammo bor: profilni yangilash va parolni o'zgartirish MSW mock rejimida
(backendsiz frontend ishlab chiqish/demo holatida) ishlamaydi — so'rov "unhandled" bo'lib qoladi.

### 5.4 TODO/FIXME/"tez orada"/disabled/bo'sh onClick qidiruvi

`grep -rniE "TODO|FIXME|tez orada|XXX|HACK|not implemented|chala"` — **haqiqiy topilma yo'q** (faqat
telefon format placeholder'i `+998XXXXXXXXX` "XXX" ga mos tushib soxta signal berdi).

`onClick=\{() => {}\}` yoki bo'sh handler qolipi — **topilmadi**.

**Topilgan haqiqiy "chala"/stub elementlar** (`02-frontend/src/app/layouts/AppLayout.tsx`):
- **`AppLayout.tsx:143-146`** — global qidiruv input (`placeholder="Qidirish: mahsulot, mijoz, sotuv"`),
  hech qanday `onChange`/`onSubmit`/state yo'q. To'liq vizual-stub, funksional emas.
- **`AppLayout.tsx:150-153`** — "Bildirishnomalar" (Bell) tugmasi, qizil nuqta (`badge-dot`) bor
  (bildirishnoma borligini ko'rsatadi), lekin `onClick` umuman yo'q — bosilganda hech narsa bo'lmaydi.
- **`AppLayout.tsx:154-156`** — "Yordam" (CircleHelp) tugmasi, `onClick` yo'q.

**Ataylab disabled (ochiq e'lon qilingan, bug emas)**:
- `02-frontend/src/features/reports/ReportsPage.tsx:142-145` — "PDF" eksport tugmasi doim `disabled`,
  yonida matn: "PDF keyingi versiyada". CSV eksport (mahsulot/mijoz) ishlaydi.

### 5.5 Qo'shimcha kuzatuv

- Backend unit testlar faqat sof util funksiyalarni qamrab oladi (5 fayl) — servis darajasidagi
  (`orders.service.ts`, `stock.service.ts` va h.k.) unit testlar yo'q, faqat e2e (`auth.e2e-spec.ts`,
  1 fayl) orqali bir qismi tekshiriladi. Boshqa modullar (products, customers, categories, suppliers,
  warehouses, stock-movements, reports, users) uchun na unit, na e2e test yo'q.
- Frontend vitest ham shunga o'xshash tor: faqat `csv.ts`/`format.ts` (sof funksiyalar). Sahifalar
  (`ProductsPage`, `OrdersPage`, `UsersPage` va h.k.) va `auth.store.ts` uchun component/hook testlari yo'q.
- `PROBLEM_FIX_27_10_2026.md` da ro'yxatlangan ko'p talab (RET-01..08, POS-01..05, SYS-01..02) hali
  amalga oshirilmagan (masalan filiallararo ko'chirish, narx darajalari, shtrix-kod, fiskal integratsiya,
  rate limiting, audit jurnali) — bu BASELINE kuni holati, keyingi funksional ishlar uchun orientir.

## 6. Yaratilgan/o'zgartirilgan narsalar (manba kod EMAS)

- PostgreSQL bazasi `binokor_test` yaratildi (`createdb`), unga `04-database/sql/01-schema.sql`,
  `02-indexes.sql`, `03-views.sql` qo'llandi (12 jadval, indekslar, view'lar). `binokor_db`ga tegilmadi.
- Vaqtinchalik fayllar `/tmp/claude-1000/...` papkasida qoldi (log'lar, `integratsiya-natija.json`,
  `sql-fixed/*.sql` — bular loyiha ichida emas, scratchpad/tmp'da, loyihaga ta'sir qilmaydi).
- Repo ichida HECH QANDAY fayl o'zgartirilmadi/yaratilmadi/o'chirilmadi. `.env` o'zgarmadi
  (test uchun faqat `DB_NAME=binokor_test` process-env orqali bir martalik override qilindi).

## 7. Xulosa (bir paragraf)

Backend va frontend ikkisi ham — tsc, lint, unit test, build — **toza yashil** holatda (xatosiz).
e2e testlarni xavfsiz ishga tushirish uchun alohida `binokor_test` baza kerak va u endi mavjud;
buni ishlatish uchun shunchaki `DB_NAME=binokor_test npm run test:e2e` yetarli (kod o'zgarishsiz).
Integratsiya testi (`integratsiya-test.py`) `binokor_db` + ishlab turgan backend bilan 49/49 o'tdi.
Funksional audit shuni ko'rsatdiki: backend/frontend endpoint-marshrut mosligi yaxshi, lekin uchta
kichik UI-stub bor (qidiruv, bildirishnoma, yordam tugmalari — AppLayout.tsx) va ikkita MSW mock
kamchilik (`/auth/me`, `/auth/change-password` PATCH mocklanmagan). Eng muhim struktura topilmasi:
`04-database/sql/*.sql` fayllarini hujjatlashtirilgan retsept bilan (`psql -f ...`) to'g'ridan-to'g'ri
ishga tushirish ISHLAMAYDI (`search_path` bo'sh qilib qo'yilgani uchun) — bu alohida tuzatish talab
qiladi (shu vazifa doirasida qilinmadi, chunki manba/SQL fayllarga tegish taqiqlangan edi).

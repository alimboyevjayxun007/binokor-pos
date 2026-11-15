# BINOKOR — Qabul mezonlari (ACCEPTANCE.md)

**Muallif:** Soha mutaxassisi agent — qurilish mollari savdosi (15 yillik amaliyot) +
O'zbekiston shaxsiy ma'lumotlar (O'RQ-547) va soliq (QQS 12%, MXIK/IKPU, onlayn-NKM) me'yorlari.
**Sana:** 2026-11-11. Kod **o'zgartirilmagan** — faqat o'qildi.
**Manbalar:** `PROBLEM_FIX_27_10_2026.md`, `docs/LOYIHA-BRIEF.md`, `docs/tahlil/00..04-*.md`,
`03-backend/src/**`, `02-frontend/src/**`, `04-database/sql/01-schema.sql`.

> **PROBLEM_FIX_27_10_2026.md ga kiritilgan 4 ta tuzatish** (real amaliyotga mos emas edi,
> hujjatning o'zida sabab bilan tuzatildi):
> 1. **SEC-01** — "`/auth/register`ni o'chirish" `LOYIHA-BRIEF.md`dagi majburiy `/register`
>    sahifasi bilan ziddiyat qildi → endpoint ochiq qoladi, lekin yangi hisob
>    `is_active=false` bilan yaratiladi, ADMIN tasdiqlaydi.
> 2. **DAT-03** — global `SEQUENCE` yillik "000001dan qaytadan boshlash" qoidasini
>    (`order-number.util.ts`) buzardi → yil bo'yicha `order_number_counters` + atomik `UPSERT`.
> 3. **RET-01** — `from_unit_id/to_unit_id` juftlik modeli 3+ birlikda kombinatorika beradi →
>    `base_unit_id` + bitta `factor_to_base` ustunli `unit_conversions`.
> 4. **RET-08** — "manfiy to'lov yozuvi" `payments.amount CHECK (amount>0)` ni buzardi →
>    `payments.type` (`TOLOV`/`QAYTARISH`), `amount` doim musbat.
>
> Quyidagi mezonlar shu tuzatilgan yechimlarga asoslanadi.

## 0. Qanday o'qiladi
- Har bir ID: **Maqsad** → **Qabul mezonlari** → **Chekka holatlar** → **Testlar**.
- Status joriy kod holatini bildiradi: 🔴 ishlanmagan / 🟡 qisman / 🟢 ishlangan+test bilan.
- Test joylari: backend `03-backend/test/*.e2e-spec.ts` + `*.spec.ts` (unit); frontend
  `*.test.tsx`; tarmoqlararo — `04-database/testlar/integratsiya-test.py` (yangi bo'lim qo'shiladi).
- Rol tartibi doim: **ADMIN, MENEJER, OMBORCHI, SOTUVCHI** (`docs/LOYIHA-BRIEF.md` 3-bo'lim).

---

# A. REAL (PRODUCTION) REJIM

## A-1. MSW mocklari faqat dev/test uchun
**Holati:** 🔴 — `main.tsx`: `VITE_USE_MOCK !== 'false'` → **default `true`**. `.env.production`
fayli yo'q, demak hozirgi holatda production build ham MSW'ni ishga tushiradi.

**Maqsad:** Real do'konda sotuvchi brauzer xotirasidagi soxta ma'lumot bilan sotuv qilib
yuborishi mumkin emas — kassa/ombor orasida tузатиб bo'lmas nomuvofiqlik yaratadi.

**Qabul mezonlari:**
- Kod default'i teskarisiga o'girilsin: `VITE_USE_MOCK === 'true'` → shart **faqat ochiq
  yoqilganda** ishga tushsin (hozirgi `!== 'false'` xavfli-default o'rniga).
- `.env.production` qo'shilsin, `VITE_USE_MOCK=false` aniq yozilgan.
- Production `dist/assets/*.js`da `msw`/`mockServiceWorker` satrlari **bo'lmasin**
  (`import.meta.env.PROD` bilan bog'lab, build-time "dead code" sifatida chiqarib tashlansin).
- Dev rejim (`npm run dev`) avvalgidek MSW bilan ishlaydi — regress yo'q.

**Chekka holatlar:** `.env.production` unutilsa ham kod-default xavfsiz (`false`) qolsin;
CI pipeline `VITE_USE_MOCK` export qilmasa build fail-fast bo'lsin.

**Testlar:** build-tekshiruv skripti (`dist` ichida mock izi yo'qligini tasdiqlaydi);
`main.tsx` uchun unit test — `PROD=true` + `VITE_USE_MOCK` yo'q holatda `startMockServer`
chaqirilmaydi.

## A-2. Backend production konfiguratsiyasi
**Holati:** 🟡 — JWT sirlari Joi `required()` bilan himoyalangan (yaxshi), lekin
`configuration.ts`dagi `?? 'binokor-dev-secret'` fallbacklari xavfli "o'lik kod" sifatida
qolgan. Helmet, swagger/demo-parol yashirish, `DB_SYNCHRONIZE` prod-taqig'i — **yo'q**.

**Maqsad:** Standart/taxmin qilinadigan sir, ochiq Swagger'dagi demo parol
(`main.ts`: `"admin@binokor.uz / Parol123!"` literal yozilgan) va himoyasiz HTTP
sarlavhalari — birinchi kunidanoq buzg'unchiga yo'l ochadi.

**Qabul mezonlari:**
1. `configuration.ts`dagi `?? 'binokor-dev-secret'`/`refresh-secret` fallbacklari olib
   tashlansin; Joi qoidasiga production uchun `invalid('binokor-dev-secret', ...)` qo'shilsin
   — standart qiymat bilan prod ishga tushmasin.
2. `NODE_ENV=production`da `/api/docs` yopiq (404/Basic-Auth) bo'lsin, demo-parol matni
   production tasvirida ko'rinmasin; `development`da hozirgidek ochiq qoladi.
3. `main.ts`ga `helmet()` barcha muhitda qo'shilsin.
4. Production'da `corsOrigin` `*`/bo'sh bo'lishi Joi tomonidan taqiqlansin.
5. `NODE_ENV=production` + `DB_SYNCHRONIZE=true` kombinatsiyasi ilovani ishga tushishdan
   oldin aniq xato bilan to'xtatsin.

**Chekka holatlar:** test muhitida qisqa `JWT_SECRET` Joi `min(16)`ni qondiradigan maxsus
`.env.test` bilan ta'minlansin; Swagger butunlay yopish noqulay bo'lsa — ADMIN-JWT bilan
himoyalangan muqobil route.

**Testlar:** `config/validation.spec.ts` — prod+default-secret → yuklanish xatosi;
production smoke-test — `/api/docs` 404/401, javobda helmet sarlavhalari bor.

## SYS-01. Login/kassa endpointlarida rate limiting
**Holati:** 🔴 — `@nestjs/throttler` yo'q.

**Maqsad:** Login/register — brute-force uchun eng ko'p hujum qilinadigan nuqta; bitta
buzilgan ADMIN hisobi butun do'kon ma'lumotini xavf ostiga qo'yadi.

**Qabul mezonlari:**
- `ThrottlerModule.forRoot([{ ttl: 60_000, limit: 10 }])` — `POST /auth/login`,
  `/auth/register`, `/auth/refresh`da; 11-so'rov `429` + o'zbekcha xabar.
- `POST /orders`, `POST /stock-movements` — yumshoqroq limit (`limit: 60`), haqiqiy
  savdo sur'atini to'xtatmasin.
- Limitdan oshish SYS-02 audit jurnaliga yoziladi.

**Chekka holatlar:** login limiti "IP+email" bo'yicha (bitta tashqi IP ortida ko'p kassir
bo'lishi mumkin); test muhitida limit yuqori (`1000/min`), lekin o'chirilmaydi.

**Testlar:** `auth.e2e-spec.ts` — 11 marta login → 11-chisi 429; throttler konfiguratsiya
unit testi.

## SYS-02. Audit jurnali
**Holati:** 🔴 — modul yo'q.

**Maqsad:** "Kim narx o'zgartirdi/chegirma berdi/sotuvni bekor qildi" — ichki o'g'irlikni
aniqlashning yagona yo'li.

**Qabul mezonlari:**
- `audit_logs(id, user_id → users ON DELETE SET NULL, action, entity_type, entity_id,
  old_value JSONB, new_value JSONB, ip_address, created_at)`.
- Avtomatik yozuv: narx o'zgarishi (`PATCH /products/:id`), sotuv bekor qilish, `discount>0`
  bilan sotuv, `DELETE /users|products|warehouses|suppliers`, muvaffaqiyatsiz login.
- `GET /audit-logs` faqat `ADMIN` (filtr: `user_id`, `entity_type`, sana).
- Yozuvlar hech qachon `PATCH`/`DELETE` qilinmaydi (immutable).

**Chekka holatlar:** `old_value`/`new_value`ga `password_hash` kabi maydonlar **hech qachon**
tushmasin (whitelist); `(entity_type, entity_id, created_at)` bo'yicha indeks majburiy.

**Testlar:** `audit-logs.e2e-spec.ts` — narx o'zgarishi → audit yozuvi to'g'ri; unit test —
parol hech qachon loglanmaydi.

---

# B. RBAC VA MAXFIYLIK SIYOSATI

## SEC-01. Ochiq ro'yxatdan o'tishda role eskalatsiyasi
**Holati:** 🟢 backend / 🔴 **frontend regress** — `auth.dto.ts`dan `role` olib tashlangan,
`auth.service.ts` shartsiz `SOTUVCHI` yozadi, `ValidationPipe` noma'lum maydonni 400 bilan
qaytaradi (test bor). **Lekin** `RegisterPage.tsx` va `auth.store.ts`dagi `RegisterPayload`
hali `role`ni formaga qo'shib yuboradi → bu endi **400 xato beradi** — ro'yxatdan o'tish
butunlay buzilgan holatda.

**Qabul mezonlari:**
- `{"role":"ADMIN",...}` bilan `POST /auth/register` → `400` (✅ bajarilgan).
- **Frontend tuzatilsin (regress):** `RegisterForm` zod sxemasidan va `RegisterPayload`
  interfeysidan `role` olib tashlansin; formadagi "Rol" `Select` input o'chirilsin.
- `NODE_ENV=production`da yangi hisob `is_active=false` bilan yaratiladi, token
  qaytarilmaydi — faqat "administrator tasdiqlashini kuting" xabari. ADMIN
  `PATCH /users/:id {is_active:true}` orqali faollashtiradi.
- `development`/`test`da hozirgidek darhol token qaytadi
  (`AUTH_PUBLIC_REGISTER_AUTO_ACTIVATE`, prod'da majburiy `false`).

**Chekka holatlar:** takror email — hamon `409`; ADMIN `GET /users?isActive=false` bilan
kutayotgan hisoblarni ko'ra oladi.

**Testlar:** `auth.e2e-spec.ts` — prod rejimida register → is_active=false, login 401,
faollashtirilgandan keyin muvaffaqiyatli; `RegisterPage.test.tsx` — forma `role` yubormaydi.

## SEC-02. Tannarx (purchase_price) sotuvchi/omborchiga ochiqligi
**Holati:** 🔴 — `products.service.ts`dagi `mapToListItem` rolga qaramay `purchase_price`
qaytaradi; `ProductsPage.tsx` CSV va `ProductDetailPage.tsx` "Narxlar" bloki shartsiz.

**Qabul mezonlari:**
- `GET /products`, `/:id`, `/low-stock`: `OMBORCHI`/`SOTUVCHI` javobida `purchase_price`
  maydoni **bo'lmasin** (olib tashlangan, `null` emas); `ADMIN`/`MENEJER` uchun to'liq.
- `GET /stock`, `/stock/summary`dagi `value` (tannarxdan hisoblangan) xuddi shu qoidaga
  bo'ysunadi.
- Frontend: "Narxlar" bloki `isManager(user)` bilan o'ralsin (`auth.store.ts`da allaqachon
  bor, foydalanilmagan); CSV eksportdan "Kelish narxi" ustuni `isManager`siz chiqarilmasin.

**Chekka holatlar:** `sale_price` niqoblanmaydi (sotuvchiga kerak); `PATCH /products/:id`
allaqachon ADMIN/MENEJER-only, faqat **o'qish** maskalanadi.

**Testlar:** `products.e2e-spec.ts` — 4 rol × `GET /products`/`:id`/`/stock`;
`ProductDetailPage.test.tsx`, `ProductsPage.test.tsx` — SOTUVCHI uchun narx DOM/CSVda yo'q.

## SEC-03. Ta'minotchilar shaxsiy ma'lumotlari himoyalanmagan
**Holati:** 🔴 — `suppliers.controller.ts`da `GET /suppliers`, `/:id`da `@Roles` yo'q.
(Mahsulot kartasida supplier allaqachon `{id,name}`ga qisqartirilgan — bu qism to'g'ri,
muammo faqat to'g'ridan-to'g'ri `/suppliers` endpointida.)

**Qabul mezonlari:**
- `GET /suppliers`, `/:id` → `@Roles(ADMIN, MENEJER)`; OMBORCHI/SOTUVCHI `403`.
- Frontend `/suppliers` route allaqachon `RequireRole ['ADMIN','MENEJER']` bilan to'g'ri
  himoyalangan — faqat backend orqada qolgan edi; sidebar havolasi mos ravishda yashirilsin.

**Chekka holatlar:** `product.supplier.name` ko'rinishi buzilmasin.

**Testlar:** `suppliers.e2e-spec.ts` — 4 rol × `GET /suppliers`; `products.e2e-spec.ts`
regress — supplier obyektida `phone`/`inn`/`email`/`address` hech qachon yo'q.

## SEC-04. Omborchining kassa/sotuv amallarini bajara olishi
**Holati:** 🔴 — `orders.controller.ts`: `POST /orders` va `POST /orders/:id/payments`da
`@Roles` yo'q → `RolesGuard` qoidasiga ko'ra OMBORCHI ham sotuv/pul qabul qiladi.

**Qabul mezonlari:**
- `POST /orders`, `POST /orders/:id/payments` → `@Roles(ADMIN, MENEJER, SOTUVCHI)`
  (OMBORCHI **chiqarib tashlanadi**).
- `GET /orders`, `/:id` — OMBORCHI uchun ham `200` qoladi (ko'rish, yetkazish uchun kerak).
- Frontend: `/orders/new` route `RequireRole ['ADMIN','MENEJER','SOTUVCHI']` bilan o'ralsin;
  "Yangi sotuv"/"To'lov qo'shish" tugmalari OMBORCHI uchun yashirilsin.

**Chekka holatlar:** OMBORCHI `stock-movements` (mavjud `@Roles ADMIN/MENEJER/OMBORCHI`)
orqali ombordan chiqarishda davom etadi — bu to'g'ri, pul qabul qilishdan farqli jarayon.

**Testlar:** `orders.e2e-spec.ts` — OMBORCHI tokeni bilan `POST /orders`/`payments` → 403;
boshqa 3 rol → muvaffaqiyatli; integratsiya skriptiga 4×2 tekshiruv qo'shiladi.

## SEC-05. Frontendda huquqsiz tugmalarning ko'rinishi (Phantom UI)
**Holati:** 🔴 — `ProductsPage.tsx` ("Yangi mahsulot" shartsiz), `MovementsPage.tsx`
(`NewMovementForm` SOTUVCHIga ham ko'rinadi), `OrderDetailPage.tsx` (status/"Bekor qilish"
shartsiz), `DashboardPage.tsx` (moliyaviy KPI barcha rolga bir xil).

**Maqsad:** Formani to'ldirib "Saqlash"dan keyin `403` ko'rish — vaqt yo'qotish va
"tizim buzilgan" taassurot.

**Qabul mezonlari — UI elementi → ruxsat etilgan rollar:**
| Sahifa / element | ADMIN | MENEJER | OMBORCHI | SOTUVCHI |
|---|---|---|---|---|
| `/products` "Yangi mahsulot"/"Tahrirlash"/"O'chirish" | ✅ | ✅ | ❌ | ❌ |
| `/products` CSV (narxsiz versiya boshqalarga) | ✅ to'liq | ✅ to'liq | ✅ qisqa | ✅ qisqa |
| `/products/:id` "Narxlar" bloki | ✅ | ✅ | ❌ | ❌ |
| `/warehouse/movements` "Yangi harakat" formasi | ✅ | ✅ | ✅ | ❌ |
| `/orders` "Yangi sotuv" havolasi | ✅ | ✅ | ❌ | ✅ |
| `/orders/:id` status/"Bekor qilish" | ✅ | ✅ | ❌ | ❌ |
| `/orders/:id` "To'lov qo'shish"/"Chop etish" | ✅ | ✅ | ❌ | ✅ |
| `/` moliyaviy KPI (aylanma, foyda) | ✅ | ✅ | ❌ | 🔶 o'z sotuvi |
| Sidebar: Yetkazib beruvchilar/Kategoriyalar/Hisobotlar/Foydalanuvchilar | ✅ | ✅* | ❌ | ❌ |

(*Foydalanuvchilar — faqat ADMIN. 🔶 = to'liq emas, maqsadga mos minimallashtirilgan.)

- Barcha shartli render mavjud `useAuth()` yordamchilaridan (`isAdmin`, `isManager`,
  `canManageStock`) + yangi `canSell = hasRole(u,'ADMIN','MENEJER','SOTUVCHI')`dan foydalanadi.

**Chekka holatlar:** rol tekshiruvi har doim `useAuth`dan **render vaqtida** o'qiladi
(keshlanmagan qiymat emas); backend 403 bo'lsa toast bilan tushunarli xabar (stack-trace emas).

**Testlar:** har jadval qatori uchun RTL testi (4 rol × render); integratsiya testiga
"rol → sahifa → kutilgan ko'rinish" matritsasi to'liq qo'shiladi.

## To'liq API ruxsat matritsasi (eng muhim qism)

Legenda: ✅ ruxsat, ❌ taqiqlanadi (403), 🔶 ruxsat+maydon niqoblash, `—` ochiq,
**‼️** hozir kodda xato, **⚠️YO'Q** brief talab qiladi, kodda yo'q.

| Endpoint | ADMIN | MENEJER | OMBORCHI | SOTUVCHI | Izoh |
|---|---|---|---|---|---|
| `POST /auth/register` | — | — | — | — | SEC-01 hardened, SYS-01 rate-limit |
| `POST /auth/login`, `/refresh` | — | — | — | — | SYS-01 rate-limit |
| `POST /auth/logout`, `GET/PATCH /auth/me`, `PATCH /auth/change-password` | ✅ | ✅ | ✅ | ✅ | O'zi uchun |
| `GET/POST/PATCH/DELETE /users` | ✅ | ❌ | ❌ | ❌ | To'g'ri |
| `GET /categories`, `GET /units` | ✅ | ✅ | ✅ | ✅ | To'g'ri |
| `POST/PATCH/DELETE /categories` | ✅ | ✅ | ❌ | ❌ | To'g'ri |
| `GET /suppliers`, `/:id` | ✅ | ✅ | ❌**‼️** | ❌**‼️** | **SEC-03 — hozir ✅ (xato)** |
| `POST/PATCH/DELETE /suppliers` | ✅ | ✅ | ❌ | ❌ | To'g'ri |
| `GET/POST/PATCH/DELETE /warehouses` (yozish ADMIN-only) | ✅ | 🔶 ko'rish | 🔶 ko'rish | 🔶 ko'rish | To'g'ri |
| `GET /products`,`/:id`,`/low-stock` | 🔶 to'liq | 🔶 to'liq | 🔶 narxsiz**‼️** | 🔶 narxsiz**‼️** | **SEC-02 — narx hammaga ochiq** |
| `POST/PATCH/DELETE /products` | ✅ | ✅ | ❌ | ❌ | To'g'ri |
| `GET /stock`,`/stock/summary` | 🔶 | 🔶 | 🔶 qiymatsiz**‼️** | 🔶 qiymatsiz**‼️** | `value` tannarxdan — SEC-02 bilan bir xil |
| `GET /stock-movements` | ✅ | ✅ | ✅ | ✅ | To'g'ri |
| `POST /stock-movements` | ✅ | ✅ | ✅ | ❌ | To'g'ri |
| `GET /customers`,`/:id` | ✅ | ✅ | 🔶 PII'siz (yangi) | ✅ | Minimallashtirish |
| `POST/PATCH /customers` | ✅ | ✅ | ❌ | ✅ | To'g'ri |
| `DELETE /customers/:id` | ✅ | ✅ | ❌ | ❌ | To'g'ri |
| `GET /orders`,`/:id` | ✅ | ✅ | ✅ | ✅ | Ko'rish ochiq qoladi |
| `POST /orders` | ✅ | ✅ | ❌**‼️** | ✅ | **SEC-04 — hozir ✅ (xato)** |
| `PATCH /orders/:id/status` | ✅ | ✅ | ❌ | ❌ | To'g'ri |
| `POST /orders/:id/payments` | ✅ | ✅ | ❌**‼️** | ✅ | **SEC-04 — hozir ✅ (xato)** |
| `GET /reports/dashboard` | ✅ | ✅ | ✅ | ✅ | FIX-01 bilan to'g'ri |
| `GET /reports/sales`,`/stock` | ✅ | ✅ | ❌ | ❌ | To'g'ri |
| `GET /reports/top-products` | ⚠️YO'Q | ⚠️YO'Q | — | — | Brief talab qiladi, kodda yo'q |
| `GET /audit-logs` *(SYS-02, yangi)* | ✅ | ❌ | ❌ | ❌ | Yangi modul |

**Eng muhim 3 tuzatish:** SEC-03 (suppliers), SEC-02 (narx maydoni), SEC-04 (orders/payments
OMBORCHI) — qolganlari to'g'ri yoki yangi modul.

## Maxfiylik siyosati sahifasi — mazmuni (O'RQ-547)
**Holati:** 🔴 — sahifa/matn yo'q.

**Maqsad:** O'RQ-547 (02.07.2019) mijoz/xodim F.I.Sh., telefon, manzil, INN qayta ishlashni
tartibga soladi — yozma siyosat huquqiy va xodim ishonchi uchun zarur.

**Qabul mezonlari — sahifa (`/privacy`, RegisterPage checkboxi shunga bog'lanadi) o'z ichiga
oladi:**
1. Kim yig'adi (do'kon, mahalliy server — qo'shimcha chegara shart emas).
2. Qaysi ma'lumot (`customers`: F.I.Sh/telefon/email/manzil/INN; `users`: F.I.Sh/telefon/email).
3. Maqsad (sotuv, qarz, yetkazish, soliq hisoboti) — boshqa maqsadda ishlatilmaydi.
4. Saqlash muddati (buxgalteriya hujjatlari — kamida 3-5 yil).
5. Kim ko'radi — B-bo'lim matritsasiga havola.
6. Foydalanuvchi huquqlari: ko'rish/tahrirlash (mavjud `/auth/me`), o'chirish/anonimlashtirish
   so'rovi (pastga qarang).
7. Rozilik — RegisterPage checkboxi aniq shu sahifaga `Link`.
8. Murojaat kontakti (administrator).

**Chekka holatlar:** matn yuridik maslahat emasligi va vaqt o'tishi bilan qayta
tekshirilishi haqida eslatma.

**Testlar:** `PrivacyPage.test.tsx` — route mavjud, checkbox bog'langan, majburiy
bo'limlar matnda bor.

## PII niqoblash qoidalari

| Maydon | Qayerda | ADMIN | MENEJER | OMBORCHI | SOTUVCHI | Asos |
|---|---|---|---|---|---|---|
| `purchase_price` | `/products*`,`/stock*` | to'liq | to'liq | niqoblangan | niqoblangan | SEC-02 |
| `suppliers.phone/email/inn/address` | `/suppliers*` | to'liq | to'liq | kirish yo'q | kirish yo'q | SEC-03 |
| `customers.phone/address/inn` | `/customers*` | to'liq | to'liq | minimal (ism+qarz) | to'liq | Minimallashtirish |
| `users.phone/email` (boshqa xodim) | `/users*` | to'liq | kirish yo'q | kirish yo'q | kirish yo'q | ADMIN-only |
| `password_hash` | hamma joy | ❌ | ❌ | ❌ | ❌ | `@Exclude()` — allaqachon ishlaydi |

**Qabul mezonlari:** `CustomersService`ga `currentUser.role` bo'yicha maydon filtri
qo'shiladi (403 emas, maydon darajasida); eksport (CSV/Excel) ham xuddi shu qoidaga rioya
qiladi.

**Testlar:** `customers.e2e-spec.ts` — OMBORCHI uchun `phone/address/inn` javobda yo'q.

## Eksport / o'chirish (anonimlashtirish) huquqi
**Holati:** 🔴 — funksiya yo'q.

**Maqsad:** O'RQ-547 o'z ma'lumotini bilish/o'chirtirish huquqini beradi; `orders.customer_id
ON DELETE RESTRICT` sababli sotuv tarixi bor mijozni jismonan o'chirish mumkin emas —
yechim **anonimlashtirish**.

**Qabul mezonlari:**
- Xodim: profilda "Mening ma'lumotlarim" eksporti (`full_name`,`email`,`phone`,`role`,
  `created_at`; `password_hash` hech qachon).
- Mijoz, sotuvsiz: `DELETE /customers/:id` hozirgidek jismonan o'chadi (o'zgarmaydi).
- Mijoz, sotuvlari bor (`409` hozir shu holatda): `PATCH /customers/:id/anonymize`
  (`@Roles(ADMIN,MENEJER)`, yangi) — `full_name→"O'chirilgan mijoz #id"`,
  `phone/email/address/inn→NULL`, `debt`/`orders`/`payments` tarixi o'zgarmaydi.
- Anonimlashtirilgan mijoz (`is_anonymized=true`) qayta `PATCH` qilinmaydi (409).
- SYS-02 audit yozuvi: `CUSTOMER_ANONYMIZED`.

**Chekka holatlar:** faol sotuvi bor mijozni anonimlashtirishdan oldin ogohlantirish;
YURIDIK mijoz `inn`si — ESF hali yo'q, bu band hozircha dolzarb emas.

**Testlar:** `customers.e2e-spec.ts` — `DELETE`→409→`anonymize`→200→qayta `GET`da PII `null`;
anonimlashtirilganga `PATCH`→409.

---

# C. MA'LUMOT / ALGORITM

## DAT-01. `StockService.summary` xotira/protsessor halokati
**Holati:** 🔴 — `warehouseRepo.find()`/`productRepo.find()`/`stockRepo.find()` butun jadval
xotiraga tortiladi, ichma-ich `Array.find` — O(N×M).

**Maqsad:** 10 ombor × 8000 SKU = 80k qator — Dashboard ochilganda event loop 20-30s
qulflanadi, kassa to'xtaydi.

**Qabul mezonlari:**
- Hisob-kitob **bitta SQL** (`GROUP BY warehouse_id` + `JOIN products`) orqali bajariladi,
  butun jadvalni xotiraga tortuvchi chaqiruvlar qolmaydi.
- 8000+ mahsulotli fixture'da javob vaqti **200ms dan oshmaydi**.
- Javob strukturasi (`WarehouseSummary[]`, `levels`, `total_value`) o'zgarmaydi —
  `StockPage.tsx` buzilmasin.
- SEC-02: `value` maydoni OMBORCHI/SOTUVCHI uchun javobdan olib tashlanadi.

**Chekka holatlar:** bo'sh `stock` → `COALESCE(...,0)`, `NULL` emas; `warehouseId` filtri
bilan daraja hisob-kitobi saqlanadi.

**Testlar:** `stock.service.spec.ts` — eski JS natija bilan solishtiruvchi "oracle" testi;
500+ mahsulotli performance-smoke test.

## DAT-02. Tarixiy tannarx (COGS) yo'qligi
**Holati:** 🔴 — `order_items`da `purchase_price` yo'q, `reports.service.ts` joriy
`products.purchase_price`dan foydalanadi.

**Maqsad:** Narx oshganda tizim o'tmishdagi sotuvlarni "zararli" deb ko'rsatadi — moliyaviy
hisobot 100% soxtalashadi.

**Qabul mezonlari:**
- `order_items.purchase_price NUMERIC(14,2) NOT NULL DEFAULT 0` qo'shiladi (idempotent).
- `POST /orders`da `OrderItem.purchase_price = product.purchase_price` (sotuv paytidagi
  qiymat) muhrlanadi, keyingi narx o'zgarishi bu qiymatga ta'sir qilmaydi.
- `ReportsService` hisob-kitobi `oi.quantity * oi.purchase_price`ga o'tkaziladi.
- Eski (migratsiyadan oldingi) yozuvlar `DEFAULT 0` bilan qoladi — tarix tiklanmaydi, bu
  kutilgan cheklov.

**Chekka holatlar:** `BEKOR_QILINGAN`ga o'tishda snapshot o'zgarmaydi (tarix o'zgarmaydi).

**Testlar:** `orders.service.spec.ts` — narx o'zgargandan keyin eski sotuv snapshoti
o'zgarmaganini tekshiradi; `reports.service.spec.ts` — ikki xil tannarxli sotuv uchun
COGS to'g'ri.

## DAT-03. Buyurtma raqami poyga holati (yillik hisoblagich)
**Holati:** 🔴 — bo'sh jadvalga `pessimistic_write` qulf qo'yib bo'lmaydi. *(Yechim
PROBLEM_FIX.md da tuzatilgan: `order_number_counters` + UPSERT.)*

**Qabul mezonlari:**
- `order_number_counters(year PK, last_seq)` jadvali; atomik
  `INSERT...ON CONFLICT(year) DO UPDATE SET last_seq=last_seq+1 RETURNING last_seq`.
- 2 parallel so'rov → farqli ketma-ket raqam, `UQ_order_number` qulashi yo'q.
- Yangi yilning birinchi sotuvi — `SOT-2027-000001` (yillik qayta boshlash saqlanadi).
- 50 parallel so'rovli yuklash testida dublikat/constraint-xato yo'q.

**Chekka holatlar:** shu yil uchun qator yo'q bo'lsa `INSERT` qismi ishga tushadi
(`last_seq=1`); qo'lda import qilingan `orders` bo'lsa hisoblagich backfill bilan sinxronlanadi.

**Testlar:** `order-number.util.spec.ts` — yillik qayta boshlash; `orders.service.spec.ts` —
20-50 parallel `create()` chaqiruvi, barcha noyob raqam.

## DAT-04. Yangi sotuvda 200 ta mahsulot bilan cheklangan qoldiq
**Holati:** 🔴 — `NewOrderPage.tsx`da alohida `GET /stock?limit=200`.

**Maqsad:** 2000+ SKUli do'konda 201-mahsulotdan qoldiq "0" ko'rinadi — mavjud tovar
sotilmaydi.

**Qabul mezonlari:**
- Alohida `/stock?limit=200` so'rovi olib tashlanadi.
- `GET /products?warehouseId=<id>` javobida har bir mahsulotda **shu ombordagi**
  `warehouse_stock` maydoni bo'ladi (backend: `warehouseId` query parametri +
  `LEFT JOIN stock`). **Hujjatlashtirish tuzatishi (2026-11-15):** bu band
  ilgari `warehouse_id` (snake_case) deb yozilgan edi; kod camelCase
  (`warehouseId`) ishlatadi — REST query parametrlari butun backendda
  camelCase konvensiyasiga amal qiladi (`sortBy`, `isActive` va h.k. bilan bir
  xil), funksional nuqson yo'q, faqat hujjat yozilishi tuzatildi (tester
  2026-11-13 da ham shu farqni qayd etgan, lekin "nuqson emas" deb topgan).
- 2000 mahsulotli bazada server-tomoni qidiruv/sahifalash bilan har doim to'g'ri qoldiq
  ko'rinadi (sahifadan qat'iy nazar).
- Ombor almashtirilganda qoldiqlar qayta so'raladi (`queryKey`ga `warehouseId` kiradi).

**Chekka holatlar:** `stock` qatori yo'q bo'lsa `warehouse_stock:0` (`undefined` emas).

**Testlar:** `NewOrderPage.test.tsx` — 250+ mahsulotli mock, 201-chi to'g'ri qoldiq;
`products.e2e-spec.ts` — `warehouse_stock` maydoni va qiymati.

## DAT-05. Bog'liq yozuvlar mavjudligida 500 FK xatoliklari
**Holati:** 🔴 — `products`/`warehouses`/`users` service'lari `stock_movements`
(va `users` uchun `payments`) FK `ON DELETE RESTRICT`ni tekshirmaydi → 500.

**Qabul mezonlari:**
- `DELETE /products/:id`, `/warehouses/:id`, `/users/:id` — `stock_movements` (va
  `users` uchun qo'shimcha `payments`) bog'liqligi tekshiriladi, mavjud bo'lsa **500 o'rniga
  409** aniq o'zbekcha xabar bilan.
- Kengaytma (ixtiyoriy, tavsiya etiladigan): `is_active=false` ustuni allaqachon bor
  (`Product`,`Warehouse`,`User`) — bog'liq yozuv bo'lganda `DELETE` avtomatik
  nofaollashtirishga aylanishi mumkin (`200 {success:true}`), minimal talab esa 409.

**Chekka holatlar:** `Category`da `is_active` yo'q — faqat 409 talab qilinadi, soft-delete
shart emas; `Supplier`da `products.supplier_id ON DELETE SET NULL` — xavfsiz, DAT-05 doirasiga
kirmaydi.

**Testlar:** `products.e2e-spec.ts`/`warehouses.e2e-spec.ts`/`users.e2e-spec.ts` — faqat
`stock_movements`/`payments`da ishtirok etgan yozuvni o'chirish → 500 emas, 409.

---

# D. SAVDO JARAYONLARI

## RET-01. Bitta o'lchov birligi cheklovi
**Holati:** 🔴. *(Yechim tuzatilgan: `base_unit_id` + `unit_conversions.factor_to_base`.)*

**Maqsad:** Sement tonnada keladi, qoplab sotiladi — konvertatsiyasiz kassir qog'ozda
hisoblaydi (sohaning "№1 to'sig'i").

**Qabul mezonlari:**
- `products.base_unit_id` qo'shiladi (mavjud `unit_id`dan backfill).
- `unit_conversions(id, product_id, unit_id, factor_to_base NUMERIC(14,6) CHECK>0)` —
  faqat qo'shimcha birliklar uchun yozuv (bazaviy birlik uchun kerak emas).
- `/orders/new`da birlik tanlansa (`tonna`/`qop`), tizim avtomatik `factor_to_base`ga
  ko'paytirib bazaviy birlikdagi qoldiqdan ayiradi; `order_items.unit_id` tanlangan
  birlikni saqlaydi.
- `unit_conversions` yozuvi yo'q mahsulot (masalan g'isht) — hozirgidek bitta birlik,
  regress yo'q.

**Chekka holatlar:** kasrli miqdor uchun `NewOrderPage.tsx`dagi `min={1}` olib tashlanadi,
`step` kasrga mos qo'yiladi.

**Testlar:** `convertToBase()` unit testi; `orders.service.spec.ts` — "qop"da sotilgan
sement uchun bazaviy qoldiq to'g'ri kamayishi; migratsiya backfill testi.

## RET-02. Narx darajalari (chakana/ulgurji/usta) yo'qligi
**Holati:** 🔴.

**Maqsad:** 3 xil narx talab qilinadi — ularsiz ulgurji mijoz yo'qoladi yoki kassir
suiiste'mol qiladi.

**Qabul mezonlari:**
- `customers.price_type` (`CHAKANA`|`USTA`|`ULGURJI`, default `CHAKANA`).
- `product_prices(product_id, price_type, price UNIQUE(product_id,price_type))` — yozuv
  yo'q holatda `products.sale_price` fallback.
- `/orders/new`da mijoz tanlanganda narx avtomatik mijoz toifasiga mos keladi (kassir
  qo'lda o'zgartirishi mumkin).

**Chekka holatlar:** faqat `CHAKANA` narxi bor mahsulot + `ULGURJI` mijoz → `sale_price`ga
fallback, xato bermaydi.

**Testlar:** `orders.service.spec.ts` — avtomatik narx tanlash va fallback;
`products.e2e-spec.ts` — 3 narx bilan yaratish/o'qish.

## RET-03. Qarz limiti va to'lov muddatining yo'qligi
**Holati:** 🔴.

**Maqsad:** Nazoratsiz qarz — eng katta moliyaviy xavf.

**Qabul mezonlari:**
- `customers.debt_limit` (default `0`=limitsiz, regress yo'q), `default_payment_days`
  (default `15`).
- Yangi sotuv qarzni oshirib, `debt_limit`dan oshsa → `409`, tranzaksiya bekor.
- `orders.due_date` avtomatik (`created_at + default_payment_days`) hisoblanadi
  (to'liq to'lanmagan holatlarda).
- Muddati o'tgan **to'liq nasiya** (`paid_amount=0`) sotuvlar bloklanadi; qisman to'lovli
  sotuvga ruxsat (biznes-qoida muvozanati).

**Chekka holatlar:** `debt_limit=0` — tekshiruv yo'q (ba'zi mijozga chegarasiz ishonch);
to'lov qo'shilganda (qarzni kamaytiruvchi amal) limit tekshirilmaydi.

**Testlar:** `orders.service.spec.ts` — limit oshishi `409`; qisman to'lovli holatda
muvaffaqiyatli; `due_date` hisob-kitobi unit testi.

## RET-04. Umumiy mijoz qarzini yopish imkoniyati yo'qligi
**Holati:** 🔴.

**Maqsad:** Mijoz bir nechta sotuv bo'yicha umumiy to'lov qilganda, kassir qo'lda
buyurtma qidirmasin.

**Qabul mezonlari:**
- `POST /customers/:id/payments {amount, method}` (`@Roles(ADMIN,MENEJER,SOTUVCHI)`) —
  eng eski (`created_at ASC`) to'lanmagan buyurtmalarni FIFO tartibida ketma-ket yopadi,
  har biriga alohida `payments` yozuvi (`order_id` bilan).
- Umumiy qarzdan ortiq summa → `409`, ortiqcha qism rad etiladi.
- Ochiq buyurtma yo'q bo'lsa → `409`.

**Testlar:** `customers.e2e-spec.ts` — 3 buyurtmali FIFO stsenariy, yakuniy
`payment_status` va `payments` yozuvlari soni.

## RET-05. Ta'minotchilar oldidagi qarz yo'qligi
**Holati:** 🔴.

**Maqsad:** Zavoddan konsignatsiyaga olingan tovar — do'konning o'ziga qarzi, hozir
yuritilmaydi, moliyaviy ko'rinish "yarim".

**Qabul mezonlari:**
- `supplies(supplier_id, warehouse_id, invoice_number, total_amount, paid_amount,
  status OCHIQ/YOPILGAN)` + `supply_items(supply_id, product_id, quantity, purchase_price)`
  — tasdiqlanganda `stock_movements`ga `KIRIM` (`reference_type='SUPPLY'`).
- `supplier_payments(supplier_id, amount, paid_at, note)`.
- `suppliers.debt` so'rov vaqtida hisoblanadi (`Σsupplies − Σsupplier_payments`),
  `GET /suppliers/:id`ga qo'shiladi (`@Roles(ADMIN,MENEJER)`, SEC-03 bilan mos).
- Akt sverka: `GET /suppliers/:id/statement?from&to`.

**Chekka holatlar:** faktura o'chirilmaydi, faqat `status` o'zgaradi.

**Testlar:** `supplies.e2e-spec.ts` — faktura→stock ortishi→qisman to'lov→debt kamayishi.

## RET-06. Filiallararo tovar ko'chirish yo'qligi
**Holati:** 🔴.

**Maqsad:** Hozir qo'lda CHIQIM+KIRIM — yo'lda yo'qolgan tovar uchun javobgar aniqlanmaydi.

**Qabul mezonlari:**
- `warehouse_transfers(from_warehouse_id, to_warehouse_id, status
  YUBORILDI/YOLDA/QABUL_QILINDI/BEKOR_QILINGAN, sent_by, received_by, sent_at,
  received_at)` + `warehouse_transfer_items`.
- `POST /warehouse-transfers` (`@Roles(ADMIN,MENEJER,OMBORCHI)`) — darhol `from`dan CHIQIM,
  status `YUBORILDI`; `to`ga **hali KIRIM yo'q**.
- `PATCH /warehouse-transfers/:id/receive` — `to`ga KIRIM, status `QABUL_QILINDI`.
- Qabul qilingan miqdor kam bo'lsa — farq yo'qotish sifatida yoziladi (qaytarilmaydi).

**Chekka holatlar:** `YOLDA` holatni bekor qilish → `from`ga ortga KIRIM; bir xil
ombordan o'ziga transfer → `400`.

**Testlar:** `warehouse-transfers.e2e-spec.ts` — to'liq hayot sikli + qisman yo'qotish.

## RET-07. Korreksiya faqat kamaytirishga ishlashi
**Holati:** 🔴 — `stock-movements.service.ts`: `sign = KIRIM?1:-1`, `KORREKSIYA` doim `-1`.

**Maqsad:** Inventarizatsiyada ortiqcha tovar chiqsa, musbat korreksiya kiritib bo'lmaydi.

**Qabul mezonlari:**
- `CreateStockMovementDto.is_increase?: boolean` — faqat `KORREKSIYA`da ma'noga ega,
  default `false` (orqaga moslik: eski xatti-harakat saqlanadi).
- `is_increase=true` → qoldiq oshadi; `false`/yo'q → kamayadi (hozirgidek).
- `stock_movements.is_increase BOOLEAN NULL` ustuni qo'shiladi.

**Chekka holatlar:** musbat korreksiya hech qachon manfiy qoldiq bermaydi (qo'shish).

**Testlar:** `stock-movements.service.spec.ts` — `is_increase=true/false` ikki holat;
regress — `KIRIM`/`CHIQIM` o'zgarmagan.

## RET-08. Sotuv bekor qilinganda pul qaytarilmasligi
**Holati:** 🔴. *(Yechim tuzatilgan: `payments.type`, musbat `amount`.)*

**Maqsad:** Naqd to'langan sotuv bekor qilinganda kassa balansi farq beradi.

**Qabul mezonlari:**
- `payments.type` (`TOLOV`|`QAYTARISH`, default `TOLOV`) — mavjud `CHECK(amount>0)`ga
  ta'sir qilmaydi.
- `BEKOR_QILINGAN`ga o'tishda `paid_amount>0` bo'lsa → yangi `payments` yozuvi
  (`type='QAYTARISH', amount=paid_amount`, musbat), `order.paid_amount→0`.
- `ReportsService` naqd oqimi `SUM(CASE type='TOLOV' THEN amount ELSE -amount END)`ga
  o'tkaziladi.

**Chekka holatlar:** `paid_amount=0` bo'lsa `QAYTARISH` yozuvi yaratilmaydi; qaytarish
`method`i to'lov usulini meros oladi.

**Testlar:** `orders.e2e-spec.ts` — bekor qilish → `QAYTARISH` yozuvi + `paid_amount=0`;
`reports.service.spec.ts` — naqd oqimida to'g'ri ayiriladi.

---

# E. POS VA FISKAL

## POS-01. Shtrix-kod va tezkor klaviatura yo'qligi
**Holati:** 🔴 — `NewOrderPage.tsx`da qo'lda qidiruv, hotkey yo'q.

**Maqsad:** Navbatda bitta xaridorga 3-5 daqiqa — eng ko'p vaqt yeydigan bosqich.

**Qabul mezonlari:**
- Skaner-detektsiya: 6+ raqamli ketma-ketlik **<50ms** oraliq bilan + `Enter` →
  mos SKU/barcode mahsulotini avtomatik 1 dona savatga qo'shadi; sekin (qo'lda) kiritish
  oddiy qidiruv matni sifatida talqin qilinadi.
- Topilmagan barkod — aniq xabar ("Bu shtrix-kodli mahsulot topilmadi").
- Tezkor tugmalar: `F2` qidiruv fokusi, `F4` to'lov modali, `Enter` tasdiqlash, `Esc` yopish
  — matn inputi ichida standart xatti-harakat buzilmaydi.

**Chekka holatlar:** mahsulot nomidagi raqamlar bilan adashtirmaslik uchun minimal
uzunlik (8+) va faqat-raqam filtri.

**Testlar:** `NewOrderPage.test.tsx` — tez/sekin `keydown` simulyatsiyasi; hotkey fokus
testlari.

## POS-02. Termal chek printeri shabloni yo'qligi
**Holati:** 🔴 — `OrderDetailPage.tsx`da `window.print()`, A4 butun sahifa.

**Qabul mezonlari:**
- `@media print` — faqat 80mm (ixtiyoriy 58mm) chek komponenti, boshqa UI
  `display:none`.
- Tarkib: do'kon, sana, kassir, sotuv raqami, qatorlar (nomi/miqdor+birlik/narx/jami),
  subtotal/discount/total, to'lov usuli, QR joyi.
- Fiskal ulanmagan (POS-05 `SOZLANMAGAN`) holatda QR o'rnida **"FISKAL CHEK EMAS —
  norasmiy nusxa"** matni — soxta/bo'sh QR chiqarilmaydi.

**Chekka holatlar:** uzun mahsulot nomi — CSS bilan moslashtiriladi (qamrov muhim emas).

**Testlar:** `OrderDetailPage.test.tsx` — chek majburiy maydonlarini render qiladi.

## POS-03. Kassa smenasi (Shift / X-Z hisobot) yo'qligi
**Holati:** 🔴 — modul yo'q.

**Qabul mezonlari:**
- `cash_shifts(warehouse_id, opened_by, opened_at, starting_cash, closed_by, closed_at,
  expected_cash, actual_cash, difference, status OCHIQ/YOPIQ)`.
- `POST /cash-shifts` — bir ombor uchun faqat bitta `OCHIQ` smena (`409` agar mavjud).
- `GET /cash-shifts/current` — X-hisobot (`expected_cash = starting_cash + Σnaqd to'lov −
  Σnaqd qaytarish`), smenani yopmaydi.
- `PATCH /cash-shifts/:id/close {actual_cash}` — Z-hisobot, `difference` hisoblanadi,
  natija o'zgartirilmas.
- `CASH_SHIFT_REQUIRED` bayrog'i (default `false`, regress yo'q) — `true`da naqd to'lov
  uchun ochiq smena majburiy.

**Chekka holatlar:** ADMIN ochiq qolgan smenani majburan yopishi mumkin
(`difference=NULL`, "tasdiqlanmagan" belgisi).

**Testlar:** `cash-shifts.e2e-spec.ts` — ochish→naqd sotuv→X-hisobot→yopish→difference.

## POS-04. MXIK/IKPU kodi va QQS (12%) yo'qligi
**Holati:** 🔴 — bu maydonlar `products`da yo'q.

**Qabul mezonlari:**
- `products.mxik_code VARCHAR(17) NULL` (majburiy emas — seed'da hali yo'q, qo'lda
  to'ldiriladi, UI "to'ldirilmagan" belgi ko'rsatadi), `package_code VARCHAR(10) NULL`,
  `vat_percent NUMERIC(5,2) DEFAULT 12 CHECK (0-100)`, `price_includes_vat BOOLEAN
  DEFAULT true`.
- `mxik_code` berilsa — aniq 17 raqam (`@Matches(/^\d{17}$/)`), aks holda `400`.
- `order_items`ga sotuv paytidagi `vat_percent` snapshot qilinadi (DAT-02 mantig'iga
  o'xshash).

**Chekka holatlar:** soddalashtirilgan 6% rejim uchun global `TAX_REGIME` sozlamasi
tavsiya etiladi, har mahsulot override qilishi mumkin.

**Testlar:** `products.e2e-spec.ts` — noto'g'ri/to'g'ri MXIK formatlari;
`orders.service.spec.ts` — `vat_percent` snapshot.

## POS-05. Onlayn-NKM/virtual kassa integratsiyasi yo'qligi
**Holati:** 🔴 — butunlay yo'q. **Eng muhim band: real kalitsiz adapter qanday holat
ko'rsatishi kerak.**

**Maqsad:** Fiskal chek bermasdan savdo — qonunbuzarlik (943-son Qaror); bu BINOKORning
real ishga tushishidagi eng katta to'siq.

**Qabul mezonlari:**
- `FiscalAdapter` interfeysi: real operator implementatsiyasi + `NullFiscalAdapter`
  (kalit yo'q holatda). `FISCAL_OPERATOR_API_KEY`/`BASE_URL` bo'sh bo'lsa →
  `NullFiscalAdapter` avtomatik tanlanadi, **ilova yiqilmaydi**.
- `NullFiscalAdapter` hech qachon soxta muvaffaqiyat qaytarmaydi — aniq:
  `{fiscal_status:'SOZLANMAGAN', message:'Fiskal operator ulanmagan — bu sotuv rasmiy
  fiskal chek bilan tasdiqlanmagan'}`.
- `orders.fiscal_status` (`SOZLANMAGAN|KUTILMOQDA|MUVAFFAQIYATLI|XATOLIK`, default
  `SOZLANMAGAN`) — `GET /orders/:id`da ko'rinadi.
- `FISCAL_ENFORCEMENT` konfiguratsiyasi 3 bosqich:
  - `OFF` (default, dev/demo) — erkin, bloklanmaydi.
  - `WARN` (tavsiya etilgan 1-production bosqich) — sotuv davom etadi, ADMIN dashboardida
    doimiy ogohlantirish banneri.
  - `BLOCK` (operator shartnoma imzolangandan keyin) — `NullFiscalAdapter` holatda yangi
    `POST /orders` → `503 "Fiskal operator ulanmagan — savdo vaqtincha to'xtatilgan"`.
- Real adapter: muvaffaqiyat → `fiscal_sign`/`qr_url`/`receipt_number` (`fiscal_receipts`
  jadvalida, tarix saqlanishi uchun); timeout/5xx → `KUTILMOQDA` + fon-job qayta urinishi
  (≥3 marta); muvaffaqiyatsiz → `XATOLIK`. **Hech qachon jim "MUVAFFAQIYATLI" deb
  belgilanmaydi.**

**Chekka holatlar:** `BLOCK` rejimida ham ko'rish/bekor qilish bloklanmaydi, faqat yangi
sotuv; tarmoq uzilishida 48 soat offlayn-urinish oynasi (943-son Qaror); test/CI haqiqiy
tashqi API'ga hech qachon so'rov yubormaydi (mock/Null adapter).

**Testlar:** `fiscal.adapter.spec.ts` — kalit yo'q → `NullFiscalAdapter`, hech qachon
`MUVAFFAQIYATLI` emas; `orders.e2e-spec.ts` — `BLOCK`+kalitsiz → 503, `OFF`/`WARN` → 201
+ `SOZLANMAGAN`; mock HTTP server — muvaffaqiyat/xatolik/timeout stsenariylari.

---

## Yakuniy eslatma

Barcha mezonlar mavjud kod konventsiyalariga (o'zbekcha izoh/xabar, `snake_case` DB,
idempotent SQL migratsiya, bitta tranzaksiya) mos bo'lishi shart. Yangi SQL — faqat
`04-database/sql/04-...sql` idempotent faylda, `binokor_db`ga DROP/TRUNCATE qilinmasdan
qo'llanadi. Har bir yangi endpoint/metod — kamida 1 muvaffaqiyat + 1 chekka-holat testi;
"yashil" mezoni: `tsc --noEmit`, `npm test`, `npm run test:e2e`, `npm run build` — ikki
loyihada ham xatosiz.

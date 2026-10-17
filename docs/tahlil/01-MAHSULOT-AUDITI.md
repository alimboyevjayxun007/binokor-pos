# BINOKOR — mahsulot auditi

> **Maqsad:** BINOKOR tizimini kod darajasida tekshirib, real do'kon ehtiyojlari nuqtai
> nazaridan baholash. Bu hujjat loyihani maqtash emas — bo'shliqlarni topish uchun.
> Har bir da'vo fayl va qator raqami bilan tasdiqlangan. Tekshirish imkoni bo'lmagan
> joylarda ochiq shunday deb yozilgan: **"tekshirilmadi"**.

---

## 1. Hozir nima bor — modullar bo'yicha ro'yxat

### 1.1 Autentifikatsiya (`03-backend/src/modules/auth/`)

| Amal | Endpoint | Izoh |
|---|---|---|
| Ro'yxatdan o'tish | `POST /auth/register` | bcrypt (10 round), token darhol qaytadi — `auth.service.ts:34-48` |
| Kirish | `POST /auth/login` | Email sanash hujumidan himoya: "topilmadi" va "parol noto'g'ri" bitta xabar — `auth.service.ts:57-61` |
| Tokenni yangilash | `POST /auth/refresh` | Backendda ishlaydi, lekin **frontend hech qachon chaqirmaydi** (2.1-bandga qarang) |
| Chiqish | `POST /auth/logout` | Server hech narsa qilmaydi, faqat `{success:true}` qaytaradi — token stateless, bazada saqlanmaydi (`auth.controller.ts:43-47`) |
| Joriy foydalanuvchi | `GET /auth/me` | — |
| Parolni o'zgartirish | `PATCH /auth/change-password` | Joriy parolni tekshiradi, eskisi bilan bir xil bo'lishiga yo'l qo'ymaydi — `auth.service.ts:91-107` |

### 1.2 Mahsulotlar (`modules/products/`)

| Amal | Izoh |
|---|---|
| CRUD | `products.service.ts`. Yaratishda **barcha omborlarda 0 qoldiqli qator avtomatik ochiladi** (`products.service.ts:178-187`) |
| SKU unikal tekshiruvi | `create`/`update` ichida — `products.service.ts:149-150, 199-202` |
| O'chirish cheklovi | Sotuvda ishtirok etgan mahsulot o'chirilmaydi, 409 qaytadi — `products.service.ts:238-241` |
| Qoldiq darajasi (KRITIK/KAM/YETARLI) | To'liq SQL da hisoblanadi (`LEVEL_SQL`, `STOCK_AGG_SQL`) — `products.service.ts:24-40` |
| Kategoriya bo'yicha filtr | Ichki kategoriyalar BFS bilan yig'iladi — `products.service.ts:277-288` |
| Kritik ro'yxat | `GET /products/low-stock` — kamomad bo'yicha saralangan |

### 1.3 Ombor (`modules/stock/`)

| Amal | Izoh |
|---|---|
| Qoldiqlar ro'yxati | `GET /stock` — **xotirada** hisoblanadi (2.7-bandga qarang) |
| Kirim/chiqim/korreksiya | `stock-movements.service.ts:55-107`. Bitta tranzaksiya, `pessimistic_write` lock, manfiy qoldiqqa yo'l qo'ymaydi |
| Jurnal | `GET /stock-movements` — filtr: tip, ombor, mahsulot, sana, qidiruv |

### 1.4 Sotuvlar (`modules/orders/`)

| Amal | Izoh |
|---|---|
| Yangi sotuv | `orders.service.ts:182-310`. Bitta tranzaksiya: qoldiq tekshiruvi → yozish → `CHIQIM` harakati → to'lov → mijoz qarzini qayta hisoblash |
| Bir xil mahsulotni ikki marta qo'shish | Avtomatik birlashtiriladi (`mergeOrderItems`, `orders.service.ts:126-142`) |
| Qoldiq yetmasa | `409 Conflict`, tranzaksiya to'liq bekor bo'ladi — `orders.service.ts:213-215` |
| Bekor qilish | Qoldiq `KIRIM` bilan qaytadi — `orders.service.ts:312-378` |
| To'lov qo'shish | Qoldiqdan ko'p to'lovga yo'l qo'ymaydi, `payment_status` avtomatik — `orders.service.ts:380-418` |
| Sotuv raqami | `SOT-YYYY-NNNNNN`, yil ichida ketma-ket, lock bilan himoyalangan — `orders.service.ts:236-245` |

### 1.5 Mijozlar (`modules/customers/`)

CRUD + statistik ustunlar (`order_count`, `total_purchase`, `last_order_at`) SQL JOIN orqali hisoblanadi (`customers.service.ts:59-77`). **Kredit limiti yoki qarz chegarasi yo'q** — `debt` ustuni faqat ma'lumot, sotuvni to'xtatmaydi.

### 1.6 Hisobotlar (`modules/reports/`)

| Endpoint | Nima qaytaradi |
|---|---|
| `GET /reports/dashboard` | Oylik sotuv, faol mijozlar, kritik qoldiq, to'lanmagan summa, 6 oylik grafik, kategoriya ulushi, oxirgi 5 sotuv |
| `GET /reports/sales` | Davr bo'yicha tushum/foyda, top-6 mahsulot, top-6 mijoz. Chegirma **proporsional taqsimlanadi** (`PRORATED_REVENUE_SQL`, `reports.service.ts:41`), shuning uchun top-N yig'indisi umumiy tushumdan oshmaydi |
| `GET /reports/stock` | Ombor/kategoriya kesimida qiymat, kritik ro'yxat |

`low_stock_delta` va `unpaid_delta` doim **0** qaytadi — izoh kodda aniq yozilgan: tarixiy qoldiq/to'lov holati saqlanmaydi, soxta raqam qo'yilmaydi (`reports.service.ts:92-100`). Bu halol yechim, lekin amalda "o'tgan oyga nisbatan o'zgarish" ko'rsatkichi ishlamaydi.

### 1.7 Boshqa modullar (qisqa)

| Modul | Holat |
|---|---|
| `categories` | Ierarxik CRUD, `ADMIN`/`MENEJER` yozadi, slug avtomatik — kodga qarab ishlaydi |
| `suppliers` | Oddiy CRUD, faollik belgisi bor, lekin **qarz/to'lov yo'q** (3.7-band) |
| `warehouses` | CRUD faqat `ADMIN`, `manager_id` bor |
| `units` | Faqat `GET` — ro'yxat qattiq (seed orqali) |
| `users` | CRUD faqat `ADMIN` (2.2-bandga qarang — bu profil sahifasini buzadi) |

---

## 2. Nima ishlaydi va qanchalik puxta

### 2.1 — JUDDA MUHIM: refresh token backendda bor, frontend ishlatmaydi

- Access token muddati **15 daqiqa** (`03-backend/src/config/configuration.ts:42`, `JWT_EXPIRES_IN ?? '15m'`).
- `POST /auth/refresh` to'liq ishlaydi (`auth.service.ts:69-83`).
- Frontend tomonida esa `02-frontend/src/shared/lib/api.ts:103-115` — 401 kelganda shunchaki `tokenStore.clear()` va `/login`ga yo'naltiradi. **Hech qayerda `refresh_token` ishlatilmaydi**, `tokenStore.getRefresh()` faqat saqlash uchun yozilgan (`api.ts:55`), lekin uni o'qib ishlatadigan kod yo'q.
- Natija: har 15 daqiqada foydalanuvchi **majburan** tizimdan chiqariladi, hatto faol ishlayotganda ham (masalan POS'da sotuv yozayotganda token tugaydi — amalni yo'qotadi).

### 2.2 — JIDDIY: profil sahifasi o'z ma'lumotini saqlay olmaydi (403)

- `02-frontend/src/features/profile/ProfilePage.tsx:152` — "Shaxsiy ma'lumotlar" formasi `PATCH /users/:id` ga yuboradi.
- `03-backend/src/modules/users/users.controller.ts:13` — butun controller `@Roles(UserRole.ADMIN)` bilan yopilgan.
- Natija: `MENEJER`, `OMBORCHI`, `SOTUVCHI` profil sahifasida "Saqlash" tugmasini bossa — **403 Forbidden**. Faqat `ADMIN` o'z profilini shu yo'l bilan tahrirlay oladi. Kod ikkala tomonda ham to'g'ri yozilgan, lekin bir-biriga mos emas — bu integratsiya xatosi, aniqlanmagan holda qolgan.

### 2.3 — JIDDIY: bosh sahifa (`/`) OMBORCHI va SOTUVCHI uchun ishlamaydi

- `02-frontend/src/app/layouts/AppLayout.tsx:34` — `/` (Boshqaruv paneli) sidebar'da **hech qanday rol cheklovisiz**, hammaga ko'rinadi.
- `02-frontend/src/features/dashboard/DashboardPage.tsx:40` — har bir foydalanuvchi kirishda `GET /reports/dashboard` chaqiradi.
- `03-backend/src/modules/reports/reports.controller.ts:11` — **butun** `/reports/*` controller `@Roles(ADMIN, MENEJER)` bilan yopilgan.
- Brief esa (`docs/LOYIHA-BRIEF.md:246`) `/reports/dashboard` uchun ruxsatni `auth` (hammaga) deb belgilagan edi.
- Natija: `OMBORCHI` yoki `SOTUVCHI` tizimga kirgach, standart bosh sahifasi `403` qaytaradi va xato bloki ko'rsatiladi (`DashboardPage.tsx` `isError` holati) — ya'ni ularning **birinchi ekrani ishlamaydi**.

### 2.4 — Ko'rsatish uchun qilingan: profil sahifasining 3 bo'limi

`ProfilePage.tsx` ichida:
- **Rasm yuklash** — tugma bosilganda faqat `toast.info("Rasm yuklash imkoniyati tez orada qo'shiladi")` (`ProfilePage.tsx:233`). Hech qanday fayl so'rovi yo'q.
- **Parolni o'zgartirish** — `onSubmitSecurity()` funksiyasi hech qanday API chaqirmaydi, shunchaki `toast.success('Parol yangilandi')` ko'rsatadi va formani tozalaydi (`ProfilePage.tsx:172-175`). Backendda `PATCH /auth/change-password` **mavjud va ishlaydi**, lekin bu forma uni chaqirmaydi — foydalanuvchi "parol yangilandi" deb o'ylaydi, aslida eski parol amalda qoladi.
- **Bildirishnomalar** va **Til** — faqat `useState` ichida, hech qayerga saqlanmaydi, sahifa yangilansa yo'qoladi (`ProfilePage.tsx:99-105, 177-183`).

### 2.5 — Ko'rsatish uchun qilingan: Hisobotlar sahifasidagi eksport

`02-frontend/src/features/reports/ReportsPage.tsx:69-71` — "Excel" va "PDF" tugmalari faqat `toast.info("Eksport 4-bosqichda backend orqali ulanadi")` ko'rsatadi. **4-bosqich allaqachon tugagan**, lekin bu ulash hali ham qilinmagan. "Hisobot yaratish" tugmasida esa `onClick` **umuman yo'q** (`ReportsPage.tsx:82`).

### 2.6 — Haqiqatan ishlaydigan eksport: Mahsulotlar sahifasi

Farqli o'laroq, `02-frontend/src/features/products/ProductsPage.tsx:206-208` + `shared/lib/csv.ts` — "Eksport" tugmasi joriy jadval qatorlaridan **haqiqiy CSV fayl** generatsiya qiladi va yuklab beradi (`downloadCsv`). Bu — client-side eksport, serverga murojaat qilmaydi, shuning uchun faqat ekrandagi (bitta sahifadagi) qatorlarni eksport qiladi, butun bazani emas.

### 2.7 — JIDDIY: `GET /stock` xotirada sahifalanadi

`EVOLYUTSIYA-HISOBOTI.md` (3-bosqich, 206-243 qatorlar) `GET /products` uchun xotiradagi sahifalashni SQL ga ko'chirganini maqtaydi. Lekin **xuddi shu muammo** `stock.service.ts` da hali ham bor:
- `stock.service.ts:37-46` — **barcha** mahsulotlar va **barcha** `stock` qatorlari to'liq xotiraga yuklanadi (`this.stockRepo.find()` — filtrsiz).
- `stock.service.ts:79, 84-85` — daraja bo'yicha filtr va sahifalash **JS massivida** (`.filter()`, `.slice()`) bajariladi.
- `stock.service.ts:90-138` (`summary()`) xuddi shu naqsh — har chaqiruvda butun `products` va butun `stock` jadvali xotiraga ko'chadi.
- Hozircha 48 mahsulot × 3 ombor = 144 qatorda sezilmaydi, lekin bu **aynan** 3-bosqichda tuzatilgan xato, faqat boshqa modulda qaytarilgan.

### 2.8 — Ishonchli qismlar (tranzaksiya, lock, validatsiya tasdiqlangan)

| Qoida | Qayerda | Tasdiq |
|---|---|---|
| Sotuv yaratish bitta tranzaksiya | `orders.service.ts:187-309` | `dataSource.transaction()` ichida |
| Qoldiqni poyga holatidan himoya | `orders.service.ts:204-210`, `stock-movements.service.ts:63-70` | `setLock('pessimistic_write')` |
| Qoldiq invarianti (`KIRIM` qo'shadi, `CHIQIM`/`KORREKSIYA` ayiradi) | `stock-movements.service.ts:78`, `orders.service.ts:348-353` | Izohda aniq yozilgan, 4-bosqich integratsiya testi orqali tasdiqlangan (`EVOLYUTSIYA-HISOBOTI.md:290`) |
| Parol uch qatlamli himoya | `user.entity.ts:30-32` (`select:false`, `@Exclude()`) + `orders.service.ts` dagi `pickUser()` oq ro'yxati | Kodda ko'rinadi |
| SQL in'eksiyadan himoya (`sortBy`) | `products.service.ts:14`, `users.service.ts:15`, `customers.service.ts:34-39` | Whitelist to'plam ishlatiladi |
| Global `ValidationPipe` | `main.ts:20-27` | `whitelist`, `forbidNonWhitelisted`, `transform` yoqilgan |

---

## 3. Ma'lumotlar modelidagi bo'shliqlar

| # | Savol | Holat | Dalil |
|---|---|---|---|
| 1 | Bir nechta o'lchov birligi / konvertatsiya (qop↔tonna, metr↔dona) | **Yo'q** | `products.entity.ts` — bitta `unit_id FK`, konvertatsiya jadvali yo'q |
| 2 | Narx darajalari (chakana/ulgurji/doimiy mijoz) | **Yo'q** | `products.entity.ts` — faqat `purchase_price`, `sale_price`. `order_items.unit_price` erkin kiritiladi, lekin tizimli narx darajasi yo'q |
| 3 | Mahsulot variantlari (o'lcham/rang/marka) | **Yo'q** | Har bir variant qo'lda alohida SKU sifatida kiritilishi kerak |
| 4 | Partiya/seriya/ishlab chiqarilgan sana/sertifikat | **Yo'q** | `stock` jadvalida faqat `product_id + warehouse_id + quantity`, partiya darajasida emas |
| 5 | Qaytarish (vozvrat) / almashtirish | **Yo'q** | `MovementType` da faqat `KIRIM/CHIQIM/KORREKSIYA`; alohida "RETURN" oqimi, sababini yozish mexanizmi yo'q |
| 6 | Yetkazib berish / transport / haydovchi / manzil | **Yo'q** | `orders` jadvalida yetkazib berish bilan bog'liq ustun yo'q, `delivery`/`haydovchi` so'zlari kod bazasida topilmadi |
| 7 | Yetkazib beruvchidan kirim hujjati + unga qarz/to'lov | **Yo'q** | `suppliers` jadvalida `debt`/`balance` yo'q; `stock_movements.reference_type = SUPPLY` yozilishi mumkin, lekin unga bog'liq hujjat/to'lov entity yo'q — kirim shunchaki bitta harakat qatori, moliyaviy hisob-kitob yo'q |
| 8 | Kassa / bank hisobi | **Yo'q** | Hech qanday `cash_register`/`bank_account` jadvali yoki moduli yo'q. `payments.method` bor, lekin bu faqat sotuv to'lovining USULI, umumiy kassa qoldig'i hisoblanmaydi |
| 9 | Oldindan buyurtma (zakaz, keyin olib ketish) | **Yo'q** | `order_status` da `YANGI/TASDIQLANGAN/YETKAZILGAN/BEKOR_QILINGAN` bor, lekin sotuv yaratilishi bilanoq qoldiq **darhol** kamayadi (`orders.service.ts:272-290`) — ya'ni "buyurtma" tushunchasi mavjud emas, har bir yozuv zudlik bilan bajariladigan sotuv |
| 10 | Qator darajasida / foizli chegirma | **Qisman** | `orders.discount` — faqat sotuv darajasida, qattiq summa (`orders.service.ts:233`: `Math.max(0, Math.min(dto.discount, subtotal))`). `order_items` da chegirma ustuni yo'q, foiz emas |
| 11 | Narx tarixi / narx o'zgarishi jurnali | **Yo'q** | `products.sale_price` yangilansa, eski qiymat hech qayerda saqlanmaydi (audit log yo'q — 4.2-bandga qarang). Faqat `order_items.unit_price` o'sha sotuv paytidagi narxni "muzlatib" saqlaydi — bu global narx tarixi emas |
| 12 | Mijoz kredit limiti | **Yo'q** | `customers.debt` faqat ko'rsatkich, `orders.create()` da uni tekshiradigan shart yo'q (`orders.service.ts` da `customer.debt` hech qayerda o'qilmaydi) |

---

## 4. Texnik cheklovlar

### 4.1 Autentifikatsiya

- Access token — 15 daqiqa (`config/configuration.ts:42`). Refresh token backendda ishlaydi, **frontendda ishlatilmaydi** (2.1-band). Amaliy natija: foydalanuvchi har 15 daqiqada chiqarib yuboriladi.
- `logout` server tomonda hech narsa qilmaydi (token blacklist yo'q) — `auth.controller.ts:43-47`. Agar token o'g'irlansa, "logout" uni bekor qilmaydi, u muddati tugagunicha ishlayveradi.

### 4.2 Audit log

- `stock_movements` dan tashqari **umuman audit jurnali yo'q**. Kim qachon mahsulot narxini o'zgartirgani, mijoz ma'lumotini tahrirlagani, foydalanuvchi rolini o'zgartirgani — hech qayerda yozilmaydi. `products`, `customers`, `users`, `suppliers` jadvallarida `updated_at` bor, lekin "kim" ustuni yo'q.

### 4.3 Ko'p filial / ko'p kompaniya

- `warehouses` jadvali orqali **bir kompaniya ichida ko'p filial** qo'llab-quvvatlanadi (seedda 3 ta ombor). Lekin **ko'p-tenant** (bir nechta mustaqil kompaniya bir bazada, ma'lumotlari bir-biridan ajratilgan) arxitekturasi yo'q — hamma jadval global, `company_id` kabi ustun yo'q.

### 4.4 Fayl yuklash

- `products.image_url VARCHAR(500)` ustuni bazada va entity'da bor (`product.entity.ts`), lekin:
  - Backendda **hech qanday** fayl yuklash endpointi yo'q (`main.ts` da multer/static sozlamasi yo'q).
  - Frontend mahsulot formasida (`ProductsPage.tsx:364-452`) **`image_url` uchun maydon umuman yo'q** — URL kiritish imkoni ham yo'q.
  - Natija: ustun bor, lekin uni to'ldirishning birorta yo'li yo'q (faqat to'g'ridan-to'g'ri bazaga qo'lda yozish bilan).

### 4.5 Chop etish

- Sotuv tafsiloti sahifasida "Chop etish" tugmasi bor — `OrderDetailPage.tsx:146-147` — lekin u faqat brauzerning standart `window.print()` funksiyasini chaqiradi. Loyihada `@media print` qoidasi **topilmadi** (`styles/`, `index.css` da yo'q) — demak chop etilganda sidebar, topbar va tugmalar ham qog'ozga chiqadi, alohida chek/invoys shabloni yo'q.
- Yuk xati, rasmiy hisob-faktura shakli — topilmadi.

### 4.6 Offline / mobil

- Responsive qatlam bor (`EVOLYUTSIYA-HISOBOTI.md:90-92`): 1280/1024/768px breakpointlar tasdiqlangan.
- Offline rejim (Service Worker orqali keshlash, so'rovlarni navbatga qo'yish) — **yo'q**. `mockServiceWorker.js` faqat MSW (mock API) uchun, haqiqiy offline-first strategiya emas.

### 4.7 Zaxira nusxa va eksport

- Loyihada `pg_dump`/backup skripti **topilmadi** (butun repo bo'yicha qidirildi). `04-database/sql/` faqat sxema/indeks/view fayllari, avtomatik zaxira mexanizmi yo'q.
- Ma'lumotlar eksporti faqat Mahsulotlar sahifasida (CSV, client-side, joriy sahifa doirasida) ishlaydi (2.6-band). Boshqa modullarda (sotuvlar, mijozlar, harakatlar) eksport tugmasi umuman yo'q.

### 4.8 Unumdorlik

| Joy | Holat | Dalil |
|---|---|---|
| `GET /products` | SQL darajasida sahifalash, filtr, saralash | `products.service.ts:86-98` |
| `GET /stock` va `GET /stock/summary` | **Xotirada** — har chaqiruvda butun `products` + butun `stock` jadvali yuklanadi | `stock.service.ts:37-46, 91-93` |
| Indekslar | 53 ta, jumladan `pg_trgm` trigram (`ILIKE '%...%'` qidiruv uchun) | `04-database/sql/02-indexes.sql` |
| `synchronize` | Production uchun o'chirilgan (`DB_SYNCHRONIZE` orqali boshqariladi) | `EVOLYUTSIYA-HISOBOTI.md:289` |

**Xulosa:** hozirgi mahsulot/ombor hajmida (48 mahsulot, 3 ombor, ~96 sotuv) hech qanday sezilarli sekinlik bo'lmaydi. Lekin `stock.service.ts` dagi xotirada ishlov berish **mahsulot soni minglab, omborlar soni o'ndan ortiq bo'lsa** — har bir `GET /stock` so'rovi butun jadvalni (o'nlab-yuzlab ming qator) xotiraga ko'chiradi va JS da filtrlaydi. Bu aniq keyingi bosqichda tuzatilishi kerak bo'lgan joy, xuddi `products.service.ts` da qilingani kabi.

---

## 5. UI/UX bo'shliqlari

### 5.1 Kundalik ishga moslik — sahifa bo'yicha

| Sahifa | Kundalik ishga mosligi |
|---|---|
| `/orders/new` (Yangi sotuv, POS) | Mos — mahsulot qidiruv, kategoriya chip, savat, mijoz tezkor qo'shish mavjud. Lekin pastda keltirilgan kamchiliklar bilan |
| `/products` | Mos — jadval, filtr, CRUD, real CSV eksport ishlaydi |
| `/warehouse`, `/warehouse/movements` | Mos — ombor tanlash, harakat yaratish formasi |
| `/orders`, `/customers` | Mos — ro'yxat, filtr |
| `/reports` | **Qisman** — grafiklar ishlaydi, lekin eksport tugmalari ishlamaydi (2.5-band) |
| `/profile` | **Zaif** — 3 ta bo'lim (rasm, parol, bildirishnoma) ko'rsatish uchun, saqlanmaydi (2.4-band) |

### 5.2 POS ekranida sotuvni necha bosish bilan yakunlash

`NewOrderPage.tsx` tahlili: mijoz tanlash (1) → ombor tanlash (odatda standart, 0) → mahsulotni bosish har biri uchun alohida (N bosish, N = savatdagi qator soni) → to'lov usulini tanlash (1) → "Sotuvni yakunlash" (1). Jami **N+3** bosish, bitta mahsulotli sotuv uchun minimal ~4 bosish.

Yetishmayotgan tezlashtirish vositalari:
- **Shtrix-kod skaneri** — qidiruv maydonida matn sifatida "shtrix-kod" so'zi yozilgan (`NewOrderPage.tsx:225`: `placeholder="Mahsulot nomi, SKU yoki shtrix-kod"`), lekin bu faqat matn — skanerni avtomatik aniqlash, Enter bosilganda avtomatik savatga qo'shish kabi mantiq **kodda yo'q**. Skaner klaviatura kabi matn kiritadi va foydalanuvchi qidiruv natijasidan qo'lda bosishi kerak bo'ladi.
- **Klaviatura yorliqlari** — savatga qo'shish, miqdorni o'zgartirish, yakunlash uchun hotkey'lar topilmadi (faqat mahsulot kartasida `Enter`/`Space` bilan savatga qo'shish bor, `NewOrderPage.tsx:260-263`).
- **"Qoralama saqlash"** tugmasi — faqat `toast.info('Qoralama saqlandi')`, haqiqatda hech narsa saqlanmaydi (`NewOrderPage.tsx:205-207`).

### 5.3 Ekranda ko'rinmaydigan muhim ma'lumot

- POS ekranida **mijozning kredit limiti/maksimal qarzi** haqida ogohlantirish yo'q — faqat joriy qarz ko'rsatiladi (`NewOrderPage.tsx:341-348`), lekin sotuvni cheklamaydi (3.12-bandga mos).
- Mahsulot kartochkasida **yetkazib beruvchi** va **so'nggi kirim sanasi** ko'rsatilmaydi — xaridni rejalashtirish uchun foydali bo'lardi.
- Sotuv ro'yxatida **sof foyda** (har bir sotuv bo'yicha) ko'rsatilmaydi, faqat umumiy hisobotda bor.

---

## 6. Xulosa: tayyorlik darajasi

| Qism | Baho | Izoh |
|---|---|---|
| Autentifikatsiya (login/register) | **Tayyor** | Ishlaydi, xavfsiz (bcrypt, email sanash hujumidan himoya) |
| Token yangilash (sessiya uzayishi) | **Yo'q** | Backend bor, frontend ulanmagan — 15 daqiqada majburiy chiqish |
| Mahsulot CRUD | **Tayyor** | Kodga qarab ishonchli, SKU/kategoriya/birlik tekshiruvi bor |
| Ombor qoldig'i / harakatlar | **Tayyor (biznes-mantiq), qisman (unumdorlik)** | Tranzaksiya/lock mustahkam, lekin `GET /stock` xotirada ishlaydi |
| Sotuv (POS) | **Tayyor** | Tranzaksiya, lock, qoldiq nazorati, bekor qilish — hammasi tasdiqlangan |
| Mijozlar / qarz | **Qisman** | Qarz to'g'ri hisoblanadi, lekin kredit limiti yo'q |
| Yetkazib beruvchilar | **Qisman** | CRUD bor, lekin moliyaviy hisob (qarz/to'lov) yo'q |
| Hisobotlar (ko'rish) | **Tayyor** | Dashboard, sotuv, ombor hisobotlari to'g'ri hisoblanadi |
| Hisobotlar (eksport) | **Yo'q** | Excel/PDF tugmalari ishlamaydi |
| Profil / sozlamalar | **Yo'q (aslida)** | Rasm, parol, bildirishnoma, til — hech biri saqlanmaydi; shaxsiy ma'lumot formasi esa backend ruxsati bilan ziddiyatda (403) |
| Rol asosidagi ruxsat | **Qisman** | Ko'pchilik joyda to'g'ri, lekin `/reports/dashboard` va `/users/:id` da brief bilan mos kelmaydigan cheklovlar bor |
| Fayl yuklash (rasm) | **Yo'q** | Ustun bor, mexanizm yo'q |
| Chop etish / hisob-faktura | **Yo'q (shakl sifatida)** | Faqat `window.print()`, maxsus shablon yo'q |
| Zaxira nusxa | **Yo'q** | Hech qanday backup mexanizmi topilmadi |
| Narx darajalari / variant / partiya / qaytarish / dostavka / kassa | **Yo'q** | 3-bo'limga qarang — barchasi modelda yo'q |

### Umumiy xulosa

Yadro — **sotuv va ombor hisobi** — kod darajasida ishonchli qilingan: tranzaksiyalar, qulflash,
qoldiq invarianti, to'lov holati avtomatikasi barchasi testlar bilan tasdiqlangan va amalda
ishlaydi. Bu loyihaning eng kuchli tomoni.

Lekin uni **bugun haqiqiy do'konga qo'yib yuborilsa**, uch narsa darhol muammo tug'diradi:

1. **Foydalanuvchilar har 15 daqiqada tizimdan chiqarib yuboriladi** (2.1-band) — chunki
   frontend refresh token mexanizmini ishlatmaydi. Sotuvchi savat to'ldirib, to'lov kiritayotganda
   sessiya tugashi mumkin.
2. **OMBORCHI va SOTUVCHI kirganda bosh sahifa xato beradi** (2.3-band) — `/reports/dashboard`
   ruxsati brief bilan mos kelmaydi, ular har safar login qilgach xato ekranini ko'radi.
3. **Hisobotlarni Excel/PDF qilib olib chiqib bo'lmaydi** (2.5-band) va **moliyaviy hujjatlarning
   katta qismi** (yetkazib beruvchiga qarz, kassa, chek/hisob-faktura) tizimda umuman yo'q —
   buxgalteriya oyning oxirida qo'lda hisob-kitob qilishga majbur bo'ladi.

Shu uchtasi tuzatilmaguncha, tizim "demo sifatida ishonchli, ammo ishxonada kundalik ishlatish
uchun ikkinchi marta ochilgach to'siqqa uchraydigan" holatda qoladi.

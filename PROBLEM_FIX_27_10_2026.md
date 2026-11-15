# BINOKOR — YAKUNIY MUAMMOLAR VA TUZATISHLAR REJASI
**Hujjat kodi:** `PROBLEM_FIX_27_10_2026.md`  
**Sana:** 27-Oktyabr, 2026-yil  
**Ekspertlar:** Katta Data Analitik (Lead Systems & Data Architect) & 15 yillik Qurilish Materiallari Savdo Tarmoqlari Egasi (Retail Chain Owner)  
**Tizim holati auditi:** Loyiha kod bazasi, PostgreSQL 18 sxemasi, NestJS 11 backend va React 19 frontend to'liq tekshirildi va sinovdan o'tkazildi.

---

## 📌 Hujjat Mundarijasi
1. [Metodologiya va Holatlar Standarti](#1-metodologiya-va-holatlar-standarti)
2. [BOSQICH 0: Kritik Xavfsizlik va RBAC Huquqlari Tuzatishlari](#2-bosqich-0-kritik-xavfsizlik-va-rbac-huquqlari-tuzatishlari)
3. [BOSQICH 1: Data Analitika, Baza Arxitekturasi va Algoritmlar](#3-bosqich-1-data-analitika-baza-arxitekturasi-va-algoritmlar)
4. [BOSQICH 2: Qurilish Mollari Savdosi — Sohaviy Jarayonlar](#4-bosqich-2-qurilish-mollari-savdosi--sohaviy-jarayonlar)
5. [BOSQICH 3: Kassa Tezligi, POS va O'zbekiston Fiskal Qonunchiligi](#5-bosqich-3-kassa-tezligi-pos-va-ozbekiston-fiskal-qonunchiligi)
6. [BOSQICH 4: Qo'shimcha Xavfsizlik, Xatoliklar va Audit Jurnali](#6-bosqich-4-qoshimcha-xavfsizlik-xatoliklar-va-audit-jurnali)
7. [Ilgari Aniqlangan va Allaqachon Tuzatilgan Xatolar Registri](#7-ilgari-aniqlangan-va-allaqachon-tuzatilgan-xatolar-registri)
8. [Amalga Oshirish Ketma-ketligi va Boshqaruv Xulosasi](#8-amalga-oshirish-ketma-ketligi-va-boshqaruv-xulosasi)

---

## 1. Metodologiya va Holatlar Standarti

Har bir nuqson va vazifa uchun quyidagi qat'iy standart belgilangan:
- **ID:** Bo'lim va tartib raqami.
- **Kategoriya:** Muammo yo'nalishi (Security, Data, Retail Domain, Fiscal, UI/UX).
- **Faktik Joylashuv:** Aniq fayllar va qatorlar.
- **Aniq Muammo (Faktik dalil):** Kodda nima buzilgani yoki qanday xavf mavjudligi.
- **Biznes va Texnik Oqibat:** Agar tuzatilmasa, real savdoda nima sodir bo'lishi.
- **Aniq Kod Darajasidagi Yechim:** Backend, Frontend va DB uchun qadamma-qadam yechim.
- **Holati:**
  - 🔴 **Ishlanmagan** — Muammo mavjud, kodda hali tuzatilmagan.
  - 🟡 **Qisman** — Boshlangan yoki yarimta ishlangan, kamchiliklari bor.
  - 🟢 **Ishlangan** — To'liq tuzatilgan va avtotestlar bilan tasdiqlangan.

---

## 2. BOSQICH 0: Kritik Xavfsizlik va RBAC Huquqlari Tuzatishlari

Ushbu bosqich birinchi navbatda (1–2 kun ichida) qilinishi shart. Aks holda tizimga tashqaridan hujum qilinishi yoki ichki xodimlar tijoriy sirlarni o'g'irlashi mumkin.

---

### [SEC-01] Ochiq Admin ro'yxatdan o'tishi (Public Registration Privilege Escalation)
* **Holati:** 🟢 **Ishlangan** (B2 bo'limi, 2026-11-11; frontend regress B2 da yopildi)
* **Kategoriya:** Security / RBAC
* **Faktik Joylashuv:**
  * Backend DTO: `03-backend/src/modules/auth/dto/auth.dto.ts` (qatorlar 44–48)
  * Backend Service: `03-backend/src/modules/auth/auth.service.ts` (qatorlar 38–46)
  * Backend Controller: `03-backend/src/modules/auth/auth.controller.ts` (qatorlar 14–21)
* **Muammo:**
  `POST /api/v1/auth/register` ochiq (`@Public()`) endpoint bo'lib, so'rov tanasida `role` qabul qiladi:
  ```typescript
  // auth.service.ts:43
  role: dto.role ?? UserRole.SOTUVCHI,
  ```
  Tashqaridan istalgan foydalanuvchi `{"role": "ADMIN"}` yuborib, hech qanday to'siqsiz to'laqonli Admin hisobini yarata oladi. Bu amalda cURL orqali tekshirildi va tasdiqlandi.
* **Oqibat:**
  Tizim tarmoqqa chiqarilishi bilan buzg'unchi bir soniyada korxonaning barcha datalarini o'chirib yuborishi, foydalanuvchilarni bloklashi yoki pullarni o'zgartirishi mumkin.
* **Yechim:**
  1. `RegisterDto` dan `role` maydonini butunlay olib tashlash — **bajarildi** (ishchi
     daraxtda, hali commit qilinmagan): `auth.dto.ts`dagi `RegisterDto.role` o'chirilgan,
     `auth.service.ts:43` endi shartsiz `role: UserRole.SOTUVCHI` yozadi, global
     `ValidationPipe({ forbidNonWhitelisted: true })` esa `role` maydoni yuborilsa 400
     qaytaradi. Bu qism to'liq ishlaydi va regress testi bilan tasdiqlangan
     (`auth.e2e-spec.ts`: *"role parametrini qabul qilmaydi"*).
  2. **Tuzatish (2026-10-27, domen eksperti):** boshlang'ich hujjatdagi "`/auth/register`
     ni butunlay o'chirish yoki faqat `ADMIN` uchun qoldirish" tavsiyasi
     `docs/LOYIHA-BRIEF.md` 7-bo'lim bilan ziddiyatga kirishadi — u yerda `/register`
     ("Ro'yxatdan o'tish") 12 sahifadan biri sifatida **majburiy** deliverable qilib
     belgilangan va `6-bo'lim`da `/auth/register` ochiq (`—` rol) endpoint sifatida
     tasdiqlangan. LOYIHA-BRIEF — "yagona haqiqat manbasi" bo'lgani uchun uni chetga
     surib bo'lmaydi, lekin **real qurilish mollari do'konida xodim o'zini-o'zi
     ro'yxatdan o'tkazib, darhol tizimga kirishi haqiqiy amaliyotga mos emas** — har
     qanday real ERP'da yangi xodimni faqat HR/ADMIN kiritadi (shaxsini tasdiqlagandan
     keyin). Shuning uchun ikkala talabni murosaga keltiruvchi to'g'ri yechim:
     - `/auth/register` endpoint **ochiq qoladi** (sahifa/marshrut mavjud, universitet
       talabi va demo-rejim uchun), lekin yaratilgan hisob **`is_active: false`** bilan
       saqlanadi va token qaytarilmaydi — javobda faqat
       `"Hisobingiz yaratildi, administrator tasdiqlashini kuting"` xabari qaytadi.
     - ADMIN `PATCH /users/:id` (`is_active: true`) orqali hisobni faollashtiradi —
       bu allaqachon mavjud endpoint, yangi endpoint kerak emas.
     - Konfiguratsiya darajasida `AUTH_PUBLIC_REGISTER_AUTO_ACTIVATE` (default `false`)
       bayrog'i qoldiriladi — faqat lokal demo/o'quv muhitida `true` qilib, darhol
       faollashtirish (hozirgi xatti-harakat) saqlanishi mumkin; production `.env`da
       bu bayroq albatta `false` bo'lishi talab qilinadi (A-bo'lim konfiguratsiya
       auditida tekshiriladi).
     - Xodimlarni **qat'iy** ravishda kiritishning asosiy yo'li baribir `POST /users`
       (ADMIN) bo'lib qoladi — `/auth/register` faqat zahira/demo yo'l.
  3. SEC-01 bilan birga **SYS-01** (rate limiting) `/auth/register`ga ham albatta
     qo'llanilsin — ochiq endpoint ekanligi sababli bu endi qat'iy talab.

**Qanday bajarildi (B2, 2026-11-11):** `AUTH_PUBLIC_REGISTER_AUTO_ACTIVATE` bayrog'i
qo'shildi (prod'da Joi majburan `false` qiladi); `auth.service.ts` `register()` prod
rejimida `is_active:false` bilan yaratadi va token qaytarmaydi, javob
`{pending:true, message:"...tasdiqlashini kuting"}`; ADMIN mavjud
`PATCH /users/:id {is_active:true}` orqali faollashtiradi. Frontendda `RegisterPage.tsx`
va `auth.store.ts`dagi `RegisterPayload`dan `role` maydoni butunlay olib tashlandi
(B1 nachalnik ko'rigida backend allaqachon `role`ni rad etgani, lekin frontend hali
yuborayotgani — ro'yxatdan o'tishni **butunlay buzib qo'ygan** regressiya — ACCEPTANCE
A-bo'limida aniqlanib B2 da yopildi). Rozilik checkboxi yangi `/privacy` sahifasiga
bog'landi. B3 qabul auditida qo'shimcha topildi: ADMIN kutayotgan hisoblarni UI da
ko'rmasdi — `UsersPage.tsx`ga holat filtri (Hammasi/Faol/Kutmoqda), ogohlantirish banneri
va bir bosishda faollashtirish qo'shildi.
**Tasdiqlovchi testlar:** `test/auth.e2e-spec.ts` (`{"role":"ADMIN"}` → 400; prod rejimda
register → `is_active=false` → login 401 → faollashtirgandan keyin muvaffaqiyatli),
`RegisterPage.test.tsx` (forma `role` yubormaydi). Tester 2026-11-13: jonli serverda
`{"role":"ADMIN"}` bilan register → **400** tasdiqlandi; `NODE_ENV=production` + dev JWT
siri bilan server **ishga tushmadi** (prod gate ishlaydi).

---

### [SEC-02] Sotuvchi va Omborchilarga Tovarlarning Asl Kelish Narxi (Tannarxi) Ochiqligi
* **Holati:** 🟢 **Ishlangan** (B1 bo'limi, 2026-11-11)
* **Kategoriya:** RBAC / Data Privacy
* **Faktik Joylashuv:**
  * Backend Service: `03-backend/src/modules/products/products.service.ts` (qatorlar 315–316)
  * Backend Controller: `03-backend/src/modules/products/products.controller.ts` (qatorlar 26–37)
  * Frontend CSV: `02-frontend/src/features/products/ProductsPage.tsx` (qator 76)
  * Frontend Detail: `02-frontend/src/features/products/ProductDetailPage.tsx` (qatorlar 242–263)
* **Muammo:**
  `GET /products` va `GET /products/:id` har qanday autentifikatsiyadan o'tgan xodimga (shu jumladan kassir va yukchiga) `purchase_price` ni qaytaradi.
  Frontendda esa "Narxlar" blokida `Kelish narxi`, `Foyda` va `Marja: 35%` ko'rinib turibdi. "Eksport" tugmasi orqali kassir barcha mahsulotlar tannarxini CSV formatda yuklab oladi.
* **Oqibat:**
  Kassir va sotuvchilar xo'jayinning marjasini bilib olib, mijozlarga "aslida buni 40 000 ga olganmiz, 65 000 ga sotyapmiz" deb narxni tushirishni talab qiladi, o'zlari chetdan xuddi shu ta'minotchidan tovar olib "chap" savdo boshlaydi yoki ma'lumotni raqobatchilarga sotadi.
* **Yechim:**
  1. `ProductsService.mapToListItem` funksiyasiga joriy foydalanuvchi roli uzatilsin:
  ```typescript
  if (user.role === UserRole.SOTUVCHI || user.role === UserRole.OMBORCHI) {
    delete item.purchase_price;
  }
  ```
  2. Frontend `ProductDetailPage.tsx` da "Narxlar" bloki faqat `ADMIN` va `MENEJER` uchun ko'rinsin.
  3. `ProductsPage.tsx` dagi CSV eksport ustunlaridan `purchase_price` sotuvchi rolida o'chirilsin.

**Qanday bajarildi (B1, 2026-11-11):** `products.service.ts` endi rolga qarab
`purchase_price`ni javobdan **olib tashlaydi** (`null` emas); `ProductDetailPage.tsx`
"Narxlar" bloki va `ProductsPage.tsx` CSV ustuni `isManager(user)` bilan o'raldi.
Nachalnik ko'rigida **3 qo'shimcha chetlab o'tish yo'li** topildi va shu bandda yopildi:
(1) `GET`/`POST /stock-movements` ichidagi `product` to'liq entity qaytarardi — endi
har doim `{id,name,sku,unit}`gacha qisqartiriladi; (2) `GET /stock`/`stock/summary`dagi
tannarxdan hisoblangan `value` xuddi shu qoidaga bo'ysundirildi; (3) `GET /products/barcode/:code`
(POS-01 dan keyin qo'shilgan yangi yo'l) uchun ham E nachalnik ko'rigida qo'shimcha test
bilan tasdiqlandi.
**Tasdiqlovchi testlar:** `products.e2e-spec.ts` (4 rol × `GET /products`/`:id`/`/stock`),
`ProductDetailPage.test.tsx`, `ProductsPage.test.tsx`. Tester 2026-11-13: jonli serverda
4 rol bo'yicha tannarx niqoblashi real so'rovlarda tasdiqlandi.

---

### [SEC-03] Ta'minotchilar Shaxsiy Aloqa Ma'lumotlarining Himoyalanmaganligi
* **Holati:** 🟢 **Ishlangan** (B1 bo'limi, 2026-11-11)
* **Kategoriya:** RBAC / Data Privacy
* **Faktik Joylashuv:**
  * Backend Controller: `03-backend/src/modules/suppliers/suppliers.controller.ts` (qatorlar 18–29)
* **Muammo:**
  `GET /suppliers` va `GET /suppliers/:id` endpointlarida `@Roles` yo'q. Istalgan xodim ta'minotchilarning shaxsiy telefon raqamlari, hisob-raqamlari va INN larini to'liq ko'chirib oladi.
* **Oqibat:**
  Do'konning ko'p yillik ta'minotchi zanjiri va eksklyuziv kelishuvlari xodimlar orqali bozorga tarqalib ketadi.
* **Yechim:**
  * `suppliers.controller.ts` darajasida `@Roles(UserRole.ADMIN, UserRole.MENEJER)` o'rnatilsin.
  * Agar sotuvchiga mahsulot kartasida ta'minotchi nomi kerak bo'lsa, faqat `name` ko'rinsin, telefon va INN yashirilsin.

**Qanday bajarildi (B1, 2026-11-11):** `suppliers.controller.ts`ga
`@Roles(ADMIN, MENEJER)` qo'yildi; `product.supplier` javoblarda allaqachon
`{id,name}`gacha qisqartirilgan edi (o'zgarmadi). B3 bo'limida butun backend
bo'ylab har bir mutatsion endpoint qayta auditdan o'tkazildi — `suppliers` dagi
boshqa chetlab o'tish yo'li topilmadi.
**Tasdiqlovchi testlar:** `suppliers.e2e-spec.ts` (4 rol × `GET /suppliers`/`:id` →
OMBORCHI/SOTUVCHI 403); `products.e2e-spec.ts` regress (`supplier` obyektida
`phone`/`inn`/`email`/`address` hech qachon yo'q).

---

### [SEC-04] Omborchining Kassa Ochib Sotuv Qila Olishi (Role Over-privilege)
* **Holati:** 🟢 **Ishlangan** (B1 bo'limi, 2026-11-11)
* **Kategoriya:** RBAC / Separation of Concerns
* **Faktik Joylashuv:**
  * Backend Controller: `03-backend/src/modules/orders/orders.controller.ts` (qatorlar 31–38 va 53–64)
* **Muammo:**
  `POST /orders` va `POST /orders/:id/payments` endpointlarida `@Roles(...)` belgilanmagan. Natijada `OMBORCHI` ham tovar sotishi, pul qabul qilishi mumkin.
* **Oqibat:**
  Vakolatlar aralashuvi: Omborchi ham tovar chiqarib, ham kassa qabul qilsa, do'konda kamomad va o'g'irlikni nazorat qilib bo'lmaydi. Moddiy javobgarlik zanjiri buziladi.
* **Yechim:**
  * `POST /orders` va `POST /orders/:id/payments` endpointlariga faqat `@Roles(UserRole.ADMIN, UserRole.MENEJER, UserRole.SOTUVCHI)` qo'yilsin.
  * `OMBORCHI` faqat ombor harakatlari (`/stock-movements`) va buyurtmani yuklash statusini boshqarsin.

**Qanday bajarildi (B1, 2026-11-11):** `orders.controller.ts`ga aynan shu rol ro'yxati
qo'yildi, OMBORCHI chiqarib tashlandi; `GET /orders`/`:id` OMBORCHI uchun ochiq qoldi
(yetkazishni ko'rish uchun kerak — D3 bo'limida "yetkazishga tayinlash" shu asosda
qurildi). `GET /orders/:id` ichidagi `customer.phone` OMBORCHI uchun niqoblanmagan edi —
yagona qoida `common/customer-pii.util.ts` (`canSeeCustomerContact`) bilan yopildi;
`reports/dashboard` dagi `recent_orders` xom customer PII sizdirardi — `DashboardRecentOrder`
qisqartirilgan tipi bilan yopildi. D3 bo'limida bu qoida **toraytirilgan istisno**
(`canSeeCustomerContactForDelivery`) bilan kengaytirildi — omborchi faqat **o'ziga
tayinlangan** va hali yakunlanmagan yetkazishda mijoz manzilini ko'radi.
**Tasdiqlovchi testlar:** `orders.e2e-spec.ts` (OMBORCHI → `POST /orders`/`payments` → 403,
boshqa 3 rol → muvaffaqiyatli). Tester 2026-11-13: jonli serverda `POST /orders` OMBORCHI → 403 tasdiqlandi.
**Yakuniy jonli tester (2026-11-15, D3 yetkazish):** tayinlangan omborchi mijoz
telefon/manzilini ko'radi, **boshqa** omborchi ko'rmaydi, ro'yxatda hech kim ko'rmaydi,
yetkazilgandan keyin yana yashirinadi; boshqaning buyurtmasini yakunlashga urinish → 403.

---

### [SEC-05] Frontendda Huquqi Bo'lmagan Tugmalarning Ko'rinishi (Phantom UI Buttons)
* **Holati:** 🟢 **Ishlangan** (B2, so'ngra UX-FIX bo'limida 2 qo'shimcha joy topilib yopildi)
* **Kategoriya:** UI / UX / RBAC Sync
* **Faktik Joylashuv:**
  * `02-frontend/src/features/products/ProductsPage.tsx:210` ("Yangi mahsulot", har bir qatorda "Tahrirlash", "O'chirish")
  * `02-frontend/src/features/orders/OrderDetailPage.tsx:150-165` (Status dropdown, "Bekor qilish" tugmasi)
  * `02-frontend/src/features/warehouse/MovementsPage.tsx:259` (`NewMovementForm` formasi)
  * `02-frontend/src/features/dashboard/DashboardPage.tsx` (Umumiy kassa aylanmasi va qarzlar)
* **Muammo:**
  Foydalanuvchi huquqi bo'lmagan amallar UI da ochiq ko'rinadi. Masalan, sotuvchi mahsulotni tahrirlash formasini to'liq to'ldirib, "Saqlash"ni bosgandagina backenddan `403 Forbidden` oladi.
* **Oqibat:**
  Xodimlarda tushunmovchilik, tizim buzilgan degan noto'g'ri tasavvur va samarasiz vaqt yo'qotilishi.
* **Yechim:**
  Frontendda `useAuth()` dagi `user.role` orqali shartli render joriy etilsin:
  ```tsx
  {canManageProducts(user.role) && (
    <Button variant="primary" icon={<Plus />} onClick={openCreate}>Yangi mahsulot</Button>
  )}
  ```

**Qanday bajarildi (B2, 2026-11-11 → UX-FIX, 2026-11-14):** B2 bo'limida ACCEPTANCE
jadvalining **barcha 9 qatori** (mahsulot tugmalari, CSV, "Narxlar" bloki, ombor harakati
formasi, "Yangi sotuv", status/bekor qilish, to'lov/chop etish, moliyaviy KPI, sidebar)
mavjud `useAuth()` yordamchilaridan foydalanib bajarildi. Frontend/UI-UX soha mutaxassisi
auditi (2026-11-14) jonli tizimda 4 rol bilan qayta tekshirganda **yana 2 ta joy**
topdi — bular SEC-05ning aynan shu muammosi, boshqa sahifalarda: (1) `/customers` da
"+ Yangi mijoz"/"Tahrirlash"/"O'chirish" shartsiz render qilinardi (B3 `customers`
teshigini **faqat backendda** yopgan, frontend moslashtirilmagan edi); (2) `/orders`
moliyaviy KPI kartalari OMBORCHI ga ADMIN bilan **aynan bir xil** ko'rinardi. Ikkisi ham
UX-FIX bo'limida yopildi: `canEditCustomer`/`canDeleteCustomer` qo'shildi, `/orders`
KPI so'rovi kerak bo'lmagan rol uchun **umuman yuborilmaydi**.
**Tasdiqlovchi testlar:** har SEC-05 qatori uchun RTL testi (4 rol × render);
`CustomersPage.test.tsx` (+15 test), `OrdersPage.test.tsx` (yangi). Frontend/UI-UX audit
jonli tizimda 1440×1024/768×1024/375×812 o'lchamlarda 4 rol bilan tasdiqladi — barqaror
18 sahifada kutilmagan JS xatosi/muvaffaqiyatsiz so'rov yo'q.

---

## 3. BOSQICH 1: Data Analitika, Baza Arxitekturasi va Algoritmlar

Bu bosqich ma'lumotlar bazasi samaradorligi, hisobotlar aniqligi va yirik masshtabdagi barqarorlikni ta'minlaydi (1–2 hafta).

---

### [DAT-01] `StockService.summary` dagi Xotira va Protsessor Halokati ($O(N \times M)$)
* **Holati:** 🟢 **Ishlangan** (C bo'limi, 2026-11-13)
* **Kategoriya:** Performance / Algorithm / Node.js Crash
* **Faktik Joylashuv:**
  * Backend Service: `03-backend/src/modules/stock/stock.service.ts` (qatorlar 138–186)
* **Muammo:**
  ```typescript
  const warehouses = await this.warehouseRepo.find();
  const products = await this.productRepo.find(); // BUTUN BAZA XOTIRAGA!
  const stockRows = await this.stockRepo.find();  // BARCHA QOLDIQLAR XOTIRAGA!

  const warehouseSummaries = warehouses.map((warehouse) => {
    const rows = stockRows.filter((s) => s.warehouse_id === warehouse.id);
    const value = rows.reduce((sum, row) => {
      const product = products.find((p) => p.id === row.product_id); // ICHMA-ICH FIND!
      return sum + row.quantity * (product?.purchase_price ?? 0);
    }, 0);
    ...
  });
  ```
  10 ta do'kon va 8 000 SKU bo'lganda 88 000 ta yozuv Node.js xotirasiga tortiladi. Ichma-ich tsikllar soni milliardlab operatsiyaga aylanadi.
* **Oqibat:**
  Katta ma'lumotlar bilan ishlaganda Dashboard yoki Ombor sahifasi ochilishi bilan Node.js Event Loop 20-30 soniyaga to'xtaydi, xotira to'lib (Out Of Memory) backend qulaydi. Kassalar chek ura olmay to'xtab qoladi.
* **Yechim:**
  Ushbu mantiq to'liq PostgreSQL darajasiga ko'chirilsin:
  ```typescript
  async summary(query: StockSummaryQueryDto): Promise<StockSummary> {
    const qb = this.stockRepo.createQueryBuilder('s')
      .innerJoin('s.product', 'p')
      .innerJoin('s.warehouse', 'w')
      .select('w.id', 'warehouse_id')
      .addSelect('w.name', 'name')
      .addSelect('w.address', 'address')
      .addSelect('COUNT(DISTINCT CASE WHEN s.quantity > 0 THEN s.product_id END)', 'product_count')
      .addSelect('COALESCE(SUM(s.quantity * p.purchase_price), 0)', 'value')
      .groupBy('w.id')
      .addGroupBy('w.name')
      .addGroupBy('w.address');
    ...
  }
  ```
  Bajarilish vaqti: 20 soniyadan 4 millisekundga tushadi.

**Qanday bajarildi (C, 2026-11-13):** `stock.service.ts` summary endi `createQueryBuilder`/
`getRawMany` orqali bitta SQL agregatsiyasi; butun jadvalni xotiraga tortuvchi
`find()` chaqiruvlari olib tashlandi (izohda eski holat tushuntirilgan). `value`
maydoni SEC-02 qoidasiga bo'ysunib OMBORCHI/SOTUVCHI uchun javobdan olib tashlanadi.
**O'lchangan natija (taxmindan farqli — real raqam):** 500 fixture'li testda **10.8ms**;
ACCEPTANCE'ning asl stsenariysida (8000 SKU × 10 ombor = 80 000 qator) **127.9–159.0ms**
— hujjat talab qilgan 200ms chegarasidan past, lekin margin ~20-37% (hujjatdagi "4ms"
taxmini optimistik chiqdi — real o'lchov bilan tasdiqlangan raqam yuqorida). **Kelajakda
15000+ SKU bo'lsa qayta o'lchash tavsiya etiladi.**
**Tasdiqlovchi testlar:** `stock.service.spec.ts` (eski JS natija bilan solishtiruvchi
"oracle" testi), 500+ mahsulotli performance-smoke test.

---

### [DAT-02] Tarixiy Tannarx (COGS) Yo'qligi Sababli Foyda Hisobotlarining Soxtalashuvi
* **Holati:** 🟢 **Ishlangan** (C bo'limi, 2026-11-13; D1 bo'limida kengaytirildi)
* **Kategoriya:** Financial Math / Data Modeling
* **Faktik Joylashuv:**
  * DB Sxema: `04-database/sql/01-schema.sql` (`order_items` jadvali)
  * Backend Service: `03-backend/src/modules/reports/reports.service.ts` (qatorlar 254 va 260)
* **Muammo:**
  `reports.service.ts` o'tgan davrdagi tannarxni hisoblashda quyidagi SQL dan foydalanadi:
  ```sql
  COALESCE(SUM(oi.quantity * p.purchase_price), 0) AS cost
  ```
  Bu yerda `p.purchase_price` — tovarning **bugungi kundagi joriy kelish narxi**!
  `order_items` jadvalida mahsulot aynan o'sha sotuv vaqtida qanday tannarx bilan sotilgani (`purchase_price` yoki `cost_price`) saqlanmaydi.
* **Oqibat:**
  Inflyatsiya, valuta kursi yoki zavod narxi oshishi oqibatida bugungi tannarx oshsa, tizim 6 oy oldin qilingan sotuvlarni bugungi qimmat narx bilan qayta hisoblab, o'tmishda go'yoki korxona zarar ko'rgan deb ko'rsatadi. Moliyaviy foyda, marja va sof tushum ko'rsatkichlari 100% soxtalashadi.
* **Yechim:**
  1. `order_items` jadvaliga `purchase_price NUMERIC(14,2) NOT NULL DEFAULT 0` ustuni qo'shilsin.
  2. `OrdersService.create` tranzaksiyasida tovar sotilayotgan paytdagi `product.purchase_price` shu ustunga muhrlab (snapshot) qo'yilsin:
  ```typescript
  // orders.service.ts
  itemRows.push({
    product_id: line.product.id,
    quantity: line.quantity,
    unit_price: line.unitPrice,
    purchase_price: line.product.purchase_price, // TARIXIY TANNARX SAQLANDI
    total_price: round2(line.quantity * line.unitPrice),
  });
  ```
  3. `ReportsService` dagi hisob-kitob `oi.quantity * oi.purchase_price` ga o'zgartirilsin.

**Qanday bajarildi (C, 2026-11-13):** `order_items.purchase_price` ustuni qo'shildi
(`08-cogs.sql`), `OrdersService.create` sotuv paytidagi `product.purchase_price`ni
muhrlaydi, `reports.service.ts` endi `oi.quantity * oi.purchase_price`dan foydalanadi.
**D1 bo'limida (2026-11-14) kengaytma:** D2 nachalnik ko'rigi DAT-02 ↔ RET-05 o'rtasida
kelishmovchilik topdi — faktura (`supplies`) tasdiqlanganda `products.purchase_price`
yangilanmasdi, ya'ni zavod narxi oshsa keyingi sotuvlar tannarxi eski (noto'g'ri) qolardi.
D1 buni `ProductsService.applyIncomingSupply()` bilan yopdi: mahsulot tannarxi
**o'rtacha og'irlikli** usulda qayta hisoblanadi, qator qulflanadi, o'zgarish alohida
`PURCHASE_PRICE_UPDATED` audit yozuvi bilan qayd etiladi.
**Tasdiqlovchi testlar:** `orders.service.spec.ts` (narx o'zgargandan keyin eski sotuv
snapshoti o'zgarmasligi), `reports.service.spec.ts` (ikki xil tannarxli sotuv uchun
COGS to'g'riligi).

---

### [DAT-03] Yangi Yil / Bo'sh Bazada Buyurtma Raqami Poygasi (Order Number Race Condition)
* **Holati:** 🟢 **Ishlangan** (C bo'limi, 2026-11-13, tuzatilgan yechim bo'yicha)
* **Kategoriya:** Database Concurrency / Integrity
* **Faktik Joylashuv:**
  * Backend Service: `03-backend/src/modules/orders/orders.service.ts` (qatorlar 238–245)
  * Util: `03-backend/src/modules/orders/order-number.util.ts`
* **Muammo:**
  Buyurtma raqamini olish uchun `orders` jadvalidagi oxirgi raqam qidiriladi:
  ```typescript
  const lastOrder = await manager.getRepository(Order).createQueryBuilder('o')
    .setLock('pessimistic_write')
    .where('o.order_number LIKE :prefix', { prefix: `SOT-${year}-%` })
    .orderBy('o.order_number', 'DESC')
    .getOne();
  ```
  Yangi yil boshida yoki jadval bo'sh bo'lganda, `lastOrder` natijasi `null` qaytadi. PostgreSQL da bo'sh qatorga `FOR UPDATE` qulfi qo'yib bo'lmaydi!
  Agar 2 ta kassa bir vaqtda sotuv qilsa, ikkalasi ham `SOT-2026-000001` raqamini oladi va ikkinchi so'rov bazadagi `UQ_order_number` constraint tufayli qulaydi.
* **Oqibat:**
  Ertalab bir vaqtda ochilgan kassalarda birinchi cheklar qulaydi va sotuv to'xtaydi.
* **Yechim:**
  **Tuzatish (2026-10-27, domen eksperti):** boshlang'ich tavsiya (`CREATE SEQUENCE
  order_number_seq START 1`, global ketma-ketlik) poyga holatini (race condition)
  to'g'ri hal qiladi, lekin `order-number.util.ts`dagi **biznes qoidani buzadi** —
  raqam **har yil 000001dan qaytadan boshlanishi** kerak (`generateOrderNumber`
  funksiyasi va uning JSDoc izohi aynan shuni talab qiladi). Global sequence esa
  hech qachon qaytadan boshlanmaydi: 2026-yil oxirida raqam 000350 bo'lsa, 2027-yil
  birinchi sotuvi `SOT-2027-000351` bo'lib chiqadi — kutilgan `SOT-2027-000001`
  o'rniga. Shuning uchun to'g'ri yechim — **yil bo'yicha hisoblagich jadvali**:
  ```sql
  CREATE TABLE IF NOT EXISTS order_number_counters (
    year INT PRIMARY KEY,
    last_seq INT NOT NULL DEFAULT 0
  );
  ```
  Kodda atomik `UPSERT` bilan keyingi raqam olinadi (bitta SQL amali, qo'shimcha
  qator qulfisiz, parallel so'rovlarda ham xavfsiz):
  ```sql
  INSERT INTO order_number_counters (year, last_seq) VALUES ($1, 1)
  ON CONFLICT (year) DO UPDATE SET last_seq = order_number_counters.last_seq + 1
  RETURNING last_seq;
  ```
  Bu yondashuv ham DAT-03dagi poyga holatini (bo'sh jadvalga `FOR UPDATE` qulf
  qo'yib bo'lmasligi muammosini) bartaraf etadi, ham yillik qayta boshlash
  qoidasini saqlaydi — ikkinchisi bo'lmasa, mavjud `order-number.util.spec.ts`
  testlari va `generateOrderNumber` xujjatlashgan shartnomasi buziladi.

**Qanday bajarildi (C, 2026-11-13):** aynan yuqoridagi tuzatilgan yechim kod bilan
amalga oshirildi — `order_number_counters(year PK, last_seq)` jadvali
(`09-order-number-counters.sql`) + atomik `UPSERT`; eski `createOrderWithRetry`
chetlab o'tishi kod bazasidan **olib tashlandi** (faqat tarixiy izoh qolgan).
Backfill tasdiqlandi: `binokor_db`da hisoblagich `2026 → 109`, mavjud 109 ta sotuvga
aynan mos.
**O'lchangan natija:** 30 parallel sotuv — barcha raqam noyob, `UQ_order_number`
qulashi yo'q. Tester (2026-11-13) jonli serverda 30 parallel sotuv → 30×201, 0 ta
to'qnashuv tasdiqladi.
**Tasdiqlovchi testlar:** `order-number.util.spec.ts` (yillik qayta boshlash),
`orders.service.spec.ts` (20-50 parallel `create()` chaqiruvi).

---

### [DAT-04] Yangi Sotuv Sahifasida Qoldiqlar 200 ta Tovar bilan Cheklanib Qolishi
* **Holati:** 🟢 **Ishlangan** (C bo'limi, 2026-11-13)
* **Kategoriya:** Frontend / API Pagination Trap
* **Faktik Joylashuv:**
  * Frontend: `02-frontend/src/features/orders/NewOrderPage.tsx` (qatorlar 106–114)
* **Muammo:**
  POS sahifasida ombor qoldig'i `qk.stock.list({ limit: 200 })` so'rovi bilan olinadi:
  ```typescript
  const stockQuery = useQuery({
    queryKey: qk.stock.list({ limit: 200 }),
    queryFn: () => getList<StockRow>('/stock', { limit: 200 }),
  });
  ```
  Agar do'konda 2 000 ta mahsulot bo'lsa, **201-tovardan boshlab qoldiq UI da 0 deb ko'rinadi** va kassir uni xaridorga sota olmaydi ("Omborda qoldiq yo'q" deb to'xtatadi), vaholanki omborda tovar to'lib yotibdi.
* **Oqibat:**
  Kassir do'kondagi minglab tovarlarni tizim orqali sota olmaydi.
* **Yechim:**
  Tovarlar qidirilganda yoki ro'yxat yuklanganda, tanlangan ombordagi qoldiq bevosita mahsulot bilan birga qaytishi kerak (`GET /products?warehouseId=1`). Alohida 200 ta limitli `/stock` chaqiruvi olib tashlansin.

**Qanday bajarildi (C, 2026-11-13):** `warehouse_stock` maydoni backend javobiga
(`GET /products?warehouseId=`), `domain.ts` tipiga va `NewOrderPage.tsx`ga qo'shildi;
alohida `GET /stock?limit=200` so'rovi olib tashlandi. (Query parametri nomi
camelCase `warehouseId` — ACCEPTANCE.md da ilgari `warehouse_id` deb yozilgan
hujjat xatosi shu agent tomonidan tuzatildi, kodga tegilmadi.)
**Tasdiqlovchi testlar:** `NewOrderPage.test.tsx` (250+ mahsulotli mock, 201-chi
mahsulotda to'g'ri qoldiq), `products.e2e-spec.ts` (`warehouse_stock` maydoni va qiymati).

---

### [DAT-05] Bog'langan Yozuvlar Mavjud Bo'lganda O'chirishdagi 500 FK Xatoliklari
* **Holati:** 🟢 **Ishlangan** (C bo'limi, 2026-11-13; minimal talab — soft delete emas)
* **Kategoriya:** Database Foreign Keys / Error Handling
* **Faktik Joylashuv:**
  * `03-backend/src/modules/products/products.service.ts:238` (`stock_movements` tekshirilmaydi)
  * `03-backend/src/modules/warehouses/warehouses.service.ts:114` (`stock_movements` tekshirilmaydi)
  * `03-backend/src/modules/users/users.service.ts:88` (`stock_movements` va `payments` tekshirilmaydi)
* **Muammo:**
  Masalan, mahsulot o'chirilayotganda faqat buyurtmalar (`orderItemRepo.count()`) tekshirilgan. Lekin bazada `stock_movements.product_id` tashqi kaliti `ON DELETE RESTRICT` qilingan. Agar mahsulot sotilmagan, lekin dastlabki "KIRIM" qilingan bo'lsa, uni o'chirishga urinish foydalanuvchiga tushunarsiz `500 Internal Server Error` qaytaradi. Xuddi shu holat ombor va foydalanuvchini o'chirishda ham mavjud.
* **Oqibat:**
  Admin panelda kutilmagan server xatoliklari chiqishi.
* **Yechim:**
  1. O'chirishdan oldin barcha bog'langan jadvallar tekshirilib, o'zbekcha `ConflictException` berilsin.
  2. Barcha asosiy obyektlarda (`Product`, `Warehouse`, `User`, `Customer`) jismoniy o'chirish o'rniga yumshoq o'chirish (Soft delete — `is_active: false` yoki `deleted_at: Date`) tamoyili to'liq joriy etilsin.

**Qanday bajarildi (C, 2026-11-13):** minimal talab (409 + o'zbekcha xabar) bajarildi:
`users`/`products`/`warehouses` servislarida bog'liq yozuv (`stock_movements`, `users`
uchun qo'shimcha `payments`) bo'lsa `ConflictException` ("o'chirish o'rniga bloklang"
xabari bilan) qaytariladi, `500` emas. **To'liq soft-delete (`deleted_at`) kengaytmasi
amalga oshirilmadi** — ACCEPTANCE.md buni "ixtiyoriy, tavsiya etiladigan" deb belgilagan,
minimal talab 409 edi va u yetarli deb topildi; `is_active=false` ustuni ilgaridan
mavjud va amaliyotda shu maqsadga xizmat qiladi.
**Tasdiqlovchi testlar:** `products.e2e-spec.ts`/`warehouses.e2e-spec.ts`/`users.e2e-spec.ts`
(bog'liq yozuvni o'chirish → 500 emas, 409). C nachalnik ko'rigida tasdiqlandi: bu
poyga holati global `http-exception.filter.ts` orqali qoplangan (FK xatosi `23503` → 409).

---

## 4. BOSQICH 2: Qurilish Mollari Savdosi — Sohaviy Jarayonlar

Ushbu bosqich tizimni oddiy do'kon emas, aynan **qurilish materiallari korxonasi** talablariga moslashtiradi (3–4 hafta).

---

### [RET-01] Bitta O'lchov Birligi Cheklovi (Unit Conversions Yo'qligi)
* **Holati:** 🟢 **Ishlangan** (D1 bo'limi, 2026-11-14, tuzatilgan model bo'yicha)
* **Kategoriya:** Domain Logic / Inventory Accuracy
* **Faktik Joylashuv:**
  * DB: `04-database/sql/01-schema.sql` (`products.unit_id` va `order_items.quantity`)
  * Frontend: `02-frontend/src/features/orders/NewOrderPage.tsx:388-393` (`min={1}`)
* **Muammo:**
  * Sement zavoddan **tonna**da olinadi, ustaga **qop**lab sotiladi (1 tonna = 20 qop).
  * Armatura zavoddan **tonna**da olinadi, obyektga **metr**lab yoki **dona**lab sotiladi.
  * Kafel $m^2$ da hisoblanadi, lekin ombordan faqat butun **quti/pachka** (1.44 $m^2$) da beriladi.
  * Taxta $m^3$ da keladi, **dona**lab sotiladi.
  * Tizimda konvertatsiya yo'q, faqat 1 ta `unit_id` bor.
  * POS ekranida `min={1}` butun son qilingan, kasrli miqdor (masalan 0.5 tonna qum, 2.4 $m^2$ linoleum) kiritish noqulay.
* **Oqibat:**
  Kassir va omborchi qog'ozda hisoblashga majbur bo'ladi, omborda har kuni tonnalab nomuvofiqlik yuzaga keladi.
* **Yechim:**
  1. `unit_conversions` jadvalini yaratish.
     **Tuzatish (2026-10-27, domen eksperti):** boshlang'ich `from_unit_id/to_unit_id`
     juftlik modeli (har ikki birlik orasida alohida qator) mahsulotda 3+ birlik
     bo'lganda juftliklar sonini kombinatorika bilan oshiradi (3 birlik = 6 yo'nalish,
     4 birlik = 12) va "qaysi birlik asosiy (bazaviy)" tushunchasi yo'q — bu
     `docs/tahlil/04-SOHA-JARAYONLARI.md` 1-bo'limda allaqachon to'g'ri aniqlangan.
     To'g'ri, kengayuvchan model — **har bir qo'shimcha birlik faqat mahsulotning
     bitta bazaviy birligiga nisbatan** koeffitsient saqlaydi:
     ```sql
     ALTER TABLE products ADD COLUMN IF NOT EXISTS base_unit_id INT REFERENCES units(id);
     -- Mavjud unit_id dastlab base_unit_id ga ko'chiriladi (backfill migratsiyasi).

     CREATE TABLE IF NOT EXISTS unit_conversions (
       id SERIAL PRIMARY KEY,
       product_id INT NOT NULL REFERENCES products(id) ON DELETE CASCADE,
       unit_id INT NOT NULL REFERENCES units(id),
       factor_to_base NUMERIC(14,6) NOT NULL CHECK (factor_to_base > 0),
       UNIQUE (product_id, unit_id)
     );
     ```
     Bazaviy birlikning o'zi uchun qator shart emas (`factor_to_base = 1` deb
     qabul qilinadi) — faqat **qo'shimcha** sotuv birliklari (qop, palet, quti)
     uchun yozuv qo'shiladi. Konvertatsiya har doim bir bosqichli ko'paytirish:
     `miqdor_bazaviy_birlikda = miqdor_tanlangan_birlikda × factor_to_base`.
  2. Baza hisobi (`stock.quantity`) doim **bazaviy birlikda** saqlansin.
  3. `order_items.unit_id` va `stock_movements.unit_id` qo'shilsin — sotilgan/kirim
     qilingan paytdagi **tanlangan** birlik tarixda saqlanishi uchun (bazaviy
     birlikka konvertatsiya qilingan `quantity` esa baribir `stock`ga yoziladi).
  4. Kassa ekranida xaridor qopda so'rasa qopda, tonnada so'rasa tonnada kiritish
     imkoni yaratilsin, tizim orqa fonda `factor_to_base`ga ko'paytirib bazaviy
     birlikdagi qoldiqdan ayirsin.

**Qanday bajarildi (D1, 2026-11-14):** aynan yuqoridagi tuzatilgan model —
`products.base_unit_id` (eski `unit_id`dan backfill) + `unit_conversions.factor_to_base`
— amalga oshirildi. `order_items.unit_id` sotuv paytidagi tanlangan birlikni saqlaydi,
`convertToBase()` sof funksiya bazaviy qoldiqdan ayiradi. `NewOrderPage.tsx`dagi `min={1}`
olib tashlandi — kasrli miqdor (masalan 0.5 tonna) endi mumkin.
**Nachalnik ko'rigida topilgan va tuzatilgan nuqson:** dropdownda bazaviy birlik nomi
eski `unit` maydonidan olinardi — kassir "dona" deb o'qib aslida "tonna" tanlashi mumkin
edi; tuzatildi.
**Tasdiqlovchi testlar:** `convertToBase()` unit testi, `orders.service.spec.ts`
("qop"da sotilgan sement uchun bazaviy qoldiq to'g'ri kamayishi), migratsiya backfill
testi. **Yakuniy jonli tester (2026-11-15):** 0.5 tonna (×20 qop) sotuvda qoldiq
aynan **100 → 90 qop** kamaydi, bekor qilishda aynan tiklandi.

---

### [RET-02] Narx Darajalarining (Price Tiers: Chakana, Ulgurji, Usta) Yo'qligi
* **Holati:** 🟢 **Ishlangan** (D1 bo'limi, 2026-11-14; DE-FIX da audit izi qo'shildi)
* **Kategoriya:** Sales & Marketing / Pricing Tiers
* **Faktik Joylashuv:**
  * `04-database/sql/01-schema.sql:178` (`products.sale_price`)
  * `03-backend/src/modules/orders/orders.service.ts:221`
* **Muammo:**
  Tovarda faqat 1 ta `sale_price` bor. Qurilish savdosida esa 3 xil narx qat'iy talab qilinadi:
  1. **Chakana narx:** Oddiy xaridorlar uchun.
  2. **Usta / Prorab narxi:** Doimiy material oladigan ustalar uchun arzonlashtirilgan narx (yoki 3-5% usta keshbeki).
  3. **Ulgurji narx:** Katta qurilish kompaniyalari va developerlar uchun.
* **Oqibat:**
  Ustalarga arzon narx bera olmagan do'kon ulgurji mijozlarini yo'qotadi. Kassir qo'lda umumiy chegirma (`discount`) berganda esa suiiste'molliklar paydo bo'ladi.
* **Yechim:**
  1. `customers` jadvaliga `price_type ENUM ('CHAKANA', 'USTA', 'ULGURJI')` qo'shilsin.
  2. `product_prices` jadvali yaratilsin:
     ```sql
     CREATE TABLE product_prices (
       id SERIAL PRIMARY KEY,
       product_id INT REFERENCES products(id),
       price_type VARCHAR(20) NOT NULL,
       price NUMERIC(14,2) NOT NULL
     );
     ```
  3. Kassa ekranida mijoz tanlanishi bilan narxlar avtomatik ravishda uning toifasiga mos narxga o'zgarsin.

**Qanday bajarildi (D1, 2026-11-14):** `customers.price_type` (`CHAKANA`/`USTA`/`ULGURJI`)
va `product_prices` jadvali qo'shildi; mijoz tanlanganda narx avtomatik to'ldiriladi,
yozuv yo'q bo'lsa `sale_price`ga fallback qiladi, kassir qo'lda o'zgartirishi mumkin.
**DE-FIX bo'limida (2026-11-15) kengaytma:** D/E qabul auditida "kassir qo'lda narx
o'zgartirsa item darajasida audit izi yo'q" topildi — `order_items.list_price`
(standart narx) ustuni qo'shildi, kassir boshqa narx kiritsa bitta `PRICE_OVERRIDE`
audit yozuvi qo'shiladi, buyurtma tafsilotida standart narx + "chegirma" belgisi
faqat ADMIN/MENEJER uchun ko'rinadi.
**Tasdiqlovchi testlar:** `orders.service.spec.ts` (avtomatik narx tanlash va fallback),
`products.e2e-spec.ts` (3 narx bilan yaratish/o'qish). **Yakuniy jonli tester
(2026-11-15):** CHAKANA/USTA/ULGURJI uchun 1000/900/800 avtomatik qo'llandi; narxi
yo'q toifada `sale_price`ga (1234) fallback tasdiqlandi. Narx override: kassir 15000
o'rniga 12000 kiritsa `list_price=15000` saqlanadi va `PRICE_OVERRIDE` audit yozuvi
bor; narx o'zgarmaganda yozuv yo'q.

---

### [RET-03] Nasiya Riski Nazorati: Qarz Limiti va Qaytarish Muddatining Yo'qligi
* **Holati:** 🟢 **Ishlangan** (D1 bo'limi, 2026-11-14 — nachalnik ko'rigida kritik poyga holati topilib tuzatildi)
* **Kategoriya:** Debt & Risk Management
* **Faktik Joylashuv:**
  * DB: `04-database/sql/01-schema.sql:99` (`customers.debt`)
  * Backend: `03-backend/src/modules/orders/orders.service.ts:187-309`
* **Muammo:**
  Tizimda mijozning qancha qarzi borligi yoziladi, lekin:
  * **Kredit limiti (`debt_limit`) yo'q.** Kassir xohlasa 500 mln so'mlik tovardi ham 0 so'm to'lov bilan nasiyaga chiqarib yuboraveradi.
  * **To'lov muddati (`due_date`) yo'q.** Qarz qaysi sanagacha yopilishi kerakligi belgilanmaydi. Muddati o'tgan qarzdorlar ro'yxati shakllanmaydi.
* **Oqibat:**
  Mijozlar qarzni vaqtida qaytarmaydi, korxona aylanma mablag'siz qoladi va bankrotlik xavfi tug'iladi.
* **Yechim:**
  1. `customers` jadvaliga `debt_limit NUMERIC(14,2) DEFAULT 0` va `default_payment_days INT DEFAULT 15` qo'shilsin.
  2. `OrdersService.create` da:
     ```typescript
     const newDebt = customer.debt + (totalAmount - paidAmount);
     if (customer.debt_limit > 0 && newDebt > customer.debt_limit) {
       throw new ConflictException(`Mijozning qarz limiti oshib ketdi! Limit: ${customer.debt_limit}`);
     }
     ```
  3. Muddati o'tgan mijozlarga yangi nasiya savdosi avtomatik bloklansin.

**Qanday bajarildi (D1, 2026-11-14):** `customers.debt_limit`, `default_payment_days`,
`orders.due_date` qo'shildi; limitdan oshsa yoki mijozning muddati o'tgan to'liq
nasiyasi bo'lsa → `409`.
**🔴 Nachalnik ko'rigida topilgan HAQIQIY nuqson (o'lchov bilan):** `create()` mijozni
**qulfsiz** o'qirdi. Sinov: limit 100 000, 10 parallel nasiya sotuv × 30 000 →
**tuzatishdan oldin 10/10 o'tdi, qarz 300 000** (limitning 3 barobari — ya'ni RET-03ning
butun maqsadi amalda ishlamayotgan edi). `pessimistic_write` qulfi qo'shilgandan
**keyin: 3/10 o'tdi, qarz 90 000** (limit ichida).
**DE-FIX bo'limida (2026-11-15) kengaytma:** D/E qabul auditi "bir martalik override
yo'q" (limit faqat butunlay oshirilishi mumkin, bu doimiy o'zgaradi) deb topdi —
`POST /orders`ga `allow_over_limit` (faqat ADMIN/MENEJER), `debt_limit` o'zgarmaydi,
`DEBT_LIMIT_OVERRIDE` audit yozuvi qo'shildi.
**Tasdiqlovchi testlar:** `orders.service.spec.ts` (limit oshishi `409`; qisman to'lovli
holatda muvaffaqiyatli; parallel-limit regress testi), `due_date` hisob-kitobi unit testi.
**Yakuniy jonli tester (2026-11-15):** limitdan oshgan sotuv → **409**; ADMIN
`allow_over_limit` bilan → **201** va `debt_limit` **o'zgarmadi**,
`DEBT_LIMIT_OVERRIDE` audit yozuvi mavjud; SOTUVCHI shu bayroqni yuborsa baribir
**409** (ruxsat qoidasi haqida ma'lumot oshkor qilinmaydi).

---

### [RET-04] Umumiy Mijoz Qarzini Yopish Imkoniyati Yo'qligi
* **Holati:** 🟢 **Ishlangan** (D1 bo'limi, 2026-11-14)
* **Kategoriya:** Financial Operations / Debt Clearance
* **Faktik Joylashuv:**
  * Backend Controller: `03-backend/src/modules/orders/orders.controller.ts:53-64`
* **Muammo:**
  To'lov faqat bitta buyurtma ichiga (`POST /orders/:id/payments`) bog'langan. Agar usta kelib "Menda 5 ta sotuvdan 20 mln qarz bor edi, mana 5 mln olib qol" desa, kassir qaysidir bitta buyurtmani qidirib topib, faqat o'shanga to'lov qila oladi. Barcha buyurtmalar bo'yicha proporsional yoki umumiy hisobdan qarz yopish imkoni yo'q.
* **Oqibat:**
  Kassir har safar kalkulyatorda qaysi buyurtmadan qancha qolganini hisoblab, vaqt yo'qotadi va adashadi.
* **Yechim:**
  `POST /customers/:id/payments` endpointi yaratilsin: qabul qilingan summa mijozning eng eski to'lanmagan buyurtmalarini (FIFO tartibida) avtomatik yopib borsin.

**Qanday bajarildi (D1, 2026-11-14):** `POST /customers/:id/payments` qo'shildi,
eng eski (`created_at ASC`) to'lanmagan buyurtmalarni FIFO tartibida ketma-ket yopadi.
Nachalnik ko'rigida FIFO to'lov qulfi allaqachon to'g'ri ekani probe bilan tasdiqlandi;
alohida topilgan nuqson — `POST /orders/:id/payments` (bitta buyurtmaga to'lov) qulfsiz
edi, 5 parallel to'lov `paid_amount`ni buyurtma summasidan oshirib yuborishi mumkin
edi — tuzatildi.
**Tasdiqlovchi testlar:** `customers.e2e-spec.ts` (3 buyurtmali FIFO stsenariy, yakuniy
`payment_status` va `payments` yozuvlari soni). **Yakuniy jonli tester (2026-11-15):**
3 nasiya sotuvga 25000 umumiy to'lov → 2 tasi to'liq yopildi, 3-chisi qisman (5000),
3 ta `payments` yozuvi; ortiq to'lov → **409**.

---

### [RET-05] Ta'minotchilar Oldidagi Qarz (Accounts Payable) Hisobining Yo'qligi
* **Holati:** 🟢 **Ishlangan** (D2 bo'limi, 2026-11-14)
* **Kategoriya:** Supply Chain / Balance Sheet
* **Faktik Joylashuv:**
  * DB Sxema: `04-database/sql/01-schema.sql:233-251` (`suppliers` jadvali)
* **Muammo:**
  Zavodlardan tovarlar (sement, armatura) 30 kunlik konsignatsiyaga olinadi. BINOKOR tizimida esa ta'minotchilar balansi, qabul qilingan hisob-fakturalar (nakladnoy) va ularga to'langan pullar hisobi UMUMAN YO'Q.
* **Oqibat:**
  Do'kon egasi korxonaning zavodlar oldidagi umumiy qarzini ko'ra olmaydi.
* **Yechim:**
  1. `supplies` (Kirim fakturalari) va `supplier_payments` jadvallari yaratilsin.
  2. Har bir `KIRIM` harakati ta'minotchi va faktura bilan bog'lansin.
  3. Ta'minotchi qarz daftari (Akt sverka) hisoboti joriy etilsin.

**Qanday bajarildi (D2, 2026-11-14):** `supplies` (faktura + `supply_items`) va
`supplier_payments` jadvallari qo'shildi; faktura tasdiqlanganda `stock_movements`ga
`KIRIM` (`reference_type='SUPPLY'`); `suppliers.debt` so'rov vaqtida hisoblanadi;
`POST /suppliers/:id/payments` FIFO bilan eng eski ochiq fakturalarni yopadi; akt
sverka `GET /suppliers/:id/statement`. Butun modul `@Roles(ADMIN, MENEJER)` (SEC-03
bilan mos). Faktura o'chirilmaydi, faqat `status` o'zgaradi.
**Qaydlar (nachalnik tasdiqlagan, nuqson emas, ataylab dizayn):** `supplier_payments`
ataylab aniq fakturaga bog'lanmagan (umumiy balans + FIFO bookkeeping, ACCEPTANCE
RET-05 sxemasiga mos); ortiqcha to'lov qilinsa 409 bermaydi, qarz manfiy bo'lishi
mumkin (oldindan to'lov — qabul qilinadigan dizayn).
**O'lchangan natija (N+1 yo'qligi):** `GET /suppliers?limit=50` — 27 ta ta'minotchi
bilan **25ms**, jami **4 ta** SQL so'rov (ro'yxat + hisob + 2 agregat).
**Tasdiqlovchi testlar:** `supplies.e2e-spec.ts` (faktura → stock ortishi → qisman
to'lov → debt kamayishi). **Yakuniy jonli tester (2026-11-15):** faktura (50×2000) →
ombor +50, tannarx o'rtacha og'irlikli **1000 → 1500**, `PURCHASE_PRICE_UPDATED`
audit yozuvi mavjud; qisman to'lov qarzni to'g'ri kamaytirdi.

---

### [RET-06] Filiallararo Tovar Ko'chirish (Inter-warehouse Transfer) Yo'qligi
* **Holati:** 🟢 **Ishlangan** (D2 bo'limi, 2026-11-14 — nachalnik ko'rigida kritik poyga holati topilib tuzatildi)
* **Kategoriya:** Logistics / Multi-warehouse
* **Faktik Joylashuv:**
  * Backend: `03-backend/src/modules/stock/stock-movements.service.ts`
* **Muammo:**
  Markaziy ombordan filiallarga tovar o'tkazish uchun yagona hujjat yo'q. Hozir buni qilish uchun omborchi bir ombordan qo'lda "CHIQIM", ikkinchisida "KIRIM" qilishi kerak. Yo'lda tovar yo'qolsa, javobgar shaxsni aniqlab bo'lmaydi.
* **Oqibat:**
  Filiallar o'rtasida tovar o'g'irlanishi yoki nomuvofiqliklar kelib chiqishi.
* **Yechim:**
  `warehouse_transfers` moduli joriy etilsin: `Status: YUBORILDI -> YO'LDA -> QABUL_QILINDI`. Qabul qiluvchi omborchi tasdiqlamaguncha tovar ikkinchi ombor balansiga o'tmasin.

**Qanday bajarildi (D2, 2026-11-14):** `warehouse_transfers` + `warehouse_transfer_items`
qo'shildi. Yuborishda darhol `from`dan CHIQIM (status `YUBORILDI`), `to`ga hali KIRIM
yo'q; qabul qilinganda `to`ga KIRIM. Qisman qabulda farq yo'qotish sifatida yoziladi.
Yo'ldagi ko'chirishni bekor qilish → `from`ga ortga KIRIM. O'ziga transfer → 400.
**Qaror (nachalnik, manager tasdiqladi):** `TransferStatus.YOLDA` enumda bor, lekin
amalda ishlatilmaydi — yuborishda CHIQIM darhol yozilgani uchun tovar allaqachon
"yo'lda", alohida bosqich ortiqcha; qaror migratsiya va sxema faylida izohlandi.
**🔴 Nachalnik ko'rigida topilgan HAQIQIY nuqson (o'lchov bilan):** `receive()`/`cancel()`
hujjatni **qulfsiz** o'qib statusni tekshirardi. Sinov: bitta hujjatga 8 parallel qabul
so'rovi → **tuzatishdan oldin 4 tasi muvaffaqiyatli** (kutilgani 1), qoldiq bir necha
marta oshdi — tovar yo'qdan paydo bo'lardi. Hujjat qatoriga `pessimistic_write` qulfi
qo'yilgandan **keyin: 8 so'rovdan aynan 1 tasi 200, 7 tasi 409**, `stock_movements`da
aynan 1 yozuv.
**Tasdiqlovchi testlar:** `warehouse-transfers.e2e-spec.ts` (to'liq hayot sikli + qisman
yo'qotish + 8-parallel-qabul regress testi). **Yakuniy jonli tester (2026-11-15):**
yuborishda `from` −50 va `to` hali 0; qisman qabul 40/50 → `to` +40 (10 yo'qotish
sifatida qayd etildi); yo'ldagini bekor qilish → `from`ga +30; **5 parallel qabul →
aynan 1 tasi 200, 4 tasi 409**.

---

### [RET-07] Korreksiya Faqat Kamaytirishga Ishlashi (Musbat Korreksiya Yo'qligi)
* **Holati:** 🟢 **Ishlangan** (D2 bo'limi, 2026-11-14)
* **Kategoriya:** Stock Auditing / Inventory
* **Faktik Joylashuv:**
  * Backend Service: `03-backend/src/modules/stock/stock-movements.service.ts:78-85`
* **Muammo:**
  ```typescript
  const sign = dto.type === MovementType.KIRIM ? 1 : -1;
  const nextQuantity = Number(stock.quantity) + sign * dto.quantity;
  ```
  Agar `type === KORREKSIYA` bo'lsa, `sign` doim `-1` bo'ladi!
  Inventarizatsiya (reviziya) o'tkazilganda omborda ortiqcha tovar chiqib qolsa (surplus), uni tizimga musbat korreksiya bilan kiritib bo'lmaydi.
* **Oqibat:**
  Inventarizatsiya natijalarini to'g'rilashning imkoni bo'lmaydi.
* **Yechim:**
  Korreksiya uchun aniq maqsadli qoldiq yoki yo'nalish (`is_increase: boolean`) kiritilsin.

**Qanday bajarildi (D2, 2026-11-14):** `CreateStockMovementDto.is_increase?: boolean`
qo'shildi (default `false` — orqaga moslik saqlanadi, eski xatti-harakat o'zgarmadi).
`is_increase=true` bo'lsa inventarizatsiyada ortiqcha chiqqan tovar qoldiqqa qo'shiladi;
manfiy qoldiqqa yo'l qo'yilmaydi.
**Tasdiqlovchi testlar:** `stock-movements.service.spec.ts` (`is_increase=true/false`
ikki holat; regress — `KIRIM`/`CHIQIM` o'zgarmagan). **Yakuniy jonli tester
(2026-11-15):** `is_increase=true` → +10, bayroqsiz → −5 (orqaga moslik tasdiqlandi).
**Shu sinovda topilgan ochiq band:** `v_stock_consistency` ko'rinishi musbat
korreksiyani bilmagani uchun yolg'on nomuvofiqlik signali bergan —
`docs/NUQSONLAR-REGISTRI.md` 6.1-band (qisman tuzatilgan, tasdiq kutilmoqda).

---

### [RET-08] Sotuv Bekor Qilinganda Pul Qaytarilmasligi (No Refund Ledger)
* **Holati:** 🟢 **Ishlangan** (D1 bo'limi, 2026-11-14, tuzatilgan yechim bo'yicha — nachalnik ko'rigida idempotentlik nuqsoni topilib tuzatildi)
* **Kategoriya:** Payments & Cash Drawer
* **Faktik Joylashuv:**
  * Backend Service: `03-backend/src/modules/orders/orders.service.ts:322-376`
* **Muammo:**
  Buyurtma bekor qilinganda (`updateStatus` -> `BEKOR_QILINGAN`), tovar omborga `KIRIM` qilinadi, lekin agar xaridor naqd pul to'lagan bo'lsa (`paid_amount > 0`), kassadan pul qaytarish (Refund) harakati yozilmaydi, kassaning naqd balansi to'g'irlanmaydi.
* **Oqibat:**
  Kassadagi haqiqiy pul bilan tizimdagi kassa qoldig'i o'rtasida farq kelib chiqadi.
* **Yechim:**
  **Tuzatish (2026-10-27, domen eksperti):** "manfiy to'lov yozuvi" tavsiyasi
  `04-database/sql/01-schema.sql`dagi mavjud `CHECK ((amount > 0))` (`payments`
  jadvali, `CHK_3ced2a23005e13d7a988b92a17`) cheklovini to'g'ridan-to'g'ri buzadi —
  manfiy `amount` bilan `INSERT` qilinsa, baza darajasida xato qaytadi. Bundan
  tashqari "manfiy to'lov" buxgalteriya nuqtai nazaridan tushunarsiz: hisobotda
  `SUM(amount)` olinganda qaytarilgan pul va olingan pul farqlanmay qoladi.
  `docs/tahlil/04-SOHA-JARAYONLARI.md` 4-bo'limida aynan shu muammo oldindan
  to'g'ri aniqlangan va yechimi ko'rsatilgan — shuni qo'llash kerak:
  1. `payments` jadvaliga `type payments_type_enum NOT NULL DEFAULT 'TOLOV'`
     ustuni qo'shilsin (`TOLOV` | `QAYTARISH`), `amount` esa **doim musbat** qoladi
     (mavjud `CHECK` buzilmaydi).
  2. Bekor qilish (`BEKOR_QILINGAN`) paytida, agar `paid_amount > 0` bo'lsa,
     `type = 'QAYTARISH'`, `amount = paid_amount` bilan yangi `payments` yozuvi
     qo'shilsin; `orders.paid_amount` esa 0ga tushirilsin (yoki qaytarilgan summaga
     mos ravishda kamaytirilsin).
  3. Hisobotlarda (`reports.service.ts`) naqd oqimi `SUM(CASE WHEN type='TOLOV'
     THEN amount ELSE -amount END)` ko'rinishida hisoblansin — kassa qoldig'i
     to'g'ri chiqishi uchun.
  4. Agar mijoz pulni darhol olmasdan keyingi xaridga hisobga yozdirishni
     xohlasa (`KREDIT_HISOB`), `payments` yozuvi shart emas — `customers.debt`
     avtomatik kamayadi (`recalcCustomerDebt` allaqachon shunday ishlaydi, chunki
     bekor qilingan sotuv `debt` hisobidan chiqarib tashlanadi).

**Qanday bajarildi (D1, 2026-11-14):** aynan yuqoridagi tuzatilgan yechim — `payments.type`
(`TOLOV`/`QAYTARISH`, `amount` doim musbat, mavjud `CHECK` buzilmadi) — amalga oshirildi.
Bekor qilishda `paid_amount>0` bo'lsa yangi `QAYTARISH` yozuvi + `paid_amount→0`;
`reports.service.ts` naqd oqimi `SUM(CASE type='TOLOV' THEN amount ELSE -amount END)`ga
o'tkazildi; `GET /reports/sales`ga `net_cash_flow` qo'shildi.
**🔴 Nachalnik ko'rigida topilgan HAQIQIY nuqson (o'lchov bilan):** bekor qilish
idempotent emas edi. Bitta sotuvni 5 parallel bekor qilish: tuzatishdan oldin hammasi
o'tib **qoldiq 99 → 104** (5 marta qaytdi) va **5 ta `QAYTARISH` yozuvi** (kassadan
5 marta pul qaytarilgan ko'rinardi). Tuzatishdan **keyin: 1/5 o'tdi**, qoldiq to'g'ri,
1 yozuv.
**Tasdiqlovchi testlar:** `orders.e2e-spec.ts` (bekor qilish → `QAYTARISH` yozuvi +
`paid_amount=0` + 5-parallel-bekor-qilish regress testi); `reports.service.spec.ts`
(naqd oqimida to'g'ri ayirilishi). **Yakuniy jonli tester (2026-11-15):** bekor
qilishda musbat `QAYTARISH` (20000) va `paid_amount→0` tasdiqlandi; **5 parallel
bekor qilish → aynan 1 ta** `QAYTARISH` yozuvi.

---

## 5. BOSQICH 3: Kassa Tezligi, POS va O'zbekiston Fiskal Qonunchiligi

Ushbu bosqich do'konni rasmiy qonuniy savdoga va tirbandlik paytida soniyalar ichida xizmat ko'rsatishga tayyorlaydi (4 hafta).

---

### [POS-01] Shtrix-kod (Barcode) va Tezkor Klaviatura (Hotkeys) Yo'qligi
* **Holati:** 🟢 **Ishlangan** (E1 bo'limi, 2026-11-14)
* **Kategoriya:** POS Speed / Hardware
* **Faktik Joylashuv:**
  * Frontend: `02-frontend/src/features/orders/NewOrderPage.tsx:217-231`
* **Muammo:**
  Har bir mahsulot sichqoncha bilan qidiruv maydoniga yoziladi va tanlanadi. Shtrix-kod skaneri ulanganda Enter signali to'g'ri qayta ishlanmaydi. Tezkor tugmalar (`F2` — Qidiruv, `F4` — To'lov, `Enter` — Tasdiqlash) yo'q.
* **Oqibat:**
  Ertalabki navbat paytida bitta xaridorga 3–5 daqiqa vaqt ketadi, navbat ko'chaga chiqib ketadi.
* **Yechim:**
  1. Shtrix-kod skaneri tinglovchisi (Global barcode listener) qo'shilsin: skaner o'qishi bilan tovar avtomatik savatga 1 dona bo'lib qo'shilsin.
  2. POS ekrani uchun klaviatura yorliqlari (Hotkeys) joriy etilsin.

**Qanday bajarildi (E1, 2026-11-14):** `products.barcode` (qisman UNIQUE),
`GET /products/barcode/:code` (`warehouse_stock` bilan birga); skaner aniqlash sof
funksiyada (8+ raqamli ketma-ketlik, <50ms oraliq) + kassa sahifasida avtomatik savatga
qo'shish. Hotkey'lar: **F2** qidiruv, **F4** to'lov summasi, **Enter** sotuvni
yakunlash, **Esc** yopish/tozalash — ko'rinadigan yordam qatori bilan.
E nachalnik ko'rigida tasdiqlandi: `GET /products/barcode/:code` ham SEC-02 qoidasini
qo'llaydi (tannarx sizmaydi) — bu yo'l uchun test yo'q edi, qo'shildi (4 rol bo'yicha).
**Tasdiqlovchi testlar:** `NewOrderPage.test.tsx` (tez/sekin `keydown` simulyatsiyasi,
hotkey fokus testlari), `products.e2e-spec.ts` (barcode + rol niqoblash).
**Yakuniy jonli tester (2026-11-15):** shtrix-kod bilan mahsulot topildi;
SOTUVCHI/OMBORCHI javobida `purchase_price` **yo'q**; noma'lum kod → **404**.

---

### [POS-02] Termal Chek Printeri (58mm/80mm) Shabloni Yo'qligi
* **Holati:** 🟢 **Ishlangan** (E1 bo'limi, 2026-11-14; DE-FIX da qonuniy rekvizitlar qo'shildi)
* **Kategoriya:** Printing & Hardware
* **Faktik Joylashuv:**
  * Frontend: `02-frontend/src/features/orders/OrderDetailPage.tsx:146` (`onClick={() => window.print()}`)
* **Muammo:**
  "Chop etish" tugmasi brauzerning umumiy `window.print()` funksiyasini chaqiradi va butun veb-sahifani A4 qog'oz formatida chiqaradi. Kassa termal printeri (58mm yoki 80mm lenta) uchun moslashtirilgan chek shabloni yo'q.
* **Oqibat:**
  Kassir xaridorga chek bera olmaydi yoki har safar qimmat A4 qog'oz sarflanadi.
* **Yechim:**
  CSS `@media print` orqali faqat 80mm chek qismi chiqadigan, do'kon nomi, xodim, tovarlar, jami summa va QR-kod joylashgan maxsus chek komponenti yaratilsin.

**Qanday bajarildi (E1, 2026-11-14):** `ReceiptPrint.tsx` — ekranda hech qachon
ko'rinmaydi, faqat chop etishda (`@media print`). 58mm va 80mm. QQS summasi, chegirma,
to'lovlar, qarz qoldig'i. Fiskal bo'lsa hujjat raqami, bo'lmasa aniq
**"FISKAL CHEK EMAS — norasmiy nusxa"** (soxta QR yo'q).
**DE-FIX bo'limida (2026-11-15) kengaytma:** D/E qabul auditi "chekda qonuniy
rekvizitlar yo'q" (yuqori xavf) deb topdi — `.env`dan `SHOP_LEGAL_NAME`, `SHOP_INN`,
`SHOP_ADDRESS`, `SHOP_PHONE`, `FISCAL_MODULE_NUMBER` + `GET /config/receipt` qo'shildi.
Chekda endi STIR/INN, manzil, telefon, kassa/fiskal modul raqami (sozlanmaganda
**"—"/"sozlanmagan"**, soxta qiymat yo'q), **qator darajasida QQS stavkasi**, MXIK va
shtrix-kod.
**Tasdiqlovchi testlar:** `OrderDetailPage.test.tsx` (chek majburiy maydonlarini
render qiladi; tannarx/foyda/marja va mijoz PII yo'qligi regress testi).
**Yakuniy jonli tester (2026-11-15):** `GET /config/receipt` sozlanmagan maydonlar
uchun `null` qaytaradi (soxta qiymat yo'q); qatorlarda `vat_percent`, mahsulotda
MXIK/shtrix-kod to'g'ri uzatiladi; `order_items`da `purchase_price` **yo'q**
(tannarx sizmaydi).

---

### [POS-03] Kassa Smenasi (Shift / Z-hisobot, X-hisobot) Yo'qligi
* **Holati:** 🟢 **Ishlangan** (E1 bo'limi, 2026-11-14 — nachalnik ko'rigida 2 nuqson topilib tuzatildi)
* **Kategoriya:** Cash Control
* **Faktik Joylashuv:** Butun modul mavjud emas
* **Muammo:**
  Kassir ertalab ish boshlaganda kassada qancha qoldiq borligi (Kassa ochish) va kechqurun kassadagi naqd pulni topshirish (Kassa yopish / Z-hisobot / Inkassatsiya) mexanizmi yo'q.
* **Oqibat:**
  Kassir kun oxirida qancha naqd pul topshirishi kerakligini aniq bilib bo'lmaydi, kassadan pul o'g'irlanishi xavfi yuqori.
* **Yechim:**
  `cash_shifts` (Kassa smenalari) jadvali yaratilsin: `opened_at`, `closed_at`, `starting_cash`, `expected_cash`, `actual_cash`, `difference`.

**Qanday bajarildi (E1, 2026-11-14):** `cash_shifts` qo'shildi (bir ombor uchun bitta
ochiq smena — qisman UNIQUE → 409). X-hisobot (yopmasdan), Z-hisobot (yopish +
`difference`), ADMIN uchun majburan yopish. `expected_cash = starting_cash + ΣnaqdTOLOV
− ΣnaqdQAYTARISH`. SOTUVCHI faqat **o'zi** ochgan smenani yopadi.
`CASH_SHIFT_REQUIRED` (standart `false`, regress yo'q) — yoqilsa naqd to'lovli sotuv
uchun ochiq smena majburiy.
**🔴 Nachalnik ko'rigida topilgan 2 HAQIQIY nuqson (o'lchov bilan):**
1. Yopishda "lost update" poygasi — `close()`/`forceClose()` qulfsiz edi, 8 parallel
   yopish so'rovi biri ikkinchisining `actual_cash`/`difference` ini **ezib yuborishi**
   mumkin edi (409 ham chiqmasdan). Tuzatishdan keyin: 8 so'rovdan **aynan 1 tasi 200,
   7 tasi 409**.
2. `GET /cash-shifts` tarix filtri **hech qachon ishlamagan** — kontroller `@Query()`ni
   DTO bilan birga alohida parametrlar bilan ishlatgani uchun global validatsiya 400
   qaytarardi (testi ham yo'q edi). Yangi DTO bilan tuzatildi va test bilan qoplandi.
**Tasdiqlovchi testlar:** `cash-shifts.e2e-spec.ts` (ochish→naqd sotuv→X-hisobot→
yopish→difference; 8-parallel-yopish regress; tarix filtri testi; 10-parallel-ochish
→ 1/10 muvaffaqiyatli). **Yakuniy jonli tester (2026-11-15):** ochish → 201,
ikkinchisi → 409; X-hisobotda kutilgan naqd **faqat naqd** to'lovlardan (600000);
Z-hisobotda `difference = −1000` to'g'ri ishorada; yopilgandan keyingi to'lov
raqamlarni **o'zgartirmadi**; tarix filtri ishladi; **10 parallel ochish → aynan
1 tasi 201**.

---

### [POS-04] O'zbekiston Soliq Talablari: MXIK/IKPU Kodi va QQS (12%) Yo'qligi
* **Holati:** 🟢 **Ishlangan** (E2 bo'limi, 2026-11-14 — nachalnik ko'rigida soliq xatosi topilib tuzatildi)
* **Kategoriya:** Legal / Tax Compliance
* **Faktik Joylashuv:**
  * DB Sxema: `04-database/sql/01-schema.sql:170-194` (`products` jadvali)
* **Muammo:**
  O'zbekiston Respublikasi Soliq Qo'mitasi talabiga ko'ra, har bir tovar 17 xonali **MXIK (IKPU)** kodiga va o'ram birligi kodiga ega bo'lishi shart. Shuningdek, B2B korxonalarga sotishda **12% QQS** hisob-kitobi talab qilinadi. BINOKOR mahsulotlar jadvalida bu maydonlar umuman yo'q.
* **Oqibat:**
  Do'kon rasmiy savdo qila olmaydi, birinchi soliq tekshiruvidayoq yirik jarimalar qo'llanadi.
* **Yechim:**
  `products` jadvaliga `mxik_code VARCHAR(17)`, `package_code VARCHAR(10)` va `vat_percent NUMERIC(5,2) DEFAULT 0` maydonlari qo'shilsin.

**Qanday bajarildi (E2, 2026-11-14):** `products.mxik_code`, `package_code`,
`vat_percent`, `price_includes_vat`; `order_items.vat_percent/vat_amount`,
`orders.vat_total`. QQS standart **narx ichidan** ajratiladi (O'zbekiston chakana
amaliyoti); mahsulot `price_includes_vat=false` qo'ysa ustidan qo'shiladi. Stavka
qattiq kodlanmagan (`TAX_DEFAULT_VAT_PERCENT` .env dan, mahsulot override qiladi).
QQS summasi sotuvda **muhrlanadi** (DAT-02 COGS naqshi bilan bir xil). MXIK 17 raqamli
validatsiya (`@Matches(/^\d{17}$/)`).
**🔴 Nachalnik ko'rigida topilgan HAQIQIY nuqson (soliq xatosi, o'lchov bilan):**
chegirma berilganda QQS **oshirib** ko'rsatilardi — mijoz chegirmalangan summani
to'laydi, lekin `orders.vat_total` chegirmasiz yig'indidan olinardi. Masalan 10%
chegirmada mijoz 201 600 to'lasa, chekda/soliq hisobotida QQS **24 000** ko'rinardi,
aslida **21 600** bo'lishi kerak edi. Tuzatishdan keyin QQS chegirma nisbatiga
proratsiya qilinadi (chegirma yo'qligida natija eski bilan aynan bir xil — regress yo'q).
**DE-FIX bo'limida (2026-11-15) kengaytma:** B2B/ulgurji QQS siz narx mexanizmi yo'q
edi (o'rta xavf) — `resolvePriceIncludesVat(customerPriceType, productIncludesVat)`
qo'shildi, mijoz toifasi (ULGURJI → QQS narx ustidan) mahsulot sozlamasidan ustun.
**Tasdiqlovchi testlar:** `products.e2e-spec.ts` (noto'g'ri/to'g'ri MXIK formatlari);
`orders.service.spec.ts` (`vat_percent` snapshot; chegirma-proratsiya regress testi;
3 xil stavka + kasrli miqdor bitta sotuvda — qatorlar yig'indisi `vat_total`ga tiyin
darajasida mos). **Yakuniy jonli tester (2026-11-15, 5/5):** CHAKANA da QQS narx
ichidan (`total_price` 11200 o'zgarmadi, QQS≈1200); **ULGURJI da narx ustidan**
(11200 → ≈12544, B2B rejimi tasdiqlandi); 10% chegirmada `vat_total` proratsiya
qilindi; qatorlar yig'indisi `vat_total`ga mos; stavka 12→6 ga o'zgartirilganda
eski sotuv **12 da qoldi** (snapshot ishlaydi).

---

### [POS-05] Onlayn-NKM / Virtual Kassa API Integratsiyasi Yo'qligi
* **Holati:** 🟡 **Qisman** — kod darajasida to'liq bajarilgan (E2/E1 bo'limlari,
  2026-11-14), lekin **haqiqiy fiskal operator bilan ulanish sinalmagan** (pastda
  aniq yozilgan)
* **Kategoriya:** Fiscal Integration
* **Faktik Joylashuv:** Butun integratsiya mavjud emas
* **Muammo:**
  Sotuv amalga oshirilganda Soliq Qo'mitasi ro'yxatidan o'tgan Virtual Kassa operatori (masalan, Multikassa, VirtualKassa) API si orqali fiskal belgi va QR-kod olinmaydi.
* **Oqibat:**
  Mijozga berilgan chek qonuniy hisoblanmaydi.
* **Yechim:**
  Akkreditatsiyadan o'tgan operator API moduli yaratilsin: `POST /orders` muvaffaqiyatli yakunlangach, fiskal chek ma'lumotlari generatsiya qilinsin.

**Qanday bajarildi (E2 → E1, 2026-11-14):** yangi `modules/fiscal/` — `FiscalAdapter`
interfeysi, `NullFiscalAdapter` (kalit yo'q → doim `SOZLANMAGAN`, **hech qachon** soxta
"muvaffaqiyatli" bermaydi), `RealFiscalAdapter` (faqat kalit+URL ikkisi bo'lganda).
`FISCAL_ENFORCEMENT`: `OFF`/`WARN`/`BLOCK` — `BLOCK`da kalitsiz `POST /orders` 503
qaytaradi tranzaksiyadan oldin. `fiscal_receipts` jadvali, `GET /fiscal/orders/:id`,
`POST /fiscal/orders/:id/retry`. Barcha fiskal amallar audit jurnaliga tushadi.
E1 bo'limida kengaytirildi: `npm run fiscal:retry` fon-job skripti (chegaradan oshsa
`URINISH_TUGADI` holati), `GET /fiscal/offline-warnings` (48 soatlik offlayn oyna,
943-son Qaror), `ProductDetailPage`/`ProductsPage`da MXIK ko'rsatish/ogohlantirish,
buyurtma tafsilotida fiskal holat kartasi + "Qayta urinish" tugmasi.
**🔴 Nachalnik ko'rigida topilgan HAQIQIY nuqson:** fon-jobning ikki nusxasi (cron
ustma-ust ishga tushsa) bir sotuvni **ikki marta** fiskal operatorga yuborishi mumkin
edi. Tuzatildi: har bir sotuv `FOR UPDATE SKIP LOCKED` bilan band qilinadi. O'lchov:
2 haqiqiy parallel progon → `retry_count=1` (2 emas), audit yozuvi 1 ta.

**⚠️ OCHIQ QOLGAN — BAJARILMAGAN QISM (yashirilmaydi):**
1. **Real fiskal operator bilan ulanish sinalmagan.** `RealFiscalAdapter` kod
   darajasida yozilgan va soxta muvaffaqiyat qaytarmasligi tasdiqlangan, lekin
   haqiqiy operator (Multikassa/VirtualKassa) bilan shartnoma va API kaliti yo'qligi
   sababli **hech qachon haqiqiy tarmoqqa ulanib sinalmagan**. Bu — ishga tushirish
   oldidan shartnoma va kalit talab qiladigan tashkiliy masala, kod bilan hal
   bo'lmaydi (`docs/ISHGA-TUSHIRISH.md`da checklist bandi sifatida yozilgan).
2. **✅ Fon-job skripti — TUZATILDI va amalda sinaldi (2026-11-15, 14:40).**
   Sabab eskirgan entity ro'yxati edi (`docs/NUQSONLAR-REGISTRI.md` 6.2-band);
   yagona `ALL_ENTITIES` manbasiga o'tkazilgandan keyin manager
   `npm run fiscal:retry`ni o'zi ishga tushirib tasdiqladi: "149 ta sotuv
   tekshirildi, 0 ta MUVAFFAQIYATLI" — xatosiz. Haqiqiy parallel progon bilan
   ham sinaldi — `fiscal_receipts`da **0 dublikat** (`FOR UPDATE SKIP LOCKED`
   ishlaydi). Cron orqali rejalashtirish endi `docs/ISHGA-TUSHIRISH.md`
   bo'yicha bajarilishi mumkin.
3. **Kalitsiz holatda `FISCAL_ENFORCEMENT=BLOCK` jonli sinalgan**
   (2026-11-15 yakuniy tester — pastga qarang, "Yakuniy jonli tester" bandi).

Faqat **band 1** (real fiskal operator bilan ulanish) hamon ochiq — bu
tashkiliy, kod bilan hal bo'lmaydigan masala.

**Tasdiqlovchi testlar (kod darajasida):** `fiscal.adapter.spec.ts` (kalit yo'q →
`NullFiscalAdapter`, hech qachon `MUVAFFAQIYATLI` emas); `orders.e2e-spec.ts`
(`BLOCK`+kalitsiz → 503, `OFF`/`WARN` → 201 + `SOZLANMAGAN`); mock HTTP server
(muvaffaqiyat/xatolik/timeout stsenariylari) — **test/CI haqiqiy tashqi API'ga hech
qachon so'rov yubormaydi**, shuning uchun bu testlar real operator bilan ishlashni
tasdiqlamaydi, faqat kod mantig'ini.

**Yakuniy jonli tester (2026-11-15) — kalitsiz holatda kod mantig'i qo'shimcha
tasdiqlandi (bu real operator sinovi emas, yuqoridagi band 1 hamon ochiq):**
kalitsiz holatda doim `SOZLANMAGAN`, butun bazada **hech qachon** `MUVAFFAQIYATLI`
topilmadi; `BLOCK` rejimida `POST /orders` → **503** va `orders` soni 385 → 385
(**bazaga hech narsa yozilmadi**), ko'rish bloklanmadi; `GET /fiscal/offline-warnings`
ADMIN/MENEJER → 200, SOTUVCHI/OMBORCHI → 403.

---

## 6. BOSQICH 4: Qo'shimcha Xavfsizlik, Xatoliklar va Audit Jurnali

Tizim xavfsizligini mukammal darajaga olib chiqish uchun zarur bo'lgan texnik yaxshilanishlar (2 hafta).

---

### [SYS-01] Kassa va Login Endpointlarida Rate Limiting (Brute-Force Himoyasi) Yo'qligi
* **Holati:** 🟢 **Ishlangan** (A bo'limi, 2026-11-11; A++ da sozlamasi kalibrlandi)
* **Kategoriya:** Infrastructure / Cyber Security
* **Faktik Joylashuv:** `03-backend/src/app.module.ts`
* **Muammo:**
  `@nestjs/throttler` moduli o'rnatilmagan. Buzg'unchi `POST /auth/login` ga cheksiz parol sinovlarini (Brute Force) yuborishi mumkin.
* **Yechim:**
  `ThrottlerModule.forRoot([{ ttl: 60000, limit: 10 }])` ulanib, login va kassa endpointlariga qo'yilsin.

**Qanday bajarildi (A, 2026-11-11):** `@nestjs/throttler` ulandi, `ThrottlerModule`
`app.module.ts`da sozlandi; email bo'yicha login lockout (`login-attempts.service.ts`)
qo'shimcha qatlam sifatida.
**A++ bo'limida kalibrlash (soha mutaxassisi auditi, band 3):** standart IP-limit
(10/60s) real do'kon uchun tig'iz topildi — bitta Wi-Fi ortida 3-5 kassir ishga tushsa
butun do'konni bloklab qo'yishi mumkin edi. `AUTH_THROTTLE_LIMIT` 10 → **30**ga
bo'shatildi (IP bo'yicha hisoblangani uchun), haqiqiy brute-force himoyasi esa email
bo'yicha lockout (5 xato → 15 daqiqa, IP'dan mustaqil) qatlamiga qoldirildi.
**Tasdiqlovchi testlar:** `auth.e2e-spec.ts` (11-urinish 429), `rate-limit-shared-ip.e2e-spec.ts`
(bitta IP dan 4 xodim login qiladi, hech biri bloklanmaydi). Tester 2026-11-13: jonli
serverda bitta IP dan 4 xodim ketma-ket kirdi — hech biri bloklanmadi; bitta emailga 6
marta xato parol → 6-chisida 429, shu paytda boshqa xodim bemalol kirdi.

---

### [SYS-02] Audit Jurnali (Audit Logs) ning Yo'qligi
* **Holati:** 🟢 **Ishlangan** (A+/A++ bo'limlari, 2026-11-11..12 — to'liq `old_value`/`new_value` bilan)
* **Kategoriya:** Security / Internal Fraud Prevention
* **Faktik Joylashuv:** Butun modul mavjud emas
* **Muammo:**
  Do'konda kim qaysi tovar narxini qachon o'zgartirdi? Kim xaridorga 5 million so'm chegirma berdi? Kim buyurtmani bekor qildi? Bu amallarning o'zgarmas tarixi (Audit Trail) saqlanmaydi.
* **Oqibat:**
  Ichki o'g'irlik yoki firibgarlik sodir bo'lganda aybdor xodimni aniqlashning imkoni bo'lmaydi.
* **Yechim:**
  `audit_logs` jadvali yaratilsin: `user_id`, `action`, `entity_type`, `entity_id`, `old_value`, `new_value`, `ip_address`, `timestamp`.

**Qanday bajarildi (A → A+ → A++ → D3, 2026-11-11..14):** A bo'limida `audit_logs`
jadvali va interceptor asosi qo'shildi (dastlab `summary TEXT` bilan). Manager
qarori bilan (A+): ACCEPTANCE va bu hujjat ikkisi ham `old_value`/`new_value`ni aniq
talab qilgani uchun **to'liq bajarilsin** deyildi — migratsiya `06-audit-old-new.sql`,
`audit.interceptor.ts` endi handler'dan oldin/keyin bazadan o'qib faqat **o'zgargan
maydonlarni** yozadi, maxfiy maydonlar (`password*`, `*token*`, `*secret*`) rekursiv
tozalanadi, audit yozuvi javobdan oldin `await` qilinadi (yo'qolmasligi uchun).
A++ bo'limida soha mutaxassisi auditining 2 bandi yopildi: birlashtirilgan indeks
`(entity, entity_id, created_at DESC)` (`07-audit-index.sql`) va `GET /audit-logs`ga
`entity_id` filtri. `AUDIT_RETENTION_DAYS` (standart 1095 kun = 3 yil, O'RQ-547) +
`npm run audit:prune` skripti qo'shildi.
**D3 bo'limida (2026-11-14) topilgan va yopilgan sistemali xavf:** narx o'zgarishi
uchun `action` qiymati `VARCHAR(30)`dan oshib ketganda yozuv **jimgina yo'qolardi**
(`record()` xatoni yutardi). `record()` endi uzunlik cheklovidan oshgan maydonlarni
xavfsiz qisqartiradi va `logger.warn` chiqaradi — yozuv baribir saqlanadi; boshqa
saqlash xatosi `logger.error` bilan aniq chiqadi.
**Tasdiqlovchi testlar:** `audit-log.e2e-spec.ts` (narx o'zgarishi → audit yozuvi to'g'ri,
xato so'rovda `new_value=null`), unit test (parol hech qachon loglanmaydi). Tester
2026-11-13: jonli serverda narx `PATCH` qilindi → jurnalda `old_value`/`new_value`
aynan eski/yangi narxni ko'rsatdi; parol o'zgartirilgandan keyin jurnalda na eski,
na yangi parol topilmadi.

**✅ 2026-11-15, 14:40 yakuniy yangilanish — TUZATILDI va amalda sinaldi:**
sabab — `audit-prune.ts` (va `fiscal-retry.ts`) standalone ishga tushirishda
eskirgan entity ro'yxatidan foydalanardi. `database/entities/index.ts`dan
yagona **`ALL_ENTITIES`** massivi (22 entity) eksport qilindi,
`app.module.ts`/`seed.ts`/`audit-prune.ts`/`fiscal-retry.ts` — to'rttasi ham
endi shundan oladi (drift qaytib kelmaydi). Manager o'zi ishga tushirib
tasdiqladi: `audit-prune.js` → "0 ta eski audit_logs yozuvi o'chirildi (1095
kundan eski)" — xatosiz. Tafsilot: `docs/NUQSONLAR-REGISTRI.md` 6.2-band.

---

## 7. Ilgari Aniqlangan va Allaqachon Tuzatilgan Xatolar Registri

> **Davomi:** 2026-10-27 dan keyin (ushbu hujjatdagi 25 ta SEC/DAT/RET/POS/SYS vazifa
> bajarilishi jarayonida) topilgan va tuzatilgan **yangi** nuqsonlarning to'liq,
> raqamlar bilan tasdiqlangan ro'yxati — `docs/NUQSONLAR-REGISTRI.md`. O'sha hujjat
> uch maxfiylik teshigi, to'rt poyga holati, QQS chegirma xatosi, audit yozuvining
> jim yo'qolishi, toza o'rnatish nuqsoni, `cash-shifts` filtri va frontend
> ruxsatsiz tugmalarini batafsil qamrab oladi.

Quyidagi xatoliklar avvalgi tekshiruvlarda aniqlangan va kod bazasida **haqiqatan to'liq tuzatilgan** (tarixiy yozuv va qayta buzilmasligi uchun nazorat):

| ID | Muammo | Qayerda tuzatildi | Testlangan dalil | Holati |
|---|---|---|---|---|
| **FIX-01** | Boshqaruv paneli `SOTUVCHI` va `OMBORCHI` uchun 403 xato berardi | `reports.controller.ts:19` da `@Roles` olib tashlandi | Integratsiya testi 6-bo'lim (4 ta rol uchun 200 OK) | 🟢 **Tuzatilgan** |
| **FIX-02** | Xodimlar o'z profilini saqlay olmasdi (403 xato) | `PATCH /auth/me` qo'shildi (`auth.controller.ts:59`) | Integratsiya testi 6-bo'lim (Har bir rol saqlay oladi) | 🟢 **Tuzatilgan** |
| **FIX-03** | Parol o'zgartirish formasi backendga bormasdi | `ProfilePage.tsx:148-161` da `/auth/change-password` ulandi | Vitest e2e testi | 🟢 **Tuzatilgan** |
| **FIX-04** | Refresh token 401 da cheksiz qayta chaqirilardi | `api.ts:114-169` da `refreshPromise` mutex qo'yildi | Axios interceptor kodi | 🟢 **Tuzatilgan** |
| **FIX-05** | Mahsulotlar CSV eksporti ishlamasdi | `csv.ts` va `ProductsPage.tsx:206` to'liq ishlaydi | 6 ta CSV unit testi | 🟢 **Tuzatilgan** |
| **FIX-06** | Hisobotlarda chegirma tushumdan oshib ketardi | `reports.service.ts:41` da `PRORATED_REVENUE_SQL` yozildi | Integratsiya testi 7-bo'lim | 🟢 **Tuzatilgan** |

---

## 8. Amalga Oshirish Ketma-ketligi va Boshqaruv Xulosasi

### Haqiqatda qanday bajarildi (2026-11-11 → 2026-11-15, hujjatlashtiruvchi agent yangilagan)

Reja asosan rejalashtirilgan tartibda bajarildi, lekin ko'p-agentli ish oqimi
(ishchi → nachalnik → soha mutaxassisi → tester) tufayli ba'zi bosqichlar parallel
yurdi va bir nechta band rejadagi bosqichdan boshqa bosqichga ko'chirildi (masalan
SYS-01/SYS-02 — reja bo'yicha 4-hafta, haqiqatda **birinchi** bajarilgan, chunki A
bo'limi boshqa hamma narsadan oldin kirish/konfiguratsiya qatlamini mustahkamladi).

```
A/A+/A++ (2026-11-11..12): SYS-01, SYS-02 (audit) + production konfiguratsiya qatlami
B1/B2/B3 (2026-11-11..12):  SEC-01..05 — RBAC/PII teshiklari
C       (2026-11-13):       DAT-01..05 — SQL/algoritm va izchillik
D1/D2/D3 (2026-11-14):      RET-01..08 — soha jarayonlari (birlik, narx, qarz, ta'minotchi, ko'chirish, korreksiya, qaytarish)
E1/E2   (2026-11-14):       POS-01..05 — kassa tezligi, MXIK/QQS, fiskal adapter
DE-QABUL/DE-FIX (2026-11-14..15): soha mutaxassisi audit + 4 qo'shimcha band
SXEMA   (2026-11-15):       `01-schema.sql` toza o'rnatish nuqsoni + 3 yo'qolgan migratsiya
UX/UX-FIX (2026-11-14):     frontend/UI-UX mutaxassisi auditi + 5 nuqson
T2/YAKUNIY-FIX (2026-11-15, 14:40): yakuniy jonli integratsiya sinovi (29 bo'lim,
                            174/174) + 9 qo'shimcha nuqson topilib tuzatildi
                            (`v_stock_consistency`, fon-job skriptlari, flaky test,
                            FK indekslari, `seed.ts` 2 bug'i, test skripti 2 bug'i)
```

### Yakuniy holat (25/25 vazifa ID)

| Natija | Soni |
|---|---|
| 🟢 To'liq bajarilgan va avtotest bilan tasdiqlangan | **24 / 25** |
| 🟡 Qisman — kod tayyor, operatsion/tashkiliy shart ochiq (POS-05: real fiskal operator) | **1 / 25** |

Ko'rik jarayonida (nachalnik + soha mutaxassisi + tester) jami **o'nlab real nuqson**
topildi va tuzatildi — ularning to'liq ro'yxati, qanday topilgani va o'lchangan dalili
`docs/NUQSONLAR-REGISTRI.md` da. Eng og'ir to'rttasi: qarz limiti poyga holati (10/10
→ 3/10), filiallararo ko'chirishda qoldiq ikkilanishi (4 muvaffaqiyatli → 1), kassa
smenasini yopishda lost update, va chegirmada QQS oshib ko'rsatilishi.

### Yakuniy o'lchov (2026-11-15, manager/SXEMA agenti)

| Tekshiruv | Natija |
|---|---|
| backend `tsc --noEmit` | 0 xato |
| backend unit | 20 fayl / **175 test** |
| backend e2e (`binokor_test`) | 21 fayl / **278 test** |
| frontend `tsc -b` | 0 xato |
| frontend testlar | **186 test** |
| migratsiya fayllari | 25 ta (`01` → `25`), jadval soni **23** |
| integratsiya testi (`integratsiya-test.py`) | **174/174**, 2 marta ketma-ket (toza bazada) |
| `binokor_db` indekssiz tashqi kalit | **0** |
| `binokor_db` | 48 mahsulot / 18 mijoz / 109 sotuv — butun jarayon davomida o'zgarmagan |

> **Eslatma:** bu raqamlar manager tomonidan 2026-11-15, 14:40da **yakuniy**
> ravishda o'lchangan va tasdiqlangan (jonli integratsiya sinovi va
> `fiscal-retry.e2e-spec.ts` flaky testi — ikkisi ham shu vaqtda tugallangan,
> `docs/NUQSONLAR-REGISTRI.md` 6-bo'limga qarang). Bundan keyingi o'zgarish
> bo'lsa, `docs/ishlar/HOLAT.md`dagi eng so'nggi yozuv bilan tekshiring.

### Ishga tushirish oldidan qolgan shartlar

Kod 24/25 band uchun to'liq bajarilgan bo'lsa ham, **production'ga chiqishdan oldin**
bajarilishi shart bo'lgan operatsion qadamlar bor (real fiskal operator shartnomasi,
cron sozlamalari, `.env` production qiymatlari, MXIK kodlarini to'ldirish). Bularning
to'liq ro'yxati — `docs/ISHGA-TUSHIRISH.md`. Kelgusi bosqich (ACCEPTANCE talab
qilmagan, lekin soha mutaxassisi aniqlagan) bandlar — `docs/KELGUSI-BOSQICH.md`.

### Xulosa
Ushbu reja shunchaki nazariy hujjat emas, balki **haqiqiy kod qatorlari, SQL cheklovlari va qurilish savdo operatsiyalari auditi natijasida tayyorlangan yagona texnik yo'riqnomadir**. Barcha 25 band ko'p-agentli jarayon (ishchi → nachalnik → soha mutaxassisi → tester) orqali bajarildi va tekshirildi; 24 tasi to'liq yashil, 1 tasi (POS-05) kod darajasida tayyor, lekin haqiqiy fiskal operator bilan ulanish — shartnoma va kalit talab qilgani uchun — ishga tushirish bosqichida qoladi. Natijada BINOKOR tizimi O'zbekiston bozorida yirik qurilish mollari tarmoqlari uchun barqaror, xavfsiz va (fiskal operator ulanganidan keyin) qonuniy ERP dasturiga aylandi.

---
*Hujjat 2026-10-27 da tuzilgan, 2026-11-15 da hujjatlashtiruvchi agent tomonidan
haqiqiy bajarilish holatiga moslashtirilgan. Har bir "Qanday bajarildi" bandi
`docs/ishlar/HOLAT.md`dagi mos yozuvga asoslangan.*
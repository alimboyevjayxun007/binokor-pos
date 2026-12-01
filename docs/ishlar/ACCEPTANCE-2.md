# BINOKOR — Superadmin / ko'p-do'konlilik qabul mezonlari (ACCEPTANCE-2.md)

**Muallif:** Soha mutaxassisi va arxitektor agent — qurilish mollari savdosi
**tarmoqlari** (15 yillik amaliyot) + ko'p-ijarachili (multi-tenant) SaaS
arxitekturasi + O'RQ-547 auditori.
**Sana:** 2026-11-15. **Kod yozilmagan — faqat o'qildi va tahlil qilindi.**
**Manbalar:** `docs/ishlar/ACCEPTANCE.md`, `docs/ishlar/HOLAT.md`,
`docs/NUQSONLAR-REGISTRI.md`, `docs/LOYIHA-BRIEF.md`,
`03-backend/src/database/entities/**` (23 entity + `ALL_ENTITIES`),
`03-backend/src/common/**`, `03-backend/src/modules/**` (17 modul, barcha
`@Roles` o'rnatilgan joylar), `03-backend/src/modules/audit-logs/**`,
`04-database/sql/01-25-*.sql`, `02-frontend/src/app/router.tsx`,
`02-frontend/src/features/auth/auth.store.ts`.

> **Vazifa doirasi:** bu hujjat **kod yozmaydi** — faqat yangi bosqich
> ("Superadmin paneli": do'konlar yaratish, foydalanuvchi yaratish, to'liq
> ruxsat boshqaruvi, foydalanuvchini do'konga biriktirish, to'liq audit)
> uchun **qabul mezonlari**ni belgilaydi. `ACCEPTANCE.md`, `HOLAT.md`,
> `BRIEF.md` fayllariga tegilmagan.

## 0. Qanday o'qiladi
- Har bir ID: **Maqsad** → **Qabul mezonlari** → **Chekka holatlar** → **Testlar**.
- Barcha ID'larning holati **🔴 (ishlanmagan)** — bu butunlay yangi talab,
  hozirgi kodda `stores`, `SUPERADMIN`, granular ruxsat jadvali **yo'q**
  (tasdiq: `03-backend/src/database/entities/enums.ts:8-13` — `UserRole`da
  faqat 4 qiymat; `find . -iname "*store*"` entity/modul darajasida hech
  narsa topmadi).
- Test joylari: backend `03-backend/test/*.e2e-spec.ts` + `*.spec.ts`;
  frontend `*.test.tsx`; tarmoqlararo — `04-database/testlar/integratsiya-test.py`
  (yangi bo'lim).
- ID guruhlari: **MT** (multi-tenant/izolyatsiya), **PRM** (ruxsatlar
  modeli), **SA** (superadmin paneli), **AUD** (audit kengaytmasi).

---

# BO'LIM A — ARXITEKTURA TAHLILI

Bu bo'lim kod yozilmasdan oldin javob berilishi SHART bo'lgan 7 savolga
(buyurtma matnidagi 2-qadam) javob beradi. Har bir xulosa quyidagi
QABUL MEZONLARI bo'limidagi ID'larning **sababi**dir.

## A.1 — Tenant modeli: `stores` jadvali va 23 entity bo'yicha qaror

**Asosiy tushuncha farqi (eng muhim ogohlantirish):** hozirgi `warehouses`
(`03-backend/src/database/entities/warehouse.entity.ts:11-50`) — BITTA
do'konning **filiallari** (brief 4.5: "Markaziy ombor", "Yunusobod filiali",
"Chilonzor filiali" — `docs/LOYIHA-BRIEF.md:368`). Yangi `stores` —
butunlay **mustaqil biznes** (boshqa egasi, boshqa xodimlari, boshqa
mijozlari bo'lgan boshqa qurilish mollari do'koni). Munosabat:

```
STORE (do'kon, yangi, yuqori daraja)
  └─ WAREHOUSES (filiallar, mavjud, do'kon ICHIDA)
       └─ STOCK, STOCK_MOVEMENTS (ombor ICHIDA)
  └─ USERS (do'kon xodimlari, M:N — pastga qarang A.6)
  └─ PRODUCTS, CUSTOMERS, SUPPLIERS, ORDERS, ... (do'konning o'z ma'lumotlari)
```

`warehouses` jadvali **qolaveradi**, faqat ustiga `store_id` qo'shiladi —
"filial" tushunchasi o'zgarmaydi, u faqat endi bitta do'konning ICHIDA
joylashadi (A.3-dagi "ziddiyat" bandiga ham qarang).

### 23 entity + `order_number_counters` bo'yicha to'liq qaror jadvali

| # | Entity / jadval | Qaror | Asos (kod dalili) |
|---|---|---|---|
| 1 | `User` (`users`) | **(c) maxsus — to'g'ridan-to'g'ri `store_id` YO'Q.** Yangi `user_stores(user_id, store_id)` ko'prik jadvali orqali bog'lanadi (M:N, A.6-ga qarang). | `user.entity.ts:20-22` — `email` **GLOBAL** `unique: true`. Agar `users.store_id` to'g'ridan-to'g'ri qo'shilsa, bir email ikki do'konda alohida hisob bo'la olmaydi; M:N ko'prik bu cheklovni saqlab qoladi. |
| 2 | `Category` (`categories`) | **(a) to'g'ridan-to'g'ri `store_id` kerak.** | Har do'kon o'z kategoriya daraxtini yuritadi (`category.entity.ts:7-38`, `parent_id` ierarxiyasi do'kon ichida mantiqan yopiq bo'lishi kerak — aks holda bir do'kon boshqasining kategoriyasini `parent` qilib ko'rsatishi mumkin). |
| 3 | `Unit` (`units`) | **(b) kerak EMAS — global.** | `unit.entity.ts:5-18` — "dona, kg, m², m³, qop, tonna, metr, litr" (brief 4.3) barcha do'konlar uchun bir xil o'lchov tizimi, tijoriy sir emas, O'RQ-547ga aloqasi yo'q. Yagona global jadval. |
| 4 | `Supplier` (`suppliers`) | **(a) to'g'ridan-to'g'ri kerak.** | `suppliers.phone/email/inn/address` — SEC-03 bo'yicha allaqachon tijoriy sir (`ACCEPTANCE.md` B-bo'lim); bir do'konning ta'minotchi shartnomalari boshqasiga ko'rinmasligi shart. |
| 5 | `Warehouse` (`warehouses`) | **(a) to'g'ridan-to'g'ri kerak.** | `warehouse.entity.ts:11-50` — do'konning filiallari ro'yxati; `manager_id` A.6dagi ko'prik jadvaliga mos bo'lishi tekshiriladi (MT-04). |
| 6 | `Product` (`products`) | **(a) to'g'ridan-to'g'ri kerak.** | `product.entity.ts:16-150` — `purchase_price`/`sale_price` eng muhim tijoriy sir (SEC-02); do'konlar orasida sizish — eng og'ir stsenariy. |
| 7 | `Stock` (`stock`) | **(a) to'g'ridan-to'g'ri, DENORMALLANGAN.** | `stock.entity.ts:15-41` — `product_id`+`warehouse_id` orqali bilvosita store'ga bog'langan bo'lsa ham, RLS siyosatini (A.3) JOIN'siz sodda qilish uchun `store_id` qo'shiladi (loyihaning "indekssiz FK bo'lmasligi" invariantiga — `NUQSONLAR-REGISTRI.md` 6.4-band — mos, yangi ustun ham indekslanadi). |
| 8 | `StockMovement` (`stock_movements`) | **(a) to'g'ridan-to'g'ri kerak.** | `stock-movement.entity.ts:16-77` — mustaqil `GET /stock-movements` ro'yxati bor (`stock-movements.controller.ts:16`), to'g'ridan-to'g'ri filtr zarur. |
| 9 | `Customer` (`customers`) | **(a) to'g'ridan-to'g'ri kerak.** | `customer.entity.ts:9-81` — PII (`full_name`,`phone`,`inn`) — O'RQ-547 bo'yicha eng yuqori xavf toifasi, do'konlar orasida sizishi MUTLAQO yo'l qo'yilmaydi. |
| 10 | `Order` (`orders`) | **(a) to'g'ridan-to'g'ri kerak.** | `order.entity.ts:14-148` — `order_number` **GLOBAL** `unique` (`:20-22`) — bu A.3/MT-02da yechiladigan **ziddiyat** (pastga qarang). |
| 11 | `OrderItem` (`order_items`) | **(c) bilvosita** (`order_id` → `orders.store_id`, `ON DELETE CASCADE`). | `order-item.entity.ts:17-19` — mustaqil ro'yxat endpointi yo'q, har doim `order` orqali o'qiladi. |
| 12 | `Payment` (`payments`) | **(c) bilvosita** (`order_id` → `orders`). | `payment.entity.ts:19-21` — xuddi shu sabab, mustaqil endpoint yo'q. |
| 13 | `AuditLog` (`audit_logs`) | **(a) to'g'ridan-to'g'ri, lekin NULLABLE.** | `audit-log.entity.ts:23-91` — AUD bo'limiga qarang: do'kon darajasidagi amal uchun to'ldiriladi, platforma darajasidagi amal (masalan do'kon yaratish) uchun `NULL` yoki yaratilgan do'konning o'zi. |
| 14 | `order_number_counters` (jadval, entity yo'q — SQL-only, `09-order-number-counters.sql`) | **(a) to'g'ridan-to'g'ri, PK o'zgaradi.** | Hozir `PK(year)` — **ZIDDIYAT** (pastga A.3), `PK(store_id, year)`ga aylanadi. |
| 15 | `UnitConversion` (`unit_conversions`) | **(c) bilvosita** (`product_id` → `products`). | `unit-conversion.entity.ts:20-43` — faqat `product.unit_conversions` orqali o'qiladi, mustaqil ro'yxat yo'q. |
| 16 | `ProductPrice` (`product_prices`) | **(c) bilvosita** (`product_id` → `products`). | `product-price.entity.ts:14-32` — xuddi shunday, `product.prices` orqali. |
| 17 | `Supply` (`supplies`) | **(a) to'g'ridan-to'g'ri kerak.** | `supply.entity.ts:19-70` — mustaqil `GET /supplies` bor (`supplies.controller.ts:21`), ta'minotchi fakturasi — tijoriy sir. |
| 18 | `SupplyItem` (`supply_items`) | **(c) bilvosita** (`supply_id` → `supplies`). | `supply-item.entity.ts:9-40` — faqat `supply.items` orqali. |
| 19 | `SupplierPayment` (`supplier_payments`) | **(c) bilvosita** (`supplier_id` → `suppliers`). | `supplier-payment.entity.ts:17-47` — `GET /suppliers/:id/statement` orqali, har doim bitta ta'minotchi konteksti bilan; mustaqil "barcha to'lovlar" ro'yxati yo'q. |
| 20 | `WarehouseTransfer` (`warehouse_transfers`) | **(a) to'g'ridan-to'g'ri kerak.** | `warehouse-transfer.entity.ts:21-68` — mustaqil `GET /warehouse-transfers` bor; ikkala tomon (`from_warehouse_id`/`to_warehouse_id`) **BIR XIL** store'ga tegishli ekani MT-05da tekshiriladi (aks holda bitta do'kon boshqasiga "tovar ko'chirishi" mumkin bo'lib qoladi — jiddiy izolyatsiya teshigi). |
| 21 | `WarehouseTransferItem` (`warehouse_transfer_items`) | **(c) bilvosita** (`transfer_id` → `warehouse_transfers`). | `warehouse-transfer-item.entity.ts:17-41`. |
| 22 | `FiscalReceipt` (`fiscal_receipts`) | **(a) to'g'ridan-to'g'ri kerak.** | `fiscal-receipt.entity.ts:17-60` — `GET /fiscal/offline-warnings` (`fiscal.controller.ts:29`) mustaqil ro'yxat, fon-job (`fiscal-retry.ts`) ham do'kon bo'yicha ishlashi kerak bo'ladi. |
| 23 | `CashShift` (`cash_shifts`) | **(a) to'g'ridan-to'g'ri kerak.** | `cash-shift.entity.ts:22-82` — mustaqil `GET /cash-shifts` bor, bitta ombor uchun bitta OCHIQ smena invarianti (qisman UNIQUE indeks) do'kon ichida ishlashi kerak. |

**Yangi, entity ro'yxatida yo'q, lekin MAJBURIY ikki jadval:**
- `stores(id, name, legal_name, inn, address, phone, is_active, created_at, updated_at)`
  — yangi yuqori daraja (SA bo'limi yaratadi).
- `user_stores(id, user_id, store_id, assigned_at, assigned_by)` — M:N ko'prik
  (A.6).

**Global (store_id YO'Q) — faqat BITTA jadval: `units`.** Bu minimal va
ataylab tanlangan — agar kelajakda boshqa jadval ham "global" deb
e'lon qilinsa, u avtomatik RLS siyosatidan (A.3) chetlanadi, demak har bir
qo'shimcha "global" da'vo alohida xavfsizlik ko'rigi talab qiladi.

## A.2 — Mavjud ma'lumot: backfill va migratsiya xavfsizligi

`binokor_db`da **48 mahsulot / 18 mijoz / 109 sotuv** (`docs/ishlar/HOLAT.md`
yakuniy o'lchov, 2026-11-15) — bu hajm (yuzlab qator, million EMAS) shuni
anglatadi: ko'p bosqichli ("dual-write", "shadow column") og'ir migratsiya
strategiyasi **ortiqcha** — loyihaning o'z tajribasi buni tasdiqlaydi
(`08-cogs.sql`, `09-order-number-counters.sql` kabi oldingi 11 migratsiya
ham bir martalik tranzaksiyada bajarilgan, `binokor_db`ga hech biri
zarar keltirmagan — `HOLAT.md` "C bajarildi" bandi).

**Tavsiya etilgan yagona migratsiya retsepti** (`26-stores-and-tenancy.sql`,
mavjud uslubga mos — idempotent, `IF NOT EXISTS`):

1. `CREATE TABLE IF NOT EXISTS stores (...)`.
2. `INSERT INTO stores (name, ...) VALUES ('Asosiy do''n', ...) ON CONFLICT DO NOTHING` — standart do'kon, `id=1` bo'lishi KAFOLATLANMAYDI (`SERIAL`), shuning uchun keyingi qadamlar `(SELECT id FROM stores WHERE name='Asosiy do''kon')` orqali ishlaydi, raqamni QATTIQ KODLAMAYDI.
3. Har bir A.1-jadvalidagi "(a) to'g'ridan-to'g'ri" jadvalga: `ALTER TABLE x ADD COLUMN IF NOT EXISTS store_id INT NULL;` → `UPDATE x SET store_id = <asosiy_do'kon_id> WHERE store_id IS NULL;` → `ALTER TABLE x ALTER COLUMN store_id SET NOT NULL;` → FK + indeks qo'shish — **BARCHASI BITTA TRANZAKSIYADA** (hozirgi hajmda qulflanish vaqti sezilmaydi; `SXEMA` bo'limi 278/278 e2eni yangi bazada bir zarbada tasdiqlagan — xuddi shu metodologiya qo'llanadi).
4. `order_number_counters` — `PK(year)` dan `PK(store_id, year)`ga o'tish: yangi ustun qo'shish → backfill → eski PKni o'chirib yangisini qo'yish (A.3dagi ziddiyatga qarang, bitta migratsiyada).
5. `users` → `user_stores` ga BARCHA mavjud foydalanuvchilar uchun bitta qator (`asosiy_do'kon_id`) — `seed.ts`dagi "eskirgan entity ro'yxati" sinfidagi xato (`NUQSONLAR-REGISTRI.md` 6.6/6.7-band) **TAKRORLANMASLIGI** uchun migratsiya ham, `seed.ts` ham, standalone skriptlar (`audit-prune.ts`, `fiscal-retry.ts`) ham **BIR XIL** `ALL_ENTITIES`/yangi jadval ro'yxatidan foydalanishi SHART (MT-10).
6. Tasdiqlash — `SXEMA` bo'limi uslubi bilan bir xil: migratsiyadan oldin/keyin `SELECT count(*)` 48/18/109 **o'zgarmagani**, `SELECT count(*) FROM products WHERE store_id IS NULL` = 0.

**`NOT NULL`ga "bir zumda" o'tish xavfimi?** — Yo'q, chunki (a) hajm kichik,
(b) backfill UPDATE va NOT NULL **bitta tranzaksiyada**, ya'ni oraliq holat
(`store_id` qisman to'ldirilgan) hech qachon boshqa so'rovga ko'rinmaydi —
PostgreSQLning tranzaksion DDL kafolati buni ta'minlaydi. Xavf faqat
production serverda **uzoq tranzaksiya** ombor jadvalini qulflab, shu payt
kiruvchi so'rovlarni bloklashi — joriy hajmda (109 sotuv) bu millisekundlar,
lekin ISHGA TUSHIRISH checklistiga "texnik tanaffus oynasi" sifatida
yozilishi tavsiya etiladi (MT-01 chekka holati).

## A.3 — Izolyatsiya qanday majburlanadi (eng muhim qaror)

**Loyihaning o'z tarixi buni allaqachon isbotlagan: "bir joyda yoziladigan,
hamma joyda qo'lda chaqiriladigan funksiya" modeli ISHONCHSIZ.**
`canSeePurchasePrice`/`canSeeCustomerContact`/`canSeeFinancialKpi`
(`common/pricing.util.ts`, `common/customer-pii.util.ts`,
`common/financial-kpi.util.ts`) — aynan shu naqsh — **6 marta** turli
endpointlarda chetlab o'tilgan edi (`NUQSONLAR-REGISTRI.md` 1.1-1.6-band:
`stock-movements`dagi `product`, `orders`dagi `customer.phone`, dashboard
`recent_orders`, `/orders` frontend KPI, `unpaid_amount`, `/customers`
frontend tugmalari) — har safar "funksiya to'g'ri yozilgan, lekin yangi
yo'lda chaqirilmagan" sababli. Tenant izolyatsiyasi uchun bu xato darajasi
**mutlaqo qabul qilinmaydigan** — PII sizishi bir do'kon ichida rol
chegarasini buzadi, tenant sizishi esa **butunlay boshqa biznesning**
ma'lumotini oshkor qiladi.

Qo'shimcha dalil — hozirgi kodda storeId'ga juda o'xshash naqsh ALLAQACHON
bor va u aynan "mijoz parametridan ishoniladi" xatosiga yo'l qo'yadi:
`products.controller.ts:35,37` — `warehouseId` to'g'ridan-to'g'ri
`@Query('warehouseId')`dan olinadi, `Number()`ga o'giriladi va **hech qanday
egalik tekshiruvisiz** servisga uzatiladi (`orders.service.ts:1074`da ham
xuddi shunday — `query.warehouseId` to'g'ridan-to'g'ri `andWhere`ga
tushadi). Hozir bu xavfsiz, chunki tizimda BITTA do'kon bor — barcha
omborlar bitta egaga tegishli. Agar `storeId` xuddi shu naqsh bilan (mijoz
so'rovidan ishonib) qo'shilsa, istalgan foydalanuvchi `?storeId=2` yozib
boshqa do'konning ma'lumotini so'rashi mumkin bo'lib qoladi — shuning uchun
**MT-02 majburiy mezon**: `storeId` HECH QACHON `@Query()`/`@Body()`dan
olinmaydi, FAQAT `@CurrentUser()` orqali tokendan.

### Variantlar taqqosi

| Variant | Tasnifi | Afzalligi | Xavfi / narxi |
|---|---|---|---|
| **(a) Global guard/interceptor + so'rov konteksti** | Har so'rovda tokendan `storeId` olinadi, `request`ga yozib qo'yiladi. | Oddiy, loyihaning mavjud `@CurrentUser()`/`AuthUser` naqshiga to'g'ridan-to'g'ri mos (`current-user.decorator.ts:16-22`). | **Yolg'iz holda** — faqat KONTEKST beradi, MAJBURIYAT bermaydi: servis yozuvchisi `storeId`ni so'rovga qo'shishni "unutishi" mumkin — aynan 6 marta takrorlangan xato sinfi. |
| **(b) TypeORM global scope/subscriber** | `EntitySubscriberInterface` orqali avtomatik filtr. | Framework darajasida "bir joyda yozish". | **Amalda ishlamaydi**: TypeORM subscriberlari `afterLoad`/`beforeInsert` kabi HODISALARGA ulanadi, arbitrary `createQueryBuilder()` SELECT'iga WHERE INJEKSIYA qila olmaydi. Loyihada `createQueryBuilder` **15+ joyda** to'g'ridan-to'g'ri ishlatiladi (`orders.service.ts`da 8+ marta, `products.service.ts`da 3+ marta — grep tasdiqlagan) — subscriber bu yo'llarni UMUMAN ko'rmaydi. `afterLoad` esa ma'lumotni BAZADAN OLIB KEYIN filtrlardi — demak boshqa do'konning qatori baribir xotiraga/tarmoqqa chiqib ketgandan keyin "yashiriladi", bu RET-02/SEC-02 darajasidagi maydon-niqoblashdan FARQLI — bu yerda butun QATOR sizib ketishi mumkin. **Rad etiladi.** |
| **(c) PostgreSQL Row-Level Security (RLS)** | Har bir store-scoped jadvalda `ENABLE ROW LEVEL SECURITY` + `USING (store_id = current_setting('app.current_store_id')::int)`. | **"Unutilgan filtr" sinfini BUTUNLAY yo'q qiladi** — dasturchi yangi `createQueryBuilder` yozganda `storeId` filtrini QOSHISHNI UNUTSA HAM, PostgreSQL o'zi qatorlarni qaytarmaydi. Xato rejimi "sizish"dan "bo'sh natija"ga aylanadi — bu **mutlaqo boshqa xavf darajasi**. | Amalga oshirish murakkabroq: har so'rov/tranzaksiya boshida `SET LOCAL app.current_store_id = ...` bajarilishi SHART (ulanish pooli bilan ehtiyot — session o'zgaruvchisi faqat TRANZAKSIYA doirasida `SET LOCAL` bilan xavfsiz, aks holda eski so'rovning qiymati keyingisiga "oqib qolishi" mumkin). Har YANGI jadval uchun `ENABLE`/`FORCE ROW LEVEL SECURITY` + policy yozish **bitta qo'shimcha DDL qadami** — buyam "unutilishi" mumkin, lekin bu BIR MARTALIK, migratsiya PR'ida ko'rinadigan harakat (sprint davomida o'nlab marta yoziladigan so'rovdagi xatodan ANCHA kamroq uchraydi). |
| **(d) Har bir servisda majburiy `store_id` parametri** | Har metod signaturasida `storeId: number` majburiy argument. | TypeScript darajasida — parametrsiz chaqiruv **compile xatosi** beradi (RLSdan FARQLI, runtime emas, buildda ushlanadi). | Bu HOZIRGI PII-niqoblash naqshining ("qoida bitta joyda, chaqiruv hamma joyda") TO'G'RIDAN-TO'G'RI o'zi — va aynan shu naqsh 6 marta teshilgan. TypeScript majburiy parametr YANGI servis metodini himoyalaydi, lekin MAVJUD `createQueryBuilder` ichidagi `andWhere`ni QOSHISHNI unutish kompilyatorga ko'rinmaydi (parametr qabul qilingan, lekin ishlatilmagan — faqat lint `no-unused-vars` orqali qisman ushlanadi, bu HAM yetarli emas, chunki parametr BOSHQA joyda ishlatilib, aynan WHERE band qolib ketishi mumkin). |

**TAVSIYA — qatlamli himoya, (a)+(c)+(d) BIRGALIKDA, (b) RAD ETILADI:**

1. **(a)** — `JwtStrategy.validate()` (`jwt.strategy.ts:33-43`, hozir ham
   `is_active`ni LIVE DB'dan tekshiradi) shu so'rovning bir qismi sifatida
   foydalanuvchining joriy `store_id`sini ham DB'dan o'qib `AuthUser`ga
   qo'shadi (`storeId: number | null`) — **hech qachon** JWT payload'dagi
   qiymatga "ko'r-ko'rona" ishonilmaydi, chunki ruxsat/biriktirish o'zgarishi
   KEYINGI so'rovda darhol kuchga kirishi kerak (PRM-05ga qarang).
2. **(c)** — HAR bir "to'g'ridan-to'g'ri `store_id`" jadvalida RLS
   YOQILADI (`FORCE ROW LEVEL SECURITY` bilan — jadval egasi DB-roli ham
   chetlanmaydi). `NestJS` so'rov boshida (interceptor orqali, TypeORM
   `QueryRunner` bitta so'rov = bitta tranzaksiya qilib o'ralgan holda)
   `SET LOCAL app.current_store_id` chaqiradi. SUPERADMIN (`storeId=null`)
   so'rovlari uchun RLSni **aylanib o'tish emas**, balki ALOHIDA, ANIQ
   ANNOTATSIYALANGAN DB-roli/bypass-funksiya orqali (hech qachon
   "unutilgan" yo'l bilan EMAS, SA controllerlarida ANIQ chaqiriladigan
   `withSuperadminContext()` util orqali).
3. **(d)** — servis metodlari BARIBIR `storeId` parametrini OLADI va
   so'rovga QO'SHADI — RLS **yagona** himoya chizig'i emas, balki
   **ikkinchi** chiziq (defense-in-depth): agar kelajakda kimdir yangi
   jadval qo'shib RLSni yoqishni unutsa, app-darajasidagi filtr baribir
   ishlaydi; agar app-darajasidagi filtr unutilsa, RLS ushlaydi.

**Eng muhim mezon — "unutilgan filtr test bilan ushlanishi" qanday
ta'minlanadi:** MT-09 (pastga) har bir store-scoped jadval uchun **avtomatik
tekshiruv** talab qiladi — `pg_catalog.pg_tables`/`pg_policies` so'rovi
orqali "RLS yoqilgan jadvallar ro'yxati" bilan "`store_id` ustuni bor
jadvallar ro'yxati"ni solishtiradi, farq bo'lsa test **qulaydi**. Bu —
PII-niqoblash tajribasidan farqli, birinchi marta **structural** (kod
yozilishini emas, DB sxemasining o'zini) tekshiradigan test — yangi jadval
qo'shilib, RLS yoqish unutilsa, bu test CI'da darhol qizil bo'ladi, inson
ko'rikiga qolmaydi.

**Order_number global unique ziddiyati (A.1 band 10/14):** `orders.order_number
UNIQUE` global (`order.entity.ts:21`), lekin hisoblagich endi
`(store_id, year)` bo'yicha mustaqil bo'ladi → ikki do'kon **mustaqil**
"SOT-2026-000001" ishlab chiqarishi mumkin, bu global UNIQUE'ni albatta
buzadi. Yechim: `UNIQUE(store_id, order_number)` (global UNIQUE'ni shu
bilan ALMASHTIRISH), **MT-02** mezonida rasmiylashtiriladi.

## A.4 — SUPERADMIN roli

**Qaror: `UserRole` enumiga 5-qiymat sifatida qo'shiladi** (`ALTER TYPE
user_role ADD VALUE 'SUPERADMIN'`), ALOHIDA jadval/login-realm EMAS.
Sabab: mavjud `RolesGuard` (`roles.guard.ts:16-30`) oddiy
`required.includes(user.role)` tekshiruvi — agar SUPERADMIN shu enumning
bir qiymati bo'lsa, HOZIRGI kod **o'zgarishsiz** to'g'ri ishlaydi: `@Roles(
ADMIN, MENEJER)` bilan belgilangan 30+ mavjud endpoint SUPERADMINni
AVTOMATIK ravishda rad etadi (u ro'yxatda yo'q) — bu aynan talab qilingan
"ustun, lekin do'kon ichiga **aralashmaydi**" xususiyati, HECH QANDAY
qo'shimcha kod o'zgarishisiz.

SUPERADMIN foydalanuvchisi `user_stores`da **nolta** qator bilan yaratiladi
(A.1 band 1) — "do'konlardan tashqarida" talabi shu bilan tabiiy
ta'minlanadi: do'kon-skopli hech bir so'rov uning uchun `storeId`ni
HAL QILA OLMAYDI (chunki yo'q), demak har qanday do'kon-skopli endpointga
tasodifiy kirish — avtomatik 400/403 (SA-09 chekka holati).

**Nimani ko'radi:** barcha do'konlar ro'yxati va holati (SA-01/02), barcha
foydalanuvchilar (SA-03/04/05), to'liq platformalararo audit (AUD-02/03).
**Nimaga tegmaydi (O'RQ-547 asosida, ALOHIDA muhokama):** bitta do'konning
`customers`/`products`/`orders` CRUD operatsiyalari — SUPERADMINning ishi
("do'kon va xodim provisioning, ruxsat boshqaruvi") bu ma'lumotga
MUHTOJ EMAS, O'RQ-547ning **maqsadning aniqligi** (ma'lumot faqat aniq
e'lon qilingan maqsad uchun yig'iladi/ko'riladi) tamoyiliga ko'ra bu kirish
**ASOSSIZ** bo'lardi. **Faqat bitta istisno — audit jurnali**: audit
jurnalining butun maqsadi suiiste'molni (shu jumladan do'kon ADMINining
o'zi tomonidan) aniqlash, shuning uchun SUPERADMIN audit ko'rinishida
`old_value`/`new_value` (PII bo'lsa ham) **TO'LIQ** ko'rinadi — bu A++
bo'limida ADMIN uchun qabul qilingan xuddi shu qarorning davomi
(`HOLAT.md`: "Audit yozuvidagi PII: `GET /audit-logs` faqat ADMIN uchun,
ADMIN esa PII matritsasida baribir to'liq kirishga ega — qo'shimcha
niqoblash shart emas" — SUPERADMIN endi ADMINdan HAM yuqori nazoratchi,
bir xil mantiq qo'llanadi). Bu qaror **maxfiylik siyosati sahifasiga**
yangi band sifatida yozilishi SHART (SA-10).

## A.5 — Ruxsatlar (permission) modeli

Hozirgi 4-rol + `@Roles()` dekorator — **statik, compile-time** ro'yxat.
"Foydalanuvchining to'liq ruxsatlarini boshqarish" (bitta aniq SOTUVCHIga
`reports.financial`ni qo'shish, yoki bitta ADMINdan `users.manage`ni olib
qo'yish kabi) — bu DINAMIK, runtime, per-user talab, enum bilan
IFODALANMAYDI.

**Taqqoslash:**

| Variant | Afzallik | Kamchilik |
|---|---|---|
| (a) rol + rolga biriktirilgan ruxsatlar jadvali | Mavjud 4 rolni DATAga ko'chiradi — ko'rinadigan, tahrirlanadigan. | Bitta foydalanuvchiga INDIVIDUAL o'zgartirish yo'q — "to'liq boshqarish" talabini qondirmaydi. |
| (b) foydalanuvchiga bevosita ruxsatlar | To'liq moslashuvchan. | Har yangi xodim uchun 40+ ruxsatni qo'lda yig'ish kerak — amaliy emas, xatoga moyil (yangi SOTUVCHI "unutilib" `orders.create`siz qolishi mumkin). |
| **(c) ikkisi birga (TAVSIYA)** | Rol — standart to'plam beradi (tezkor, xato-bardosh); foydalanuvchi darajasida OVERRIDE (grant/revoke) — aniq va kamdan-kam holatlar uchun. | Effektiv ruxsatni hisoblash biroz murakkablashadi (pastga qarang), lekin bu — sanoatda standart naqsh (AWS IAM, Google Workspace va h.k. bir xil "rol + override" modelidan foydalanadi). |

**Orqaga moslik (639 test buzilmasligi) — ANIQ reja:**
`@Roles()` dekorator va `RolesGuard` **o'zgarishsiz qoladi**, barcha
mavjud ~40 endpoint hech narsaga tegilmaydi. Ustiga, FAQAT YANGI SA/MT
funksionalligi uchun, YANGI `@RequirePermission('kod')` dekoratori +
`PermissionsGuard` qo'shiladi. Ikki tizim **parallel** yashaydi:
`role_permissions` jadvali ENDI MAVJUD `@Roles()` matritsasini DATA
sifatida AYNAN ko'chiradi (seed migratsiyasida qator-qator — masalan
`ADMIN → products.create, products.update, products.delete, ...`) — bu
ikki tizim orasida ZIDDIYAT emas, BIR XIL haqiqatning ikki ifodasi bo'lib
qoladi. Mavjud endpointlarni `@RequirePermission`ga o'tkazish — ATAYLAB
BU HUJJAT DOIRASIDAN TASHQARI (backlog, PRM-08 chekka holatida qayd
etiladi) — bir martada hamma narsani o'zgartirish 639 testni xavf ostiga
qo'yadi.

**Effektiv ruxsat hisob-kitobi (PRM-02):**
```
effective(user, store) =
    (role_permissions[user.role] ∪ user_permissions[grant=true, store])
    \ user_permissions[grant=false, store]
```
Aniq REVOKE har doim standart GRANTdan USTUN, aniq GRANT standart
yo'qlikdan USTUN. Bu `JwtStrategy.validate()` (`jwt.strategy.ts:33-43`)
ICHIDA, `is_active` tekshiruvi bilan BIR XIL so'rovda hisoblanadi (qo'shimcha
JOIN) — demak ruxsat o'zgarishi **JWTni qayta chiqarmasdan, keyingi
so'rovning o'zida** kuchga kiradi (PRM-05).

**Ruxsat kodlari ro'yxati (40+ mavjud endpointdan chiqarilgan, namuna):**

| Kod | Nima uchun (mavjud endpoint) |
|---|---|
| `products.read` / `products.create` / `products.update` / `products.delete` | `products.controller.ts:41,54,62,69` |
| `products.view_purchase_price` | SEC-02 — `pricing.util.ts:12-14` |
| `stock.read` / `stock_movements.create` | `stock.controller.ts:13,19`, `stock-movements.controller.ts:16,24` |
| `customers.read` / `.create` / `.update` / `.delete` / `.anonymize` / `.view_contact` | `customers.controller.ts` + `customer-pii.util.ts:14-16` |
| `orders.read` / `.create` / `.update_status` / `.payments.create` / `.delivery.assign` / `.delivery.complete` | `orders.controller.ts:23,30,48,58,73,89,105` |
| `suppliers.read` / `.manage` / `.payments.create` | `suppliers.controller.ts` |
| `supplies.manage` | `supplies.controller.ts:16` |
| `warehouses.read` / `.manage` | `warehouses.controller.ts:16,29,36,44` |
| `warehouse_transfers.manage` | `warehouse-transfers.controller.ts:19` |
| `categories.manage` / `units.read` | `categories.controller.ts`, `units.controller.ts:12` |
| `reports.view` / `reports.financial` | `reports.controller.ts:30,41,53` |
| `audit_logs.read` | `audit-logs.controller.ts:12` |
| `cash_shifts.manage` / `.force_close` | `cash-shifts.controller.ts:24,40,49,63` |
| `fiscal.manage` | `fiscal.controller.ts:30,39,48` |
| `users.manage` (do'kon darajasida) | `users.controller.ts:13` |
| **Yangi, SUPERADMIN-only:** `platform.stores.manage`, `platform.users.manage`, `platform.permissions.manage`, `platform.audit.read` | SA/AUD bo'limlari |

## A.6 — Foydalanuvchi ↔ do'kon bog'lanishi

**Qaror: ko'prik jadval (`user_stores`, M:N) + login-vaqtida do'kon tanlash,
do'kon konteksti JWT ICHIDA.** Brief real stsenariyni tasdiqlaydi
("menejer ikki filialga qarashi mumkin" — lekin BU filial, ya'ni
`warehouse`, ko'p-do'konlilik emas; biroq tarmoq kontekstida XUDDI SHUNDAY
haqiqiy holat — bir menejer ikki MUSTAQIL do'konni ham boshqarishi mumkin,
masalan franchayzing egasi).

- Login: agar foydalanuvchi FAQAT bitta do'konga biriktirilgan bo'lsa —
  token darhol shu `store_id` bilan chiqadi (hozirgi oqim O'ZGARMAYDI,
  qo'shimcha qadam yo'q — bu KO'PCHILIK foydalanuvchi uchun amaldagi holat).
- Agar 2+ do'konga biriktirilgan bo'lsa — `POST /auth/login` javobi
  `{pending_store_selection: true, stores: [...]}' qaytaradi (SEC-01dagi
  `PendingRegistrationResult` naqshi bilan BIR XIL uslub — `auth.service.ts:31-35`),
  `POST /auth/select-store {store_id}` esa YAKUNIY tokenni beradi.
- **Hech qachon** `storeId` so'rov parametri/body orqali "joriy do'konni
  almashtirish" uchun QABUL QILINMAYDI — do'kon almashtirish = YANGI token
  (mini-relogin), bu A.3dagi "faqat tokendan" invariantini buzmaydi va
  tabiiy ravishda LOGIN_SUCCESS uslubidagi audit yozuvini beradi (AUD-04).
- `users.role` **GLOBAL** qoladi (har bir `user_stores` qatorida alohida
  rol EMAS) — bu ataylab soddalashtirish: brief va mavjud testlar bir xil
  foydalanuvchi uchun bitta rol tushunchasiga qurilgan; "bir foydalanuvchi
  ikki do'konda ikki xil rol" ehtiyoji HOZIRGI talablarda yo'q va A.3dagi
  ziddiyatlar bo'limida ANIQ backlog sifatida qayd etiladi (A.7).

## A.7 — Audit

**"To'liq audit" = barcha do'konlarning audit yozuvlarini BITTA ro'yxatda
ko'rish, filtr bilan kesish imkoniyati bilan** — alohida "har do'kon uchun
alohida sahifa" EMAS (SUPERADMIN uchun qiyinroq va foydasiz bo'lardi).

`AuditLog`ga `store_id INT NULL` qo'shiladi (A.1 band 13). Mavjud
`GET /audit-logs` (`audit-logs.controller.ts:11-20`, hozir faqat
`@Roles(ADMIN)`) **O'ZGARADI**: endi `@Roles(ADMIN, SUPERADMIN)`,
servis darajasida (`audit-logs.service.ts:106-124`) ikki shoxlanish —
ADMIN uchun `qb.andWhere('a.store_id = :storeId', {storeId:
currentUser.storeId})` **MAJBURIY** qo'shiladi (mijoz/so'rov
parametridan OLINMAYDI — A.3 invarianti), SUPERADMIN uchun bu filtr
qo'llanmaydi, lekin ixtiyoriy `?storeId=`bilan BITTA do'konga toraytirish
mumkin. Bu — hozirda MAVJUD BO'LMAGAN yangi xavfsizlik chegarasi (hozir
bitta do'kon bo'lgani uchun kerak emas edi) — **AUD-01 MAJBURIY** mezon,
"qo'shimcha" emas, chunki uni qo'ymasdan qoldirish do'kon ADMINiga BOSHQA
BARCHA do'konlarning audit tarixini (shu jumladan ularning narx/mijoz
o'zgarishlari) ochib beradi.

---

# BO'LIM B — QABUL MEZONLARI

## MT — Ko'p-do'konlilik va izolyatsiya

### MT-01. `stores` jadvali va asosiy CRUD sxemasi
**Holati:** 🔴

**Maqsad:** Tizim bir nechta mustaqil qurilish mollari do'konini bitta
infratuzilmada xavfsiz yuritishi — bu butun bo'limning fundamenti.

**Qabul mezonlari:**
- `stores(id, name, legal_name NULL, inn NULL, address NULL, phone NULL,
  is_active BOOLEAN DEFAULT true, created_at, updated_at)` — A.1 oxiridagi
  sxema.
- A.1 jadvalidagi har bir "(a) to'g'ridan-to'g'ri" entity'ga `store_id INT
  NOT NULL → stores(id) ON DELETE RESTRICT` qo'shiladi (do'kon o'chirilsa,
  ichidagi ma'lumot "osilib qolmaydi" — MT-07ga qarang).
- `order_number_counters` PK `(store_id, year)`ga o'tadi; `orders.order_number`
  UNIQUE cheklovi `UNIQUE(store_id, order_number)`ga almashtiriladi
  (A.3dagi ziddiyat yechimi).
- Migratsiya `26-stores-and-tenancy.sql` — A.2dagi retsept bilan AYNAN mos,
  idempotent, bitta tranzaksiya.

**Chekka holatlar:** `stores.name` UNIQUE emas (ikki mustaqil do'kon
tasodifan bir xil nom tanlashi mumkin — biznes cheklovi yo'q); `legal_name`/`inn`
ixtiyoriy (yangi do'kon ro'yxatdan o'tishda hali rasmiylashtirilmagan
bo'lishi mumkin).

**Testlar:** `stores.e2e-spec.ts` — migratsiyadan keyin `binokor_db`da
48/18/109 o'zgarmagani, barcha qatorlar bitta "Asosiy do'kon"ga
biriktirilgani; `26-stores-and-tenancy.sql` uchun idempotentlik testi (ikki
marta ishga tushirilganda xato bermasligi).

### MT-02. `storeId` faqat tokendan — hech qachon so'rov parametridan
**Holati:** 🔴

**Maqsad:** A.3da ko'rsatilgan aynan shu xato sinfi (`products.controller.ts:35`
dagi `warehouseId` naqshi) `storeId` uchun TAKRORLANMASLIGI — bu butun MT
bo'limining "eng muhim mezon"i.

**Qabul mezonlari:**
- `AuthUser` interfeysiga (`current-user.decorator.ts:6-10`) `storeId:
  number | null` qo'shiladi, FAQAT `JwtStrategy.validate()`
  (`jwt.strategy.ts:33-43`) ichida DB'dan hisoblanadi.
- Hech bir controller/DTO'da `storeId`/`store_id` nomli `@Query()`/`@Body()`
  maydoni **mijozdan qabul qilinmaydi** — static-analysis darajasida
  tekshiriladigan qoida (ESLint maxsus qoida YOKI oddiy grep-test, pastga).
- Har bir store-skopli servis metodi `storeId`ni FAQAT `@CurrentUser()
  user: AuthUser` orqali, parametr sifatida oladi.

**Chekka holatlar:** agar mijoz so'rovda `storeId`/`store_id` nomli
maydon yuborsa (eski frontend kodi yoki hujum urinishi) — global
`forbidNonWhitelisted` ValidationPipe (loyihada ALLAQACHON yoqilgan,
`SOTUVCHI` mijoz qarzini o'zgartira olmasligi bilan bir xil himoya —
`HOLAT.md` B2/B3 ko'rigi) buni 400 bilan rad etadi, JIM e'tiborsiz
QOLDIRILMAYDI (bu `allow_over_limit` bayrog'idan FARQLI — u yerda
noto'g'ri rol JIM e'tiborsiz qoldiriladi, chunki ruxsat qoidasi oshkor
qilinmasligi kerak; bu yerda esa oddiy noma'lum maydon xatosi, oshkor
qilish xavfsiz).

**Testlar:** `tenancy-isolation.e2e-spec.ts` — `POST /products?storeId=2`
(ADMIN A do'konidan, lekin query orqali 2-do'konni so'ramoqda) → javob
HAMON faqat 1-do'kon ma'lumotini qaytaradi (query e'tiborsiz qoldirilgan);
grep-asosli unit test — barcha DTO fayllarida `store_id`/`storeId` maydoni
yo'qligini tasdiqlaydi.

### MT-03. Ikki-do'konli izolyatsiya test matritsasi (MAJBURIY)
**Holati:** 🔴

**Maqsad:** "A do'konining foydalanuvchisi B do'konining ma'lumotini ko'ra
olmaydi va o'zgartira olmaydi" — bu talabning o'zi, har bir mustaqil
endpoint uchun.

**Qabul mezonlari:**
- Yangi umumiy test-fixture (`test/fixtures/two-store.fixture.ts`):
  ikki do'kon (`A`, `B`), har birida ADMIN+bir nechta mahsulot/mijoz/sotuv,
  ikki ADMIN tokeni.
- Har bir A.1dagi "(a) to'g'ridan-to'g'ri" jadval uchun **matritsa** testi:
  1. `GET` ro'yxat — B-ADMIN tokeni bilan so'rov → javobda A-do'konining
     BIRORTA qatori **yo'q** (`data.every(row => row belongs to B)`).
  2. `GET /:id` — B-ADMIN A-do'konining aniq ID'sini so'raydi → **404**
     (403 EMAS — ID mavjudligini ham oshkor qilmaslik, A do'kon borligini
     "sezilmaydigan" qilish uchun; bu qaror PRM-07 chekka holatida ham
     ishlatiladi).
  3. `PATCH`/`DELETE /:id` — B-ADMIN A-do'konining ID'sini maqsad qiladi →
     **404**, yozuv O'ZGARMAGANI bazadan to'g'ridan-to'g'ri tasdiqlanadi.
  4. FK orqali bog'lash urinishi (masalan `POST /orders` B-do'kondan,
     lekin `customer_id` A-do'konining mijozi) → **404/409** ("Mijoz
     topilmadi" — chunki B-ADMIN so'rovi A-mijozni UMUMAN "ko'rmaydi").
- Bu matritsa **kamida** `products`, `customers`, `orders`, `suppliers`,
  `warehouses`, `stock`, `stock_movements`, `supplies`,
  `warehouse_transfers`, `cash_shifts`, `fiscal_receipts` uchun bajariladi
  (A.1dagi 11 "to'g'ridan-to'g'ri" jadval, `audit_logs` AUD-01da alohida).

**Chekka holatlar:** `order_items`/`payments` kabi "bilvosita" jadvallar
ham tekshiriladi — B-ADMIN `GET /orders/:A_order_id` 404 olgandan keyin,
uning ICHIDAGI `order_items`/`payments`ga HECH QANDAY yo'l bilan
(masalan to'g'ridan-to'g'ri ID bo'yicha boshqa endpoint orqali) kira
olmasligi (bunday endpoint hozir yo'q, lekin kelajakda qo'shilsa shu test
naqshi takrorlanadi — qoida sifatida yoziladi).

**Testlar:** `tenancy-isolation.e2e-spec.ts` — yuqoridagi matritsaning
TO'LIQ, parametrlashtirilgan (`describe.each`) implementatsiyasi,
kamida 11 jadval × 4 stsenariy = **44+ test holati**.

### MT-04. `warehouses.manager_id` va `user_stores` muvofiqligi
**Holati:** 🔴

**Maqsad:** Ombor menejeri boshqa do'konning xodimi bo'lib qolmasligi —
A.1dagi `warehouses` → `store_id` va `manager_id` → `users` orasidagi
nomuvofiqlik.

**Qabul mezonlari:**
- `POST/PATCH /warehouses {manager_id}` — `manager_id` berilgan
  foydalanuvchi `user_stories`da AYNAN shu `storeId`ga biriktirilganligi
  tekshiriladi, aks holda `400` ("Bu foydalanuvchi ushbu do'konga
  biriktirilmagan").
- Xuddi shu tekshiruv `orders.user_id`, `stock_movements.user_id`,
  `supplies.created_by`, `cash_shifts.opened_by` kabi "xodim" FK'lari
  uchun ham qo'llanadi — lekin ular ALLAQACHON `@CurrentUser()`dan
  olingani uchun (mijoz boshqa `user_id` yubora olmaydi — mavjud DTOlar
  buni qabul qilmaydi), bu band asosan **YANGI** `manager_id`/`delivery_user_id`
  kabi "boshqa foydalanuvchini ko'rsatish" maydonlariga tegishli.

**Chekka holatlar:** `orders.delivery_user_id` (D3, mavjud) ham shu
qoidaga bo'ysunadi — omborchi boshqa do'kondan yetkazishga TAYINLANA
olmaydi.

**Testlar:** `warehouses.e2e-spec.ts` — boshqa do'kon xodimini
`manager_id` qilib tayinlash urinishi → 400.

### MT-05. `warehouse_transfers` — ikki tomon bir xil do'konda
**Holati:** 🔴

**Maqsad:** RET-06 (mavjud, D2 bo'limi) filiallararo ko'chirish faqat
BITTA do'kon ICHIDA ma'noga ega — do'konlar orasida "ko'chirish" tushunchasi
YO'Q (bu alohida biznes — ulgurji sotuv bo'lardi, transfer emas).

**Qabul mezonlari:**
- `POST /warehouse-transfers {from_warehouse_id, to_warehouse_id}` —
  IKKISI HAM so'rov egasining `storeId`siga tegishli ekani tekshiriladi
  (MT-03 matritsasi allaqachon buni qisman qamraydi, lekin bu band
  ANIQ ikki-FK holatini alohida ta'kidlaydi).
- Mavjud `CHECK("from_warehouse_id" != "to_warehouse_id")`
  (`warehouse-transfer.entity.ts:20`) O'ZGARMAYDI — bu ICHKI
  (store ichida ikki filial) cheklov, yangi `store_id` tekshiruvi bilan
  BIRGA ishlaydi, uni ALMASHTIRMAYDI.

**Chekka holatlar:** agar ikki ombor turli do'konga tegishli bo'lib
chiqsa (ma'lumot buzilgan holat — oddiy ishlashda bo'lmasligi kerak,
lekin himoya sifatida) — `400`, "Ombor topilmadi" bilan bir xil darajadagi
oshkor qilmaslik siyosati.

**Testlar:** `warehouse-transfers.e2e-spec.ts` — B-do'konning omborini
`to_warehouse_id` qilib ko'rsatish urinishi → 404/400.

### MT-06. PostgreSQL RLS — har bir store-skopli jadvalda majburiy
**Holati:** 🔴

**Maqsad:** A.3dagi qatlamli himoyaning ikkinchi (zaxira) chizig'i — ilova
darajasidagi filtr unutilsa ham, baza darajasida sizish BLOKLANADI.

**Qabul mezonlari:**
- A.1dagi barcha 11 "to'g'ridan-to'g'ri" jadvalda: `ALTER TABLE x ENABLE
  ROW LEVEL SECURITY; ALTER TABLE x FORCE ROW LEVEL SECURITY;` +
  `CREATE POLICY store_isolation ON x USING (store_id =
  current_setting('app.current_store_id', true)::int);`.
- NestJS so'rov boshida (`TenancyInterceptor`, yangi) `storeId`ni
  `AuthUser`dan o'qib, shu so'rov uchun ochilgan TypeORM `QueryRunner`
  (bitta tranzaksiya) ichida `SET LOCAL app.current_store_id = :id`
  bajaradi — HECH QACHON pool darajasidagi oddiy `SET` (faqat `SET LOCAL`,
  tranzaksiya tugaganda avtomatik tozalanadi, keyingi so'rovga
  "oqib qolmaydi").
- SUPERADMIN so'rovlari uchun `app.current_store_id` o'rnatilmaydi —
  RLS policy standart holatda HECH BIR qatorni qaytarmaydi (xavfsiz
  standart); SUPERADMIN-only SA controllerlari ANIQ
  `withSuperadminContext()` orqali, boshqa DB-roli (RLSdan BYPASS huquqi
  bor, FAQAT shu util ichida ishlatiladigan) bilan ishlaydi.

**Chekka holatlar:** migratsiya skriptlari (`seed.ts`, `audit-prune.ts`,
`fiscal-retry.ts`) ham RLS ostida ishlaydi — ular superadmin DB-rolidan
foydalanishi SHART (A.2dagi "eskirgan entity ro'yxati" xatosi sinfidagi
YANGI xavf: bu skriptlar RLS tufayli "hech narsa ko'rmay" jim ishlab
ketishi mumkin — shuning uchun MT-10 ularni ALOHIDA qamraydi).

**Testlar:** `rls-policy.e2e-spec.ts` — `pg_policies` jadvalidan RLS
yoqilgan jadvallar ro'yxatini o'qiydi va A.1dagi 11 jadval ro'yxati bilan
**aynan** mos kelishini tasdiqlaydi (farq = test qulaydi — A.3dagi
"structural test" talabi); `SET LOCAL` chegaralanganligi — bir so'rovda
`store_id=A` o'rnatilib, KEYINGI (boshqa tranzaksiya) so'rovda bu qiymat
KO'RINMASLIGINI (standart `null`ga qaytganini) tasdiqlovchi test.

### MT-07. Do'konni o'chirish/bloklash — bog'liq ma'lumot bilan nima bo'ladi
**Holati:** 🔴

**Maqsad:** `ON DELETE RESTRICT` (MT-01) tufayli bog'liq ma'lumoti bor
do'konni jismonan o'chirib bo'lmaydi — DAT-05 (mavjud) bilan BIR XIL
naqsh, yangi darajada.

**Qabul mezonlari:**
- `DELETE /superadmin/stores/:id` — agar do'konda BIRORTA bog'liq yozuv
  (eng kamida bitta `users`/`products`/`orders` biriktirilgan) bo'lsa →
  **409**, aniq xabar ("Bu do'konda ma'lumot bor — o'chirish o'rniga
  bloklang").
- `PATCH /superadmin/stores/:id {is_active:false}` — har doim ishlaydi
  (soft-disable), bog'liq ma'lumot yo'qligi talab qilinmaydi.
- `is_active=false` do'konning BARCHA foydalanuvchilari login qila
  olmaydi (`JwtStrategy.validate()`ga store-faollik tekshiruvi qo'shiladi
  — `is_active` foydalanuvchi uchun qilingan tekshiruv bilan BIR XIL
  joyda, `jwt.strategy.ts:40` yoniga).

**Chekka holatlar:** bo'sh (hali hech kim/hech narsa yo'q) yangi do'konni
SUPERADMIN jismonan o'chirishi mumkin — bu holat 409 bermaydi.

**Testlar:** `superadmin-stores.e2e-spec.ts` — bog'liq ma'lumotli do'konni
o'chirish → 409; bloklangan do'kon xodimi login qilishga urinishi → 401
aniq xabar bilan ("Bu do'kon faoliyati to'xtatilgan").

### MT-08. `stores.id=1` raqamiga qattiq bog'lanmaslik
**Holati:** 🔴

**Maqsad:** A.2dagi migratsiya tavsiyasi — "Asosiy do'kon" ID'si
`SERIAL`dan kelgani uchun `1` bo'lishi KAFOLATLANMAYDI (ayniqsa agar
avvalgi muvaffaqiyatsiz migratsiya urinishi sequence'ni oldinga
surib qo'ygan bo'lsa).

**Qabul mezonlari:**
- Migratsiya, `seed.ts` va standalone skriptlar HECH QAYERDA
  `WHERE store_id = 1` kabi qattiq kodlangan qiymat ISHLATMAYDI — har
  doim `(SELECT id FROM stores WHERE name = 'Asosiy do''kon')` yoki
  config/env orqali.

**Chekka holatlar:** test muhitida (`binokor_test`) bir nechta "asosiy
do'kon" nomi bilan qator yaratilib qolsa (takror progon) — migratsiya
`ON CONFLICT`/mavjudlikni tekshirish bilan idempotent qoladi.

**Testlar:** migratsiya-idempotentlik testi — `26-...sql` ikki marta
ishga tushirilganda `stores` jadvalida bitta qatorgina qolishi.

### MT-09. RLS/`store_id` strukturaviy muvofiqlik testi
**Holati:** 🔴 (MT-06 ichida tasvirlangan, mustaqil ID sifatida ham
ro'yxatga olinadi — bu alohida CI bosqichi bo'lishi SHART)

**Maqsad:** "Unutilgan filtr test bilan ushlanishi" talabining ANIQ,
avtomatik, inson ko'rigiga bog'liq bo'lmagan implementatsiyasi.

**Qabul mezonlari:** MT-06 testlari CI pipelineda **alohida qadam**
sifatida ishga tushadi (boshqa e2e testlardan OLDIN) — agar yangi jadval
`store_id` bilan qo'shilib, RLS policy unutilgan bo'lsa, BUTUN CI qizil
bo'ladi, boshqa 278+ testga qo'shilib "ko'rinmay qolmaydi".

**Chekka holatlar:** yo'q (bu sof strukturaviy tekshiruv).

**Testlar:** MT-06dagi `rls-policy.e2e-spec.ts` + CI konfiguratsiyasida
alohida bosqich sifatida ro'yxatga olinishi (`package.json` script,
masalan `test:tenancy-guard`).

### MT-10. Standalone skriptlar (`seed.ts`, `audit-prune.ts`, `fiscal-retry.ts`) ko'p-do'konli muhitda
**Holati:** 🔴

**Maqsad:** `NUQSONLAR-REGISTRI.md` 6.2/6.6/6.7-bandlari — standalone
skriptlar entity ro'yxati "drift"i tufayli JIM qulagan/noto'g'ri ishlagan
edi. Ko'p-do'konlilik bu xavf sinfini TAKRORLASHI mumkin — agar bu
skriptlar RLS/`storeId` kontekstisiz ishga tushsa, ular HECH NARSA
ko'rmaydi (RLS standart — hech qanday qator) va **jim** noto'g'ri
natija berishi mumkin (masalan "0 ta eski audit yozuvi o'chirildi" —
HAMMA do'kon uchun emas, balki hech qaysi do'kon ko'rinmagani uchun).

**Qabul mezonlari:**
- `seed.ts` — HAR bir do'kon uchun (hozircha bitta — "Asosiy do'kon")
  alohida seed bloki, superadmin DB-bypass konteksti bilan.
- `audit-prune.ts`/`fiscal-retry.ts` — ikkisi ham superadmin DB-bypass
  konteksti bilan ishga tushadi (RLS ularni cheklamaydi — ular TIZIM
  darajasidagi fon-joblar, bironta do'konga tegishli EMAS) va ANIQ
  LOG chiqaradi — "N ta do'kon, jami M ta yozuv tekshirildi" (bitta
  umumiy son o'rniga, ko'rinishi uchun).

**Chekka holatlar:** kelajakda yangi do'kon qo'shilganda bu skriptlar
QAYTA YOZILMAYDI — ular barcha do'konlar bo'yicha avtomatik ishlaydi
(do'konlar ro'yxati `stores` jadvalidan dinamik o'qiladi, `ALL_ENTITIES`
bilan BIR XIL "drift bo'lmasligi" tamoyili — `index.ts:50-65`dagi izohga
mos).

**Testlar:** `audit-prune.spec.ts`/`fiscal-retry.spec.ts` — ikki do'konli
fixture bilan, ikkisi HAM to'g'ri tozalanishi/qayta urinishi (bitta
do'konning yozuvi ikkinchisiga aralashmasligi).

---

## PRM — Ruxsatlar (permission) modeli

### PRM-01. `permissions` va `role_permissions` jadvallari
**Holati:** 🔴

**Maqsad:** A.5dagi "rol standart beradi" qatlamini DATA sifatida
rasmiylashtirish — mavjud `@Roles()` matritsasini AYNAN ko'chiradi.

**Qabul mezonlari:**
- `permissions(code PK VARCHAR(60), description TEXT, created_at)` —
  A.5dagi jadvaldan kamida 25 kod bilan seed qilinadi.
- `role_permissions(role, permission_code, PRIMARY KEY(role,
  permission_code))` — HAR bir mavjud `@Roles(...)` qatoridan (grep bilan
  tasdiqlangan 17 controller, ~40 dekorator chaqiruvi) **aynan** shu
  nisbat bilan to'ldiriladi.
- `GET /superadmin/permissions` — barcha mavjud kodlar ro'yxati (SUPERADMIN
  yangi ruxsat berish uchun qaysi kodlar borligini ko'rishi kerak).

**Chekka holatlar:** `role_permissions`dan seed qilingan ma'lumot mavjud
`@Roles()` dekoratorlaridan **AVTOMATIK** tekshiriladi (qo'lda yozilgan
ikki ro'yxat chetlashib qolishi mumkin) — pastga, test bandida.

**Testlar:** `role-permissions-consistency.spec.ts` — kod bazasidagi
BARCHA `@Roles(...)` chaqiruvlarini (reflection/AST orqali, yoki
oddiygina qo'lda yozilgan "kutilgan matritsa" bilan solishtirib)
`role_permissions` jadvali bilan **aynan** mos kelishini tasdiqlaydi.

### PRM-02. Foydalanuvchi darajasidagi override (`user_permissions`)
**Holati:** 🔴

**Maqsad:** "To'liq ruxsatlarini boshqarish" talabining asosiy qismi —
bitta foydalanuvchiga rolidan FARQLI ruxsat berish/olib qo'yish.

**Qabul mezonlari:**
- `user_permissions(id, user_id, store_id, permission_code, granted
  BOOLEAN, granted_by, granted_at)` — `UNIQUE(user_id, store_id,
  permission_code)`.
- `PATCH /superadmin/users/:id/permissions {permission_code, granted,
  store_id}` — faqat SUPERADMIN (A.4 bo'yicha do'kon ADMINi EMAS — bu
  qaror PRM-06da asoslanadi).
- Effektiv ruxsat A.5dagi formulaga ko'ra hisoblanadi, `JwtStrategy.validate()`
  so'rovida (A.5/MT-02).
- `GET /superadmin/users/:id/permissions` — foydalanuvchining STANDART
  (roldan) va OVERRIDE qilingan ruxsatlarini ALOHIDA ko'rsatadi (UI aniq
  "bu ruxsat ROLdan, bu esa QO'LDA berilgan" farqini ko'rsatishi uchun).

**Chekka holatlar:** bir xil `(user_id, store_id, permission_code)`
uchun ikkinchi marta PATCH — mavjud qatorni YANGILAYDI (UPSERT), yangi
qator QO'SHMAYDI; `granted`ni standart qiymatga "qaytarish" uchun
`DELETE /superadmin/users/:id/permissions/:code` — bu qator butunlay
o'chadi, rol standart holatiga qaytadi.

**Testlar:** `permissions.e2e-spec.ts` — SOTUVCHIga `reports.financial`
GRANT qilinadi → shu foydalanuvchi endi `GET /reports/sales`ga kira
oladi (avval 403); keyin REVOKE (`DELETE`) → yana 403; ADMINdan
`users.manage` aniq REVOKE qilinadi → bu ADMIN endi `POST /users`da 403
oladi (standart roli ruxsat bersa ham, aniq revoke ustun).

### PRM-03. `@RequirePermission` dekoratori — yangi funksionallik uchun
**Holati:** 🔴

**Maqsad:** Yangi SA/MT endpointlari granular ruxsat bilan himoyalanadi,
mavjud `@Roles()` o'rnini bosmaydi.

**Qabul mezonlari:**
- Yangi `common/decorators/require-permission.decorator.ts` +
  `PermissionsGuard` — `RolesGuard` bilan BIR XIL `APP_GUARD` zanjirida,
  undan KEYIN ishlaydi (`app.module.ts` providers ro'yxatiga, mavjud
  tartib — throttler → JWT → roles — ga mos, `providers: [...]`ga
  qo'shiladi).
- Mavjud 17 controllerning BIRORTASI o'zgartirilmaydi (regress nazorati).

**Chekka holatlar:** bir endpointda IKKALASI (`@Roles` va
`@RequirePermission`) bo'lsa — IKKISI HAM qondirilishi SHART (AND, OR
emas) — xavfsiz standart.

**Testlar:** `permissions-guard.spec.ts` — faqat `@RequirePermission`
bilan belgilangan yangi endpoint uchun to'g'ri/noto'g'ri ruxsat
stsenariylari; mavjud 639 testning BARCHASI o'zgarishsiz yashil qolishi
(regressiya to'plami, alohida CI bosqichi).

### PRM-04. Audit — ruxsat o'zgarishi jurnalga tushadi
**Holati:** 🔴

**Maqsad:** SYS-02ning mantiqiy davomi — "kim kimga qanday ruxsat berdi"
savoli.

**Qabul mezonlari:**
- `PATCH /superadmin/users/:id/permissions` har chaqiruv
  `PERMISSION_GRANTED`/`PERMISSION_REVOKED` (`AUDIT_ENTITY_REGISTRY`ga
  yangi `'users'` kabi emas, ALOHIDA `'permissions'` kaliti bilan,
  `audit-entity-registry.ts:17-29`ga qo'shiladi) audit yozuvi yaratadi —
  `old_value={granted: oldQiymat}`, `new_value={granted: yangiQiymat,
  permission_code, target_user_id}`.
- Harakat nomi `VARCHAR(30)` chegarasiga MOS (`PERMISSION_GRANTED` — 18
  belgi, `PERMISSION_REVOKED` — 19 belgi — ikkisi ham xavfsiz, lekin
  `enforceFieldLengths` (`audit-logs.service.ts:77-88`) BARIBIR amal
  qiladi, A++dagi "jim yo'qolish" xatosi TAKRORLANMAYDI).

**Chekka holatlar:** `old_value`da MAQSADLI foydalanuvchining
`password_hash`i YO'Q (u umuman shu operatsiyaga aloqasi yo'q — tasodifiy
sizish xavfi yo'q, lekin aniq tekshiriladi).

**Testlar:** `permissions.e2e-spec.ts` — GRANT/REVOKE amalidan keyin
`audit_logs`da mos yozuv borligi to'g'ridan-to'g'ri bazadan tasdiqlanadi.

### PRM-05. Ruxsat o'zgarishi — keyingi so'rovda DARHOL kuchga kiradi
**Holati:** 🔴

**Maqsad:** Foydalanuvchi "qayta login qilishi kerak" degan noaniq holat
bo'lmasligi — xavfsizlik o'zgarishi KECHIKMAYDI.

**Qabul mezonlari:** A.5/MT-02da tasvirlangan — `JwtStrategy.validate()`
HAR so'rovda effektiv ruxsatlarni qayta hisoblaydi (keshlanmaydi).

**Chekka holatlar:** yuqori trafikli endpointlarda bu qo'shimcha JOIN
xarajati — `jwt.strategy.ts` ALLAQACHON har so'rovda DB'ga boradi
(`is_active` uchun), shuning uchun bu QO'SHIMCHA tarmoq safari EMAS,
MAVJUD so'rovga bitta JOIN qo'shilishi (performance regressiyasi кутилмайди,
lekin DAT-01 uslubida 500+ foydalanuvchili fixture bilan o'lchanishi
tavsiya etiladi).

**Testlar:** `permissions.e2e-spec.ts` — bitta tokenni OLGANDAN KEYIN
ruxsat REVOKE qilinadi (token ESKI, ruxsat YANGI) → keyingi so'rov
(ESKI token bilan) yangi (cheklangan) holatni ko'rsatadi — token QAYTA
CHIQARILMAGAN bo'lsa ham.

### PRM-06. SUPERADMIN — yagona ruxsat boshqaruvchisi (ADMIN EMAS)
**Holati:** 🔴

**Maqsad:** "To'liq ruxsatlarni boshqarish" — vazifa matnida bu
SUPERADMIN panelining vazifasi, do'kon ADMINining EMAS (ADMIN o'z
do'konida 4-rol doirasida ishlaydi, lekin GRANULAR ruxsat berish huquqiga
EGA EMAS — bu markazlashgan nazorat).

**Qabul mezonlari:**
- `PATCH /superadmin/users/:id/permissions` — `@Roles(UserRole.SUPERADMIN)`
  QATTIQ (do'kon ADMINi UMUMAN kira olmaydi, 403).
- Do'kon ADMINi faqat MAVJUD 4 rolni (`PATCH /users/:id {role}`,
  mavjud `users.service.ts:77`) tayinlashi mumkin — bu HOZIRGI
  xususiyat O'ZGARMAYDI.

**Chekka holatlar:** agar kelajakda do'kon ADMINiga HAM cheklangan
granular boshqaruv kerak bo'lsa (masalan FAQAT o'z do'koni xodimlariga)
— bu ANIQ backlog sifatida yozilади (A.7/4-qadam xavflar bo'limida).

**Testlar:** `permissions.e2e-spec.ts` — ADMIN tokeni bilan
`PATCH /superadmin/users/:id/permissions` → 403.

### PRM-07. Boshqa do'kon foydalanuvchisiga ruxsat berish urinishi
**Holati:** 🔴

**Maqsad:** SUPERADMIN granular boshqaruvi ham MT izolyatsiyasini
hurmat qilishi — ruxsat FAQAT shu foydalanuvchi biriktirilgan
do'kon(lar) doirasida beriladi.

**Qabul mezonlari:** `PATCH /superadmin/users/:id/permissions
{store_id}` — `store_id` berilgan foydalanuvchi UCHUN `user_stores`da
mavjud bo'lishi SHART, aks holda `400` ("Bu foydalanuvchi ko'rsatilgan
do'konga biriktirilmagan — avval biriktiring").

**Chekka holatlar:** yo'q.

**Testlar:** `permissions.e2e-spec.ts` — biriktirilmagan do'kon uchun
ruxsat berish urinishi → 400.

### PRM-08. Mavjud `@Roles()` endpointlarini migratsiya qilish — BACKLOG
**Holati:** 🟢 bajarildi (2026-12-01, `docs/DECISIONS.md` ADR-9). Quyidagi matn tarixiy yozuv.

**Maqsad:** Shaffoflik — bu ishning QILINMAGANI, nega va qachon qilinishi
mumkinligi hujjatlashtiriladi.

**Qabul mezonlari:** Bu band FAQAT hujjat darajasida — `role_permissions`
jadvali mavjud `@Roles()`ga TENG (PRM-01), lekin `@Roles()` dekoratorining
o'zi hali `@RequirePermission()`ga ALMASHTIRILMAGAN. Kelgusi bosqichda
(har safar BITTA controller, regressiya testi bilan) amalga oshirilishi
tavsiya etiladi.

**Chekka holatlar:** —

**Testlar:** — (backlog, test talab qilinmaydi).

---

## SA — Superadmin paneli (backend + frontend)

### SA-01. Do'kon yaratish
**Holati:** 🔴

**Maqsad:** Buyurtma matnidagi 1-talab — "Alohida qurilish mollari
do'konlarini yarata olsin".

**Qabul mezonlari:**
- `POST /superadmin/stores {name, legal_name?, inn?, address?, phone?}`
  — `@Roles(UserRole.SUPERADMIN)`.
- Yaratilgandan keyin do'kon **bo'sh** (hech qanday `products`/`customers`
  yo'q) — bu NORMAL holat, OMBORCHI uchun "yangi do'kon" `warehouses.create`
  dagi "barcha mavjud mahsulot uchun 0-qoldiq" naqshi (`warehouses.service.ts:77-85`)
  BU YERDA QO'LLANMAYDI (chunki yangi do'konda umuman mahsulot yo'q —
  bu DO'KON yaratish, FILIAL yaratish EMAS).
- Javob — yangi do'kon obyekti, `{data: {...}}` formatida (brief 6-bo'lim
  shartnomasi O'ZGARMAYDI).

**Chekka holatlar:** bir xil nomli ikkinchi do'kon — RUXSAT ETILADI (MT-01
chekka holati, UNIQUE emas); bo'sh `name` — `400` (standart
`class-validator` xatosi, mavjud uslub).

**Testlar:** `superadmin-stores.e2e-spec.ts` — yaratish → `GET
/superadmin/stores/:id` bilan tasdiqlash; ADMIN/MENEJER/boshqa rol
tokeni bilan urinish → 403.

### SA-02. Do'konlar ro'yxati va tafsiloti
**Holati:** 🔴

**Maqsad:** SUPERADMIN barcha do'konlarni ko'rib, holatini (xodim soni,
faol/nofaol) baholay olishi.

**Qabul mezonlari:**
- `GET /superadmin/stores` — sahifalash, qidiruv (`name`), filtr
  (`is_active`) — mavjud `?page&limit&search&sortBy&sortOrder` konvensiyasiga
  mos (brief 6-bo'lim).
- Har bir qatorda: xodimlar soni (`user_stores` COUNT), faol
  omborlar soni, oxirgi sotuv sanasi — N+1 so'rov YO'Q (D2 ko'rigidagi
  "N+1 yo'q" standartiga mos, `suppliers.service.ts` naqshi bilan BIR
  XIL — bitta batch so'rov).
- `GET /superadmin/stores/:id` — to'liq tafsilot + xodimlar ro'yxati.

**Chekka holatlar:** 0 xodimli yangi do'kon — `0` ko'rsatadi, xato
bermaydi.

**Testlar:** `superadmin-stores.e2e-spec.ts` — ro'yxat, filtr, N+1 yo'qligi
(`query count` assertion, D2 ko'rigidagi `25ms/4 so'rov` uslubida).

### SA-03. Foydalanuvchi yaratish (platforma darajasida)
**Holati:** 🔴

**Maqsad:** Buyurtma matnidagi 2-talab — "Foydalanuvchilarni yarata olsin".

**Qabul mezonlari:**
- `POST /superadmin/users {full_name, email, password, phone?, role}` —
  mavjud `users.service.ts:52-65` (`UsersService.create`) MANTIG'INI
  qayta ishlatadi (bcrypt 10 round, email UNIQUE tekshiruvi) — YANGI
  kod emas, MAVJUD servis SUPERADMIN controlleriga ham ulanadi
  (DRY — ikkinchi marta yozilmaydi).
  - **Farq:** bu yerda `store_id` (yoki bir nechta `store_ids[]`)
    MAJBURIY emas — SUPERADMIN foydalanuvchini DO'KONSIZ ham yaratishi
    mumkin (keyin SA-04 orqali biriktiradi), BUNDAN TASHQARI `role=SUPERADMIN`
    qiymatini HAM shu endpoint orqali berishi mumkin (do'kon ADMINi
    `POST /users`da esa — mavjud `users.controller.ts:13` sathida
    `@Roles(ADMIN)` — HECH QACHON `SUPERADMIN` rolini bera OLMAYDI,
    bu alohida tekshiruv bilan ta'minlanadi, pastga SA-07).

**Chekka holatlar:** email global UNIQUE (A.1 band 1) — ikkinchi marta
bir xil email bilan urinish → 409 (mavjud xabar, `uniqueMessage()`
funksiyasi, `http-exception.filter.ts:95` — "Bu email allaqachon band").

**Testlar:** `superadmin-users.e2e-spec.ts` — yaratish, email takrori →
409, ADMIN/boshqa rol tokeni bilan urinish → 403.

### SA-04. Foydalanuvchini do'konga biriktirish
**Holati:** 🔴

**Maqsad:** Buyurtma matnidagi 4-talab.

**Qabul mezonlari:**
- `POST /superadmin/users/:id/stores {store_id}` — `user_stores`ga yangi
  qator (`UNIQUE(user_id, store_id)` — takror biriktirish → 409, idempotent
  xato EMAS, aniq xabar: "Foydalanuvchi allaqachon shu do'konga
  biriktirilgan").
- `DELETE /superadmin/users/:id/stores/:storeId` — biriktirishni olib
  tashlaydi. Agar bu foydalanuvchining shu do'kon doirasida
  `user_permissions` override yozuvlari bo'lsa — ular HAM o'chadi
  (`ON DELETE CASCADE`, chunki store-kontekstsiz override MA'NOSIZ).
- `GET /superadmin/users/:id/stores` — foydalanuvchining barcha
  do'konlari ro'yxati.

**Chekka holatlar:** SUPERADMIN o'z-o'zini (yoki boshqa SUPERADMINni)
biror do'konga "biriktirishi" — RUXSAT ETILMAYDI (`400`, "SUPERADMIN
roli do'konga biriktirilmaydi" — A.4dagi "do'konlardan tashqarida"
invarianti) — `role=SUPERADMIN` foydalanuvchiga `POST
/superadmin/users/:id/stores` **har doim** 400 qaytaradi.

**Testlar:** `superadmin-users.e2e-spec.ts` — biriktirish → `user_stores`da
tasdiqlash; takror biriktirish → 409; SUPERADMINni biriktirish urinishi
→ 400; biriktirish olib tashlangandan keyin shu foydalanuvchi o'sha
do'konga LOGIN qilolmasligi (agar bu uning YAGONA do'koni bo'lsa).

### SA-05. Biriktirilmagan foydalanuvchi login qilsa
**Holati:** 🔴

**Maqsad:** Buyurtma matnining "chekka holatlar" talabi — "biriktirilmagan
foydalanuvchi tizimga kirsa nima bo'ladi".

**Qabul mezonlari:**
- Agar foydalanuvchi `is_active=true`, parol to'g'ri, LEKIN
  `user_stores`da NOLTA qator (va u SUPERADMIN ham EMAS) — login
  **muvaffaqiyatli DB-tekshiruvdan o'tadi**, lekin token BERILMAYDI,
  javob: `{blocked: true, message: "Sizga hali hech qanday do'kon
  biriktirilmagan. Administratorga murojaat qiling."}` — SEC-01dagi
  `pending: true` naqshi bilan BIR XIL uslub (`auth.service.ts:76-82`).
- Bu holat SEC-01dagi "`is_active=false`" holatidan FARQLI —
  u yerda hisob umuman faollashtirilmagan, bu yerda hisob faol, lekin
  "muallaq" (do'konsiz). Ikkisi UCHUN HAM token berilmaydi, lekin
  XABAR matni farqlanadi (foydalanuvchiga TO'G'RI tashxis berish uchun).

**Chekka holatlar:** SUPERADMIN hech qachon bu holatga tushmaydi (uning
uchun `user_stores` tekshiruvi UMUMAN ishlamaydi — u tabiiy ravishda
do'konsiz).

**Testlar:** `auth.e2e-spec.ts` — do'konsiz, faol foydalanuvchi login
qilishga urinishi → token yo'q, aniq xabar; keyin biriktirilgandan
keyin — muvaffaqiyatli login.

### SA-06. Ko'p-do'konli foydalanuvchi uchun login/do'kon tanlash
**Holati:** 🔴

**Maqsad:** A.6dagi qarorni ANIQ API shartnomasiga aylantirish.

**Qabul mezonlari:**
- `POST /auth/login` — agar `user_stores.length > 1` — `{pending_store_selection:
  true, stores: [{id, name}, ...]}` (token YO'Q).
- `POST /auth/select-store {store_id}` — OLDINGI login muvaffaqiyatli
  bo'lgan (lekin tanlov kutilayotgan) foydalanuvchi uchun YAKUNIY token
  (bu endpoint QANDAY "oldingi login"ni bilishini hal qilish kerak —
  TAVSIYA: qisqa muddatli (2 daqiqa) imzolangan "pre-auth" token, FAQAT
  `select-store` uchun yaroqli, boshqa HECH BIR endpointda ishlamaydi —
  `jwt.strategy.ts`da ALOHIDA audience/scope tekshiruvi bilan).
- 1 do'konli foydalanuvchi uchun login OLDINGIDEK ishlaydi (ortiqcha
  qadam yo'q) — bu KO'PCHILIK amaldagi test/demo foydalanuvchisi
  (`admin@binokor.uz` va h.k., brief 9-bo'lim) uchun REGRESS emas.

**Chekka holatlar:** `select-store`da foydalanuvchiga biriktirilmagan
`store_id` yuborilsa → 403 ("Bu do'konga kirish huquqingiz yo'q").

**Testlar:** `auth.e2e-spec.ts` — bitta do'konli foydalanuvchi (REGRESS,
mavjud 4 demo hisob) — o'zgarishsiz ishlaydi; ikki do'konli fixture —
pending_store_selection → select-store → token; noto'g'ri store_id → 403.

### SA-07. SUPERADMIN roli faqat SUPERADMIN tomonidan beriladi
**Holati:** 🔴

**Maqsad:** Privilege escalation — SEC-01 bilan BIR XIL xavf sinfi, YANGI
rol darajasida.

**Qabul mezonlari:**
- `PATCH /users/:id {role: 'SUPERADMIN'}` — do'kon ADMINi (hozirgi
  `users.controller.ts:13`dagi `@Roles(ADMIN)`) bu qiymatni BERA OLMAYDI
  — servis darajasida (`UsersService.update`, `users.service.ts:67-82`)
  ANIQ tekshiruv: agar `dto.role === SUPERADMIN` VA chaqiruvchi
  SUPERADMIN EMAS → `403` (DTO validatsiyasi emas — chunki DTO enum
  qiymatlarini BILISHI kerak, lekin RUXSATNI servis/guard darajasida
  tekshirish kerak, aks holda SEC-01dagi xato TAKRORLANADI — u yerda
  ham `role` maydonining O'ZI muammo edi).
- `POST /superadmin/users {role: 'SUPERADMIN'}` — FAQAT shu, SUPERADMIN-only
  endpoint orqali to'g'ridan-to'g'ri yaratilishi mumkin.

**Chekka holatlar:** mavjud `auth.dto.ts`dagi ochiq `POST /auth/register`
(SEC-01, hali ham ochiq) — `role` maydoni UMUMAN qabul qilinmaydi
(o'zgarmaydi) — bu yo'l HECH QACHON `SUPERADMIN` yarata olmaydi, qo'shimcha
tekshiruv shart emas, chunki `role` maydoni butunlay yo'q.

**Testlar:** `users.e2e-spec.ts` — ADMIN tokeni bilan
`PATCH /users/:id {role:'SUPERADMIN'}` → 403; SUPERADMIN tokeni bilan
xuddi shu so'rov → 200 (agar bu ANIQ ishlatish holati kerak bo'lsa —
yoki butunlay YO'Q qilinadi, faqat `POST /superadmin/users` orqali
yaratish qoldiriladi; bu qaror SA-03 bilan birga aniqlashtiriladi).

### SA-08. Frontend — Superadmin paneli marshruti va UI
**Holati:** 🔴

**Maqsad:** Backend tayyor bo'lsa ham, SEC-05 sinfidagi "phantom UI"
xatosi TAKRORLANMASLIGI — yangi panel HAM shu tekshiruvdan o'tishi kerak.

**Qabul mezonlari:**
- `02-frontend/src/app/router.tsx`ga yangi, `RequireRole roles={['SUPERADMIN']}`
  bilan o'ralgan marshrut guruhi: `/superadmin`, `/superadmin/stores`,
  `/superadmin/stores/:id`, `/superadmin/users`,
  `/superadmin/users/:id/permissions`, `/superadmin/audit` — mavjud
  `RequireRole` komponenti (`router.tsx:97,101,106,110,114,118`dagi
  naqsh) QAYTA ISHLATILADI, yangi guard yozilmaydi.
- `auth.store.ts`ga `isSuperadmin = (user) => hasRole(user, 'SUPERADMIN')`
  (mavjud `isAdmin`/`isManager` naqshi, `auth.store.ts:108-113`).
- Oddiy ADMIN/MENEJER/OMBORCHI/SOTUVCHI uchun sidebar'da "Superadmin
  paneli" havolasi UMUMAN ko'rinmaydi (SEC-05 jadvalidagi "Sidebar"
  qatori bilan BIR XIL naqsh).
- Do'kon tanlash UI (SA-06, 2+ do'konli foydalanuvchi uchun) — login
  oqimida YANGI qadam, mavjud `LoginPage.tsx` kengaytiriladi.

**Chekka holatlar:** to'g'ridan-to'g'ri URL orqali (`/superadmin/stores`)
boshqa rol bilan kirish urinishi — frontend `RequireRole` BLOKLAYDI,
LEKIN backend HAM mustaqil 403 berishi tasdiqlanadi (ikki qavatli himoya
— SEC-05/B2 ko'rigidagi "URL qo'lda yozilsa ham ishlamaydi" standartiga
mos).

**Testlar:** `SuperadminStoresPage.test.tsx`, `SuperadminUsersPage.test.tsx`
— 4 oddiy rol × marshrutga kirish urinishi → redirect/403; SUPERADMIN
uchun to'liq render.

### SA-09. SUPERADMIN store-skopli endpointga kirsa
**Holati:** 🔴 (A.4dagi xulosaning test-mezoni)

**Maqsad:** SUPERADMIN "do'konlardan tashqarida" — tasodifan ham ICHKARI
kira olmasligi tasdiqlanadi.

**Qabul mezonlari:** SUPERADMIN tokeni (`storeId: null`) bilan
`GET /products`, `GET /customers`, `POST /orders` kabi ISTALGAN
do'kon-skopli endpointga so'rov — **403** ("Bu amal do'kon konteksti
talab qiladi — superadmin hisobi bilan bajarilmaydi"), **HECH QACHON**
`storeId=null` sababli "bo'sh ro'yxat" (200 + `[]`) QAYTARMAYDI — aniq
xato, jim muvaffaqiyat emas (RLS A.3dagi "standart holatda hech narsa
qaytarmaydi" xususiyati bilan ZIDDIYATGA KO'RINADI, lekin HAL QILINADI:
`TenancyInterceptor` `storeId === null` holatini RLS query bosqichiga
yetib bormasdan, CONTROLLER darajasida ERTA ushlab 403 qaytaradi —
RLS faqat IKKINCHI himoya chizig'i, birinchi chiziq HAR DOIM ANIQ xato
beradi).

**Chekka holatlar:** `GET /units` (A.1dagi YAGONA global jadval) —
SUPERADMIN uchun HAM ochiq (chunki bu haqiqatan global ma'lumotnoma,
store kontekstiga ehtiyoj yo'q) — bu YAGONA istisno, ANIQ ro'yxatga
olinadi.

**Testlar:** `tenancy-isolation.e2e-spec.ts` — SUPERADMIN tokeni bilan
10+ do'kon-skopli endpoint → barchasi 403; `GET /units` → 200 (istisno
tasdiqlanadi).

### SA-10. Maxfiylik siyosatiga SUPERADMIN bandi
**Holati:** 🔴

**Maqsad:** A.4dagi "SUPERADMIN audit PIIga to'liq kiradi" qarorining
O'RQ-547 bo'yicha YOZMA asoslanishi — mavjud `PrivacyPage.tsx` (B2
bo'limi, `docs/ishlar/ACCEPTANCE.md` "Maxfiylik siyosati" bo'limi, band
5 — "Kim ko'radi") YANGILANADI.

**Qabul mezonlari:** `/privacy` sahifasining "Kim ko'radi" bandiga
qo'shimcha: "Platforma darajasidagi administrator (SUPERADMIN) — faqat
suiiste'mol/firibgarlikni tekshirish maqsadida, to'liq audit jurnaliga
kirish huquqiga ega; u do'konning kundalik mijoz/mahsulot ma'lumotiga
KIRMAYDI."

**Chekka holatlar:** matn yuridik maslahat emasligi haqidagi mavjud
eslatma (ACCEPTANCE.md "Chekka holatlar") O'ZGARISHSIZ qoladi.

**Testlar:** `PrivacyPage.test.tsx` — yangi band matnda mavjudligi
(mavjud test faylining KENGAYTIRILGAN versiyasi, regress yo'q).

---

## AUD — Audit kengaytmasi

### AUD-01. Do'kon ADMINi — faqat o'z do'koni auditi
**Holati:** 🔴 (A.7dagi xulosaning MAJBURIY implementatsiyasi)

**Maqsad:** Ko'p-do'konli muhitda `GET /audit-logs` ENG XAVFLI mavjud
endpointga aylanadi — agar store-filtr qo'yilmasa, HAR BIR do'kon ADMINi
BARCHA boshqa do'konlarning narx/mijoz/foydalanuvchi o'zgarishlarini
ko'radi.

**Qabul mezonlari:**
- `audit-logs.service.ts:106-124` (`findAll`) — ADMIN uchun
  `qb.andWhere('a.store_id = :storeId', {storeId: currentUser.storeId})`
  **SO'ZSIZ MAJBURIY**, `currentUser.storeId` FAQAT tokendan (MT-02
  invarianti — bu yerda ayniqsa muhim, chunki bu ENDPOINT o'zi boshqa
  do'konlarni "qidirish" uchun ishlatilishi mumkin edi).
- Mijoz so'rovida (`QueryAuditLogDto`) `store_id`/`storeId` MAYDONI
  UMUMAN YO'Q (ADMIN uchun) — faqat SUPERADMIN uchun qo'shiladi (AUD-02).

**Chekka holatlar:** ADMINning joriy do'koni o'chirilgan/bloklangan
bo'lsa (MT-07) — audit so'rovi BARIBIR ishlaydi (tarixni ko'rish —
bloklash FAQAT yangi login/amalni to'xtatadi, TARIXGA kirishni emas).

**Testlar:** `audit-logs.e2e-spec.ts` — ikki do'konli fixture, A-ADMIN
`GET /audit-logs` → faqat A-do'konining yozuvlari (B-do'konining
BIRORTA yozuvi YO'Q, son bo'yicha HAM aniq tasdiqlanadi).

### AUD-02. SUPERADMIN — barcha do'konlar auditi, bitta ro'yxatda
**Holati:** 🔴

**Maqsad:** Buyurtma matnidagi 5-talab — "To'liq auditni ko'ra olsin".

**Qabul mezonlari:**
- `GET /audit-logs` — `@Roles(ADMIN, SUPERADMIN)`ga kengaytiriladi
  (hozir faqat `ADMIN` — `audit-logs.controller.ts:12`); SUPERADMIN
  uchun `store_id` filtri MAJBURIY QO'LLANMAYDI (AUD-01dagi ADMIN
  filtri shart EMAS), lekin ixtiyoriy `?storeId=` bilan BITTA do'konga
  toraytirish mumkin — bu holatda HAM filtr tokendan "ruxsat
  berilganligi" tasdiqlanmaydi (SUPERADMIN cheklovsiz), shunchaki
  QULAYLIK uchun.
- Javobga `store_id`/`store_name` maydoni qo'shiladi (SUPERADMIN uchun —
  "qaysi do'konda sodir bo'lgani" ko'rinishi uchun; ADMIN uchun shart
  emas, chunki uning natijasi doim bitta do'kon).

**Chekka holatlar:** `store_id IS NULL` yozuvlar (A.7 — platforma
darajasidagi amallar, masalan do'kon yaratishning O'ZI) — SUPERADMIN
ko'rinishida "Platforma" deb ko'rsatiladi (`—`/`null` emas, A.1dagi
`ISHGA-TUSHIRISH.md` uslubidagi "sozlanmagan"/"—" ko'rsatish konvensiyasi
bilan BIR XIL).

**Testlar:** `audit-logs.e2e-spec.ts` — SUPERADMIN `GET /audit-logs` →
IKKI do'konning HAM yozuvlari bor; `?storeId=A` → faqat A; ADMIN
tokeni bilan `?storeId=B` (o'zining EMAS) yuborish urinishi — AUD-01
bo'yicha BARIBIR e'tiborsiz qoldiriladi (MT-02 bilan BIR XIL "mijoz
parametridan ishonmaslik" qoidasi).

### AUD-03. Superadmin amallarining alohida audit izi
**Holati:** 🔴

**Maqsad:** Buyurtma matnidagi "Superadmin amallarining alohida audit
izi (do'kon yaratish, ruxsat berish)".

**Qabul mezonlari:**
- Yangi harakat kodlari: `STORE_CREATED`, `STORE_DEACTIVATED`,
  `STORE_REACTIVATED`, `USER_ASSIGNED_TO_STORE`, `USER_REMOVED_FROM_STORE`
  (A.7, `AUDIT_ENTITY_REGISTRY`ga `'superadmin/stores'` → `Store`,
  `'superadmin/users'` → `User` xaritalari qo'shiladi,
  `audit-entity-registry.ts:17-29` uslubida) — PRM-04dagi
  `PERMISSION_GRANTED`/`PERMISSION_REVOKED` bilan BIRGA, bir butun
  "superadmin harakatlari" to'plamini tashkil qiladi.
- Barcha yangi kodlar `VARCHAR(30)` chegarasini tekshiruvdan o'tgan
  (eng uzuni `USER_REMOVED_FROM_STORE` — 23 belgi, xavfsiz).
- Bu yozuvlar `AuditInterceptor` orqali AVTOMATIK (mavjud
  `audit.interceptor.ts` naqshi — har bir POST/PATCH/DELETE), QO'LDA
  qo'shimcha chaqiruv SHART EMAS (bu — `CUSTOMER_ANONYMIZED` kabi
  ALOHIDA, to'g'ridan-to'g'ri chaqiriladigan hodisalardan FARQLI, chunki
  yangi SA endpointlari ALLAQACHON `AUDIT_ENTITY_REGISTRY` orqali
  umumiy interceptor qamroviga kiradi).

**Chekka holatlar:** `STORE_CREATED` yozuvida `old_value=null` (CREATE
uchun hamisha shunday — mavjud qoida, `audit-log.entity.ts:77`).

**Testlar:** `superadmin-stores.e2e-spec.ts`/`superadmin-users.e2e-spec.ts`
— har amaldan keyin mos audit yozuvi borligi bazadan tasdiqlanadi.

### AUD-04. Do'kon tanlash (SA-06) — audit yozuvi
**Holati:** 🔴

**Maqsad:** Ko'p-do'konli foydalanuvchining qaysi do'konga kirgani
izlanishi — "kim qachon qaysi do'konni tanladi" savoli.

**Qabul mezonlari:** `POST /auth/select-store` muvaffaqiyatli bo'lganda
`LOGIN_SUCCESS` bilan BIR XIL ko'rinishdagi, lekin ALOHIDA
`STORE_SELECTED` harakat kodi bilan audit yozuvi (`store_id`si
TANLANGAN do'kon).

**Chekka holatlar:** 1-do'konli foydalanuvchi uchun oddiy login —
mavjud `LOGIN_SUCCESS` o'zgarishsiz qoladi (bu band FAQAT 2+ do'konli
holat uchun).

**Testlar:** `auth.e2e-spec.ts` — select-store chaqiruvidan keyin
`audit_logs`da `STORE_SELECTED` yozuvi.

### AUD-05. Audit saqlash muddati siyosati — do'kon kontekstida
**Holati:** 🔴

**Maqsad:** A++ bo'limida qabul qilingan `AUDIT_RETENTION_DAYS` (1095
kun) siyosati ko'p-do'konli muhitda HAM bir xil ishlaydi — bu
REGRESSIYA nazorati, yangi talab EMAS.

**Qabul mezonlari:** `audit:prune` skripti (MT-10da allaqachon
superadmin-bypass konteksti bilan yangilanadi) BARCHA do'konlarning
1095 kundan eski yozuvlarini BIR XIL siyosat bilan tozalaydi — do'kon
bo'yicha FARQLANGAN muddat talab QILINMAYDI (soddalik, brief buni
talab qilmaydi).

**Chekka holatlar:** yo'q (mavjud siyosat kengaytirilmagan holda
qo'llanadi).

**Testlar:** MT-10dagi `audit-prune.spec.ts` ikki-do'konli stsenariysi
— ikkisi HAM bir xil muddat bilan tozalanadi.

---

# BO'LIM C — XAVFLAR VA BOSQICHLAR

## C.1 — Xavflar ro'yxati (jiddiylik bo'yicha)

| # | Xavf | Jiddiylik | Qanday ushlanadi |
|---|---|---|---|
| 1 | **Tenant sizishi** — bir do'konning ma'lumoti boshqasiga ko'rinadi/o'zgartiriladi. | **ENG YUQORI** — loyihaning O'RQ-547/tijoriy sir tajribasi (6 marta PII sizishi, `NUQSONLAR-REGISTRI.md` 1-bo'lim) buni "ehtimoliy, dasturchi xatosi orqali" deb isbotlagan. | MT-06 (RLS, ikkinchi himoya chizig'i) + MT-03 (har endpoint uchun ikki-do'konli test matritsasi) + MT-09 (strukturaviy CI tekshiruvi). **Yagona** himoya chizig'iga (faqat qo'lda yozilgan `WHERE`) ISHONILMAYDI. |
| 2 | **`storeId` mijoz so'rovidan "ishonib olinishi"** — xuddi hozirgi `warehouseId` naqshi (`products.controller.ts:35`) kabi. | YUQORI | MT-02 — qattiq qoida + grep-asosli static-test; `forbidNonWhitelisted` ValidationPipe (mavjud). |
| 3 | **Poyga holati — bir vaqtda ikki SUPERADMIN bitta do'konni yaratishi/o'chirishi, yoki bitta foydalanuvchini ikki marta biriktirishi.** | O'RTA-YUQORI — loyihada ALLAQACHON 4 marta (qarz limiti, bekor qilish, transfer qabul, kassa yopish — `NUQSONLAR-REGISTRI.md` 2-bo'lim) xuddi shu sinfdagi xato ODDIY testlarga KO'RINMAY qolgan. | SA-01/SA-04 qabul mezonlarida `UNIQUE` cheklov (DB darajasida, `pessimistic_write` EMAS, chunki bu CREATE-vaqtidagi raqobat — UNIQUE constraint YETARLI, D2dagi "qulf" naqshi faqat UPDATE/qoldiq-o'zgarish holatlarida kerak); MAJBURIY parallel-so'rov testi (loyihaning o'z metodologiyasi — 8/10 parallel so'rov namunasi) HAR YANGI SA mutatsion endpoint uchun talab qilinadi. |
| 4 | **`order_number` global UNIQUE ziddiyati** (A.3) — migratsiya noto'g'ri bajarilsa ikkinchi do'kon birinchi sotuvida 409 bilan "qulab tushadi". | O'RTA — bir martalik, aniqlangan, lekin UNUTILSA butun savdo tizimi 2-do'kon uchun ISHLAMAY QOLADI (109 ta mavjud sotuv YO'Q, lekin YANGI do'kon birinchi kunidan muvaffaqiyatsizlikka uchraydi). | MT-01 — `UNIQUE(store_id, order_number)`ga o'tish ANIQ migratsiya qadami, SXEMA bo'limi uslubidagi "toza o'rnatish sinovi" bilan ikkinchi do'kon fixture'ida TEKSHIRILADI. |
| 5 | **Standalone skriptlar (`seed`/`audit-prune`/`fiscal-retry`) RLS ostida "jim" noto'g'ri ishlashi** — `NUQSONLAR-REGISTRI.md` 6.2/6.6/6.7dagi "eskirgan entity ro'yxati" xatosining YANGI shakli. | O'RTA | MT-10 — superadmin DB-bypass konteksti ANIQ talab qilinadi, HAR skript uchun ikki-do'konli test. |
| 6 | **SUPERADMIN roli shoshilinch qo'shilganda mavjud 639 testni buzish** (`UserRole` enumining HAR QAYERDA `switch`/`includes` bilan ishlatilishi). | O'RTA | PRM-03/SA-07 — `RolesGuard`ning o'zgarmasligi (A.4da isbotlangan — yangi qiymat MAVJUD guardda AVTOMATIK to'g'ri ishlaydi), lekin HAR bir enum qiymatini QATTIQ sanaydigan kod (masalan frontenddagi `hasRole` turlari, `domain.ts`dagi `UserRole` tip ittifoqi) TO'LIQ grep qilinib tekshiriladi — bu BOSQICH-1ning ALOHIDA vazifasi (pastga). |
| 7 | **O'RQ-547 — SUPERADMINning haddan tashqari ko'rish huquqi** (agar A.4dagi chegara noto'g'ri amalga oshirilsa, SUPERADMIN "yo'l-yo'lakay" mijoz PIIsiga kirib qolishi). | O'RTA | SA-09 — SUPERADMIN tokeni do'kon-skopli endpointlarga UMUMAN kira olmasligi (RLSga YETIB BORMASDAN, controller darajasida ERTA rad etish) — "superadmin cross-store so'rov" bilan "superadmin ICHKARIGA kirish" ANIQ ajratiladi. |
| 8 | **Migratsiya vaqtida qisqa tanaffus** (A.2, 109 sotuvli jadvalni qulflash). | PAST (hozirgi hajmda) | MT-01 — bitta tranzaksiya, ISHGA TUSHIRISH checklistiga "texnik tanaffus oynasi" eslatmasi. |

## C.2 — Bosqichma-bosqich amalga oshirish rejasi

**Nega aynan shu tartib:** loyihaning o'z tarixi (`HOLAT.md`) ko'rsatadiki,
bir xil fayllarni (entity, sxema, servis) parallel o'zgartiradigan
agentlar to'qnashadi (masalan C/B3 fayl kesishishi haqidagi eslatma),
LEKIN fayllar doirasi KESISHMASA parallel ishlash mumkin. Shu tajribaga
asoslanib:

### Bosqich 1 — Tenant backbone + izolyatsiya testlari (MT bo'limi)
**Nega birinchi:** PRM va SA bo'limlarining HAR biri `store_id` mavjudligiga
MUHTOJ (ruxsat ham, SUPERADMIN ham — do'kon TUSHUNCHASI bo'lmasa
ma'nosiz). Bu bosqich FAQAT entity/sxema/RLS/test-infrastruktura —
hali SUPERADMIN roli/UI YO'Q (SUPERADMIN vazifalari vaqtincha oddiy
SQL/migratsiya skripti orqali bajariladi).
- **"Tugallandi" mezoni:** MT-01..MT-10 TO'LIQ yashil; `tenancy-isolation.e2e-spec.ts`
  (44+ holat) 3 marta ketma-ket yashil (loyihaning "flaky bo'lmasligi"
  standarti — `fiscal-retry.e2e-spec.ts` 50/50 namunasi); mavjud 278 e2e +
  186 frontend test REGRESSIYASIZ (o'zgarishsiz) yashil; `binokor_db`
  48/18/109 o'zgarmagan, bitta "Asosiy do'kon"ga bog'langan.

### Bosqich 2 — Ruxsatlar modeli (PRM bo'limi)
**Nega ikkinchi:** `user_permissions`/`role_permissions` `store_id`ga
BOG'LIQ (PRM-02, PRM-07) — Bosqich-1 tugamaguncha boshlanishi MUMKIN
EMAS. SUPERADMIN roli HAM shu bosqichda `UserRole` enumiga QO'SHILADI
(C.1 xavf 6 — bu yerda TO'LIQ grep-tekshiruv o'tkaziladi).
- **"Tugallandi" mezoni:** PRM-01..PRM-08 yashil (PRM-08 — faqat hujjat);
  `role-permissions-consistency.spec.ts` mavjud `@Roles()` matritsasi
  bilan 100% mos; 639+MT bosqichidagi yangi testlar REGRESSIYASIZ.

### Bosqich 3 — Superadmin paneli, backend (SA bo'limi, backend qismi)
**Nega uchinchi:** SA endpointlari (do'kon CRUD, foydalanuvchi CRUD,
biriktirish) Bosqich-1 (`stores` jadvali) VA Bosqich-2 (ruxsat
tekshiruvi, SUPERADMIN roli) ikkisiga HAM bog'liq.
- **"Tugallandi" mezoni:** SA-01..SA-07, SA-09 yashil; `superadmin-*.e2e-spec.ts`
  to'liq; Swagger (`ApiTags('Superadmin')`) yangi endpointlarni
  hujjatlaydi (mavjud konvensiya).

### Bosqich 4 — Audit kengaytmasi (AUD bo'limi)
**Nega to'rtinchi:** AUD-02/03/04 Bosqich-3dagi YANGI harakat
kodlarining MAVJUD bo'lishini talab qiladi (nima haqida audit
yozilishini audit qilish uchun avval o'sha "nima"ning o'zi kerak).
AUD-01 (ADMIN-faqat-o'z-do'koni) ISTISNO — bu Bosqich-1 bilan BIRGA
(yoki undan keyin DARHOL) qilinishi MUMKIN, chunki u YANGI funksiya
emas, MAVJUD endpointning ZARURIY xavfsizlik TUZATISHI (shuning uchun
C.1 xavf-jadvalida "1-xavf"ning bir qismi sifatida ERTA bajarilishi
TAVSIYA etiladi, rasman "Bosqich 4"da YAKUNLANADI).
- **"Tugallandi" mezoni:** AUD-01..AUD-05 yashil; ikki-do'konli audit
  izolyatsiya testi (AUD-01) ALOHIDA, MT-03 matritsasidan TASHQARI
  ham ishlaydi (chunki bu ENG XAVFLI endpoint, ikki marta tasdiqlanishi
  kerak).

### Bosqich 5 — Frontend (SA-08 + barcha bosqichlar UI qismi)
**Nega oxirgi:** frontend backend shartnomasiga QARAB quriladi (mavjud
loyiha konvensiyasi — B/C/D/E bo'limlarining har birida backend AVVAL,
frontend KEYIN, HOLAT.md bo'yicha).
- **"Tugallandi" mezoni:** SA-08, barcha PRM/AUD UI qismlari yashil;
  Frontend/UI-UX soha mutaxassisi auditi (mavjud rol — `docs/ishlar/HOLAT.md`dagi
  "Frontend/UI-UX mutaxassisi" roli) YANGI panelni, 5 rol (4 eski + SUPERADMIN)
  bilan, jonli tizimda ko'zdan kechiradi — SEC-05 sinfidagi "phantom UI"
  xatosi UCHUN alohida audit.

## C.3 — Ogohlantirish: mavjud arxitektura bilan ziddiyatlar

1. **`warehouses` (filial) va `stores` (do'kon) atamalari aralashib
   ketishi mumkin.** Ikkisi HAM "joy" tushunchasi, lekin IYERARXIK FARQLI
   (do'kon ⊃ filial). TAVSIYA: kod/API/UI darajasida HECH QACHON "do'kon"
   so'zi `warehouse` o'rnida ishlatilmaydi (hozir `WarehousesPage.tsx`,
   `/warehouse` marshruti — BULAR FILIAL, "do'kon" EMAS; yangi
   `/superadmin/stores` esa HAQIQIY do'kon). Hujjatlarda, commit
   xabarlarida va o'zgaruvchi nomlarida bu farq QATTIQ saqlanadi —
   `storeId` (yangi, tenant) va `warehouseId` (mavjud, filial) BIR
   SO'ROVDA BIRGA qatnashishi MUMKIN (masalan `GET /products?warehouseId=3`
   — `warehouseId` A DO'KON ICHIDAGI filial, `storeId` esa so'rov
   egasining TOKENIDAN keladi, ikkisi BOSHQA-BOSHQA narsa).

2. **`orders.order_number` GLOBAL UNIQUE** (`order.entity.ts:21`) —
   A.3/MT-01da hal qilingan, lekin bu — BRIEF ASL FORMATI
   (`SOT-2026-000001`, `docs/LOYIHA-BRIEF.md:140`) bilan ZIDDIYATGA
   KIRADIGAN YAGONA joy: format o'zi O'ZGARMAYDI (hali ham
   `SOT-YYYY-NNNNNN`), FAQAT uning "yagonaligi" global emas,
   DO'KON DOIRASIDA bo'ladi. Bu brief hujjatini BUZMAYDI (format
   satrlari bir xil ko'rinadi), lekin DB-darajasidagi KAFOLAT
   o'zgaradi — bu nuance ALOHIDA e'tiborga olinishi kerak, chunki
   tashqi tomondan (chekda, hisobotda) ikki do'kon BIR XIL raqamli
   sotuvga ega bo'lishi mumkin (masalan ikkisida ham `SOT-2026-000001`
   bo'lishi — BU NORMAL, chunki ular BOSHQA-BOSHQA biznes).

3. **`users.email` global UNIQUE** (A.1 band 1) — bu brief tomonidan
   TALAB QILINMAGAN (brief bitta do'kon uchun yozilgan, "global" degan
   tushuncha umuman yo'q edi), lekin A.6dagi M:N-ko'prik qarori bilan
   TO'LIQ MOS — HECH QANDAY o'zgarish TALAB QILINMAYDI. Agar kelajakda
   "har do'kon o'z mustaqil email-fazosiga ega bo'lishi kerak" degan
   YANGI talab paydo bo'lsa (masalan ikki MUSTAQIL do'kon egasi BIR XIL
   email bilan IKKI ALOHIDA hisob ochmoqchi bo'lsa) — bu ANIQ KATTA
   arxitektura o'zgarishi (UNIQUE cheklovni `(email)`dan
   `(email, ???)`ga o'tkazish, login oqimini "qaysi do'kon konteksti"
   bilan murakkablashtirish) bo'lib, BU HUJJAT DOIRASIDAN TASHQARI —
   ANIQ backlog sifatida qayd etiladi, HOZIRGI qaror (global email) bilan
   ZIDDIYATGA kirmaydi, chunki hozirgi talab buni so'ramagan.

---

## Yakuniy eslatma

Bu hujjat — faqat **qabul mezonlari**, kod emas. Amalga oshirish
boshlanganda C.2dagi bosqichlar tartibiga qat'iy rioya qilinishi, har
bosqich YAKUNIDA mavjud 278 backend e2e + 175 unit + 186 frontend test
(`docs/ishlar/HOLAT.md` yakuniy o'lchovi) **REGRESSIYASIZ** yashil
qolishi, va MT-03/MT-06/MT-09dagi tenant-izolyatsiya testlari **hech
qachon** `.skip`/`.only` bilan yashirilmasligi SHART — bu loyihaning
o'z qoidasi (`docs/ishlar/HOLAT.md`: "Yiqilgan test yashirilmaydi/skip
qilinmaydi") va ayniqsa TENANT IZOLYATSIYASI uchun MUTLAQO
muzokara qilinmaydigan chegara.

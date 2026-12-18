# BINOKOR — Nuqsonlar registri (2026-10-27 → 2026-11-15)

> **Nima bu hujjat:** `PROBLEM_FIX_27_10_2026.md`dagi 25 ta SEC/DAT/RET/POS/SYS vazifasini
> bajarish jarayonida ko'p-agentli ish oqimi (ishchi → **nachalnik** → **soha mutaxassisi**
> → **tester**) topgan va darhol tuzatgan **real** nuqsonlarning to'liq ro'yxati.
> Bu — "dasturiy ta'minot qurilmasi va evolyutsiyasi" fanining aynan markaziy mavzusi:
> kod qanday bosqichma-bosqich ko'rikdan o'tib, har bir ko'rikda nima topilib, qanday
> isbotlangan dalil (raqam) bilan tuzatilgani.
>
> **Manba:** barcha yozuvlar `docs/ishlar/HOLAT.md` (manager ish daftari) dan aynan
> ko'chirilgan — hech narsa o'ylab chiqarilmagan. Raqamlar — tuzatishdan oldin/keyin
> o'tkazilgan haqiqiy yuklama sinovlari natijasi.
>
> **Qanday o'qiladi:** har bir yozuv — **Qayerda** (bo'lim va sana) → **Qanday topildi**
> (ko'rik/audit/jonli test turi) → **O'lchangan dalil** (raqam) → **Qanday tuzatildi**.

---

## 1. Maxfiylik teshiklari (PII / tijoriy sir sizishi)

### 1.1 `stock-movements` javobida tannarx sizishi
- **Qayerda:** B1 nachalnik ko'rigi, 2026-11-11.
- **Qanday topildi:** SEC-02 ko'rigi davomida kod qatorma-qator tekshirildi —
  `GET`/`POST /stock-movements` ichidagi `product` maydoni **to'liq entity** qaytarardi.
- **O'lchangan dalil:** OMBORCHI/SOTUVCHI tokeni bilan `GET /stock-movements`ga so'rov —
  javobda `product.purchase_price` **to'liq ko'rinadi** (SEC-02 asosiy endpointda
  yopilgan bo'lsa ham, bu yo'l orqali bemalol o'qilardi).
- **Qanday tuzatildi:** mahsulot har doim `{id,name,sku,unit}`gacha qisqartiriladi
  (`orders.service.ts`dagi `ProductBrief` naqshi bilan bir xil).

### 1.2 `orders` ichida mijoz telefoni niqoblanmagani
- **Qayerda:** B1 nachalnik ko'rigi, 2026-11-11.
- **Qanday topildi:** PII niqoblash qoidalari (ACCEPTANCE B-bo'lim) bo'yicha
  `GET /orders/:id` javobi qatorma-qator solishtirildi.
- **O'lchangan dalil:** `GET /orders/:id` ro'yxatda ko'rinmaydigan `customer.phone`
  OMBORCHI uchun sotuv tafsilotida **ochiq** qaytardi.
- **Qanday tuzatildi:** yagona qoida `common/customer-pii.util.ts` →
  `canSeeCustomerContact(role)`. D3 bo'limida bu qoida **toraytirilgan istisno**
  bilan kengaytirildi (`canSeeCustomerContactForDelivery`) — omborchi faqat o'ziga
  tayinlangan, hali yakunlanmagan yetkazishda manzilni ko'radi (23 yangi e2e test).

### 1.3 Dashboard `recent_orders` orqali mijoz PII sizishi
- **Qayerda:** B1 nachalnik ko'rigi, 2026-11-11.
- **Qanday topildi:** `GET /reports/dashboard` javobi 4 rol uchun solishtirildi.
- **O'lchangan dalil:** `recent_orders` xom entity qaytarardi — mijoz
  telefon/email/manzil/INN si **barcha 4 rolga** (dashboard hammaga ochiq bo'lgani
  uchun) sizib chiqardi.
- **Qanday tuzatildi:** `DashboardRecentOrder` qisqartirilgan tipi + bir xil PII qoidasi.
- **Tasdiq:** `CUSTOMER_ANONYMIZED` audit yozuvi haqiqatan bazaga yozilishi test bazadan
  to'g'ridan-to'g'ri o'qib tekshirildi.

### 1.4 `/orders` moliyaviy KPI OMBORCHI ga to'liq ochiq (frontend)
- **Qayerda:** Frontend/UI-UX soha mutaxassisi auditi, 2026-11-14 (jonli tizim, 4 rol).
- **Qanday topildi:** jonli tizimda OMBORCHI hisobi bilan kirilib, `/orders` sahifasi
  ko'zdan kechirildi.
- **O'lchangan dalil:** "Jami sotuv 1 960 546 950 so'm · To'langan · To'lanmagan ·
  O'rtacha chek" kartalari ADMIN ko'rgan raqamlar bilan **aynan bir xil** chiqdi.
  Bu xato Boshqaruv panelida ikki marta (B1, keyin C) tuzatilgan edi, lekin
  `/orders` sahifasiga tarqatilmagan edi.
- **Qanday tuzatildi (UX-FIX):** faqat ADMIN/MENEJER ko'radi; kerak bo'lmagan rol uchun
  "summary" so'rovi **umuman yuborilmaydi**. SOTUVCHI uchun ham yashirildi — bu
  sahifada "faqat o'z sotuvim" filtri yo'q, shuning uchun ko'rsatish butun do'kon
  aylanmasini oshkor qilardi.

### 1.5 `unpaid_amount` SOTUVCHI uchun niqoblanmagani (bitta funksiya ichida nomuvofiq himoya)
- **Qayerda:** Frontend/UI-UX soha mutaxassisi auditi, 2026-11-14 → UX-FIX.
- **Qanday topildi:** backend javobi kod darajasida o'qildi — `monthly_sales`
  to'g'ri `o.user_id` bo'yicha chegaralangan edi, lekin `sumUnpaid()` filtrsiz edi.
- **O'lchangan dalil:** SOTUVCHI tarmoq panelidan butun do'konning umumiy qarzini
  o'qiy olishi tasdiqlandi.
- **Qanday tuzatildi:** `sumUnpaid(ownerId?)` — `monthly_sales` bilan **bir xil**
  `o.user_id = :ownerId` naqshi. E2e test ADMIN va SOTUVCHI dashboardlarini
  solishtirib tasdiqlaydi.

### 1.6 `/customers` ruxsatsiz CRUD tugmalari (frontend, SEC-05ning davomi)
- **Qayerda:** Frontend/UI-UX soha mutaxassisi auditi, 2026-11-14 → UX-FIX.
- **Qanday topildi:** OMBORCHI hisobi bilan `/customers` sahifasi ko'zdan kechirildi.
- **O'lchangan dalil:** "+ Yangi mijoz", "Tahrirlash", "O'chirish" **shartsiz**
  render qilinardi; OMBORCHI modalni to'ldirib "Saqlash"ni bosgandagina 403 olardi.
  B3 bo'limi `customers` backend teshigini yopgan edi, lekin frontend hech qachon
  moslashtirilmagan.
- **Qanday tuzatildi:** `canEditCustomer = canSell(user)`, `canDeleteCustomer =
  isManager(user)` — backend matritsasiga aynan mos. 15 yangi test.

---

## 2. Poyga holatlari (race condition'lar)

Bu to'rttasi — loyihaning eng og'ir topilmalari: avtomatik test (yagona so'rov bilan)
ularni **hech qachon** ko'rsatmaydi, faqat atayin yuborilgan **parallel** so'rovlar
ochadi.

### 2.1 Qarz limiti (RET-03) amalda ishlamagan
- **Qayerda:** D1 nachalnik ko'rigi, 2026-11-14.
- **Qanday topildi:** nachalnik `customers.create()` qulfsiz ekanini kodda ko'rib,
  haqiqiy parallel yuklama sinovi talab qildi.
- **O'lchangan dalil:** limit 100 000, 10 parallel nasiya sotuv × 30 000 →
  **tuzatishdan oldin 10/10 o'tdi, qarz 300 000** (limitning 3 barobari).
- **Qanday tuzatildi:** mijoz qatori `pessimistic_write` bilan qulflandi.
  **Tuzatishdan keyin: 3/10 o'tdi, qarz 90 000** (limit ichida).
- **Nega muhim:** RET-03ning butun maqsadi — nazoratsiz qarzni to'xtatish — amalda
  ishlamay turgan edi, kod "to'g'ri ko'rinardi".

### 2.2 Sotuvni bekor qilish idempotent emas edi (RET-08)
- **Qayerda:** D1 nachalnik ko'rigi, 2026-11-14.
- **Qanday topildi:** bitta sotuvni **5 parallel** bekor qilish so'rovi yuborildi.
- **O'lchangan dalil:** tuzatishdan oldin hammasi o'tib **qoldiq 99 → 104** (5 marta
  qaytdi) va **5 ta `QAYTARISH` yozuvi** yaratildi (kassadan 5 marta pul qaytarilgan
  ko'rinardi).
- **Qanday tuzatildi:** buyurtma qatori qulflandi. **Tuzatishdan keyin: 1/5 o'tdi**,
  qoldiq to'g'ri, 1 yozuv.

### 2.3 Filiallararo ko'chirishda qoldiq ikkilanishi (RET-06)
- **Qayerda:** D2 nachalnik ko'rigi, 2026-11-14 — bo'lim o'z ichida "KRITIK NUQSON"
  deb belgilagan.
- **Qanday topildi:** `warehouse-transfers.service.ts`da `receive()`/`cancel()`
  hujjatni **qulfsiz** o'qib statusni tekshirgani ko'rildi, keyin 8 parallel qabul
  so'rovi yuborildi.
- **O'lchangan dalil:** tuzatishdan oldin **4 tasi muvaffaqiyatli** (kutilgani 1),
  qoldiq bir necha marta oshdi — real do'konda "ombor hisobi chiqmayapti" turidagi
  eng yoqimsiz xato, tovar yo'qdan paydo bo'lardi.
- **Qanday tuzatildi:** hujjat qatori status tekshiruvidan **oldin**
  `pessimistic_write` bilan qulflanadi. **Tuzatishdan keyin: 8 so'rovdan aynan 1
  tasi 200, 7 tasi 409**, `stock_movements`da aynan 1 yozuv. 3 marta qayta
  tasdiqlangan; xuddi shu qulf `receive`/`cancel` bir vaqtda kelganda ham ishlaydi.

### 2.4 Kassa smenasini yopishda "lost update" (POS-03)
- **Qayerda:** E nachalnik ko'rigi, 2026-11-14.
- **Qanday topildi:** `close()`/`forceClose()` qulfsiz ekani kodda ko'rildi, 8
  parallel yopish so'rovi yuborildi.
- **O'lchangan dalil:** tuzatishdan oldin ikki parallel yopish so'rovi ikkisi ham
  `OCHIQ` ni ko'rib, ikkisi ham 200 qaytarib, biri ikkinchisining
  `actual_cash`/`difference` ini **ezib yuborishi** mumkin edi (409 ham chiqmasdan).
- **Qanday tuzatildi:** `pessimistic_write`. **Tuzatishdan keyin: 8 parallel
  yopish → aynan 1 tasi 200, 7 tasi 409.**

### Qo'shimcha (yuqoridagi 4 taga qo'shimcha, kichikroq miqyosda topilgan) poyga holatlari
- **To'lov qo'shishda poyga (RET-04/D1):** `POST /orders/:id/payments` qulfsiz edi —
  5 parallel to'lov `paid_amount`ni buyurtma summasidan oshirib yuborishi mumkin edi.
  Tuzatildi (RET-04 FIFO to'lovi esa allaqachon to'g'ri qulflangan edi).
- **Fiskal fon-jobining dublikat yuborishi (POS-05/E):** cron ustma-ust ishga tushsa
  bir sotuv ikki marta yuborilardi. `FOR UPDATE SKIP LOCKED` bilan tuzatildi — 2
  haqiqiy parallel progon → `retry_count=1` (2 emas).

---

## 3. Moliyaviy / soliq hisob-kitob xatolari

### 3.1 Chegirmada QQS oshirib ko'rsatilishi (POS-04)
- **Qayerda:** E nachalnik ko'rigi, 2026-11-14.
- **Qanday topildi:** chegirmali sotuv stsenariysi qo'lda hisoblanib, `vat_total`
  bilan solishtirildi.
- **O'lchangan dalil:** 10% chegirmada mijoz 201 600 to'lasa, chekda/soliq
  hisobotida QQS **24 000** ko'rsatilgan, aslida **21 600** bo'lishi kerak edi —
  soliq hisobotida real xato.
- **Qanday tuzatildi:** QQS chegirma nisbatiga proratsiya qilinadi; chegirma
  yo'qligida natija eski bilan aynan bir xil (regress yo'q).

### 3.2 DAT-02 ↔ RET-05 kelishmovchiligi (eskirgan tannarx)
- **Qayerda:** D2 nachalnik ko'rigi, 2026-11-14 (D1 ga topshirilgan va D1
  bo'limida yopilgan).
- **Qanday topildi:** mantiqiy ko'rik — faktura tasdiqlanganda
  `products.purchase_price` yangilanmasligi aniqlandi.
- **Nega muhim:** DAT-02 COGS ni aynan shu maydondan muhrlaydi — zavod narxi
  oshsa keyingi sotuvlar tannarxi eski (noto'g'ri) qolib, foyda hisoboti haqiqatni
  ko'rsatmay qolardi.
- **Qanday tuzatildi:** `ProductsService.applyIncomingSupply()` — **o'rtacha
  og'irlikli tannarx** qayta hisoblash, qator qulflanadi, o'zgarish alohida
  `PURCHASE_PRICE_UPDATED` audit yozuvi bilan qayd etiladi.

---

## 4. Infratuzilma va ma'lumotlar bazasi nuqsonlari

### 4.1 Toza o'rnatish 215 xato bilan butunlay ishlamagan
- **Qayerda:** SXEMA bo'limi, 2026-11-15 — "eng muhim topilma" deb belgilangan.
- **Qanday topildi:** yangi serverda noldan o'rnatish sinovi (`createdb` + `psql -f`)
  hujjatlashtirilgan retsept bo'yicha bajarildi.
- **O'lchangan dalil:** `01-schema.sql` boshidagi
  `SELECT pg_catalog.set_config('search_path', '', false);` qatori sababli fayl
  **215 ta xato bilan butunlay ishlamadi** (obyektlar `public.` bilan
  prefikslanmagani uchun) — ya'ni yangi serverda noldan o'rnatish **umuman mumkin
  emas edi**. Bu muammo ilgari `BASELINE.md`da qayd etilgan, lekin shu vaqtgacha
  tuzatilmagan edi.
- **Qanday tuzatildi:** `SET search_path = public;` ga almashtirildi.
- **Tasdiq:** yangi `binokor_sxema_sinov` bazasiga faqat `01/02/03-sql` qo'llanildi
  → **0 xato**; jadval soni **23 = 23**, FK soni **41 = 41**, ustunlar ro'yxati
  `binokor_test` bilan **aynan bir xil** (diff bo'sh); backend e2e shu yangi bazada
  **278/278** o'tdi.

### 4.2 3 migratsiya sxemada aks etmagani (21-barcode, 22-cash-shifts, 23-fiscal-retry)
- **Qayerda:** SXEMA bo'limi, 2026-11-15.
- **Qanday topildi:** `01-schema.sql`dagi 23 jadval/ustunlar entity'lar bilan
  qator-ustun darajasida solishtirildi.
- **O'lchangan dalil:** toza o'rnatishda shtrix-kod, kassa smenasi va fiskal qayta
  urinish ustunlari/jadvallari **yaratilmasdi**.
- **Qanday tuzatildi:** uchalasi migratsiya fayllari bilan so'zma-so'z bir xil
  mazmunda, to'g'ri xronologik joyga qo'shildi.

### 4.3 Audit yozuvining jim yo'qolishi (SYS-02)
- **Qayerda:** D3 bo'limi, 2026-11-14 — D1 nachalnik ko'rigida topilib D3ga
  topshirilgan.
- **Qanday topildi:** audit `action` ustuni `VARCHAR(30)` uzunligi bilan haqiqiy
  `action` qiymatlari solishtirildi.
- **O'lchangan dalil:** uzun `action` nomi (masalan `PURCHASE_PRICE_UPDATED`)
  ustun uzunligidan oshib ketganda, `record()` xatoni **yutib**, yozuv **jimgina
  saqlanmay qolardi** — ya'ni audit jurnali, foydalanuvchiga hech qanday belgi
  bermasdan, ba'zi amallarni butunlay yo'qotib qo'yishi mumkin edi (tizimli xavf).
- **Qanday tuzatildi:** `record()` endi yozishdan oldin uzunlik cheklovi bor barcha
  maydonlarni tekshirib, oshganini **xavfsiz qisqartiradi va `logger.warn` chiqaradi**
  — yozuv baribir saqlanadi. Boshqa saqlash xatosi `logger.error` bilan aniq chiqadi.
  Mavjud barcha `action` qiymatlari grep bilan qayta tekshirildi — hammasi
  chegaraga sig'adi.

### 4.4 `GET /cash-shifts` tarix filtri hech qachon ishlamagan
- **Qayerda:** E nachalnik ko'rigi, 2026-11-14.
- **Qanday topildi:** kassa smenasi tarixini filtrlash so'rovi qo'lda yuborildi.
- **O'lchangan dalil:** kontroller `@Query()`ni DTO bilan birga alohida
  parametrlar bilan ishlatgani uchun global validatsiya **400** qaytarardi —
  filtr **hech qachon ishlamagan** edi, testi ham yo'q edi.
- **Qanday tuzatildi:** yangi DTO bilan loyihaning qolgan ro'yxat endpointlari
  naqshiga keltirildi va test bilan qoplandi.

---

## 5. Boshqa topilgan va tuzatilgan kichik nuqsonlar

| № | Nuqson | Qayerda | Dalil | Tuzatildi |
|---|---|---|---|---|
| 1 | `/users` "N tasi faol" faqat joriy sahifadan hisoblanardi (10/64 ko'rsatib, aslida 63/64) | UX audit → UX-FIX | DOM bilan solishtirildi | global sondan olinadi |
| 2 | Ombor harakatlarida "Miqdor" ustuni uzun birlik nomi bilan qo'shni ustunga bosib chiqardi | UX audit → UX-FIX | `scrollWidth=113px` vs `td=91px` | `.table__num` ga `overflow:hidden; text-overflow:ellipsis` |
| 3 | Birlik dropdownida bazaviy birlik nomi eski `unit` maydonidan olinardi | D1 nachalnik ko'rigi | qo'lda tekshirildi | to'g'ri maydondan o'qiladi |
| 4 | "To'lov qabul qilish" tugmasi rol tekshiruvisiz ko'rinardi (`CustomersPage.tsx`) | D1 nachalnik ko'rigi, `CustomersPage.test.tsx` yozilayotganda | test yozish jarayonida topildi | `canSell()` qo'shildi |
| 5 | `GET /orders/delivery-candidates` marshruti `@Get(':id')`dan keyin turgani uchun `:id` deb yutilib 400 berardi | D3 bo'limi | qo'lda tekshirildi | marshrut tartibi tuzatildi |
| 6 | `CashShiftPage.test.tsx` flaky (ombor ro'yxati yuklanmasdan oldin "Ochiq smena yo'q" render qilinardi) | UX-FIX → E1 | to'liq svita 2 progonda har safar boshqa test qulagan | yuklanish holati tuzatildi; 14 marta ketma-ket yashil |
| 7 | `integratsiya-test.py` "13 ta jadval" kutardi, DAT-03 14-jadvalni qo'shgan | Tester, 2026-11-13 | test skriptining o'zidagi eskirgan son | test skripti tuzatildi |

---

## 6. Yakuniy jonli tester sinovida topilgan — HAMMASI TUZATILDI (2026-11-15, 14:40)

> **Holat:** quyidagi 5 band D/E bo'limlarining yakuniy jonli sinovida (tester
> agenti, `integratsiya-test.py` 14 → 29 bo'limga kengaytirilgan holda) topildi
> va **YAKUNIY-FIX agenti tomonidan tuzatildi**. Manager 2026-11-15, 14:40da
> har birini **o'zi ishga tushirib/o'lchab tasdiqladi** — pastda har birining
> yakuniy holati.

### 6.1 ✅ `v_stock_consistency` musbat korreksiyani (RET-07) bilmagan — TUZATILDI
- **Qanday topildi:** yakuniy jonli integratsiya sinovi — musbat korreksiya
  (`is_increase=true`) qilingandan keyin izchillik ko'rinishi tekshirildi.
- **O'lchangan dalil (oldin):** ko'rinish farqni **2×korreksiya** miqdorida
  ko'rsatgan — ADMIN ga yolg'on "qoldiq mos emas" signali bergan.
- **Qanday tuzatildi:** `v_stock_consistency` formulasi `KORREKSIYA` +
  `is_increase=true`ni hisobga oladi (`04-database/sql/03-views.sql`),
  `CREATE OR REPLACE VIEW` bilan ikkala bazaga qo'llandi.
- **O'lchangan dalil (keyin):** `binokor_db`da tranzaksiya ichida (keyin
  ROLLBACK) musbat korreksiya kiritilib tekshirildi → ko'rinish **0 qator**
  qaytardi (ilgari 20 ko'rsatardi). Regress tekshiruvi integratsiya
  skriptining RET-07 bo'limiga qo'shildi.
- **Aniqlik:** `01-schema.sql`da bu ko'rinishning nusxasi **yo'q** — ko'rinishlar
  faqat `03-views.sql`da yashaydi, shuning uchun ikkinchi joyni moslashtirish
  kerak emas edi (ilgari shu hujjatda "01-schema.sql nusxasi tasdiqlanishi
  kerak" deb yozilgan edi — bu band endi yopiq, chalkashlik tuzatildi).

### 6.2 ✅ `fiscal:retry` va `audit:prune` skriptlari ishga tushgandayoq qulardi — TUZATILDI
- **Qanday topildi:** yakuniy jonli sinovda ikkala `npm run` skripti alohida
  ishga tushirildi — ikkisi ham **darhol qulardi** (standalone skriptlarning
  entity ro'yxati loyihaning so'nggi modullari bilan yangilanmay qolgani
  sababli).
- **Qanday tuzatildi:** `database/entities/index.ts`dan yagona **`ALL_ENTITIES`**
  massivi (22 entity) eksport qilindi; `app.module.ts`, `seed.ts`,
  `audit-prune.ts`, `fiscal-retry.ts` — to'rttasi ham endi shundan oladi
  (drift qaytib kelmaydi).
- **O'lchangan dalil (manager o'zi ishga tushirib tasdiqladi):**
  `audit-prune.js` → "0 ta eski audit_logs yozuvi o'chirildi (1095 kundan
  eski, O'RQ-547)" — xatosiz; `fiscal-retry.js` → "149 ta sotuv tekshirildi,
  0 ta MUVAFFAQIYATLI" — xatosiz. Haqiqiy parallel progon bilan ham sinaldi —
  `fiscal_receipts`da **0 dublikat** (`FOR UPDATE SKIP LOCKED` ishlaydi).
- **Natija:** bu ikki buyruq endi `docs/ISHGA-TUSHIRISH.md`da "ishlaydi va
  amalda sinalgan" deb yoziladi, cron namunasi bilan.

### 6.3 ✅ `test/fiscal-retry.e2e-spec.ts` flaky — TUZATILDI
- **Qanday topildi:** SXEMA bo'limida ham, yakuniy testerda ham qayd etilgan —
  parallel qulf sinovi ba'zan yiqilardi.
- **Sabab:** test `Promise.all` orqali "haqiqiy parallellik"ni kutgan, bu
  Node.js'da kafolatlanmaydi (so'rovlar ba'zan ketma-ket bajarilib ketishi
  mumkin).
- **Qanday tuzatildi:** test deterministik qayta yozildi — qator qo'lda
  qulflanadi va `checked=0` holatda kutiladi (poyga sun'iy ravishda
  kafolatlanadi, tasodifga qolmaydi).
- **O'lchangan dalil:** **50 marta ketma-ket → 50/50 yashil.**

### 6.4 ✅ 7 ta yangi tashqi kalitda indeks yo'q edi — TUZATILDI
- **Qanday topildi:** yakuniy jonli sinovda yangi jadvallarning (`supplies`,
  `warehouse_transfers` va h.k.) FK ustunlari tekshirildi — 7 ta indekssiz qoldi.
- **Qanday tuzatildi:** yangi `04-database/sql/25-missing-fk-indexes.sql` +
  `02-indexes.sql`ga ham qo'shildi, ikkala bazaga qo'llandi.
- **O'lchangan dalil:** manager tekshirdi — `binokor_db`da indekssiz tashqi
  kalit soni **0**.

### 6.5 ✅ `binokor_test` "iflos" bo'lgani uchun integratsiya skripti eski bandlari mos kelmasdi — TUZATILDI
- **Qanday topildi:** yakuniy progon — yangi (D/E uchun) bo'limlar yashil,
  lekin umumiy natija **164/172** — farq eski bo'limlarda, qattiq kodlangan
  sonlar to'plangan test fixture'lariga mos kelmay qolgani sababli.
- **Qanday tuzatildi:** `binokor_test` toza qayta qurildi
  (DROP → CREATE → sxema → migratsiyalar → seed) va skriptdagi qattiq
  kodlangan sonlar **dinamik** tekshiruvlarga o'tkazildi.
- **O'lchangan dalil:** **174/174 — ketma-ket IKKI progonda ham.**

### 6.6 🆕 `seed.ts`da xuddi shu eskirgan entity bug'i (yo'l-yo'lakay topilgan)
- **Qanday topildi:** `ALL_ENTITIES` moslashtirilayotganda tekshirilgan —
  `seed.ts` ham eskirgan entity ro'yxatidan foydalanardi.
- **O'lchangan dalil:** `--force` bilan ishga tushirilganda qulardi.
- **Qanday tuzatildi:** `seed.ts` ham `ALL_ENTITIES`dan foydalanadigan qilindi.

### 6.7 🆕 `seed.ts` `order_number_counters`ni hech qachon to'ldirmagan (jiddiy, yo'l-yo'lakay topilgan)
- **Qanday topildi:** `binokor_test` toza qayta qurilganda — toza bazada
  birinchi haqiqiy API sotuvi seed qilingan sotuv raqami bilan to'qnashdi.
- **O'lchangan dalil:** bu nuqson **50 ta e2e testni yiqitardi** (`409`
  to'qnashuv xatosi bilan) — ya'ni DAT-03ning yillik hisoblagich yechimi
  to'g'ri ishlagan bo'lsa ham, **seed skripti uni backfill qilmagani**
  sababli toza o'rnatish amalda buzilgan edi.
- **Qanday tuzatildi:** `seed.ts` endi seed qilingan sotuvlar soniga mos
  `order_number_counters` yozuvini ham yaratadi.
- **O'lchangan dalil (keyin):** e2e **278/278**.
- **Nega muhim:** bu — SXEMA bo'limidagi "toza o'rnatish 215 xato bilan
  ishlamagan" (4.1-band) bilan bir xil turkumdagi nuqson — **toza o'rnatish
  retsepti haqiqatan oxirigacha sinalmaguncha**, bunday nuqsonlar ko'rinmaydi.

### 6.8 🆕 Integratsiya test skripti argumentsiz chaqirilganda qulardi (manager tuzatgan)
- **Qanday topildi:** manager skriptni argumentsiz ishga tushirib ko'rdi.
- **O'lchangan dalil:** `IndexError` bilan qulardi (JSON hisobot fayli
  argumenti majburiy deb kutilgan).
- **Qanday tuzatildi:** JSON hisobot fayli endi **ixtiyoriy**.

### 6.9 🆕 Integratsiya skripti o'zining lockout/rate-limit sinovlariga o'zi urilib qolardi (manager tuzatgan)
- **Qanday topildi:** manager skriptni qayta-qayta ishga tushirganda.
- **O'lchangan dalil:** skript **o'zi ishlatadigan** `sotuvchi@binokor.uz`
  hisobini lockout sinovida bloklab qo'yardi → 15 daqiqa ichida qayta
  yurgizish imkonsiz edi; shuningdek skript o'zining `POST /orders` rate
  limitiga (daqiqada 60) urilardi.
- **Qanday tuzatildi:** lockout sinovi uchun **bir martalik alohida hisob**
  yaratiladi (asosiy sinov hisobiga tegmaydi); rate-limit sinovi bo'limida
  429 kelganda kutib-qayta-urinish **o'chiriladi** (u yerda 429 aslida
  kutilgan natija).

### Yakuniy holat (2026-11-15, 14:40, manager o'lchadi)

| Band | Holat |
|---|---|
| 6.1 `v_stock_consistency` | ✅ tuzatildi va tasdiqlandi |
| 6.2 `fiscal:retry`/`audit:prune` | ✅ tuzatildi va amalda sinaldi |
| 6.3 flaky `fiscal-retry.e2e-spec.ts` | ✅ tuzatildi — 50/50 yashil |
| 6.4 7 ta FK indeksi | ✅ tuzatildi — indekssiz FK soni 0 |
| 6.5 `binokor_test` tozalash | ✅ tuzatildi — integratsiya testi 174/174 |
| 6.6 `seed.ts` entity bug'i | ✅ tuzatildi |
| 6.7 `seed.ts` `order_number_counters` to'ldirmasligi | ✅ tuzatildi — e2e 278/278 |
| 6.8 skript argumentsiz qulashi | ✅ tuzatildi |
| 6.9 skriptning o'zini-o'zi bloklashi | ✅ tuzatildi |

**Yakuniy o'lchov (2026-11-15, 14:40):** backend unit 175, e2e 278, build ✅;
frontend 186, build ✅; `integratsiya-test.py` **174/174** (2 marta ketma-ket);
migratsiyalar **25 ta**; `binokor_db` indekssiz FK **0**; `binokor_db`
**48/18/109 — o'zgarmagan**.

---

## 7. Dizayn-moslik audit (FIGMA-FIX, 2026-11-16) — ataylab chetlanish, nuqson emas

### 7.1 Ro'yxatdan o'tish sahifasida "Rol" va "Ombor" maydonlari yo'q
- **Qayerda:** dizayn-moslik auditi, 2026-11-16 — 12 freymni amaldagi frontend
  bilan token darajasida solishtirish.
- **Qanday topildi:** `02-royxatdan-otish.html` maketi (1-bosqich) va
  `LOYIHA-BRIEF.md` 7-bo'lim (02-sahifa izohi: "F.I.Sh, email, telefon, parol,
  rol") bilan `RegisterPage.tsx` solishtirildi — "Rol" va "Ombor" maydonlari
  kodda yo'qligi aniqlandi.
- **Bu nuqson EMAS:** SEC-01 bo'yicha ataylab olib tashlangan — mijoz
  ro'yxatdan o'tishda o'ziga rol tanlab (masalan ADMIN) ololmasligi uchun; rol
  har doim serverda belgilanadi va production muhitda yangi hisob ADMIN
  tasdig'ini kutadi. Xuddi shu xavfsizlik qarori oldinroq ham (SEC-01 vazifasi
  doirasida) qabul qilingan va qayta tasdiqlangan.
- **Qaror:** kod **o'zgartirilmadi** (xavfsizlik qarori to'g'ri), freym fayli
  (1-bosqich tarixiy deliverable) **o'zgartirilmadi** — faqat shu yozuv va
  `docs/LOYIHA-BRIEF.md` 12.1-bo'limida hujjatlashtirildi.

### 7.2 Profil sahifasida xodimning "Ombor" (uy-ombori) selecti yo'q
- **Qayerda:** dizayn-moslik auditi, 2026-11-16.
- **Qanday topildi:** `03-backend/src/database/entities/user.entity.ts`
  tekshirildi — `users` jadvalida xodimning "uy-ombori"ni bildiradigan
  maydon **umuman yo'q** (faqat teskari bog'lanish `managed_warehouses` —
  ombor qaysi foydalanuvchi tomonidan boshqarilishini bildiradi, aksincha
  emas).
- **Nega kod o'zgartirilmadi:** yangi maydon ma'lumotlar modeliga o'zgarish
  (yangi ustun/migratsiya) talab qiladi — bu FIGMA-FIX doirasidan
  (`02-frontend/**`, `docs/**`) tashqarida va ayni paytda MT agenti
  backend/DB'da faol ishlagani uchun **tegilmadi**.
- **Qaror:** backlog sifatida `docs/KELGUSI-BOSQICH.md`ga qo'shildi.

---

## 8. Sahifalash barqarorligi (PAG-01, 2026-11-23)

### 8.1 Unikal bo'lmagan `ORDER BY` — sahifalar orasida qator takrorlanishi/yo'qolishi

- **Qayerda:** `GET /products` sahifalashini jonli serverda tekshirish
  (2026-11-23). Frontend tomonidagi to'rtta sahifalash nuqsoni
  (`fix(mahsulotlar): sahifalashdagi to'rtta nuqson`) tuzatilgandan keyin
  backend so'rovining O'ZI qayta o'qildi.
- **Qanday topildi:** `ProductsService.buildBaseQuery`
  oxiridagi YAKKA ustunli saralash: `qb.orderBy('p.' + sortColumn, ...)`
  (standart `created_at`), sahifa esa alohida `qb.offset(dto.skip)
  .limit(dto.limit ?? 20)`. Saralash ustuni unikal emas, ya'ni har bir
  sahifa ALOHIDA `ORDER BY ... LIMIT ... OFFSET` so'rovi bo'lib, teng
  kalitli qatorlarni boshqa-boshqa tartibda ko'rishi mumkin.
- **O'lchangan dalil (jonli `binokor_db`):**
  ```sql
  SELECT count(*), count(DISTINCT created_at) FROM products;  -- 48, 37
  ```
  ya'ni 11 qator boshqa qator bilan bir xil `created_at`ga ega (bitta
  tamg'ada 3 tagacha qator). 5 sahifa qo'lda aylanib chiqilganda 48 ta
  unikal `id` chiqdi — reja tasodifan barqaror bo'lgani uchun nuqson
  HOZIRCHA ko'rinmaydi, ya'ni **latent**.
  `binokor_test`da nuqson ATAYLAB qayta tiklandi (40 mahsulot, faqat 8 ta
  aniq `created_at`, sahifa o'lchami 7, sahifalar ORASIDA `UPDATE` — MVCC
  qatorning yangi versiyasini jadval oxiriga yozadi, `Sort` boshqa kirish
  tartibini ko'radi):
  ```
  TIEBREAKER YO'Q:  jami=40 unikal=38 takroriy=2   (3/3 urinish)
  TIEBREAKER BOR:   jami=40 unikal=40 takroriy=0   (3/3 urinish)
  ```
  Ya'ni 2 mahsulot IKKI sahifada, 2 tasi esa HECH QAYSI sahifada emas.
- **Qanday tuzatildi:** yagona qoida `common/pagination-order.util.ts` →
  `addStableOrder(qb, '<alias>.id', order)` — birlamchi saralash ustuni va
  YO'NALISHI o'zgarmaydi, `id` FAQAT tenglikni ajratadi. 14 ta xizmat
  faylidagi BARCHA sahifalanadigan so'rovga qo'llandi (`products`,
  `stock`, `stock-movements`, `orders`, `customers`, `categories`,
  `suppliers`, `supplies`, `users`, `warehouses`, `warehouse-transfers`,
  `cash-shifts`, `audit-logs`) va `reports` dagi "top-N" (`LIMIT`)
  so'rovlariga.
- **Yo'l-yo'lakay topilgan ikkinchi nuqson (tuzatishning O'ZIDA):** TypeORM
  `addOrderBy(sort, order)` ichida `orderBys[sort] = order` — mavjud ustun
  uchun QO'SHMAYDI, USTIDAN YOZADI. `products`/`stock`/`users`/
  `suppliers`/`categories`da `sortBy=id` ruxsat etilgani uchun himoyasiz
  `addOrderBy('p.id', 'ASC')` `?sortBy=id&sortOrder=DESC` so'rovini jim
  `ASC` ga aylantirib qo'yardi. Shuning uchun tuzatish to'g'ridan-to'g'ri
  `addOrderBy` emas, himoyalangan `addStableOrder` orqali.
- **Tasdiq:** `products/pagination-stability.spec.ts` — teng `created_at`li
  fixture bo'ylab barcha sahifalar aylanib chiqiladi va birlashma har bir
  `id`ni ANIQ BIR MARTA o'z ichiga olishi tekshiriladi. Tuzatish vaqtincha
  olib tashlanganda 3 ta test yiqildi (`unikal=37/40`, `39/40`, `39/40`).
  `common/pagination-order.util.spec.ts` — yordamchining o'zi
  (yo'nalishni ustidan yozmasligi) + MT-08 uslubidagi **statik darvoza**:
  `.orderBy(` va sahifalash bir faylda uchrasa, barqaror ikkinchi kalit
  ham bo'lishi SHART (darvoza tuzatishdan oldingi 14 faylning
  HAMMASINI topadi).

---

## 9. Tashqi kod ko'rigi (2026-12-18) — da'vo → tekshiruv → isbot → tuzatish

> **Manba:** foydalanuvchi keltirgan "frontend ↔ backend uzilishlari" ro'yxati. Har bir da'vo
> avval KODDA tekshirildi; tasdiqlanganiga avval YIQILADIGAN test yozildi (isbot), keyin
> tuzatildi. Natija: 18 ta da'vo tasdiqlandi va tuzatildi, 1 tasi qisman noto'g'ri chiqdi,
> qolganlari nuqson emas (imkoniyat yetishmasligi / ataylab qaror) yoki ochiq qoldi.

### 9.1 Tasdiqlangan va tuzatilgan

| # | Da'vo | Isbot (tuzatishdan OLDIN) | Tuzatish |
|---|---|---|---|
| 1 | `POST /users` parolni yubormaydi | `UsersPage.test.tsx` "sends the password" va "rejects a password the backend would reject" — yiqildi (frontendda 6 ta yangi test tuzatishdan oldin yiqildi: 1, 4, 5, 8, 10-bandlar) | forma `password` yuboradi; qoida backend bilan bir xil (8+ belgi, harf va raqam; oldin 6) |
| 2 | 0 so'm to'lovli (to'liq nasiya) sotuv 400 | backend `@IsPositive()` + frontend `payment` ni har doim yuborishi (kod) | `order-payment.ts`: `amount <= 0` bo'lsa `payment` yuborilmaydi; `order-payment.test.ts` |
| 3 | Superadmin foydalanuvchi forması `''` yuboradi | `@IsOptional()` faqat `undefined/null` ni o'tkazadi, `@Matches` `''` ni rad etadi (kod) | `withoutBlanks()` (create+update); `without-blanks.test.ts` |
| 4 | Sahifa yangilanganda `GET /auth/me` 401 da refresh qilinmaydi | `api.refresh.test.ts` "refreshes the token and retries GET /auth/me" — yiqildi | faqat token endpointlari (`login/register/refresh/select-store/logout`) istisno |
| 5 | `logout()` keshni tozalamaydi | `auth.store.test.ts` "clears the query cache" — yiqildi | `queryClient.clear()` |
| 6 | Bekor sotuvda `payments[].type` yo'q | `orders.e2e-spec.ts` (QAYTARISH) — `[undefined, undefined]` | `toDetail()` va `PaymentDetail` ga `type` |
| 7 | 7 xil audit yozuvi (PRICE_OVERRIDE, DEBT_LIMIT_OVERRIDE, DELIVERY_*, PURCHASE_PRICE_UPDATED, CUSTOMER_ANONYMIZED, FISCAL_*) `store_id = NULL` (do'kon ADMINiga ko'rinmaydi) | `orders.e2e-spec.ts` PRICE_OVERRIDE `store_id` — `null` edi | `AuditLogsService.record()` aniq berilmagan bo'lsa tenant kontekstidan oladi (bitta joyda, barcha chaqiruvchilar uchun); kontekstsiz fon-job yozuvlari avvalgidek `NULL` |
| 8 | Karta to'lovidan keyin `store_restricted` yangilanmaydi | `['auth']` TanStack kaliti hech narsani yangilamaydi (holat Zustandda) | `refreshUser()`; `auth.store.test.ts` |
| 9 | Tezkor mijozda YURIDIK tanlansa 400 (INN yo'q) | `customer.dto.ts` INN ni majburiy qiladi, modalda maydon yo'q (kod) | INN maydoni va 9 raqam tekshiruvi |
| 10 | `/superadmin` mehmonni `/login` ga yo'naltirmaydi | `guards.test.tsx` — yiqildi | `RequireRole` mehmonni `/login` ga yo'naltiradi |
| 11 | Ko'p-birlikli sotuv tafsilotida birlik noto'g'ri | `item.quantity` tanlangan birlikda, ko'rsatish esa bazaviy birlik (kod) | `item.unit ?? product.unit` |
| 12 | Ombor CSV da `warehouse_id === 1/2/3` | `stock.csv.test.ts` | ustunlar ma'lumotdagi omborlardan quriladi (`stock.csv.ts`) |
| 13 | `warehouseId=abc` → 500 | `input-validation.e2e-spec.ts` — 500 | `BadRequestException` (400) |
| 14 | `GET /orders?from=abc` → 500 | shu fayl — 500 | `@IsDateString()` |
| 15 | `ReportsPage` `YAxis width=56` | kod (Dashboard da 76 ga tuzatilgan edi) | 76 |
| 16 | `ProductsPage` har qanday 409 ni `sku` ga yozadi | kod | `product-conflict.ts`: tarif limiti → toast, shtrix-kod → `barcode`, aks holda `sku` |
| 17 | SQL view'lar `security_invoker`siz — RLS aylanib o'tiladi | `rls-views.e2e-spec.ts`: begona tenant kontekstida `v_stock_overview=315`, `v_top_products=56` qator ko'rindi | migratsiya `34`, `03-views.sql` `WITH (security_invoker = true)`; test yashil |
| 18 | `ARCHITECTURE.md` "Docker/Nginx/CI yo'q" | Dockerfile, `docker-compose.yml`, `nginx.conf`, `ci.yml` mavjud | matn to'g'rilandi |

### 9.2 Qisman noto'g'ri
- `GET /suppliers/:id/statement?from=abc` **500 bermaydi** — **200** qaytaradi va noto'g'ri sanani jim qabul qiladi (isbot: test 200 oldi). Baribir nuqson (jim noto'g'ri natija), shuning uchun `YYYY-MM-DD` tekshiruvi qo'shildi.

### 9.3 Ochiq qoldi (qaror/hajm talab qiladi)
- **"Barcha qurilmalardan chiqish" aslida chiqarmaydi:** `POST /auth/logout` stateless (`{ success: true }`), tokenlar serverda bekor qilinmaydi. Haqiqiy tuzatish — `users.token_version` ustuni + JWT da tekshiruv (migratsiya, auth zanjiri) — alohida vazifa.
- `?isActive=` kabi bo'sh query qiymatlarning `false/0` ga aylanishi: tekshirilmadi.

### 9.4 Nuqson emas
- **`JwtStrategy.validate` har so'rovda ~5 so'rov:** ataylab — ruxsat va obuna o'zgarishi darhol kuchga kirishi uchun (ADR-9). Yuklama oshsa qisqa TTL kesh qo'shiladi; hozir o'lchangan muammo yo'q.
- **Backendda bor, UI'da yo'q imkoniyatlar** (`/warehouses` CRUD, `customers/:id/anonymize`, `/fiscal/offline-warnings` hooki, `/reports/stock`, `/reports/top-products`): bu yetishmayotgan funksiya, xato emas — `docs/KELGUSI-BOSQICH.md` ga mos.
- **MSW mock qamrovi** (`PATCH /auth/me`, `change-password`, `select-store`, superadmin endpointlari) va **stub tugmalar** (Inventarizatsiya, Qoralama saqlash, Oxirgi 30 kun, versiya matni): ma'lum; mock faqat dev rejimida, prod buildda yo'q.

## Xulosa — nima bu ro'yxat ko'rsatadi

25 ta rejalashtirilgan vazifadan tashqari, **ko'p-bosqichli ko'rik jarayonining o'zi**
kamida **20+ qo'shimcha real nuqsonni** topdi — ularning aksariyati **faqat haqiqiy
parallel yuklama sinovlari** (10 parallel sotuv, 8 parallel qabul, 5 parallel bekor
qilish) bilan ochildi, oddiy "ishlaydi/ishlamaydi" testi ularni hech qachon
ko'rsatmasdi. Bu — dasturiy ta'minotning **evolyutsiyasi** mavzusining amaliy
isboti: kod "tugagandan keyin" ham, ko'rik davomida sifat sezilarli darajada
oshib boraveradi, agar har bosqichda **o'lchash va tasdiqlash** majburiy bo'lsa.

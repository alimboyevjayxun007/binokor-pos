# BINOKOR — ish holati va navbat (manager yuritadi)

Oxirgi yangilanish: 2026-11-11, 15:30

## Jamoa
- **Manager (Opus 5):** umumiy boshqaruv, har bir bo'lim natijasini qabul qilish.
- **Ishchi agent (Sonnet 5):** bo'lim kodini yozadi.
- **Nachalnik agent (Sonnet 5):** ishchi kodini ko'rib chiqadi va nuqsonlarni tuzatadi.
- **Soha mutaxassisi (Sonnet 5):** `ACCEPTANCE.md` bo'yicha qabul tekshiruvi (faqat hisobot, kod yozmaydi).
- **Tester (Sonnet 5):** testlarni yozadi/yuritadi (backend unit+e2e, frontend vitest, `04-database/testlar/integratsiya-test.py`).
- **Hujjatlashtiruvchi (Sonnet 5):** eng oxirida barcha hujjatlarni yangilaydi.
- **Frontend/UI-UX mutaxassisi (Sonnet 5):** jonli tizimda ekranni 100% o'lchamda, barcha
  sahifalarni va 4 rolni ko'zdan kechiradi, Figma maketlariga moslikni tekshiradi; kod
  yozmaydi, faqat managerga hisobot beradi (foydalanuvchi talabi bilan qo'shilgan).

> Izoh: "Sonnet 5.5" nomli model yo'q — eng yangi Sonnet bu Sonnet 5. Manager Opus 5 da.

## Bo'limlar va navbat
| Bo'lim | Mazmun | Holati |
|---|---|---|
| **A** | Real (production) rejim: MSW faqat dev, prod konfiguratsiya, helmet/Swagger, SYS-01 rate limit | 🟢 nachalnik ko'rigidan o'tdi (3 nuqson tuzatildi) |
| **A+/A++** | SYS-02 `old_value`/`new_value` + mutaxassis auditidagi 5 band | 🟢 nachalnik ko'rigidan o'tdi — **A bo'limi to'liq yopildi** |
| **B1** | Backend RBAC/PII: SEC-02, SEC-03, SEC-04, mijoz PII niqoblash, anonimlashtirish, `reports/top-products` | 🟢 nachalnik ko'rigidan o'tdi (3 maxfiylik teshigi yopildi) |
| **B2** | SEC-01 (prod register + frontend regress), SEC-05 phantom UI, `/privacy` sahifasi, xodim ma'lumot eksporti | 🟢 nachalnik ko'rigidan o'tdi |
| **B3** | Qabul auditi tuzatishlari: `customers` rol teshigi, kutayotgan hisoblar UI si | 🟢 nachalnik ko'rigidan o'tdi |
| **C** | Ma'lumot/algoritm: DAT-01..05 + saralash cheklovi + e2e izolyatsiyasi + dashboard chegaralari | 🟢 nachalnik ko'rigidan o'tdi (KPI teshigi yopildi) |
| **T** | Tester: jonli server + `integratsiya-test.py` (A/B/C) | 🟢 100/100 tekshiruv o'tdi |
| **D1** | RET-01 birliklar, RET-02 narx darajalari, RET-03 qarz limiti, RET-04 FIFO to'lov, RET-08 pul qaytarish | 🟢 nachalnik ko'rigidan o'tdi (**3 poyga holati tuzatildi**) |
| **D2** | RET-05 ta'minotchi qarzi, RET-06 filiallararo ko'chirish, RET-07 musbat korreksiya | 🟢 nachalnik ko'rigidan o'tdi (**kritik poyga tuzatildi**) |
| **D3** | Yetkazishga tayinlash + audit jurnalining jim yo'qolishini yopish | 🟢 bajarildi, ko'rik navbatida |
| **E2** | POS-04 MXIK/QQS, POS-05 onlayn-NKM adapteri | 🟢 bajarildi (4 ochiq band E1 ga o'tdi) |
| **E1/E2** | POS-01..05 to'liq | 🟢 nachalnik ko'rigidan o'tdi (**4 nuqson tuzatildi**) |
| **DE-QABUL** | D va E bo'limlari soha mutaxassisi qabul auditi | 🟢 audit tugadi — "shartli tayyor" |
| **DE-FIX** | Chek rekvizitlari, B2B QQS, narx audit izi, limit override | 🟢 4 band bajarildi |
| **SXEMA** | `01-schema.sql` to'liqligi + toza o'rnatish sinovi | 🟢 bajarildi (**toza o'rnatish buzuq edi — tuzatildi**) |
| **T2** | Yakuniy jonli tester: D va E (15 band) + integratsiya skripti | 🟢 13/15 band tasdiqlandi, **5 nuqson topildi** |
| **UX** | Frontend/UI-UX soha mutaxassisi auditi: jonli tizim, 100% o'lcham, 4 rol, Figma | 🟢 audit tugadi (3🔴 + 2🟡 topildi) |
| **UX-FIX** | Auditdan chiqqan 3🔴 + 2🟡 + 1🔵 nuqson | 🟢 hammasi tuzatildi |
| **H** | Hujjatlashtirish | 🟢 to'liq yopildi — ochiq band qolmadi |
| **YAKUNIY-FIX** | Testerdan chiqqan 5 nuqson | 🟢 hammasi tuzatildi va **amalda tasdiqlandi** |

Bo'limlar asosan **ketma-ket** bajariladi — bir xil fayllarni (entity, sxema, servis)
o'zgartirgani uchun. Istisno: fayllar doirasi kesishmasa parallel ishlatiladi
(masalan A ko'rigi backend `config/auth/audit` fayllarida, B1 esa
`products/suppliers/orders/customers/reports` fayllarida — to'qnashmaydi).

## A bo'limi — qayerda to'xtadi (2026-11-11)
Ishchi agent ulanish uzilishi va keyin `exit 137` (jarayon o'ldirildi) sababli yakuniy
hisobot bermay to'xtadi. To'xtagan qadami: `configuration.ts` dagi haqiqiy nuqsonni
(`nodeEnv`/`isProd` faktoriya tashqarisida hisoblanib "muzlab" qolishi) tuzatgandan keyin
`production-config.e2e-spec.ts` ni qayta yuritish edi.

**Manager tomonidan 2026-11-11 15:26–15:28 da qayta o'lchandi — hammasi yashil:**
- `03-backend`: `tsc --noEmit` 0 xato; `npm test` 7 fayl / **63 test** o'tdi;
  `DB_NAME=binokor_test npm run test:e2e` 4 fayl / **28 test** o'tdi; `npm run build` ok.
- `02-frontend`: `tsc -b` 0 xato; `vitest run` 5 fayl / **38 test** o'tdi; `npm run build` ok.
- Prod buildda mock yo'q: `grep -rl setupWorker dist/` → **0** fayl.

A bo'limida yozilgan narsalar (ishchi daraxtda, commit qilinmagan):
- Backend: `src/config/{validation,configuration}.ts` + `validation.spec.ts`, `src/main.ts`
  (helmet, Swagger faqat yoqilganda), `modules/auth/login-attempts.service.ts` (+spec),
  `modules/audit-logs/*` (service, controller, interceptor, module, audited-throttler.guard),
  `database/entities/audit-log.entity.ts`, `app.module.ts` (ThrottlerModule), `.env.example`.
- Testlar: `test/production-config.e2e-spec.ts`, `test/throttler.e2e-spec.ts`, `test/audit-log.e2e-spec.ts`.
- DB: `04-database/sql/04-audit-log.sql`, `01-schema.sql`, `testlar/integratsiya-test.py`.
- Frontend: `main.tsx`, `shared/lib/api.ts`, `vite.config.ts`, `.env.example`, `AppLayout.tsx`
  (+test), `features/audit-logs/*`, `router.tsx`, `LoginPage.tsx` (+test), `ProfilePage.tsx`.

**A uchun qolgan ishlar:** nachalnik ko'rib chiqishi → soha mutaxassisi qabul tekshiruvi →
tester (shu jumladan `integratsiya-test.py` real backend bilan).

## Qoidalar (o'zgarmaydi)
- `binokor_db` ma'lumotlari o'chirilmaydi; testlar `binokor_test` da.
- Git commit/push qilinmaydi — hamma narsa ishchi daraxtda qoladi.
- Yiqilgan test yashirilmaydi/skip qilinmaydi.


## A bo'limi nachalnik ko'rigi natijasi (2026-11-11, 15:50)
Tuzatilgan 3 nuqson:
1. `02-frontend/.env.production` fayli yo'q edi (ACCEPTANCE A-1 talab qiladi) — yaratildi
   (`VITE_USE_MOCK=false`).
2. `AuditLogsPage.tsx` — `useEffect` ichida `setPage(1)` (lint ogohlantirishi + repodagi
   boshqa sahifalar uslubiga zid) — `onChange` ga ko'chirildi.
3. `audit-log.e2e-spec.ts` — ACCEPTANCE talab qilgan "narx o'zgarishi → audit yozuvi"
   testi yo'q edi — qo'shildi (e2e 28 → 29 test).

Ko'rikdan keyingi o'lchov: backend `tsc` 0, `lint` toza, unit 63 test, e2e 29 test,
build ok; frontend `tsc` 0, 38 test, `lint` toza, build ok, `dist/` da mock yo'q.

**Manager qarori (SYS-02 sxemasi):** nachalnik `old_value`/`new_value` yo'qligini
(faqat `summary TEXT`) funksional kamchilik deb qayd etdi va qarorni menga qoldirdi.
`PROBLEM_FIX_27_10_2026.md` [SYS-02] va `ACCEPTANCE.md` ikkisi ham `old_value`/`new_value`
ni aniq talab qiladi, "kim narxni X dan Y ga o'zgartirdi" esa jurnalning asosiy maqsadi —
shuning uchun **to'liq bajarilsin** deb qaror qildim (A+ qatori). Qo'shimcha talab:
mutatsion so'rovlarda audit yozuvi javobdan oldin `await` qilinadi (yozuv yo'qolmasligi
uchun), `GET` lar uchun tezlik saqlanadi.


## A+ (SYS-02 old_value/new_value) — bajarildi (2026-11-11, 16:20)
- Migratsiya `04-database/sql/06-audit-old-new.sql` (idempotent) — `binokor_db` va
  `binokor_test` ga qo'llandi; `01-schema.sql` moslashtirildi.
- `audit.interceptor.ts` endi yozuvni handler'dan **oldin va keyin** bazadan o'qib
  (`audit-entity-registry.ts` xaritasi orqali) faqat **o'zgargan maydonlarni** yozadi.
  CREATE → `old_value=null`; DELETE → `new_value=null`; o'zgarish bo'lmasa — ikkisi ham `null`.
- Maxfiy maydonlar substring bo'yicha rekursiv tozalanadi (`password*`, `*token*`, `*secret*`).
- Mutatsion so'rovlarda audit yozuvi javobdan **oldin** `await` qilinadi; audit xatosi
  asosiy amalni buzmaydi. `GET` lar auditlanmaydi (tezlik).
- Frontend: "O'zgarish" ustuni `eski → yangi` ko'rinishida.
- Testlar: backend unit 67/67; `audit-log.e2e-spec.ts` 12/12; frontend 40/40.

### ⚠️ Hal qilinishi kerak: e2e testlar o'zaro ta'siri
To'liq `DB_NAME=binokor_test npm run test:e2e` svitasida 111 testdan 2 tasi yiqildi
(`orders.e2e-spec.ts` → `POST /orders` 409). Alohida yurgizilganda 16/16 o'tadi. Sabab:
spec-fayllar bir xil `binokor_test` bazasini bo'lishadi va qoldiq/holat poygasi yuzaga
keladi (cross-file pollution). **Bu yashiriladigan narsa emas** — tester/nachalnik
bo'limida test izolyatsiyasi (har bir spec o'z ma'lumotini yaratadi yoki ketma-ket
yuritiladi) sifatida tuzatiladi.


## A bo'limi soha mutaxassisi auditi (2026-11-11, 16:13)
A-1, A-2, SYS-01 — **to'liq bajarilgan** (kod, test va bazadagi haqiqiy holat mos).
SYS-02 — asosan bajarilgan. Xulosa: "shartli tayyor". Topilgan 5 kamchilik (hammasi
tuzatishga qabul qilindi — **A++ vazifasi**):

1. **SYS-02 birlashtirilgan indeks yo'q** — bazada `(entity, entity_id)` va `(created_at)`
   alohida, ACCEPTANCE esa `(entity_type, entity_id, created_at)` ni majburiy deb yozgan.
   Yechim: yangi migratsiya `07-...sql` + ikkala bazaga qo'llash.
2. **`GET /audit-logs` da `entity_id` filtri yo'q** — "aynan shu mahsulot (ID=42) tarixi"
   so'rovini qilib bo'lmaydi. Yechim: DTO + servis + frontend filtri.
3. **Rate limit real do'kon uchun tig'iz** — `AUTH_THROTTLE_LIMIT=10/60s` IP bo'yicha
   hisoblanadi; bitta Wi-Fi ortida 3-5 kassir ishga tushsa 429 ga tez yetadi. Yechim:
   IP limitini bo'shatish (~30/60s) va qattiq cheklovni email bo'yicha lockout'ga qoldirish.
4. **`NODE_ENV=production` unutilsa tizim jim ishlab ketadi** — barcha prod himoyalari
   (DB_SYNCHRONIZE taqiqi, kuchli JWT, Swagger yopilishi, register auto-activate) faqat
   shu o'zgaruvchi to'g'ri bo'lsa ishlaydi, `.env.example` da esa `development` yozilgan.
   Yechim: ishga tushishda aniq ogohlantirish + `npm run prod:check` tekshirgich + checklist.
5. **Audit jurnali saqlash muddati siyosati yo'q** (O'RQ-547) — jadval cheksiz o'sadi va IP,
   xodim ID, o'zgargan qiymatlarni muddatsiz saqlaydi. Yechim: `AUDIT_RETENTION_DAYS`
   (tavsiya 1095 kun = 3 yil, buxgalteriya hujjatlari muddati bilan uyg'un) + tozalash
   skripti + maxfiylik siyosati sahifasida shu muddat yozilishi.

**A++ holati:** 🟢 5 bandning hammasi bajarildi (2026-11-12, 14:25) — pastga qarang.

## Sessiya to'xtab turgani haqida (2026-11-11, 16:14 → 22:45)
Sessiya ~6.5 soat pauzada bo'ldi (fayllarga yozuv to'xtadi). 22:45 da B2 ishchi agenti va
B1 nachalnik agenti ikkisi ham **o'z-o'zidan davom etdi** — ish yo'qolmadi.


## B1 nachalnik ko'rigi natijasi (2026-11-11, 22:55)
Ishchi agent niqoblashni asosiy endpointlarda to'g'ri qilgan, lekin **3 ta chetlab o'tish
yo'li** qolgan edi — hammasi topildi va yopildi:

1. **`GET`/`POST /stock-movements` ichidagi `product` to'liq entity qaytarardi** →
   OMBORCHI/SOTUVCHI har bir mahsulotning **kelish narxini** bemalol o'qiy olardi.
   Yechim: mahsulot har doim `{id,name,sku,unit}` gacha qisqartiriladi
   (`orders.service.ts` dagi `ProductBrief` naqshi bilan bir xil).
2. **`GET /orders/:id` ichidagi `customer.phone` OMBORCHI uchun niqoblanmagan edi** —
   ro'yxatda ko'rinmaydigan telefon sotuv tafsilotida ochiq edi. Yechim: yangi yagona
   qoida `common/customer-pii.util.ts` → `canSeeCustomerContact(role)`.
3. **`GET /reports/dashboard` → `recent_orders` xom entity qaytarardi** → mijoz
   telefon/email/manzil/INN si **barcha rollarga** (dashboard 4 rol uchun ochiq) sizib
   chiqardi. Yechim: `DashboardRecentOrder` qisqartirilgan tipi + bir xil PII qoidasi.

Tasdiqlandi: `CUSTOMER_ANONYMIZED` audit yozuvi haqiqatan bazaga yoziladi (test bazadan
to'g'ridan-to'g'ri o'qib tekshiradi).

O'lchov: backend `tsc` 0, lint toza, unit 67 test, **e2e 11 fayl / 126 test** — 3 marta
ketma-ket yashil, build ok. `binokor_db` ga tegilmadi.

**C bo'limiga o'tkazilgan 2 band:** (a) `sortBy=purchase_price` OMBORCHI/SOTUVCHI uchun ham
ruxsat etilgan — saralash tartibi orqali nisbiy narxni xulosa qilish mumkin; (b) to'liq
e2e svitada SKU to'qnashuvi tufayli kamdan-kam flaky yiqilish — fixture'lar noyob
bo'lishi bilan tuzatiladi (retry bilan yashirish emas).


## B2 bajarildi (2026-11-11, 23:05)
- **SEC-01:** `AUTH_PUBLIC_REGISTER_AUTO_ACTIVATE` bayrog'i (prod'da Joi majburan `false`),
  `register()` prod'da `is_active:false` + token qaytarmaydi, javob `{pending:true, message}`;
  frontendda `role` maydoni butunlay olib tashlandi (ro'yxatdan o'tish 400 xatosi tuzatildi),
  rozilik checkboxi `/privacy` ga bog'landi va belgilanmaguncha tugma o'chiq.
- **SEC-05:** ACCEPTANCE jadvalining **barcha 9 qatori** bajarildi (mahsulot tugmalari, CSV
  to'liq/qisqa, "Narxlar" bloki, ombor harakati formasi, "Yangi sotuv", status/bekor qilish,
  to'lov/chop etish, moliyaviy KPI, sidebar). Rol har doim render vaqtida `useAuth()` dan.
- **Maxfiylik siyosati:** yangi `src/features/legal/PrivacyPage.tsx` (8 bandli, O'RQ-547).
- **Xodim eksporti:** `GET /auth/me/export` + Profil sahifasidagi tugma.
- Yo'l-yo'lakay tuzatilgan nuqson: `ProfilePage.tsx` da hook tartibi xatosi
  ("Rendered fewer hooks") — eksport mutatsiyasi `if (!user) return null` dan oldinga ko'chirildi.
- O'lchov: frontend `tsc` 0, **84 test** (13 fayl), build ok; backend `tsc` 0, lint toza,
  67 unit, **126 e2e**, build ok.


## B bo'limi soha mutaxassisi qabul auditi (2026-11-11, 23:15)
Ruxsat matritsasining ~30 qatori qatorma-qator tekshirildi. B1 nachalnigi yopgan 3 teshik
tasdiqlandi; qo'shimcha chetlab o'tish yo'llari (`orders` ichidagi `product`/`user`,
`reports` dagi `top_customers`, `product.supplier`, frontend CSV eksportlari) tekshirilib
**xavfsiz** deb topildi. Xulosa: "shartli tayyor". Topilgan 3 band:

1. **🔴 HAQIQIY TESHIK — `POST /customers` va `PATCH /customers/:id` da `@Roles` yo'q** →
   OMBORCHI mijoz yaratishi va mavjud mijoz ma'lumotini (telefon, manzil, INN) o'zgartirishi
   mumkin. Matritsa esa OMBORCHI uchun ❌ talab qiladi. **B3 ga topshirildi** + butun backend
   bo'ylab `@Roles` siz qolgan mutatsion endpointlarni qidirish vazifasi bilan.
2. **🟡 SEC-01 amaliyotda ishlamaydi** — prod'da yangi hisob `is_active=false` bilan kutadi,
   lekin ADMIN uni UI da ko'rmaydi (`UsersPage.tsx` da holat filtri va bildirishnoma yo'q)
   → xodim kutib qolib ketadi. **B3 ga topshirildi** (filtr + badge + bir bosishda faollashtirish).
3. **🟡 Dashboard "o'z sotuvi" da'vosi yolg'on** — `monthly_sales` foydalanuvchi filtrisiz
   hisoblanadi, ya'ni SOTUVCHI butun do'kon aylanmasini ko'radi, hujjat esa "🔶 o'z sotuvi"
   deb yozgan. **C agentiga qo'shildi** (u ayni paytda `reports.service.ts` da ishlayapti).

**Kelgusi bosqichga o'tkazilgan band (D bo'limi):** omborchidan mijoz telefoni/manzili
to'g'ri yashirildi, lekin real do'konda tovarni **aynan omborchi/haydovchi** yetkazadi va
unga manzil kerak. Hozir "yetkazishga tayinlash" tushunchasi umuman yo'q. To'g'ri yechim —
buyurtmaga yetkazuvchini tayinlash va **faqat shu buyurtma doirasida** manzil+telefonni
ochish. D bo'limi (RET) ish buyrug'iga kiritiladi.

## Sessiya limiti uzilishi (2026-11-11 23:26 → 2026-11-12 14:18)
Uchala agent (C, A++, B3) bir vaqtda sessiya limitiga urilib to'xtadi. Manager ishchi
daraxtni tekshirdi — **buzilgan joy yo'q**: backend `tsc` 0 xato, frontend `tsc` 0 xato,
backend unit `8 fayl / 89 test` yashil (ilgari 67 edi — uchala agent ham test qo'shgan).
Limit tiklangach uchalasi ham to'xtagan joyidan davom ettirildi.


## A++ bajarildi (2026-11-12, 14:25)
1. **Audit indeksi:** `07-audit-index.sql` — eski 2-ustunli indeks o'rniga
   `(entity, entity_id, created_at DESC)`; ikkala bazaga qo'llandi, entity dekoratori ham moslashtirildi.
2. **`entity_id` filtri:** DTO + servis (SQL darajasida, yangi indeksdan foydalanadi) +
   frontendda "Yozuv ID" filtri + mock handler.
3. **Rate limit:** `AUTH_THROTTLE_LIMIT` 10 → **30** (IP bo'yicha hisoblangani uchun
   bo'shatildi); email lockout (5 xato → 15 daqiqa) **o'zgarmadi**. Yangi test
   `rate-limit-shared-ip.e2e-spec.ts` — bitta IP dan 4 xodim login qiladi, hech biri bloklanmaydi.
4. **`NODE_ENV` xavfi:** `main.ts` da ishga tushishda ogohlantirish (sozlamalar real serverga
   o'xshasa-yu `NODE_ENV!=='production'` bo'lsa) + `npm run prod:check` (mavjud Joi sxemasini
   qayta ishlatadi) + `.env.example` boshida 8 bandli chiqarish checklisti.
   Haqiqiy sinov: joriy dev `.env` uchun **to'g'ri ravishda "mos kelmaydi"** deb chiqdi (chiqish kodi 1).
5. **Saqlash muddati:** `AUDIT_RETENTION_DAYS` (min 30, standart **1095 kun = 3 yil**) +
   `npm run audit:prune` skripti (yangi kutubxonasiz, tashqi cron uchun) + maxfiylik siyosati
   sahifasining "Saqlash muddati" bandiga audit jurnali haqida paragraf.
   Haqiqiy sinov `binokor_test` da: 2000 kunlik yozuv o'chdi, yangisi qoldi.

O'lchov: backend `tsc` 0, lint toza, unit **89 test**, build ok; A++ ning o'z e2e fayllari
**7 fayl / 47 test** yashil; frontend o'z fayllari **2 fayl / 18 test** yashil.
`binokor_db`: 48 mahsulot / 18 mijoz / 109 sotuv — ishdan oldin va keyin **aynan bir xil**.


## B3 bajarildi (2026-11-12, 14:40)
1. **`customers` teshigi yopildi:** `POST /customers` va `PATCH /customers/:id` →
   `@Roles(ADMIN, MENEJER, SOTUVCHI)` (OMBORCHI chiqarildi). 8 ta yangi e2e test.
2. **Butun backend auditi:** har bir controllerdagi har bir mutatsion endpoint tekshirildi —
   `users`, `categories`, `suppliers`, `products`, `warehouses`, `orders`, `stock-movements`,
   `audit-logs`, `auth` — hammasida `@Roles` (yoki ataylab ochiq) to'g'ri. **`customers`
   yagona teshik ekan**, boshqa modullarda yo'q.
3. **Kutayotgan hisoblar UI si:** `UsersPage.tsx` ga holat filtri
   (Hammasi/Faol/Kutayotgan), "N ta hisob tasdiqlashni kutmoqda" ogohlantirishi (0 bo'lsa
   chiqmaydi), jadvalda `Kutmoqda` badge va **bir bosishda faollashtirish** (mavjud
   `PATCH /users/:id` orqali, yangi endpointsiz). Backendda `isActive` filtri allaqachon bor edi.
4. Yangi test fayllari: `test/users.e2e-spec.ts` (yo'q edi) va `UsersPage.test.tsx` (yo'q edi).

O'lchov: backend `tsc` 0, lint toza, unit **9 fayl / 94 test**; e2e 15 fayl / 158 test —
B3 ning o'z fayllari 100% yashil; frontend `tsc` 0, 15 fayl / 99 test, build ok.

**Tekshirildi (manager):** `grep` bo'yicha test fayllarida birorta `.skip`/`.only`/`todo`
yo'q — hisobotdagi "3 skip" `reports.e2e-spec.ts` ning `beforeAll` i yiqilgani sababli
qolgan testlar o'tkazib yuborilgani, ya'ni **yashirilgan skip emas**.

### Hozir qizil bo'lgan testlar (kutilgan, C bo'limi tugamagan)
`test/reports.e2e-spec.ts`, `test/products.e2e-spec.ts`, `NewOrderPage.test.tsx` — uchalasi
ham C bo'limi agenti ayni paytda tahrirlayotgan fayllar. C tugagach manager butun tizimni
qayta o'lchaydi.


## A+/A++ nachalnik ko'rigi (2026-11-12, 14:50) — A BO'LIMI YOPILDI
Nachalnik 7 ta chuqur savolni alohida sinovdan o'tkazdi. **1 ta test bo'shlig'i** topildi va
yopildi: kod xato (4xx) qaytgan so'rovda `new_value` ni `null` qoldiradi, lekin buni **hech
qaysi test tasdiqlamagan edi** — endi test bor (`sale_price: -1` → 400 → audit yozuvida
`new_value=null`, bazadagi qiymat o'zgarmagan).

"Nuqson emas" deb asoslangan va men qabul qilgan javoblar:
- **Tranzaksiya:** `old_value` handler ishga tushishidan oldin o'qiladi; `new_value` esa
  servis tranzaksiyasi COMMIT bo'lgandan keyin — poyga yo'q.
- **Audit yozuvi shishib ketishi:** entity'larda `eager` relation yo'q, body-parser limiti
  ~100kb — megabaytli diff bo'lmaydi.
- **Audit yozuvidagi PII** (`email`/`phone`): `GET /audit-logs` faqat ADMIN uchun, ADMIN esa
  PII matritsasida baribir to'liq kirishga ega — qo'shimcha niqoblash shart emas.
- **Rate limit 30 ga ko'tarilishi:** parol taxmin qilish faqat `login` da bo'ladi (u yerda
  email-lockout qattiq); `refresh` JWT imzosi bilan himoyalangan, `register` parol taxmin
  qilish emas — chetlab o'tish yo'li yo'q.
- **`prod:check` `dist/` talab qilishi:** asosiy himoya `main.ts` dagi ishga tushish
  ogohlantirishi, u build'siz ham ishlaydi.

O'lchov: backend `tsc` 0, lint toza, unit **11 fayl / 98 test**, build ok; A doirasidagi
e2e **5 fayl / 22 test** yashil; frontend `tsc` 0, o'z fayllari **18 test** yashil.
`binokor_db` o'zgarmagan.


## C bajarildi — manager o'lchovi (2026-11-13, 13:50)
C agenti yakuniy hisobotini yig'ayotganda to'xtatildi, shuning uchun natijani **manager
o'zi o'lchadi**. Kodda tasdiqlangan:
- **DAT-01:** `stock.service.ts` summary endi SQL agregatsiyasi (`createQueryBuilder`/
  `getRawMany`), butun jadvallarni xotiraga tortish olib tashlangan (izohda eski holat
  tushuntirilgan). Omborlar ro'yxati kichik jadval bo'lgani uchun ataylab qoldirilgan.
- **DAT-02:** `order_items.purchase_price` ustuni bor (`08-cogs.sql`), entity izohida
  "sotuv paytidagi narx MUHRLANADI" deb belgilangan.
- **DAT-03:** `order_number_counters` jadvali + `order-number.util.ts`; testdagi
  vaqtinchalik `createOrderWithRetry` chetlab o'tishi **olib tashlangan** (faqat izoh qolgan).
  Backfill ishlagan: `binokor_db` da `2026 -> 109` (mavjud 109 ta sotuvga aynan mos).
- **DAT-04:** `warehouse_stock` maydoni backend + `domain.ts` + `NewOrderPage.tsx` da;
  alohida `/stock?limit=200` so'rovi olib tashlangan (izohda sabab yozilgan).
- **DAT-05:** `users`/`products`/`warehouses` servislarida bog'liq yozuv bo'lsa
  `ConflictException` (409) — aniq o'zbekcha xabar bilan ("o'chirish o'rniga bloklang").
- **Dashboard SOTUVCHI chegarasi:** `dashboard(role, userId)` — SOTUVCHI uchun moliyaviy
  KPI faqat `o.user_id = userId` bo'yicha SQL darajasida hisoblanadi.
- **Migratsiyalar** `08-cogs.sql`, `09-order-number-counters.sql` — **ikkala bazaga**
  qo'llangan. `binokor_db`: 48 mahsulot / 18 mijoz / 109 sotuv — **o'zgarmagan**.

### Yakuniy o'lchov (butun tizim, 2026-11-13 13:45–13:47)
| Tekshiruv | Natija |
|---|---|
| backend `tsc --noEmit` | 0 xato |
| backend `lint` (oxlint --type-aware) | toza |
| backend `npm test` | 11 fayl / **101 test** |
| backend e2e (`binokor_test`) | 15 fayl / **156 test** — **skipsiz, flakysiz** |
| backend `build` | ✅ |
| frontend `tsc -b` | 0 xato |
| frontend `vitest run` | 15 fayl / **99 test** |
| frontend `build` | ✅ |

Ilgari qizil turgan 3 fayl (`reports.e2e-spec.ts`, `products.e2e-spec.ts`,
`NewOrderPage.test.tsx`) endi yashil — e2e flakyligi ham yo'qoldi.


## B2/B3 nachalnik ko'rigi (2026-11-13, 14:05)
Yangi xavfsizlik teshigi topilmadi — kod to'g'ri ekani qatorma-qator tasdiqlandi. **2 ta
muhim regressiya testi yo'q edi**, ikkisi ham qo'shildi (e2e 156 → 158):
1. ADMIN xodimni bloklaganda **eski refresh token ham ishlamay qoladi** — kod to'g'ri edi
   (`auth.service.ts` `refresh()` va `jwt.strategy.ts` ikkisi ham `is_active` ni tekshiradi),
   lekin hech qaysi test buni muhrlamagan edi.
2. Xodimni **faollashtirish audit jurnaliga tushishi** — global interceptor buni avtomatik
   yozadi, endi test tasdiqlaydi ("kim kimni tizimga kiritdi" savoli uchun muhim).

Tasdiqlangan muhim nuqtalar:
- SEC-01 oqimi to'liq: parol prod'da ham hashlanadi, nofaol login aniq "bloklangan" xabari
  (chalg'ituvchi "parol xato" emas), takror email 409.
- `GET /auth/me/export` — `password_hash`/`refresh_token` yo'q, boshqa xodimnikini olish
  imkonsiz (parametr yo'q, faqat `@CurrentUser()`).
- SEC-05 jadvalining 9 qatoridan 8 tasi to'liq ✅, marshrut darajasida ham himoyalangan
  (URL qo'lda yozilsa ham ishlamaydi — ikki qavatli himoya).
- Maxfiylik siyosatining 8 bandi ham bor, loyihaga xos (shablon emas), sahifa
  autentifikatsiyasiz ochiladi, rozilik checkboxi forma validatsiyasida ham majburiy.
- `SOTUVCHI` mijoz **qarzini** o'zgartira olmaydi: `UpdateCustomerDto` da `debt` maydoni yo'q
  + global `forbidNonWhitelisted` → 400.
- Test fayllarida birorta `.skip`/`.only`/`xit` yo'q (grep bilan tasdiqlangan).

### 🔴 Topilgan va C nachalnigiga o'tkazilgan teshik
**`GET /reports/dashboard` — OMBORCHI uchun moliyaviy KPI faqat UI da yashirilgan.**
`monthly_sales` va `unpaid_amount` backend javobida **barcha rolga** qaytadi; omborchi
brauzer tarmoq panelidan do'konning oylik aylanmasi va umumiy qarzini o'qiy oladi.
Matritsa esa OMBORCHI uchun ❌ talab qiladi. SEC-02 bilan bir xil turdagi nuqson —
niqoblash javob shakllantirish darajasida bo'lishi shart. `reports.service.ts` hozir
C nachalnigi qo'lida, shuning uchun unga topshirildi.


## C nachalnik ko'rigi (2026-11-13, 14:25)
DAT-01..05 bo'yicha **jiddiy kod nuqsoni topilmadi** — mantiq, SQL, idempotentlik va test
qamrovi tekshirildi. Manager o'tkazgan moliyaviy KPI teshigi **tuzatildi**:

**🟢 Dashboard moliyaviy KPI endi backend darajasida niqoblangan.** Yangi
`src/common/financial-kpi.util.ts` (`canSeeFinancialKpi`) — `canSeePurchasePrice`/
`canSeeCustomerContact` bilan bir xil naqsh. OMBORCHI javobidan `monthly_sales`,
`monthly_sales_delta`, `unpaid_amount`, `unpaid_delta` **butunlay olib tashlanadi**;
qolgan maydonlar (kritik qoldiq, oxirgi sotuvlar, grafiklar) unga ishlashda davom etadi.
2 unit + 3 e2e test qo'shildi.

O'lchangan raqamlar:
- **DAT-01:** 500 ta fixture'da **10.8ms**; ACCEPTANCE ning asl stsenariysida
  (8000 SKU × 10 ombor = 80 000 qator) **127.9–159.0ms** — 200ms chegarasidan past,
  lekin margin ~20-37%. Kelajakda 15000+ SKU bo'lsa qayta o'lchash kerak.
- **DAT-03:** 30 parallel sotuv — barcha raqam noyob, `UQ_order_number` qulashi yo'q.
- `createOrderWithRetry` kodda yo'q (faqat tarixiy izoh).

"Nuqson emas" deb asoslangan: DAT-05 poyga holati global `http-exception.filter.ts`
orqali qoplangan (FK xatosi `23503` → 409, 500 emas) — qo'shimcha `try/catch` takror bo'lardi.

Yakuniy o'lchov: backend `tsc` 0, lint toza, unit **103 test**, e2e **3 progon × 161 test**
(skipsiz, flakysiz), build ok; frontend `tsc` 0, **99 test**, build ok.
`binokor_db` 48/18/109 — o'zgarmagan.

### Qayd etilgan cheklov
MSW mock (`handlers.ts`) rolga asoslangan maydon niqoblashini bajarmaydi (na `purchase_price`,
na moliyaviy KPI) — bu faqat dev/demo rejimi, real xavfsizlik chegarasi emas (prod buildda
mock umuman yo'q). Ataylab o'zgartirilmadi.


## Tester — jonli server sinovi (2026-11-13, 15:10)
Avtotest raqamlari manager o'lchagani bilan **aynan mos** (103 unit / 161 e2e / 99 frontend,
skipsiz). `integratsiya-test.py` kengaytirildi (8 → 14 bo'lim) va **100/100 tekshiruv o'tdi**.

Jonli serverda haqiqatan tasdiqlangan (javob kodlari bilan):
- 4 rol × barcha asosiy endpoint: tannarx, mijoz PII va moliyaviy KPI niqoblashi **ishlaydi**;
  `GET /suppliers` OMBORCHI/SOTUVCHI → 403; `POST /orders` OMBORCHI → 403;
  `GET /audit-logs` ADMIN bo'lmaganlar → 403.
- **Audit jurnali jonli ishlaydi:** narx `PATCH` qilindi → jurnalda `old_value`/`new_value`
  aynan eski va yangi narxni ko'rsatdi. Parol o'zgartirilgandan keyin jurnalda na eski,
  na yangi parol, na hash topilmadi.
- **Rate limiting real do'kon stsenariysi:** bitta IP dan 4 xodim ketma-ket kirdi — hech biri
  bloklanmadi; bitta emailga 6 marta xato parol → 6-chisida 429 + "N daqiqadan keyin"
  xabari, **shu paytda boshqa xodim bemalol kirdi**.
- `{"role":"ADMIN"}` bilan register → **400**. 30 parallel sotuv → 30×201, 0 ta to'qnashuv.
- Bog'liq yozuvda `DELETE` → **409** (500 emas). `warehouse_stock` har doim son.
- **Prod gate:** `NODE_ENV=production` + dev JWT siri bilan server **ishga tushmadi**
  (exit 1, aniq o'zbekcha xato). `npm run prod:check` dev `.env` ni to'g'ri rad etdi.
- Frontend jonli backend bilan (mocksiz): login, dashboard (real ma'lumot), 48 mahsulot,
  `/privacy` autentifikatsiyasiz, register **400 xatosiz** — hammasi ishladi.

Topilgan yagona nuqson **test skriptining o'zida** edi: u "13 ta jadval" kutardi, holbuki
DAT-03 14-jadvalni qo'shgan — tuzatildi. Hujjat darajasidagi noaniqlik: ACCEPTANCE da
`warehouse_id`, kodda `warehouseId` (ikkisi o'zaro mos, funksional nuqson yo'q) —
hujjatlashtirish bosqichiga eslatma.

**`binokor_db` butunligi:** 48/18/109 va hisoblagich 2026→109 — boshida va oxirida aynan
bir xil. 13:51 dagi `LOGIN_SUCCESS` audit yozuvi testerniki emas (uning birinchi serveri
14:22 da ishga tushgan) — zararsiz, jurnal jonli ishlayotganini ko'rsatadi.


## D2 bajarildi (2026-11-14, 02:00)
**RET-05 — ta'minotchi qarzi:** yangi `supplies` moduli (faktura + `supply_items`),
tasdiqlanganda `stock_movements` ga `KIRIM` (`reference_type='SUPPLY'`),
`supplier_payments`, `suppliers.debt` so'rov vaqtida hisoblanadi, `POST /suppliers/:id/payments`
(FIFO — eng eski ochiq fakturalarni yopadi), akt sverka `GET /suppliers/:id/statement`.
Butun modul `@Roles(ADMIN, MENEJER)` — SEC-03 bilan mos. Faktura o'chirilmaydi.

**RET-06 — filiallararo ko'chirish:** `warehouse_transfers` + `warehouse_transfer_items`.
Yuborishda darhol `from` dan CHIQIM (tovar yo'lda, `to` ga hali KIRIM yo'q), qabul qilinganda
`to` ga KIRIM. Qisman qabulda farq yo'qotish sifatida yoziladi, kim yuborgani/qabul qilgani
saqlanadi. Yo'ldagi ko'chirishni bekor qilish → `from` ga ortga KIRIM. O'ziga transfer → 400.
`@Roles(ADMIN, MENEJER, OMBORCHI)`.

**RET-07 — musbat korreksiya:** `is_increase` (default `false` — orqaga moslik).
Inventarizatsiyada ortiqcha chiqqan tovarni endi kiritish mumkin; manfiy qoldiqqa yo'l qo'ymaydi.

Migratsiyalar `14-supplies.sql`, `15-supplier-payments.sql`, `16-warehouse-transfers.sql`,
`17-stock-movements-increase.sql` — **ikkala bazaga** qo'llandi, idempotent.
`audit-entity-registry.ts` ga yangi modullar qo'shildi (SYS-02 avtomatik yozadi).
Yangi javoblarda ham mahsulot `{id,name,sku,unit}` gacha qisqartirilgan — tannarx sizmaydi.

Frontend: ta'minotchi tafsiloti (qarz, fakturalar, to'lov, akt sverka), filiallararo
ko'chirish jurnali + qabul modali, korreksiyada "Qo'shish/Ayirish" tanlovi.

### Nachalnik ko'rigida tekshirilishi kerak bo'lgan 2 qaror (agent o'zi qayd etgan)
1. `supplier_payments` ataylab `supply_id` ga bog'lanmagan (umumiy balans + FIFO bookkeeping).
2. `TransferStatus.YOLDA` enumda bor, lekin **amalda hech qanday o'tish uni ishlatmaydi** —
   `YUBORILDI` yagona "yo'lda" bosqich. ACCEPTANCE sxemasida `YOLDA` ko'rsatilgan.

### O'lchov (ikkala agent ishi birgalikda)
| | Oldin | Keyin |
|---|---|---|
| backend unit | 103 | **135** (16 fayl) |
| backend e2e | 161 (15 fayl) | **201** (17 fayl), 2 marta yashil |
| frontend testlar | 99 (15 fayl) | **114** (19 fayl) |
| `binokor_db` | 48/18/109 | **o'zgarmagan**, yangi jadvallar bo'sh |


## D1 bajarildi (2026-11-14, 02:10)
- **RET-01:** `products.base_unit_id` (backfill) + `unit_conversions` + `order_items.unit_id`;
  `convertToBase()` sof funksiya. Sotuvda birlik tanlanadi (faqat ko'p birlikli mahsulotda
  ko'rinadi), **kasrli miqdor** endi mumkin (`min={1}` olib tashlandi), bekor qilishda
  qoldiq bazaviy birlikka qayta konvertatsiya qilib qaytariladi.
- **RET-02:** `customers.price_type` + `product_prices`; mijoz tanlanganda narx avtomatik,
  yozuv yo'q bo'lsa `sale_price` ga fallback; kassir qo'lda o'zgartira oladi.
- **RET-03:** `debt_limit`, `default_payment_days`, `orders.due_date`; limitdan oshsa yoki
  mijozning muddati o'tgan to'liq nasiyasi bo'lsa → **409**.
- **RET-04:** `POST /customers/:id/payments` — FIFO, `@Roles(ADMIN, MENEJER, SOTUVCHI)`.
- **RET-08:** `payments.type` (`TOLOV`/`QAYTARISH`); bekor qilishda musbat `QAYTARISH`
  yozuvi + `paid_amount→0`; `GET /reports/sales` ga `net_cash_flow`.

Migratsiyalar `10-unit-conversions.sql`, `11-price-tiers.sql`, `12-debt-limit.sql`,
`13-refund-payments.sql` — ikkala bazaga qo'llandi.

### Manager yakuniy o'lchovi (2026-11-14, 02:15) — D1+D2 birgalikda
| Tekshiruv | Natija |
|---|---|
| backend `tsc` / lint | 0 xato / toza |
| backend unit | 16 fayl / **135 test** |
| backend e2e | 17 fayl / **201 test** |
| frontend `tsc` | 0 xato |
| frontend testlar | 19 fayl / **117 test** |
| ikkala build | ✅ (`dist/` da mock yo'q) |
| `binokor_db` | 48/18/109/93 — **o'zgarmagan**, yangi jadvallar bo'sh |

### Nachalnik ko'riklariga topshirilgan ochiq savollar
**D1 ko'rigi:** qarz limitida **poyga holati** (ikki kassir bir vaqtda nasiya sotsa limit
oshib ketmaydimi — haqiqiy parallel sinov talab qildim); konvertatsiyada yaxlitlash xatosi;
**kassir qo'lda narx o'zgartirsa audit jurnaliga tushadimi** ("kim chegirma berdi" savoli);
FIFO to'lovda parallel ikki to'lov; bekor qilish idempotentligi; `due_date` vaqt mintaqasi;
`prices` xaritasi orqali tannarx sizib chiqmasligi; yozilmagan `CustomersPage.test.tsx`.

**D2 ko'rigi:** ko'chirishni **ikki marta qabul qilish** yoki parallel `receive`/`cancel`
qoldiqni buzmasligi; qisman qabulda "yo'qotish" buxgalteriyada ko'rinishi; faktura ikki marta
tasdiqlanishi; ta'minotchi qarzi ro'yxatida **N+1** so'rov; akt sverka matematikasi; va
D2 ning ikki ochiq qarori (`supplier_payments` fakturaga bog'lanmagani, `YOLDA` holati
ishlatilmagani) bo'yicha qat'iy qaror.


## D2 nachalnik ko'rigi (2026-11-14, 02:35) — KRITIK NUQSON TOPILDI VA TUZATILDI

**🔴 Filiallararo ko'chirishda qoldiq ikkilanishi (haqiqiy, o'lchangan nuqson).**
`warehouse-transfers.service.ts` da `receive()`/`cancel()` hujjatni **qulfsiz** o'qib, keyin
statusni tekshirardi — qulf faqat `Stock` qatoriga qo'yilardi. Ikki parallel qabul so'rovi
ikkisi ham `YUBORILDI` statusini ko'rib tekshiruvdan o'tib ketadi, birinchisi commit
qilgandan keyin ikkinchisi **allaqachon oshgan** qoldiqni o'qib ustiga yana qo'shadi.

O'lchov — tuzatishdan **oldin**: bitta hujjatga 8 parallel qabul so'rovi → **4 tasi
muvaffaqiyatli** (kutilgani 1), qoldiq bir necha marta oshdi.
Tuzatishdan **keyin**: hujjat qatorining o'zi status tekshiruvidan **oldin**
`pessimistic_write` bilan qulflanadi → 8 so'rovdan **aynan 1 tasi 200, 7 tasi 409**,
`stock_movements` da aynan 1 yozuv. 3 marta qayta tasdiqlangan.
Xuddi shu qulf `receive` va `cancel` bir vaqtda kelganda ham ishlaydi (yangi test bilan).

Bu real do'konda "ombor hisobi chiqmayapti" turidagi eng yoqimsiz xatolardan biri edi —
tovar yo'qdan paydo bo'lardi.

### Nachalnikning ikki ochiq qaror bo'yicha hukmi (men qabul qildim)
1. `supplier_payments` fakturaga bog'lanmagani — **to'g'ri**: ACCEPTANCE RET-05 sxemasi
   aynan shunday yozilgan (mijoz FIFO sidan ataylab farqli), FIFO deterministik va har
   fakturaning `paid_amount`/`status` i orqali tarix ko'rinadi. Akt sverka matematikasi
   to'g'ri ekani tasdiqlandi (from/to bilan ham).
2. `TransferStatus.YOLDA` ishlatilmasligi — **to'g'ri**: yuborishda CHIQIM darhol yoziladi,
   demak tovar allaqachon "yo'lda"; alohida bosqich ortiqcha. Qaror endi migratsiya va
   sxema faylida ham izohlandi (ilgari faqat servisda edi).
3. Ta'minotchiga ortiqcha to'lov → 409 **bermaydi**, qarz manfiy bo'ladi (oldindan to'lov) —
   RET-05 da RET-04 dagidek taqiq yo'q, qabul qilinadigan dizayn, test bilan muhrlangan.

### O'lchov: N+1 yo'q
`GET /suppliers?limit=50` — 27 ta ta'minotchi bilan **25ms**, jami **4 ta** SQL so'rov
(ro'yxat + hisob + 2 agregat). Qarz hisob-kitobi to'g'ri batch qilingan.

Testlar: backend e2e **201 → 208** (17 fayl), 2 marta yashil; frontend 117 o'zgarmagan.

### D1 nachalnigiga o'tkazilgan 2 band
1. **Yiqilgan unit test:** `orders.service.spec.ts` → `PaymentType is not defined`
   (D1 doirasidagi fayl, D2 tegmadi).
2. **DAT-02 ↔ RET-05 kelishmovchiligi:** faktura tasdiqlanganda `products.purchase_price`
   **yangilanmaydi**, DAT-02 esa COGS ni aynan shu maydondan muhrlaydi → zavod narxi oshsa
   keyingi sotuvlar tannarxi eski qoladi va foyda hisoboti haqiqatni ko'rsatmaydi.
   Men tavsiya qilgan yechim: **o'rtacha og'irlikli tannarx** (bir xil sementning turli
   partiyalari aralashib ketadi), tannarx o'zgarishi audit jurnaliga tushishi shart.


## D1 nachalnik ko'rigi (2026-11-14, 03:05) — 3 TA POYGA HOLATI TOPILDI VA TUZATILDI

Hammasi **haqiqiy o'lchov** bilan tasdiqlangan (tuzatishdan oldin/keyin):

**🔴 1. Qarz limiti ishlamasdi.** `create()` mijozni qulfsiz o'qirdi. Sinov: limit 100 000,
10 parallel nasiya sotuv × 30 000 → **tuzatishdan oldin 10/10 o'tdi, qarz 300 000**
(limitning 3 barobari). Tuzatishdan keyin: **3/10 o'tdi, qarz 90 000** (limit ichida).
Ya'ni RET-03 ning butun maqsadi — nazoratsiz qarzni to'xtatish — amalda ishlamayotgan edi.

**🔴 2. Bekor qilish idempotent emasdi.** Bitta sotuvni 5 parallel bekor qilish:
tuzatishdan oldin hammasi o'tib **qoldiq 99 → 104** (5 marta qaytdi) va **5 ta
`QAYTARISH` yozuvi** (ya'ni kassadan 5 marta pul qaytarilgan ko'rinardi). Keyin: 1/5 o'tdi,
qoldiq to'g'ri, 1 yozuv.

**🔴 3. To'lov qo'shishda poyga.** `POST /orders/:id/payments` qulfsiz edi — 5 parallel
to'lov `paid_amount` ni buyurtma summasidan oshirib yuborishi mumkin edi. Tuzatildi.
(RET-04 FIFO esa allaqachon to'g'ri qulflangan ekan — probe bilan tasdiqlandi.)

**🟡 4. Birlik nomi noto'g'ri ko'rsatilishi.** Dropdownda bazaviy birlik nomi eski
`unit` maydonidan olinardi — kassir "dona" deb o'qib aslida "tonna" tanlashi mumkin edi.
Tuzatildi.

**🟡 5. "To'lov qabul qilish" tugmasi rol tekshiruvisiz ko'rinardi** (`CustomersPage.tsx`) —
yetishmayotgan `CustomersPage.test.tsx` yozilayotganda topildi. `canSell()` qo'shildi.

### DAT-02 ↔ RET-05 kelishmovchiligi — BAJARILDI
`ProductsService.applyIncomingSupply()` — faktura kelganda mahsulot tannarxi
**o'rtacha og'irlikli** usulda qayta hisoblanadi
(`(qoldiq×eski + kelgan×yangi)/(qoldiq+kelgan)`), mahsulot qatori qulflanadi, va o'zgarish
**alohida audit yozuvi** bilan qayd etiladi (`PURCHASE_PRICE_UPDATED`, eski→yangi).
Endi zavod narxi oshsa keyingi sotuvlar COGS i haqiqatni ko'rsatadi.

**Yo'l-yo'lakay topilgan jiddiy nuqson:** audit `action` qiymati `VARCHAR(30)` dan oshib
ketgani uchun yozuv **jimgina yo'qolardi** (`record()` xatoni yutadi). Nomi qisqartirildi,
lekin **tizimli xavf qoldi** → D3 ga topshirildi.

Testlar: backend unit **135 → 138**, e2e **201 → 213**, frontend **114 → 125** (20 fayl).

### "Nuqson emas" deb asoslanganlar (men qabul qildim)
Tannarxdan past qo'lda narx — ACCEPTANCE taqiqlamaydi (ataylab chegirma bo'lishi mumkin);
`due_date` vaqt mintaqasi — O'zbekistonda DST yo'q (doimiy UTC+5), matematik invariant;
`prices` orqali tannarx sizishi — yo'q (`product_prices` sotuv narxi, tannarxga aloqasi yo'q);
ULGURJI→CHAKANA fallback jim bo'lishi — ACCEPTANCE aniq ruxsat beradi.


## D3 bajarildi (2026-11-14, 13:00)
**Yetkazishga tayinlash** (`18-delivery-assignment.sql`, ikkala bazaga qo'llangan):
`orders` ga `delivery_user_id`, `delivery_status` (TAYINLANMAGAN/TAYINLANDI/YETKAZILDI),
tayinlangan va yakunlangan vaqt. Yangi endpointlar: `GET /orders/delivery-candidates`
(ADMIN/MENEJER), `PATCH /orders/:id/delivery` (ADMIN/MENEJER), `PATCH /orders/:id/delivery/complete`
(ADMIN/MENEJER/OMBORCHI — omborchi **faqat o'ziga** tayinlanganini). Ikkisi ham
`pessimistic_write` qulfi bilan (D1 ko'rigidagi naqsh) va audit jurnaliga tushadi.

**PII istisnosining aniq chegarasi** (umumiy qoida bo'shashtirilmadi — yangi, tor funksiya
`canSeeCustomerContactForDelivery` qo'shildi, `canSeeCustomerContact` o'zgarmadi):
omborchi mijoz telefoni/manzilini ko'radi **faqat** (1) bitta buyurtma tafsilotida
(`GET /orders/:id`, ro'yxatda hech qachon) **va** (2) buyurtma unga tayinlangan bo'lsa
**va** (3) yetkazish hali yakunlanmagan bo'lsa. Yetkazilgandan keyin yana yashiriladi.
23 ta yangi e2e test shu matritsani qamrab oladi.

**Audit jurnalining jim yo'qolishi yopildi:** `record()` endi yozishdan oldin uzunlik
cheklovi bor barcha maydonlarni (`action`, `entity`, `path`, `ip_address` va h.k.) tekshirib,
oshganini **xavfsiz qisqartiradi va `logger.warn` chiqaradi** — yozuv baribir saqlanadi.
Saqlashdagi boshqa xato ham endi `logger.error` bilan aniq chiqadi (asosiy amal buzilmaydi).
Mavjud barcha `action` qiymatlari grep bilan tekshirildi — hammasi chegaraga sig'adi.
5 ta yangi unit test.

Yo'l-yo'lakay topilgan nuqson: `GET /orders/delivery-candidates` marshruti `@Get(':id')`
dan **keyin** turgani uchun `:id` sifatida yutilib 400 berardi — tartib tuzatildi.

Testlar: backend unit 138 → **157** (19 fayl), e2e 213 → **246** (18 fayl),
frontend 125 → **132** (20 fayl). `binokor_db` qator soni o'zgarmagan.

**Qayd:** frontend `tsc`/`build` hozir **E2 agentining tugallanmagan ishi** tufayli qizil
(`ProductsPage.tsx` da hali `domain.ts` ga qo'shilmagan MXIK/QQS maydonlari) — D3 ga aloqasi
yo'q, E2 tugagach tuzaladi.

**Ko'rikka qoldirilgan kichik band:** yetkazuvchi tayinlashda xodimning `is_active` holati
tekshirilmaydi (faqat roli) — bloklangan xodimga buyurtma tayinlanishi mumkin.


## E2 bajarildi (2026-11-14, 13:30)
**POS-04 (MXIK/QQS):** `products.mxik_code`, `package_code`, `vat_percent`,
`price_includes_vat`; `order_items.vat_percent/vat_amount`, `orders.vat_total`.
QQS standart **narx ichidan** ajratiladi (O'zbekiston chakana amaliyoti — yorliqdagi narx
QQS bilan), mahsulot `price_includes_vat=false` qo'ysa ustidan qo'shiladi. Stavka
qattiq kodlanmagan: `TAX_DEFAULT_VAT_PERCENT` (.env) dan, mahsulot override qiladi.
QQS summasi sotuvda **muhrlanadi** (DAT-02 COGS naqshi bilan bir xil) — stavka keyin
o'zgarsa eski sotuv o'zgarmaydi. MXIK 17 raqamli validatsiya. Hisobotda QQS yig'indisi.

**POS-05 (onlayn-NKM):** yangi `modules/fiscal/` — `FiscalAdapter` interfeysi,
`NullFiscalAdapter` (kalit yo'q → doim `SOZLANMAGAN`, **hech qachon** soxta
"muvaffaqiyatli" bermaydi), `RealFiscalAdapter` (faqat kalit+URL ikkisi bo'lganda).
`FISCAL_ENFORCEMENT`: `OFF`/`WARN`/`BLOCK` — `BLOCK` da kalitsiz `POST /orders` 503
qaytaradi **tranzaksiyadan oldin** (hech narsa yozilmaydi). `fiscal_receipts` jadvali,
`GET /fiscal/orders/:id`, `POST /fiscal/orders/:id/retry` (ADMIN/MENEJER/SOTUVCHI).
Barcha fiskal amallar audit jurnaliga tushadi.

Migratsiyalar `19-pos-tax.sql`, `20-fiscal.sql` — ikkala bazaga qo'llandi.
O'lchov (manager, 2026-11-14 13:35): backend `tsc` 0, unit **157** (19 fayl),
e2e **246** (18 fayl); frontend `tsc` 0, **140** (22 fayl), ikkala build ✅.

### E2 ning 4 ochiq bandi → E1 ga topshirildi
1. Fiskal **fon-job qayta urinishi** va offlayn oyna (hozir faqat ichki 3 urinish + qo'lda retry).
2. `ProductDetailPage` da MXIK/QQS ko'rsatilmaydi.
3. `ProductsPage` jadvalida "MXIK to'ldirilmagan" belgisi yo'q.
4. `FiscalStatusBadge`/`fiscal.api.ts` yozilgan, lekin **hech qayerda render qilinmaydi**.


## Frontend/UI-UX soha mutaxassisi auditi (2026-11-14, 18:00)
Jonli tizimda (backend `binokor_test`, frontend **mocksiz** real rejimda), 1440×1024,
768×1024 va 375×812 o'lchamlarida, **4 rol bilan alohida kirib** o'tkazildi.

### 🔴 3 ta jiddiy topilma (hammasi UX-FIX ga topshirildi)
1. **`/customers` — ruxsatsiz CRUD tugmalari ko'rinadi.** "+ Yangi mijoz", "Tahrirlash",
   "O'chirish" **shartsiz** render qilinadi. OMBORCHI bosadi → modalni to'ldiradi →
   "Saqlash" → faqat shundan keyin 403 oladi. Ya'ni B3 bo'limi `customers` teshigini
   **faqat backendda** yopgan, frontend hech qachon moslashtirilmagan. SEC-05 bandida
   tasvirlangan muammoning aynan o'zi, boshqa sahifada.
2. **`/orders` — moliyaviy KPI kartalari OMBORCHI ga to'liq ko'rinadi.** "Jami sotuv
   1 960 546 950 so'm · To'langan · To'lanmagan · O'rtacha chek" — ADMIN ko'rgan raqamlar
   bilan **aynan bir xil**. Boshqaruv panelida bu xato ikki marta tuzatilgan (B1, keyin C),
   lekin bu sahifaga tarqatilmagan.
3. **Backend: `unpaid_amount` SOTUVCHI uchun niqoblanmagan.** `monthly_sales` to'g'ri
   `o.user_id` bo'yicha chegaralangan, lekin `sumUnpaid()` filtrsiz — SOTUVCHI tarmoq
   panelidan butun do'kon qarzini o'qiy oladi. Bitta funksiya ichida himoya darajasi
   nomuvofiq.

### 🟡 2 ta o'rtacha
4. `/users` — "Jami 64 ta foydalanuvchi · **10 tasi faol**" — faol soni faqat joriy
   sahifadan hisoblanadi, aslida 63/64 faol. ADMIN ni chalg'itadi.
5. Ombor harakatlarida "Miqdor" ustuni uzun birlik nomi bilan qo'shni ustunga bosib
   chiqadi (`scrollWidth=113px` vs `td=91px`, DOM bilan tasdiqlangan).

### ✅ Tasdiqlanganlar
- **SEC-05 jadvalining 9 qatori UI darajasida to'g'ri** — omborchida tannarx, "Narxlar"
  bloki, "Yangi sotuv", status/bekor qilish, to'lov tugmalari, moliyaviy kartalar va
  sidebar havolalari ko'rinmaydi; to'g'ridan-to'g'ri URL ham bloklanadi.
- **Barqaror 18 sahifada konsolda kutilmagan JS xatosi va muvaffaqiyatsiz tarmoq so'rovi
  YO'Q.** Ko'rilgan 401/403/429 lar — ataylab qilingan tekshiruvlarning kutilgan natijasi.
- `binokor_db` audit boshida va oxirida aynan bir xil (48/18/109); barcha portlar
  to'xtatildi.

### Figma mosligi
Login sahifasida maketdagi "Demo hisob bilan kirish" tugmasi va demo hisoblar jadvali
amalda yo'q — auditor bu **production uchun to'g'riroq** deb baholadi (demo parollar UI da
ko'rinmasligi), shuning uchun tuzatish talab qilinmaydi. Boshqaruv paneli va kassa
sahifasi maketga mos. 12 freymning piksel darajasidagi to'liq taqqoslashga vaqt yetmadi.

### Kuzatuvlar (bug emas)
- POS-02 (`@media print` CSS butunlay yo'q — "Chop etish" xom `window.print()`) va POS-03
  (kassa smenasi UI si hali yo'q) — **E1 ishi davom etmoqda**, bug sifatida yozilmadi.
- Dark mode yo'q — hujjatlarda talab qilinmagan.
- `binokor_test` bazasi e2e fixture'lari bilan "iflos" (60 mahsulotdan ~57 tasi test
  yozuvi) — auditor haqiqiy layout buglarini shov-shuvli test ma'lumotidan ajratib bergan.


## UX-FIX bajarildi (2026-11-14, 18:30)
1. **`/customers` tugmalari:** `canEditCustomer = canSell(user)` (ADMIN/MENEJER/SOTUVCHI) va
   `canDeleteCustomer = isManager(user)` (ADMIN/MENEJER) — backend matritsasiga aynan mos.
   OMBORCHI da uchalasi ham ko'rinmaydi, SOTUVCHI da "O'chirish" yo'q. 15 test.
2. **`/orders` moliyaviy KPI:** faqat ADMIN/MENEJER ko'radi; kerak bo'lmagan rol uchun
   `GET /orders?limit=200` "summary" so'rovi **umuman yuborilmaydi** (sahifa tezroq yuklanadi).
   **SOTUVCHI uchun ham yashirildi** — bu sahifada "faqat o'z sotuvim" ko'rinishi yo'q,
   shuning uchun ko'rsatish butun do'kon aylanmasini oshkor qilardi. Yangi `OrdersPage.test.tsx`.
3. **Backend `unpaid_amount`:** `sumUnpaid(ownerId?)` — `monthly_sales` bilan **bir xil**
   `o.user_id = :ownerId` naqshi. SOTUVCHI endi faqat **o'z sotuvlari** qarzini ko'radi.
   E2e test ADMIN va SOTUVCHI dashboardlarini solishtirib tasdiqlaydi.
4. **`/users` "N tasi faol":** global sondan olinadi (kutayotgan hisoblar naqshi bilan) —
   ilgari faqat joriy sahifadan hisoblanardi. 11 test.
5. **`.table__num`** ga `overflow:hidden; text-overflow:ellipsis` — ustun to'qnashuvi yopildi.
6. (bonus) `/suppliers` da ta'minotchi nomi endi havola — mahsulotlar sahifasi bilan izchil.

O'lchov: backend `tsc` toza, unit **165**, e2e **265** (`binokor_test`), build ✅;
frontend `tsc` toza, **172** test, build ✅. `04-database/sql/**` ga tegilmadi.

**E1 ga o'tkazilgan:** `features/cash-shifts/CashShiftPage.test.tsx` da **flaky test** bor
(to'liq svita ikki progonda har safar boshqa test qulagan — timing/race). BRIEF bo'yicha
flaky test qoldirish ham, `skip` qilish ham mumkin emas — E1 ga tuzatish va to'liq svitani
2 marta ketma-ket yashil qilib ko'rsatish buyurildi.


## E1 bajarildi (2026-11-14, 19:00) — 25 ta vazifa ID sining HAMMASI kodda
**POS-01:** `products.barcode` (qisman UNIQUE), `GET /products/barcode/:code`
(`warehouse_stock` bilan), skaner aniqlash sof funksiyada (8+ raqam, <50ms oraliq),
kassa sahifasida avtomatik savatga qo'shish. Hotkey'lar: **F2** qidiruv, **F4** to'lov
summasi, **Enter** sotuvni yakunlash, **Esc** yopish/tozalash — ko'rinadigan yordam qatori bilan.
**POS-02:** `ReceiptPrint.tsx` — ekranda hech qachon ko'rinmaydi, faqat chop etishda.
58mm va 80mm. QQS summasi, chegirma, to'lovlar, qarz qoldig'i. Fiskal bo'lsa hujjat
raqami, bo'lmasa aniq **"FISKAL CHEK EMAS — norasmiy nusxa"** (soxta QR yo'q).
**POS-03:** `cash_shifts` — bir ombor uchun bitta ochiq smena (qisman UNIQUE → 409).
X-hisobot (yopmasdan), Z-hisobot (yopish + `difference`), ADMIN uchun majburan yopish.
`expected_cash = starting_cash + ΣnaqdTOLOV − ΣnaqdQAYTARISH`. SOTUVCHI faqat **o'zi**
ochgan smenani yopadi. `CASH_SHIFT_REQUIRED` (standart `false`) — yoqilsa faqat **naqd**
to'lovli sotuv uchun ochiq smena majburiy.
**E2 ning 4 ochiq bandi:** `npm run fiscal:retry` fon-job (cron uchun, yangi kutubxonasiz)
— chegaradan oshsa yangi `URINISH_TUGADI` holati (`XATOLIK` dan ataylab ajratilgan);
`GET /fiscal/offline-warnings` (ADMIN/MENEJER) — **48 soatlik** offlayn oynadan oshgan
fiskallanmagan sotuvlar; `ProductDetailPage` da MXIK/QQS; `ProductsPage` da "MXIK
to'ldirilmagan" ogohlantirish belgisi; buyurtma tafsilotida fiskal holat kartasi +
"Qayta urinish" tugmasi.

**Flaky test tuzatildi** — sababi haqiqiy poyga edi: ombor ro'yxati yuklanmasdan oldingi
oraliq renderda "Ochiq smena yo'q" ko'rsatilardi va tugma jim qaytardi. Yuklanish holati
tuzatildi, mocklar har testda to'liq tozalanadi. Tasdiq: to'liq svita **14 marta ketma-ket**
yashil.

### Manager yakuniy o'lchovi (2026-11-14, 19:05)
| Tekshiruv | Natija |
|---|---|
| backend `tsc` | 0 xato |
| backend unit | 20 fayl / **165 test** |
| backend e2e (`binokor_test`) | 21 fayl / **265 test** |
| frontend `tsc` | 0 xato |
| frontend testlar | 25 fayl / **177 test** |
| ikkala build | ✅ |
| migratsiyalar | 23 ta |
| `binokor_db` | 48/18/109 — o'zgarmagan |


## D va E soha mutaxassisi qabul auditi (2026-11-14, 22:15)
**RET-01..08 va POS-01..05 — hammasi "BAJARILGAN"** deb tasdiqlandi, `fayl:qator` dalillari
bilan. Nachalnik ko'riklari topgan uchta poyga holati (qarz limiti, bekor qilish
idempotentligi, ko'chirish ikkilanishi) ham tasdiqlandi.

Xulosa: **D "shartli tayyor"**, **E "shartli tayyor, ishga tushirishdan oldin 3 shart"**.

### Men tuzatishga qabul qilgan 4 band (DE-FIX)
1. **Chekda qonuniy rekvizitlar yo'q** (yuqori xavf real fiskal rejimda): do'konning
   **STIR/INN**, **kassa/fiskal modul raqami** chekda umuman yo'q; qator darajasida QQS
   **stavkasi** ko'rsatilmaydi (faqat umumiy summa); mahsulot MXIK/shtrix-kodi chekda yo'q.
2. **B2B/ulgurji QQS siz narx mexanizmi yo'q** (o'rta xavf): `price_includes_vat` faqat
   **mahsulot** darajasida, mijoz turiga bog'lanmagan. Yuridik mijozga hisob-faktura
   chiqarilganda noto'g'ri QQS rejimi qo'llanishi xavfi.
3. **Kassir qo'lda narx o'zgartirishi item darajasida audit izini qoldirmaydi** — order
   darajasida topish mumkin, lekin "standart narx X edi, kassir Y kiritdi" degan aniq
   yozuv yo'q. Real do'konda kassir tez-tez "tanishga chegirma" qiladi.
4. **Qarz limitini bir martalik "override" qilish yo'li yo'q** — faqat `debt_limit` ni
   butunlay oshirish mumkin, bu esa **doimiy** o'zgaradi (xo'jayin qaytarishni unutsa
   limit doimiy oshib qoladi).

### Hal qilinmaydigan / hujjatga o'tadigan xavflar
- **Real fiskal operator integratsiyasi sinalmagan** — shartnoma va kalit talab qiladi,
  kod darajasida hal bo'lmaydi (BRIEF 6-qoidasi bo'yicha allaqachon to'g'ri: soxta
  "muvaffaqiyatli" javob yo'q). Ishga tushirish sharti sifatida hujjatlashtiriladi.
- **Fon-job cron sozlanmagan** — `npm run fiscal:retry` tayyor, lekin serverda
  `/etc/cron.d/...` sozlanishi shart. Hujjatga: chiqarish checklistiga kiritiladi.
- **MXIK ni 8000 SKU uchun qo'lda kiritish** — rasmiy `tasnif.soliq.uz` API si
  hujjatlashtirilgan holda mavjud emas (`docs/tahlil/03` da tasdiqlangan). Hujjatga.
- **ESF (elektron hisob-faktura)** umuman yo'q — ACCEPTANCE doirasidan tashqarida. Hujjatga.
- **Miqdorga qarab chegirma** (10 qopdan ko'p → boshqa narx), **haydovchi moliyaviy
  javobgarligi**, **qum/shag'al zichligi partiya bo'yicha** — ACCEPTANCE talab qilmaydi,
  kelgusi bosqich (backlog) sifatida hujjatlashtiriladi.

### Mutaxassis "to'g'ri qaror" deb baholaganlar
- `CASH_SHIFT_REQUIRED=false` standart — kichik do'konlar smena intizomiga hali
  o'tmagani uchun bosqichma-bosqich yondashuv to'g'ri.
- Shtrix-kod **ixtiyoriy** + qidiruv bilan gibrid — qurilish mollarida ko'p tovarda
  shtrix-kod yo'qligini hisobga olgan to'g'ri yechim; F2/F4/Enter/Esc yetarli.
- "FISKAL CHEK EMAS — norasmiy nusxa" matni — **huquqiy jihatdan to'g'ri va ehtiyotkor**.
- Yetkazilgandan keyin manzilni yana yashirish — xavfsizlik ustunligi to'g'ri tanlangan
  (ADMIN/MENEJER baribir ko'radi, operatsion muammo yo'q).


## E nachalnik ko'rigi (2026-11-14, 22:50) — 4 TA NUQSON TOPILDI VA TUZATILDI

**🔴 1. Kassa smenasini yopishda "lost update" poygasi.** `close()`/`forceClose()` qulfsiz
edi — ikki parallel yopish so'rovi ikkisi ham `OCHIQ` ni ko'rib, ikkisi ham 200 qaytarib,
biri ikkinchisining `actual_cash`/`difference` ini **ezib yuborishi** mumkin edi (409 ham
chiqmasdan). Tuzatildi (`pessimistic_write`). O'lchov: 8 parallel yopish → **aynan 1 tasi
200, 7 tasi 409**.

**🔴 2. `GET /cash-shifts` tarix filtri umuman ishlamagan.** Kontroller `@Query()` ni DTO
bilan birga alohida parametrlar bilan ishlatgani uchun global validatsiya **400** qaytarardi
— ya'ni smena tarixi filtri **hech qachon ishlamagan** (testi ham yo'q edi). Yangi DTO
bilan loyihaning qolgan ro'yxat endpointlari naqshiga keltirildi va test bilan qoplandi.

**🔴 3. Chegirma berilganda QQS oshirib ko'rsatilardi — soliq xatosi.** Mijoz chegirmalangan
summani to'laydi, lekin `orders.vat_total` chegirmasiz yig'indidan olinardi. Masalan 10%
chegirmada mijoz 201 600 to'lasa, chekda/soliq hisobotida QQS **24 000** ko'rinardi, aslida
**21 600** bo'lishi kerak. Endi QQS chegirma nisbatiga proratsiya qilinadi; chegirma
yo'qligida natija eski bilan aynan bir xil (regress yo'q).

**🔴 4. Fiskal fon-jobining ikki nusxasi dublikat yuborishi mumkin edi.** Cron ustma-ust
ishga tushsa, bir sotuv ikki marta yuborilardi. Endi har bir sotuv alohida tranzaksiyada
`FOR UPDATE SKIP LOCKED` bilan band qilinadi. O'lchov: 2 haqiqiy parallel progon →
`retry_count=1` (2 emas), audit yozuvi 1 ta.

### Tasdiqlangan muhim nuqtalar
- **`GET /products/barcode/:code` tannarxni oshkor qilmaydi** — bir xil `canSeePurchasePrice`
  qoidasi qo'llanadi (SEC-02 aylanib o'tilmaydi). Lekin bu yo'l uchun **test yo'q edi** —
  qo'shildi (4 rol bo'yicha).
- Chekda tannarx/foyda/marja va mijoz PII yo'q.
- Kassa matematikasi: faqat **naqd** hisoblanadi; oyna `payment.paid_at` bo'yicha (smena
  ochilishidan oldin yaratilgan, lekin keyin to'langan sotuv to'g'ri smenaga tushadi);
  **Z-hisobot yopilgandan keyin o'zgarmaydi** (saqlangan qiymatlardan o'qiladi) — regress
  testi bilan muhrlandi.
- 10 parallel smena ochish → aynan 1 tasi 201, 9 tasi 409.
- QQS yaxlitlashi: 3 xil stavka (12/6/0%) + kasrli miqdor bitta sotuvda — qatorlar
  yig'indisi `vat_total` ga tiyin darajasida mos.
- Frontend svitasi **3 marta ketma-ket 177/177** — flaky yo'q.

O'lchov: backend unit **165**, e2e **265 → 272** (2 progon barqaror), build ✅;
frontend 177, build ✅; `binokor_db` 48/18/109 o'zgarmagan.


## DE-FIX bajarildi (2026-11-15, 00:20)
1. **Chek rekvizitlari:** `.env` dan `SHOP_LEGAL_NAME`, `SHOP_INN`, `SHOP_ADDRESS`,
   `SHOP_PHONE`, `FISCAL_MODULE_NUMBER`; yangi `GET /config/receipt`. Chekda endi STIR/INN,
   manzil, telefon, kassa/fiskal modul raqami (sozlanmaganda **"—"/"sozlanmagan"**, soxta
   qiymat yo'q), **qator darajasida QQS stavkasi**, MXIK va shtrix-kod. Tannarx/foyda/marja
   va mijoz PII yo'qligi regress testi bilan muhrlandi.
2. **B2B QQS:** yangi `resolvePriceIncludesVat(customerPriceType, productIncludesVat)` —
   **mijoz toifasi mahsulot sozlamasidan ustun** (ULGURJI → QQS narx **ustidan**;
   CHAKANA/USTA → mahsulot sozlamasi, regress yo'q). Qaror kodda izohlangan: bir xil
   mahsulot ham chakanaga, ham ulgurjiga sotiladi, har safar qo'lda almashtirish amaliy emas.
   Chegirma QQS proratsiyasi va snapshot naqshi buzilmagan.
3. **Narx override audit izi:** `order_items.list_price` (migratsiya `24-...sql`,
   **ikkala bazaga** qo'llandi — `binokor_db` da 212 qator backfill, ma'lumot o'zgarmadi).
   Standart narx doim saqlanadi; kassir boshqa narx kiritsa bitta `PRICE_OVERRIDE` audit
   yozuvi (barcha o'zgargan qatorlar bilan). Buyurtma tafsilotida standart narx chizilgan
   holda + "chegirma" belgisi — **faqat ADMIN/MENEJER uchun**.
4. **Qarz limiti bir martalik override:** `POST /orders` ga `allow_over_limit`, faqat
   ADMIN/MENEJER uchun ishlaydi; mijozning `debt_limit` i **o'zgarmaydi**;
   `DEBT_LIMIT_OVERRIDE` audit yozuvi (kim ruxsat berdi, mijoz, limit, qarz). SOTUVCHI
   bayroqni yuborsa — **jim e'tiborsiz** qoldiriladi (403 emas: ruxsat qoidasi haqida
   ma'lumot oshkor qilinmaydi, natija oddiy 409 dan farq qilmaydi). Frontendda ADMIN/MENEJER
   uchun tasdiqlash modali.

O'lchov: backend unit **165 → 175**, e2e **272 → 278**, frontend **177 → 184**;
`tsc` ×2 toza, buildlar ✅.

### DE-FIX qayd etgan ochiq bandlar
1. `NewOrderPage.test.tsx` da override tasdiqlash modali uchun test yo'q (backend to'liq
   test qilingan) → SXEMA agentiga ikkinchi darajali vazifa sifatida berildi.
2. **`01-schema.sql` da 21-23 migratsiyalar aks etmagan** — toza o'rnatishda shtrix-kod,
   kassa smenasi va fiskal-retry ustunlari/jadvallari **yaratilmaydi** → SXEMA agentiga
   asosiy vazifa sifatida berildi (toza o'rnatish sinovi bilan).
3. MSW mock `/orders` POST da qarz limiti mantig'ini takrorlamaydi (avvaldan shunday,
   faqat dev/demo rejimi) — kengaytirilmadi.


## SXEMA bajarildi (2026-11-15, 01:10) — TOZA O'RNATISH BUZUQ EDI
**🔴 Eng muhim topilma:** `01-schema.sql` faylining boshidagi
`SELECT pg_catalog.set_config('search_path', '', false);` qatori sababli faylni
hujjatlashtirilgan retsept bilan (`psql -f`) qo'llash **215 ta xato bilan butunlay
ishlamagan** (obyektlar `public.` bilan prefikslanmagan). Ya'ni yangi serverda noldan
o'rnatish **umuman mumkin emas edi**. `SET search_path = public;` ga almashtirildi.
(Bu muammo `BASELINE.md` da qayd etilgan, lekin shu vaqtgacha tuzatilmagan edi.)

**🔴 Ikkinchi topilma:** 21-barcode, 22-cash-shifts, 23-fiscal-retry migratsiyalari
sxemada aks etmagan — toza o'rnatishda shtrix-kod, kassa smenasi va fiskal qayta urinish
ustunlari/jadvallari yaratilmasdi. Uchalasi migratsiya fayllari bilan so'zma-so'z bir xil
mazmunda, to'g'ri xronologik joyga qo'shildi. 24 migratsiyaning qolgani tekshirildi — bor.

**Toza o'rnatish amalda tasdiqlandi:** yangi `binokor_sxema_sinov` bazasiga faqat
`01/02/03-sql` qo'llanildi → **0 xato**; jadval soni **23 = 23**, FK soni **41 = 41**,
ustunlar ro'yxati `binokor_test` bilan **aynan bir xil** (diff bo'sh), 7 ko'rinish yaratildi.
Backend e2e shu yangi bazada **278/278** o'tdi. Sinovdan keyin vaqtinchalik baza o'chirildi.
Barcha 23 entity qator-ustun darajasida sxema bilan solishtirildi — nomuvofiqlik yo'q.

Shuningdek DE-FIX qoldirgan test yozildi: `NewOrderPage.test.tsx` — ADMIN uchun limit
override modali chiqishi va so'rov `allow_over_limit:true` bilan qayta yuborilishi;
SOTUVCHI uchun modal **chiqmasligi**. Frontend **184 → 186**.

`binokor_db` 48/18/109 — o'zgarmagan.

### Qayd etilgan 2 band
1. **🔴 `test/fiscal-retry.e2e-spec.ts` da flaky test** — parallel qulf sinovi ba'zan
   yiqiladi (ikkala bazada ham kuzatilgan, sxemaga aloqasi yo'q). BRIEF bo'yicha flaky
   qoldirilmaydi → **FLAKY vazifasi** sifatida navbatga qo'yildi (tester tugagach).
2. `01-schema.sql` boshidagi izohda "Jadvallar (12 ta)" deb yozilgan, hozir **23 jadval** —
   hujjat nomuvofiqligi → hujjatlashtiruvchi agentga.


## Yakuniy jonli tester — D va E (2026-11-15, 02:00)
**13/15 band to'liq tasdiqlandi**, o'lchangan dalillar bilan: 0.5 tonna sotuvda qoldiq
aynan 100→90 qop; 3 narx darajasi; limit override oqimi (ADMIN 201 + limit o'zgarmaydi,
SOTUVCHI 409); FIFO (2 to'liq + 1 qisman, 3 to'lov yozuvi); faktura kelganda tannarx
**1000→1500** o'rtacha og'irlikli; ko'chirishda **5 parallel qabul → aynan 1 tasi**;
bekor qilishda **5 parallel → aynan 1 ta QAYTARISH**; yetkazish PII matritsasi to'liq;
shtrix-kod orqali tannarx sizmaydi; **POS-04 5/5** (ULGURJI da QQS ustidan, chegirmada
proratsiya, stavka o'zgarganda snapshot saqlanadi); narx override audit izi; kassa
smenasida kutilgan naqd faqat naqddan, **10 parallel ochish → aynan 1 tasi**, yopilgandan
keyin raqamlar o'zgarmaydi; `BLOCK` da **503 va bazaga hech narsa yozilmaydi** (385→385).

`integratsiya-test.py` **14 → 29 bo'lim** (805 qator); yangi 15-28 bo'limlar **90/90 yashil**.

### 🔴 Tester topgan 5 nuqson (YAKUNIY-FIX ga topshirildi)
1. **`v_stock_consistency` musbat korreksiyani bilmaydi** — RET-07 qo'shilganda ko'rinish
   yangilanmagan. `is_increase=true` bilan +10 korreksiyada `farq` ustuni **20** ko'rsatadi
   (kutilgani 0). Real do'konda ADMIN **yolg'on "qoldiq jurnalga mos emas"** signali oladi.
2. **`npm run fiscal:retry` va `npm run audit:prune` IKKISI HAM darhol qulaydi** —
   standalone skriptlarning `entities` ro'yxati eskirgan (`Supply`, `CashShift` va h.k. yo'q,
   lekin `Supplier` ularga bog'langan). Ya'ni POS-05 ning **fon-jobi** va SYS-02 ning
   **3 yillik tozalashi** ishlab chiqarishda **ishga tushmaydi** — "bajarildi" deb
   hisoblangan ikki funksiya amalda ishlamayapti. Drift qaytmasligi uchun yagona
   `ALL_ENTITIES` massivi talab qildim.
3. **`test/fiscal-retry.e2e-spec.ts` flaky** (SXEMA agenti ham kuzatgan).
4. **7 ta yangi tashqi kalitda indeks yo'q** — loyihada "indekssiz FK bo'lmasligi" avvaldan
   belgilangan invariant edi, yangi jadvallarda davom etmagan.
5. **`binokor_test` iflos** (289+ test mahsuloti) → integratsiya skriptining eski
   bandlaridagi qattiq kodlangan sonlar mos kelmaydi (164/172 ning asosiy sababi).
   Toza qayta qurish + dinamik tekshiruvlarga o'tkazish topshirildi.

`binokor_db` 48/18/109 — o'zgarmagan; portlar to'xtatilgan.


## Hujjatlashtirish bajarildi (2026-11-15, 14:30)
**Yangi fayllar:** `docs/NUQSONLAR-REGISTRI.md` (325 qator — ko'riklar topgan barcha real
nuqsonlar: 6 maxfiylik teshigi, 6 poyga holati, 2 moliyaviy/soliq xatosi, 4 infratuzilma
nuqsoni, 7 kichik nuqson), `docs/ISHGA-TUSHIRISH.md` (188 qator — production checklist),
`docs/KELGUSI-BOSQICH.md` (162 qator — backlog).

**Yangilangan:** `PROBLEM_FIX_27_10_2026.md` — 25 ID holati haqiqatga keltirildi:
**24 🟢, 1 🟡** (POS-05 — kod tayyor, real fiskal operator ulanishi tasdiqlanmagan, aniq
yozilgan). Har biriga "Qanday bajarildi" + "Tasdiqlovchi testlar". `README.md` (toza
o'rnatish retsepti + yangi raqamlar), `docs/EVOLYUTSIYA-HISOBOTI.md` (5-bosqich: ko'p
agentli jarayon va u ochgan nuqsonlar), `docs/LOYIHA-BRIEF.md` (moslik jadvali),
`docs/tahlil/*.md` (3 fayl — "hozir yo'q" da'volari "Hozirgi holat" bilan yangilandi),
`ACCEPTANCE.md` (DAT-04 `warehouse_id`→`warehouseId`), `01-schema.sql` sarlavha izohi
("12 ta" → 23 jadval).

Hujjatlashtiruvchi **halol ishladi**: `fiscal:retry`/`audit:prune` haqida "ishlaydi" deb
yozmadi, ochiq band sifatida belgiladi.

### Yakuniy raqam kelganda to'ldirilishi kerak (4 band)
1. `NUQSONLAR-REGISTRI.md` 6-bo'limi — 4 ochiq band "tuzatildi" ga o'tkazilishi.
2. `01-schema.sql` dagi `v_stock_consistency` nusxasining mosligi tasdiqlanishi.
3. `integratsiya-test.py` ning toza bazadagi **yakuniy** natijasi (hozir 164/172 iflos holat).
4. `PROBLEM_FIX` SYS-02/POS-05 eslatmalari va `ISHGA-TUSHIRISH.md` 6-bo'limi.


## YAKUNIY-FIX bajarildi + manager o'lchovi (2026-11-15, 14:40)
5 bandning hammasi tuzatildi, **amalda ishga tushirib** tasdiqlandi:
1. `v_stock_consistency` — `is_increase` hisobga olinadi; `binokor_db` da (ROLLBACK bilan)
   musbat korreksiya sinovida ko'rinish **0 qator** qaytardi (ilgari 20). **Aniqlik:**
   `01-schema.sql` da bu ko'rinishning nusxasi **yo'q** ekan (ko'rinishlar faqat
   `03-views.sql` da) — ikkinchi joyni moslashtirish kerak emas edi.
2. **`ALL_ENTITIES`** (22 entity) — `app.module.ts`, `seed.ts`, `audit-prune.ts`,
   `fiscal-retry.ts` to'rttasi ham shundan oladi (drift qaytmaydi). **Manager o'zi ishga
   tushirib tasdiqladi:** `audit-prune.js` → "0 ta eski yozuv o'chirildi (1095 kun, O'RQ-547)";
   `fiscal-retry.js` → "149 ta sotuv tekshirildi". Parallel progonda **0 dublikat**.
3. Flaky test — sabab: `Promise.all` haqiqiy parallellikni kafolatlamaydi. Deterministik
   qayta yozildi (qator qo'lda qulflanadi, `checked=0` kutiladi). **50/50 ketma-ket.**
4. `25-missing-fk-indexes.sql` + `02-indexes.sql` — ikkala bazaga; `binokor_db` da
   indekssiz FK **0**.
5. `binokor_test` toza qayta qurildi; skriptdagi qattiq kodlangan sonlar **dinamik** bo'ldi.

### Yo'l-yo'lakay topilgan 2 yashirin nuqson
- `seed.ts` da **xuddi shu eskirgan entity bug'i** (`--force` da qulardi) — tuzatildi.
- `seed.ts` **`order_number_counters` ni to'ldirmagan** → toza bazada birinchi API sotuvi
  seed sotuvi raqami bilan to'qnashib **409** berardi va **50 e2e test yiqilardi**.
  Bu toza o'rnatishni buzadigan jiddiy nuqson edi. Tuzatilgandan keyin e2e 278/278.

### Manager o'zi tuzatgan 3 test-skript nuqsoni
- Argumentsiz chaqirilganda `IndexError` — JSON hisobot fayli endi **ixtiyoriy**.
- Skript **o'zi ishlatadigan** `sotuvchi@binokor.uz` ni lockout sinovida bloklab qo'yardi →
  15 daqiqa ichida qayta yurgizib bo'lmasdi. Endi **bir martalik alohida hisob** yaratiladi.
- Skript o'zining `POST /orders` rate limitiga (60/daqiqa) urilardi → endi 429 da kutib
  qayta urinadi, lekin **rate-limit sinovi bo'limida bu o'chiriladi** (429 kutilgan natija).

### YAKUNIY O'LCHOV (manager, 2026-11-15 14:40)
| Tekshiruv | Natija |
|---|---|
| backend `tsc` / `lint` | 0 xato / 0 xato |
| backend unit | 20 fayl / **175** |
| backend e2e | 21 fayl / **278** |
| frontend `tsc` | 0 xato |
| frontend testlar | 25 fayl / **186** |
| ikkala build | ✅ |
| **`integratsiya-test.py`** | **174/174 — ketma-ket 2 progonda ham** |
| migratsiyalar | 25 ta |
| `binokor_db` indekssiz FK | 0 |
| `binokor_db` | **48/18/109 — o'zgarmagan** |
| portlar | bo'sh |


## ISH YAKUNLANDI (2026-11-15, 15:00)
Hujjatlashtirish yakuniy raqamlar bilan yopildi. Manager tekshirdi:
`PROBLEM_FIX_27_10_2026.md` dagi 25 ID holati — **24 🟢 / 1 🟡** (POS-05: kod va fon-job
ishlaydi, real fiskal operator ulanishi tasdiqlanmagan — shartnoma/kalit talab qiladi).
Yangi hujjatlar: `NUQSONLAR-REGISTRI.md` (376 qator), `ISHGA-TUSHIRISH.md` (188),
`KELGUSI-BOSQICH.md` (162); `EVOLYUTSIYA-HISOBOTI.md` 502 qatorga yetdi.
Raqamlar barcha hujjatlarda izchil: 175 unit / 278 e2e / 186 frontend / 174/174 integratsiya /
25 migratsiya / 23 jadval.

### Yagona qolgan qaror: git commit
BRIEF qoidasi bo'yicha hech bir agent commit qilmadi — barcha o'zgarishlar ishchi daraxtda
(221 fayl o'zgargan, 124 yangi). Commit qilish yoki qilmaslik — **foydalanuvchining qarori**.

---

# 2-BOSQICH: SUPERADMIN PANELI VA KO'P DO'KONLILIK (2026-11-15 dan)

Foydalanuvchi yangi talab berdi: **superadmin paneli** — alohida qurilish mollari
do'konlarini yaratish, foydalanuvchilarni yaratish, ularning **to'liq ruxsatlarini**
boshqarish, do'konga biriktirish va **to'liq auditni** ko'rish. Shu bilan birga
**frontenddagi barcha buglarni** to'liq hal qilish.

## Commit holati (2026-11-15, 15:20)
1-bosqich ishi **4 ta commit** bilan lokal saqlandi (ishchi daraxt toza):
`db(sxema)` → `backend` → `frontend` → `docs`.
**Push qilinmadi — git remote sozlanmagan** (`git remote -v` bo'sh). Foydalanuvchidan
remote manzili so'raldi.

## Bosqich jadvali
| Bo'lim | Mazmun | Holati |
|---|---|---|
| **QM-2** | Qabul mezonlari hujjati `ACCEPTANCE-2.md` (1343 qator, 33 vazifa ID) | 🟢 tayyor |
| **UX-2** | Frontend 2-tur auditi | 🟢 tugadi (2🔴 + 2🟡 + 2🔵) |
| **MT** | 1-bosqich: tenant backbone (MT-01..10 + AUD-01) | 🟡 kod bajarildi, **RLS amalda faol emas** — nachalnik ko'rigida |
| **PRM-SPEC** | Ruxsat kodlari katalogi (`PRM-RUXSATLAR.md`) | 🟢 tayyor — **78 endpoint / 49 ruxsat kodi** |
| **PRM** | Ruxsatlar (permission) modeli — amalga oshirish | 🔴 MT va PRM-SPEC ni kutadi |
| **SA-SPEC** | Superadmin panel UI spetsifikatsiyasi (`SA-PANEL-SPEC.md`, 580 qator) | 🟢 tayyor — 6 sahifa |
| **SA** | Superadmin paneli (backend + frontend) | 🔴 navbatda |
| **UX-2-FIX** | 2-tur auditdan chiqqan 6 nuqson | 🟢 hammasi tuzatildi |

## Managerning asosiy xavotiri (foydalanuvchiga aytilgan)
Ko'p do'konlilikka o'tish — **loyihadagi eng xavfli o'zgarish**: 23 jadval va ~40
endpointga `store_id` izolyatsiyasi retroaktiv qo'shiladi, va **bitta unutilgan filtr
boshqa do'konning ma'lumotini jimgina oshkor qiladi**. Shu sababli avval qabul mezonlari
yozildi — ayniqsa "A do'koni foydalanuvchisi B do'koni ma'lumotini ko'ra olmaydi" degan
**izolyatsiya test matritsasi** majburiy talab qilib qo'yildi, va `store_id` ning
so'rov tanasidan emas, **faqat tokendan** olinishi sharti (avvalgi ko'riklarda shu turdagi
xatolar topilgan edi).


## QM-2 — `ACCEPTANCE-2.md` tayyor (2026-11-15, 18:50)
Agent hisobot bermay uzilgan, lekin **hujjat to'liq**: arxitektura tahlili (A.1-A.7),
qabul mezonlari (**MT** ko'p do'konlilik, **PRM** ruxsatlar, **SA** superadmin,
**AUD** audit — jami **33 vazifa ID**), xavflar va 5 bosqichli reja.

### Asosiy arxitektura qarorlari (manager qabul qildi)
**Izolyatsiya — qatlamli himoya (a)+(c)+(d), (b) rad etildi.** Agent loyihaning
**o'z tarixiga** tayandi: `canSeePurchasePrice` naqshi ("qoida bitta joyda, chaqiruv
hamma joyda") **6 marta** teshilgan — tenant uchun bu qabul qilinmaydi. Shuning uchun:
- (a) `storeId` **faqat tokendan** (`JwtStrategy.validate` DB dan o'qiydi, JWT payload'ga
  ishonilmaydi — ruxsat o'zgarishi keyingi so'rovda darhol kuchga kirishi uchun);
- (c) **PostgreSQL RLS** `FORCE ROW LEVEL SECURITY` bilan — xato rejimi "sizish" dan
  "bo'sh natija" ga aylanadi; superadmin uchun RLS ni aylanib o'tish **aniq
  annotatsiyalangan** `withSuperadminContext()` orqali, hech qachon "unutilgan" yo'l bilan emas;
- (d) servis darajasidagi filtr **ikkinchi** himoya chizig'i sifatida saqlanadi.
- (b) TypeORM subscriber **rad etildi** — asos: loyihada `createQueryBuilder` 15+ joyda
  ishlatiladi, subscriber ularni ko'rmaydi; `afterLoad` esa qatorni bazadan **olib
  kelgandan keyin** filtrlaydi, ya'ni boshqa do'kon qatori xotiraga chiqib ketadi.
- **Strukturaviy CI testi (MT-09):** `pg_policies` dagi RLS yoqilgan jadvallar bilan
  `store_id` ustuni bor jadvallar solishtiriladi — farq bo'lsa test qulaydi. Ya'ni yangi
  jadval qo'shib RLS ni yoqish unutilsa, inson ko'rigiga qolmaydi.

**Agent topgan muhim ziddiyat:** `orders.order_number` **global UNIQUE**, lekin
hisoblagich endi `(store_id, year)` bo'yicha mustaqil bo'ladi → ikki do'kon bir xil
`SOT-2026-000001` ishlab chiqarib UNIQUE ni buzadi. Yechim: `UNIQUE(store_id, order_number)`.
Ikkinchi ogohlantirish: `warehouses` (filial) va `stores` (do'kon) atamalari aralashmasligi
— kod/API/UI da "do'kon" so'zi `warehouse` o'rnida **hech qachon** ishlatilmaydi.

**SUPERADMIN** — `UserRole` enumiga 5-qiymat (alohida login-realm emas), chunki mavjud
`RolesGuard` yangi qiymat bilan o'zgarishsiz to'g'ri ishlaydi; lekin O'RQ-547 bo'yicha
SUPERADMIN do'kon-skopli endpointlarga **umuman kira olmaydi** (controller darajasida
erta rad etish) — "cross-store ko'rish" va "ichkariga kirish" aniq ajratiladi.

### 5 bosqichli reja
1. **Tenant backbone + izolyatsiya testlari** (MT-01..10) — birinchi, chunki PRM va SA
   ikkisi ham `store_id` ga muhtoj. Tugash mezoni: `tenancy-isolation.e2e-spec.ts` (44+
   holat) **3 marta ketma-ket** yashil + mavjud 278 e2e / 186 frontend **regressiyasiz**.
2. **Ruxsatlar modeli** (PRM) — SUPERADMIN enumga shu bosqichda qo'shiladi, barcha
   `UserRole` ishlatilishi grep bilan tekshiriladi (639 test buzilmasligi uchun).
3. **Superadmin backend** (SA-01..07, 09).
4. **Audit kengaytmasi** (AUD) — lekin AUD-01 (ADMIN faqat o'z do'koni auditini ko'rishi)
   **1-bosqich bilan birga**, chunki bu yangi funksiya emas, mavjud endpointning
   xavfsizlik tuzatishi.
5. **Frontend** (SA-08 + UI qismlari) + yangi panel uchun alohida UI/UX auditi.


## Frontend 2-tur auditi (2026-11-15, 19:30)
### 🔴 1. Filiallararo ko'chirishda "qisman qabul" BUTUNLAY ishlamaydi
`GET /warehouse-transfers` (ro'yxat) javobida `items` **yo'q** (faqat `item_count`), modal
esa `transfer.items` ni kutadi → birorta miqdor-input render qilinmaydi va tasdiqlashda
`{"items":[]}` yuboriladi, backend **to'liq** miqdorni qabul qiladi. Ya'ni **omborchi
hech qachon kam kelgan tovarni qayd eta olmaydi** — RET-06 ning asosiy maqsadi (yo'lda
yo'qolgan tovar uchun javobgarlik) amalda ishlamaydi. Backend to'g'ri, frontend imkon bermaydi.

### 🔴 2. "Kritik qoldiq" signali ishonchsiz — shovqinga aylangan
`stock_level` **eng kam zaxirali ombor** bo'yicha hisoblanadi, lekin ro'yxatda **umumiy**
qoldiq ko'rsatiladi → ekranda "997 dona" va qizil "Kritik" yonma-yon; sarlavhada
"123 ta mahsulot · **123 tasi** kritik" (100%). Production'da ham mahsulot bitta filialda
tugasa butun ro'yxat "Kritik" bo'ladi → xodimlar signalni e'tiborsiz qoldirishni o'rganadi
va **haqiqiy tanqislik yashirinadi**.
**Manager qarori:** `stock_level` ko'rilayotgan doiraga mos bo'lsin — global ro'yxatda
`total_stock` bo'yicha, `warehouseId` filtri bilan esa **aynan o'sha ombor** bo'yicha;
dashboard bilan bir xil ta'rif.

### 🟡 3-4
- POS da "Sotuvni yakunlash" **izohsiz** o'chiq turadi (mijoz tanlanmagani sababli) —
  kassir nega ishlamayotganini tushunmaydi. Qo'shimcha: qurilish mollarida xaridorlarning
  katta qismi bir martalik, lekin **standart "Noma'lum xaridor"** mijozi yo'q.
- Sotuv tafsiloti jadvali 768px da **81px** chiqib ketadi va sahifa darajasida gorizontal
  skroll paydo bo'ladi (o'lchangan: 760px jadval / 679px konteyner).

### 🔵 5-6
- `useFiscalStatus` va kassa smenasi tarixi **rolga qaramay** so'raladi → har safar
  konsolda 403 (xavfsizlik muammosi yo'q, behuda so'rov).
- `assignDelivery()` da `is_active` tekshirilmaydi — dropdown xavfsiz, lekin to'g'ridan-
  to'g'ri so'rov bilan **bloklangan xodimga** yetkazish tayinlash mumkin (D3 da qayd etilgan ochiq band).

### ✅ Tasdiqlangan (nuqson yo'q)
Kassa smenasi (X/Z, farq −5 000 aniq, majburan yopish faqat ADMIN), termal chek
(`@media print`, 58/80mm, "FISKAL CHEK EMAS", soxta qiymat yo'q), fiskal "Qayta urinish"
(hech qachon soxta "muvaffaqiyatli" bermaydi), **yetkazish PII chegarasi to'liq ishlaydi**
(tayinlangan omborchi ko'radi → "Yetkazildi" dan keyin yo'qoladi), ta'minotchi tafsiloti
rol himoyasi, narx-override ko'rinishi faqat ADMIN/MENEJER uchun, **SEC-05 ning 9 qatori
regressiyasiz**. Barcha sahifalarda kutilmagan JS xatosi, `undefined`/`NaN` yoki oq ekran
**topilmadi**.

Portlar to'xtatilgan; `binokor_db` ga **birorta so'rov yuborilmagan** (bitta tasodifiy
urinish ruxsat tizimi tomonidan bloklangan).

## UX-2-FIX bajarildi (2026-11-15, 20:15)

Yuqoridagi "Frontend 2-tur auditi" bo'limining barcha 6 bandi tuzatildi:

- **1 (🔴):** `ReceiveTransferModal.tsx` endi modal ochilganda `GET
  /warehouse-transfers/:id` (tafsilot, `items` bilan) alohida so'raydi
  (`enabled: !!transfer`, yuklanish holati bilan), so'ng har bir qator uchun
  miqdor inputi render qilinadi (standart -- yuborilgan miqdor, oshirish
  mumkin emas) va "Yo'qotish: N dona" ko'rinadi. `ReceiveTransferModal.test.tsx`
  (yangi fayl, 5 test).
- **2 (🔴):** `stock_level` endi `warehouseId` filtrisiz (global ro'yxat,
  dashboard) **umumiy qoldiq** (`sa.total`) bo'yicha, filtr bilan esa **aynan
  shu ombordagi** qoldiq bo'yicha hisoblanadi ("eng yomon ombor" o'rniga) --
  `common/stock-level.util.ts`dagi yangi `levelSql()` SQL shablon funksiyasi,
  `ProductsService.levelSqlFor()`. Dashboard "Kritik qoldiq" (`low_stock_count`)
  xuddi shu ta'rifga o'tkazildi (`ReportsService.countCriticalProducts()`,
  `is_active` filtri bilan ham moslashtirildi) -- ro'yxat va dashboard soni
  endi izchil. `products.e2e-spec.ts`ga yangi describe bo'limi (4 test, shu
  jumladan dashboard-ro'yxat izchillik tekshiruvi).
- **3 (🟡):** "Sotuvni yakunlash" tugmasi o'chiq bo'lsa ANIQ sabab yoziladi
  (tugma ostida + `title`), "Mijoz" maydoni yulduzcha bilan majburiy
  ko'rsatiladi. `seed.ts`ga (faqat YANGI o'rnatishlar uchun) standart
  "Noma'lum xaridor" mijozi qo'shildi, POS'da bir bosishda tanlanadi.
  Mavjud o'rnatishlar uchun eslatma `ISHGA-TUSHIRISH.md` 8b-bandida.
  `NewOrderPage.test.tsx`ga 4 yangi test.
- **4 (🟡):** "Sotuv tarkibi" (va "To'lovlar tarixi") jadvallari `TableWrap`
  (mavjud `.table-wrap` naqshi) bilan o'raldi -- 768px'da jadval SAHIFA
  emas, shu konteyner ICHIDA aylanadi. Qidiruv natijasida **yana 4 sahifada**
  xuddi shu nuqson topildi (`CashShiftPage.tsx`, `WarehouseTransfersPage.tsx`,
  `ProductDetailPage.tsx` -- 2 jadval, `SupplierDetailPage.tsx` -- 2 jadval) --
  ularning hammasi ham tuzatildi. (`ReportsPage.tsx`/`DashboardPage.tsx`
  tekshirildi -- ular allaqachon xom `className="table-wrap"` bilan to'g'ri
  edi, o'zgarish kerak emas edi.)
- **5 (🔵):** `useFiscalStatus(orderId, canHandlePayment)` va
  `useCashShifts(params, canSeeHistory)` -- ikkisi ham endi ruxsati yo'q
  rol uchun so'rov umuman yubormaydi (`enabled` parametri, backend
  `@Roles` bilan bir xil to'plam).
- **6 (🔵):** `assignDelivery()` endi `is_active`ni tekshiradi, nofaol
  xodimga tayinlash `400` bilan rad etiladi ("Yetkazuvchi xodim bloklangan
  (nofaol)...").

**Test natijalari (oldin -> keyin):** backend unit 175 -> 175 (o'zgarmagan);
backend e2e 278 -> 283 (+5); frontend 186 -> 199 (+13). Barcha `tsc`/`lint`/
`build` (backend va frontend) toza. `binokor_db`ga tegilmagan, migratsiya
kerak emas edi (sxema o'zgarishi yo'q).



## UX-2-FIX bajarildi (2026-11-15, 20:15) — manager tasdig'i
1. **Qisman qabul ishlaydi:** modal endi `GET /warehouse-transfers/:id` ni alohida so'raydi
   (`OrderDetailPage` naqshi), miqdor inputlari render bo'ladi, **"Yo'qotish: N dona"**
   qizil rangda ko'rinadi, ortiqcha miqdorga yo'l qo'yilmaydi. 5 yangi test.
2. **`stock_level` yangi ta'rifi:** yangi `common/stock-level.util.ts`; global ro'yxat va
   dashboard **umumiy qoldiq** bo'yicha, `warehouseId` filtri bilan **aynan o'sha ombor**
   bo'yicha. `ReportsService.countCriticalProducts()` ham shu ta'rifga o'tkazildi — dashboard
   soni va `/products/low-stock` soni endi **bir xil asosdan**. Per-ombor ko'rinishlar
   (`findOne`, StockPage, dashboard pastki ro'yxati) ataylab eski mantiqda qoldirildi —
   ular operatsion maqsadga xizmat qiladi (qaysi filialda tugagan), headline KPI emas.
3. **POS:** mijoz maydoni yulduzcha bilan majburiy, tugma o'chiq bo'lsa **aniq sabab**
   ko'rsatiladi; `seed.ts` ga standart **"Noma'lum xaridor"** mijozi va POS da bir bosishli
   tugma qo'shildi (faqat yangi o'rnatishlar uchun; mavjudlari uchun `ISHGA-TUSHIRISH.md`
   8b-bandida eslatma). MSW mock ham yangilandi.
4. **Jadval overflow:** 6 sahifada 8 jadval `TableWrap` ga o'raldi; `ReportsPage`/`DashboardPage`
   allaqachon to'g'ri edi.
5. **Behuda 403 so'rovlari:** `useFiscalStatus` va kassa smenasi tarixi endi `enabled` sharti
   bilan rolga qarab yuboriladi.
6. **`assignDelivery`** nofaol xodimga tayinlashni 400 bilan rad etadi (D3 ochiq bandi yopildi).

O'lchov: backend unit 175 (o'zgarmagan), e2e **278 → 283**, frontend **186 → 199**;
`tsc`/lint/build toza. Migratsiya kerak bo'lmadi, `binokor_db` ga tegilmadi.


## Ketma-ket tekshiruv darvozasi va maksimal parallellik (2026-11-16, 00:10)
Foydalanuvchi **ketma-ket takroriy tekshiruvlar** va maksimal agent parallelligini talab qildi.

### MT agentiga kuchaytirilgan darvoza berildi
E2e **5 marta**, `tenancy-isolation` yolg'iz **5 marta**, frontend **3 marta**, unit **2 marta**,
integratsiya skripti **2 marta**, toza o'rnatish sinovida ham e2e **2 marta** — barchasi
ketma-ket va har safar yashil. Har progondan keyin **strukturaviy invariantlar** qayta
tekshiriladi: `store_id` jadvallari = RLS jadvallari, indekssiz FK = 0, `.skip`/`.only` yo'q,
`binokor_db` 48/18/109/93, `dist/` da mock yo'q.

### Parallel ishlayotgan 5 agent (fayl doiralari kesishmaydi)
| Agent | Doira |
|---|---|
| **MT** (1-bosqich) | `03-backend/src/**`, `03-backend/test/**`, `04-database/sql/**`, `04-database/testlar/**` |
| **TEKSHIRUV** ✅ | `tekshiruvlar.sh` tayyor va o'zi sinaldi (7 bosqich) |
| **PRM-SPEC** | faqat `docs/ishlar/PRM-RUXSATLAR.md` (o'qish + bitta hujjat) |
| **SA-SPEC** | faqat `docs/ishlar/SA-PANEL-SPEC.md` (o'qish + bitta hujjat) |
| **FIGMA** ✅ | 12 freym token darajasida solishtirildi — **1🔴 + 5🟡 topildi**; **FIGMA-FIX** tuzatayapti |

### Manager o'zi topgan nuqson (MT ga topshirildi)
`store_id` ustuni **15** jadvalda, RLS esa **14** tasida — farq **`audit_logs`**. Bu aynan
MT-09 strukturaviy testi ushlashi kerak bo'lgan holat, lekin test hali yozilmagani uchun
qo'lda topildi. MT ga: yoki RLS yoqilsin (AUD-01 bilan izchil), yoki MT-09 da **aniq
istisno** sifatida belgilanib sababi izohlansin — yarim holat qolmasin.


## PRM-SPEC tayyor (2026-11-16, 00:40)
`docs/ishlar/PRM-RUXSATLAR.md` — **78 HTTP endpoint**, **18 controller** to'liq
inventarizatsiya qilindi (har biri `fayl:qator` bilan), **49 ruxsat kodi** taklif qilindi:
45 tasi mavjud `@Roles` matritsasidan **aynan** chiqarilgan (jim xatti-harakat o'zgarishi
bo'lmasligi uchun), 4 tasi SUPERADMIN-only platforma kodlari (`platform.stores.manage`,
`platform.users.manage`, `platform.permissions.manage`, `platform.audit.read`).

**Maydon darajasidagi niqoblash bo'yicha qaror (men qabul qildim):** tannarx/PII/moliyaviy
KPI uchun ruxsat kodi **qilinmadi** — `pricing.util`/`customer-pii.util`/`financial-kpi.util`
alohida mexanizm sifatida qoladi. Asos: guard arxitekturasi "hammasi yoki hech narsa" 403
beradi, bu util'lar esa **bitta javob ichida qisman** maydon olib tashlaydi — bu ikki xil
muammo. Kelajakda ularni ruxsat formulasiga ulash **aniq backlog** (PRM-09) sifatida
qoldirildi.

**`role-permissions-consistency.spec.ts` tamoyili:** AST tahlili emas, Nest'ning o'z
`Reflector`/`SetMetadata` mexanizmi orqali (metod `@Roles` klassni override qilishi
`roles.guard.ts:17` bilan bir xil hisobga olinadi) + statik `route-permission-map.ts`.
**Ikki tomonlama to'liqlik:** xaritada yo'q yangi endpoint ham, controllerda o'chirilgan
metodga ishora qiladigan "osilib qolgan" yozuv ham ushlanadi.

**Xavflar:** (1) matritsaning jim o'zgarishi → konsistentlik testi merge'ni bloklaydi;
(2) `deny` override tufayli xodim tushunmay qolishi → audit yozuvi + keshsiz qayta hisoblash
+ 403 dan keyin `/auth/me` ni qayta so'rab tushunarli xabar; (3) **ADMIN o'ziga ruxsat
qo'shib olishi** → ikki qatlam: `@Roles(SUPERADMIN)` qattiq guard **va** seed darajasida
`platform.permissions.manage` hech qachon ADMIN qatoriga yozilmasligi ("default deny"),
ikkinchisi ham konsistentlik testi bilan tasdiqlanadi.


## SA-SPEC tayyor (2026-11-16, 00:55)
`docs/ishlar/SA-PANEL-SPEC.md` — **6 sahifa** spetsifikatsiya qilindi: do'konlar ro'yxati,
do'kon tafsiloti, foydalanuvchilar, foydalanuvchi tafsiloti (Do'konlar + Ruxsatlar tab'lari),
audit (barcha do'konlar), va ixtiyoriy superadmin dashboard.

### Dizayner qarori — **alohida `SuperadminLayout`** (mavjud `AppLayout` emas)
Asos juda yaxshi: `AppLayout.tsx` ichida `useLowStockProducts(5)` (topbar bildirishnomasi)
va `useGlobalSearch` (`/products`, `/customers`, `/orders` ga so'rov) **shartsiz** chaqiriladi
— SUPERADMIN tokeni bilan bular SA-09 bo'yicha **har doim 403** beradi. Buni "shartli
o'chirish" bilan tuzatish mumkin edi, lekin bu aynan nuqsonlar registridagi "bitta komponent
ichida ikki rol uchun shartli mantiq" xatosi naqshini takrorlardi. Alohida layout bilan
do'kon-skopli so'rovlar **strukturaviy ravishda mavjud emas** (chaqirish joyi yo'q) va SA-09
xavfi kod darajasida yo'qoladi. CSS klasslari o'zgarishsiz qayta ishlatiladi — faqat yangi JSX.

### Boshqa qarorlar
- **Do'kon tanlash (SA-06):** alohida sahifa emas, `LoginPage` ichida **ikkinchi qadam modali**;
  `auth.store.ts` buni `register()` dagi `pending` javob naqshi bilan bir xil uslubda
  qayta ishlaydi. Bitta do'konli foydalanuvchi uchun oqim **o'zgarmaydi** (regress yo'q).
- **Ruxsatlar UI si (PRM-02) — uch aniq holat:** "Roldan" (kulrang, passiv), "Qo'lda
  berilgan" (rangli), "Qo'lda taqiqlangan" (qizil). **Beshta xavfli ruxsat** (tannarx
  ko'rish, moliyaviy hisobot, to'lov qabul qilish, auditni ko'rish, mijoz kontakti) alohida
  bo'limda va yoqishdan oldin `ConfirmModal` bilan.
- **Yangi komponent o'ylab chiqarilmadi** — 20+ mavjud komponent qayta ishlatiladi
  (`fayl:qator` bilan ko'rsatilgan), namuna sifatida `UsersPage`, `AuditLogsPage`,
  `SupplierDetailPage` naqshlari olingan.
- **Oldindan shart qayd etildi:** `domain.ts` dagi `UserRole` ittifoqiga `SUPERADMIN`
  qo'shilishi kerak (PRM bosqichida bajariladi).


## TEKSHIRUV darvozasi tayyor (2026-11-16, 01:30)
`tekshiruvlar.sh` (repo ildizi, 7 bosqich): statik → unit ×N → e2e ×N → frontend ×N →
buildlar → **strukturaviy invariantlar** → ixtiyoriy integratsiya (jonli serverni o'zi
ko'taradi va `trap` bilan **albatta** to'xtatadi).
Bayroqlar: `--e2e N`, `--unit N`, `--front N`, `--integratsiya [N]`, `--tez`,
`--rls-istisno`, `--db-kutilgan`, `--json`, `--yordam`. DB paroli `.env` dan o'qiladi va
hech qayerda chiqarilmaydi. `README.md` va `docs/ISHGA-TUSHIRISH.md` ga qo'shildi
(chiqarishdan oldin `./tekshiruvlar.sh --integratsiya 2` tavsiyasi).

### 🔴 Skript o'zini sinaganda IKKI HAQIQIY NUQSON topdi (va tuzatdi)
1. **Eng muhimi — yolg'on "OK":** `if ! cmd; then rc=$?; fi` naqshi bash semantikasi bo'yicha
   **har doim `rc=0`** qaytaradi. Natijada **e2e 22 ta test yiqilganda ham skript "✅ OK"
   deb ko'rsatardi** — ya'ni darvozaning o'zi ishonchsiz bo'lardi. `if cmd; then rc=0;
   else rc=$?; fi` ga almashtirildi va "N yiqildi" sonini o'qiydigan **ikkinchi himoya
   chizig'i** qo'shildi.
2. Parametr kengaytirish ichidagi apostrof butun faylni sintaksis xatosiga olib kelardi.
3. (kosmetik) `comm` tartib ogohlantirishi — `LC_ALL=C` bilan tuzatildi.

Bu — "tekshiruvchini ham tekshirish kerak" degan qoidaning amaliy tasdig'i: agar skript
o'zi sinalmaganda, u butun loyihani **yashil deb yolg'on ko'rsatib** turardi.

### Skript o'lchagan hozirgi holat (MT ishi davom etmoqda)
- backend unit **3 yiqilgan**, e2e **22 yiqilgan** (3 progonda bir xil → flaky emas,
  barqaror regress), integratsiya **171/174** (3 POS-03 testi);
- frontend **199/199 yashil** (2 progon), buildlar ✅;
- **strukturaviy invariantlar hammasi yashil:** `store_id`/RLS mos (`audit_logs` istisnosi),
  indekssiz FK **0**, `.skip`/`.only` yo'q, `dist/` toza, migratsiyalar **01-26 uzluksiz**,
  `ALL_ENTITIES` **24 = 24**, `binokor_db` **48/18/109/93**.

Bu raqamlar MT agentiga aniq ro'yxat sifatida uzatildi: yakunlashdan oldin
**3 unit + 22 e2e + 3 integratsiya** testi yashil bo'lishi shart.


## Dizayn-moslik auditi (2026-11-16, 05:50) — 12 freym token darajasida
**Yaxshi xabar:** `01-figma-dizayn/tokens/tokens.css` va `02-frontend/src/styles/tokens.css`
— **bayt-baytiga bir xil** (106 CSS o'zgaruvchi, 0 farq). Sarlavha/subtitle/tugma/karta/
jadval/badge tokenlari **aynan mos** (o'lchangan: 24px/700/lh32, 40px tugma, r12px karta,
52px jadval qatori, barcha badge ranglari) — umumiy qatlamda **drift yo'q**.

### 🔴 Inter shrifti HECH QACHON yuklanmaydi (butun ilovaga ta'sir qiladi)
`02-frontend/index.html` da Google Fonts `<link>` lari **umuman yo'q**, `package.json` da
shrift paketi ham yo'q. Brauzerda tasdiqlangan: **`document.fonts` bo'sh massiv**. Ya'ni
`--font-sans: "Inter", ...` e'lon qilingan, lekin Inter hech qanday yo'l bilan yuklanmaydi
va ilova **12+ sahifada** fallback shriftda chiqadi. Sinov mashinasida OS da Inter o'rnatilgan
bo'lsa bu **sezilmay qoladi** — aynan shuning uchun hech kim payqamagan.

**Manager qarori: Google Fonts `<link>` EMAS, `@fontsource/inter` bilan o'zida joylash.**
Sabab: bu **lokal serverda** ishlaydigan do'kon ERP si — internet sekin yoki yo'q bo'lsa
tashqi shrift yuklanmaydi va ilova baribir fallback'ga tushadi; bundan tashqari tashqi
domenga so'rov maxfiylik jihatidan ham keraksiz. `@fontsource` bundle ichiga kiradi va
**oflayn ishlaydi**.

### 🟡 Qolgan 5 band va qarorlar
- **Dashboard mini-jadvali:** maketda `.dash-table` (td 28px / padding 4px), amalda oddiy
  `.table` (**52px / 12px**) — +24px balandlik, kartada kamroq qator. Qoida `shell.css` ga
  ko'chiriladi va qo'llanadi.
- **Ombor "Qiymat" formati:** maketda to'liq ("712 300 000 so'm"), amalda qisqartirilgan
  ("783,9 mln") — `LOYIHA-BRIEF` 8-bandiga zid. **Murosa:** tor kartada qisqartirilgan
  qoladi, lekin to'liq qiymat `title`/`aria-label` da **majburiy**, va chetlanish brief
  moslik jadvalida **hujjatlashtiriladi** (jim qolmaydi).
- **PDF eksport** `disabled` holatda turadi → **olib tashlanadi** (mavjud bo'lmagan
  funksiyani UI da reklama qilmaslik), backlog'ga yoziladi.
- **Register'da Rol/Ombor yo'qligi** — SEC-01 bo'yicha **ataylab** (mijoz o'ziga ADMIN
  rolini tanlab olmasligi uchun). Kod o'zgarmaydi, faqat brief va nuqsonlar registrida
  izohlanadi.
- **Profilda "Ombor" selecti** — `users` da bunday maydon bo'lmasa, bu ma'lumot modeliga
  yangi maydon talab qiladi → doiradan tashqari, backlog'ga.
- Kosmetik: grafik legendasi tartibi, 5-KPI grid moslashuvi, ustun sarlavhalari uzunligi.

### Yangi 5 sahifa (maketi yo'q) — dizayn izchilligi ✅
`CashShiftPage`, `WarehouseTransfersPage`, `SupplierDetailPage`, `AuditLogsPage`,
`PrivacyPage` — hammasi mavjud `Card`/`Badge`/`Table` komponentlari va `shell.css`
utility klasslarini ishlatadi, **birorta "o'zidan o'ylab topilgan" CSS klass yo'q**.
Kassa smenasi holati mavjud `badge--yangi`/`badge--tolangan` semantikasini oqilona
qayta ishlatgan.

### Auditorning halol cheklovi
Brauzer paneli 1440px da to'liq screenshot ololmagan (~500px dan keyin kesadi), shuning
uchun dalillar **`getComputedStyle`/`getBoundingClientRect` orqali o'lchangan raqamlar**
— sof piksel solishtiruv emas, lekin "aniq raqamlar" talabini qondiradi.


## MT (1-bosqich) — kod bajarildi, manager o'lchadi (2026-11-16, 13:55)
`./tekshiruvlar.sh --unit 1 --e2e 3 --front 2` → **PASS**: unit **177/177**,
e2e **336/336 (3 progon)** — boshlang'ich 283 edi, **+53 yangi test**; frontend
**199/199 ×2**; buildlar ✅; strukturaviy invariantlar hammasi yashil; `binokor_db`
**48/18/109/93 o'zgarmagan**; migratsiyalar **01..26 uzluksiz**.

**Bajarilgan:** `stores`/`user_stores`, 12 jadvalga `store_id NOT NULL` + backfill
("Asosiy do'kon", ID qattiq kodlanmagan), `storeId` **faqat tokendan** (`JwtStrategy`
har so'rovda DB dan o'qiydi, JWT payloadda yo'q), `order_number` → `UNIQUE(store_id,
order_number)` va hisoblagich `(store_id, year)`, do'konni bloklash → barcha xodim 401,
MT-08 uchun **statik test** (`store_id = 1` qattiq kodlanmasligi), MT-09 strukturaviy
test (`audit_logs` istisnosi aniq hujjatlashtirilgan), MT-10 `withSuperadminContext()`
bilan uchta skript, AUD-01 (`findAll` da **majburiy** `store_id` filtri, ADMIN uchun ham).

**Izolyatsiya matritsasi:** `tenancy-isolation.e2e-spec.ts` — **43 test**, 12 jadval,
qoida: tenant chegarasida **har doim 404** (mavjudligini oshkor qilmaslik), 403 faqat
rol tekshiruvida. Ikki do'kon **mustaqil** `SOT-2026-000001` yarata oladi (409 yo'q).

`integratsiya-test.py` dagi eskirgan sonlar tuzatildi (23→**25** jadval, 41→**57** FK,
ikkala bazada tasdiqlangan) → **174/174 ×2**.

### 🔴 Ishchi agent O'ZI oshkor qilgan kamchilik — RLS amalda ishlamaydi
Ilova ulanadigan `postgres` roli **SUPERUSER** (`rolbypassrls=t`), PostgreSQL semantikasiga
ko'ra bunday rol **`FORCE ROW LEVEL SECURITY` ni ham chetlab o'tadi**. Bundan tashqari
agent `TenancyInterceptor` + `typeorm-transactional` yondashuvini sinab ko'rib
**qaytargan** (haqiqiy nuqson sababli: `dataSource.transaction()` da kontekst chetlab
o'tilib `cash-shifts.close()` eski ma'lumot qaytargan) — demak `SET LOCAL
app.current_store_id` **ham hech qayerda o'rnatilmaydi**.

**Natija:** 14 jadvalda policy yozilgan, lekin **hech qachon qo'llanmaydi**; hozirgi himoya
**faqat servis darajasidagi filtr** — ya'ni aynan `ACCEPTANCE-2.md` A.3 bandi **ishonchsiz
deb rad etgan** bir qatlamli yondashuv (bu loyihada xuddi shu naqsh **6 marta** teshilgan).

**Nachalnikka topshirildi:** amalda tasdiqlash (`rolbypassrls`, `app.current_store_id`
o'rnatilmagan holatda 0 qatormi yoki hammasi), so'ng tuzatish: ilova uchun **alohida
BYPASSRLS bo'lmagan DB roli** + ishonchli `SET LOCAL` mexanizmi + `rls-policy` ga yangi
test (rol `bypassrls` emasligi va o'rnatilmagan kontekstda **0 qator**). Doirasidan
oshsa — aniq reja bilan hisobot berib, alohida **MT-RLS** agentiga topshiriladi.

### Qolgan ochiq bandlar (nachalnikka o'tkazildi)
- Toza o'rnatish sinovi **321/321** da o'tkazilgan, keyin +15 test qo'shilgan → **yakuniy
  336 bilan qayta** o'tkazilishi kerak.
- `assignDelivery()` dagi "boshqa do'kon xodimi" tekshiruvi **test bilan qoplanmagan**.
- `POST /orders` da HTTP kod ikkilanishi: `product_id` → 400, `customer_id`/`warehouse_id`
  → 404 (izolyatsiya natijasi bir xil, lekin kod izchil emas).
- **SA-06** (ko'p-do'konli login tanlash) yo'q — hozir eng ilk faol biriktirish olinadi;
  PRM/SA bosqichida hal qilinadi.
- Muhim ishlatish tartibi: `01-schema.sql` — **yagona konsolidatsiyalangan** fayl;
  raqamlangan `04..26` ni undan **keyin** qayta qo'llash xato beradi.

---

## GitHub ga push qilindi va ish to'xtatildi (2026-11-20)

Remote: `https://github.com/alimboyevjayxun007/binokor-pos.git` (`origin/main`).
**Jami 21 commit** push qilindi, ishchi daraxt **toza** (0 fayl), `main` remote bilan sinxron.

Oxirgi uch commit shu sessiyada qo'shildi:
- `061cdfb` — **Binokor POS System logotipi**: to'liq logo (kirish/ro'yxatdan o'tish),
  kvadrat belgi (sidebar + favicon), `index.html` sarlavhasi. Termal chekka ataylab
  qo'yilmadi (58/80mm bir rangli printerda gradientli SVG bosilmaydi; chekda allaqachon
  do'konning rasmiy nomi va STIR/INN bor).
- `c308fde` — **2-bosqich (WIP)**: ko'p-do'konlilik backbone (MT-01..10 + AUD-01).
  Commit xabarida **RLS ochiq bandi halol yozilgan**.

### Push paytidagi o'lchov (hammasi yashil)
backend `tsc` 0, unit **177/177**, e2e **336/336**; frontend `tsc` 0, **199/199**,
build ✅; `binokor_db` **48/18/109/93 o'zgarmagan**.

### 🔴 Ish to'xtatilgan paytdagi ASOSIY ochiq band — RLS amalda faol emas
Ilova `postgres` (SUPERUSER, `rolbypassrls=t`) roli bilan ulanadi va bunday rol
`FORCE ROW LEVEL SECURITY` ni ham chetlab o'tadi → 14 jadvalda policy yozilgan, lekin
**qo'llanmaydi**. Hozirgi haqiqiy izolyatsiya — servis darajasidagi `WHERE store_id`
filtri (43 izolyatsiya testi aynan shuni tasdiqlaydi), lekin `ACCEPTANCE-2.md` A.3
**qatlamli** himoyani talab qiladi.

Nachalnik ko'rigi shu bo'shliqni yopish ustida ishlagan (`27-rls-enforcement-role.sql`,
`tenancy.interceptor.ts`, `src/common/tenancy/` — hammasi commit qilingan), lekin
**haftalik limit (21-noyabr, 12:00) sababli yakunlanmadi**.

### Ishni davom ettirish uchun navbat
1. **MT-RLS**: ilova uchun BYPASSRLS bo'lmagan alohida DB roli + ishonchli
   `SET LOCAL app.current_store_id` mexanizmi + test (rol `bypassrls` emasligi va
   kontekstsiz holatda **0 qator**). `typeorm-transactional` qaytarilmasin — u
   `cash-shifts.close()` da eski o'qish nuqsoniga olib kelgan.
2. Toza o'rnatish sinovi **yakuniy 336** bilan; `assignDelivery()` uchun e2e test;
   `POST /orders` HTTP kod izchilligi (400 vs 404).
3. **2-bosqich davomi**: PRM (ruxsatlar, tayyor 49 kodli katalog —
   `PRM-RUXSATLAR.md`), SA (superadmin backend + panel, tayyor 6 sahifali spetsifikatsiya
   — `SA-PANEL-SPEC.md`), AUD-02..05, SA-06 (ko'p-do'konli login tanlash).

---

## MT-RLS yopildi — RLS endi AMALDA majburlanadi (2026-11-24)

Yuqoridagi navbatning **1-bandi bajarildi**. Ish ikki bosqichda bordi: birinchi ishchi
agent 12 spec faylini moslab to'xtatildi, ikkinchisi qolganini tugatdi; manager oraliqda
`users.e2e-spec.ts` ni o'zi yopdi.

### Nima qilindi
- `03-backend/.env` da **`DB_APP_USER=binokor_app` yoqildi**. Bu rol `rolsuper=f`,
  `rolbypassrls=f` — demak 14 jadvaldagi `store_isolation` siyosatlari **chindan
  qo'llanadi** (ilgari ilova `postgres` SUPERUSER bilan ulanib, `FORCE ROW LEVEL
  SECURITY` ni ham chetlab o'tardi).
- **18 ta e2e spec fayli** yangi rolga moslandi: to'g'ridan-to'g'ri (HTTP'siz)
  `dataSource` murojaatlari `runWithTenantContext({ storeId, bypass: false })` ga o'raldi.
  Faqat RLS ostidagi 14 jadval o'raldi; `users`/`stores`/`units`/`payments`/`order_items`/
  `audit_logs` va h.k. ataylab tashqarida qoldirildi.
- Ikkita noodatiy naqsh alohida hal qilindi: (1) **aralash SQL** —
  `DELETE FROM supply_items WHERE supply_id IN (SELECT ... FROM supplies)` — ichki
  `SELECT` RLS jadvalidan o'qigani uchun butunlay kontekstga olindi; (2) `supplies` da
  **FK RESTRICT tartibi** kontekst chegarasi bilan to'qnashdi (`supplier_payments`
  `suppliers` dan oldin o'chirilishi shart) — kontekst blokining ichiga, lekin to'g'ri
  tartibda joylashtirildi.
- `rls-policy.e2e-spec.ts` ga **xatti-harakat testlari** qo'shildi (ilgari faqat
  strukturaviy testlar bor edi — aynan shuning uchun bu teshik testdan o'tib ketgandi):
  ulangan rol `rolsuper=false` **va** `rolbypassrls=false`; kontekstsiz holatda 14
  jadvalning har biri **0 qator**, `Asosiy do'kon` konteksti bilan esa haqiqiy son.
  `.env` dan `DB_APP_USER` olib tashlansa — test darhol yiqiladi.
- `27-rls-enforcement-role.sql` da `ALTER DEFAULT PRIVILEGES` **allaqachon bor ekan**
  (77-78 qator); SQL ga tegilmadi, faqat test qamrovi qo'shildi.

### O'lchov (`./tekshiruvlar.sh --unit 2 --e2e 5 --front 3`, ishchi agent)
backend unit **177/177** ×2 · backend e2e **339/339** ×5 (336 + 3 yangi xatti-harakat
testi) · frontend **202/202** ×3 · tsc/lint/build ✅ · migratsiyalar 01..27 uzluksiz ·
`ALL_ENTITIES` 24 ✅ · `.skip`/`.only` yo'q ✅.

---

## 🔴 HODISA (2026-11-23): e2e testlar `binokor_db` ga yozib yubordi

Darvozaning strukturaviy invarianti qizil: **kutilgan 48/18/109/93, haqiqiy
216/81/220/98** (products/customers/orders/payments).

**Sabab (manager aniqladi).** Ishchi agent buni "mening sessiyamdan oldin, ehtimol
avvalgi 2-bosqich ishida" deb baholagan edi — bu **noto'g'ri**. Qatorlarning vaqt
belgisi aniq ko'rsatadi: ifloslanish **2026-11-23, 16:18 dan** boshlangan, ya'ni
**aynan shu sessiyada, MT-RLS ishchi agenti ishga tushirilgandan keyin**. Qatorlar
shubhasiz test artefaktlari: `E2E SEC-02 mahsulot …`, `E2E-LVL-…`, do'konlar
`MT-A-…`/`MT10-…`.

**Mexanizm — repo darajasidagi haqiqiy nuqson:** `npm run test:e2e` skripti `DB_NAME`
ni **o'zi o'rnatmaydi**. To'g'ri ishlashi uchun chaqiruvchi `DB_NAME=binokor_test`
berishi SHART (`tekshiruvlar.sh:283` shunday qiladi). Buni unutib oddiy
`npm run test:e2e` yurgizilsa — `.env` dagi `DB_NAME=binokor_db` kuchga kiradi va
butun e2e to'plami ishlab turgan do'kon bazasiga yozadi. `vitest.config.e2e.ts`
izohida "barcha fayllar `binokor_test` ga ulanadi" deb **yozilgan**, lekin buni
hech narsa **majburlamagan** — hujjatdagi ogohlantirish yetarli emasligini hodisaning
o'zi isbotladi.

**Tuzatildi:** himoya endi `03-backend/vitest.config.e2e.ts` ning O'ZIDA — `DB_NAME`
berilmasa majburan `binokor_test` qo'yiladi, nomida `test` bo'lmagan baza ko'rsatilsa
esa test **umuman ishga tushmay** ochiq xato beradi. Ikkala yo'l ham amalda sinaldi.
Konfiguratsiya darajasida bo'lgani uchun himoya har qanday chaqiruv usuliga
(npm skript, to'g'ridan-to'g'ri `vitest`, IDE, CI) ta'sir qiladi.

**Muhimi — ma'lumot YO'QOLMAGAN:** seed qatorlari butun (216−168=**48** mahsulot,
81−63=**18** mijoz), faqat ortiqcha test qatorlari qo'shilgan. Taxminiy ortiqcha:
products **+168**, customers **+63**, orders **+111**, payments **+5**,
warehouses **+112**, users **+212**, categories **+70**, suppliers **+20**,
stores **+12**, stock_movements **+236**.

### ✅ `binokor_db` tozalandi (2026-11-24, baza egasi bajardi)
Manager backup oldi (`pg_dump -Fc`), FK bog'lanish grafigini bazadan o'qib 24 jadval
uchun to'g'ri o'chirish tartibini tuzdi va avval **quruq progon** (`BEGIN … ROLLBACK`)
bilan aniq nima o'chishini sanadi. O'chirishning o'zini baza egasi yurgizdi
(skript: `04-database/tozalash-2026-11-23-hodisasi.sql`, bitta tranzaksiya,
`ON_ERROR_STOP`).

O'chirilgan: **~11 400 qator** — `audit_logs` 8401, `stock_movements` 1784,
`stock` 236, `users` 212, `products` 168, `fiscal_receipts` 116, `warehouses` 112,
`orders` 110, `categories` 70, `customers` 63, `suppliers` 20, `stores` 12 va
bog'liq bolalar.

Yakuniy tekshiruv: invariant **48/18/110/94**, test artefaktlari **0 ta**,
seed butun (6 hisob: 5 seed + egasining shaxsiy ADMIN hisobi).

### 🔎 Quruq progon ochgan narsa — invariantning O'ZI eskirgan edi
Tozalashdan keyin `48/18/**110/94**` chiqdi, darvoza esa `48/18/109/93` kutardi.
Ortiqcha ikkita qator tekshirildi va ular **test artefakti EMAS** ekani aniqlandi:

> `SOT-2026-000110` — 2026-11-17, mijoz *"Mega Qurilish" MChJ*, 216 000 so'm,
> xodim *Alimboyev Jayxun*, bitta NAQD to'lov.

Bu — baza egasining ilova orqali qilgan **haqiqiy sotuvi** (seed 109 tada tugaydi).
Uni "invariantga moslash" uchun o'chirish haqiqiy savdo yozuvini yo'q qilish bo'lardi.
Shuning uchun aksi qilindi: `tekshiruvlar.sh:41` dagi kutilgan qiymat
**`48/18/110/94`** ga yangilandi, sababi izohda yozildi.

Saboq: invariant darvozasi foydali, lekin u **jonli bazaga** bog'langan — ilovada
qilingan har bir haqiqiy amal uni "buzadi". Kelgusida bu sonlarni yangilash
oddiy ish tartibiga aylanishi kerak, aks holda darvoza "bo'ri keldi" signaliga
aylanib, haqiqiy ifloslanish e'tibordan chetda qoladi.

### Yangilangan navbat
1. ~~`binokor_db` tozalash~~ — ✅ bajarildi (2026-11-24).
2. ~~**PRM** (ruxsatlar modeli)~~ — ✅ ishchi bajardi, ko'rik navbatida (pastga qarang).
3. `01-schema.sql` bo'shlig'i (🔴, pastga qarang) + toza o'rnatish sinovi **yakuniy 356**
   bilan; `assignDelivery()` uchun e2e test; `POST /orders` HTTP kod izchilligi.
4. **2-bosqich davomi**: SA (superadmin paneli) → AUD-02..05 → SA-06.

---

## PRM bajarildi — darvoza BIRINCHI MARTA to'liq yashil (2026-11-24)

Ishchi agent PRM-01..07 ni kod bilan, PRM-08 ni (ataylab) faqat hujjat darajasida yopdi.

### O'lchov (manager mustaqil yurgizdi, `--unit 2 --e2e 3 --front 2`)
backend unit **258/258** ×2 (177 eski + 75 konsistentlik + 6 guard) · backend e2e
**356/356** ×3 (339 eski + 17 yangi) · frontend **202/202** ×2 · tsc/lint/build ✅ ·
strukturaviy invariantlar ✅ · `binokor_db` **48/18/110/94** ✅ ·
**UMUMIY NATIJA: PASS** — loyiha tarixida birinchi to'liq yashil darvoza.

### Nima qilindi
- `SUPERADMIN` `UserRole` enumiga qo'shildi (`28-permissions-model.sql`). Haqiqiy PG enum
  nomi `user_role` emas, **`users_role_enum`** ekani aniqlandi (TypeORM nomlagan).
  `ALTER TYPE ... ADD VALUE` asosiy tranzaksiyadan TASHQARIDA turishi shart — amalda
  tasdiqlangan.
- `permissions` (50 kod) + `role_permissions` (125 bog'lanish) + `user_permissions`
  (`store_id` majburiy, RLS ostida — MT-09 talabi).
- `@RequirePermission` + `PermissionsGuard` (`@Roles` bilan birga — **AND**).
  **Mavjud 17 controllerning birortasi o'zgarmadi** (manager diff bilan tasdiqladi;
  yagona istisno — `auth.controller.ts`da `GET /auth/me` javobiga `permissions`
  qo'shilishi, ishchi buni o'zi oldindan oshkor qilgan).
- Effektiv ruxsat `JwtStrategy`da HAR so'rovda qayta hisoblanadi (keshsiz) — eski token
  bilan ham GRANT/REVOKE darhol kuchga kiradi.
- `PERMISSION_GRANTED`/`PERMISSION_REVOKED` audit yozuvlari alohida `permissions`
  kaliti bilan; `password_hash` yozuvga tushmasligi test bilan tasdiqlangan.

### 🛡️ Ishchi o'zi ochgan xavfsizlik teshigini o'zi topib yopdi
`UserRole`ga `SUPERADMIN` qo'shilishi `CreateUserDto`/`UpdateUserDto`dagi
`@IsEnum(UserRole)`ni ham kengaytirardi — ya'ni oddiy do'kon ADMINi
`PATCH /users/:id {role:'SUPERADMIN'}` orqali **o'ziga platforma rolini tayinlab
olishi** mumkin bo'lardi. Bu PRM-06 oldini olmoqchi bo'lgan huquq kengaytirish
stsenariysining boshqa yo'nalishi. `ASSIGNABLE_USER_ROLES` + `@IsIn` bilan yopildi
(controller/guard tegilmadi — faqat DTO validatsiyasi). Manager diffni tekshirdi.

### 🔴 OCHIQ BAND — `01-schema.sql` yangi jadvallarni QAMRAMAYDI
Darvoza uchta **ogohlantirish** berdi (natijani qizartirmaydi, shuning uchun osongina
e'tibordan chetda qolishi mumkin edi):
```
⚠️ 28-permissions-model.sql da yaratilgan 'permissions'      jadvali 01-schema.sql da topilmadi
⚠️ ... 'role_permissions' ...
⚠️ ... 'user_permissions' ...
```
Tekshirildi: `01-schema.sql` da **25** `CREATE TABLE` bor, bazada esa **28** jadval;
`SUPERADMIN` ham faqat izohlarda uchraydi, enum qiymati sifatida yo'q.
`01-schema.sql` — **yagona konsolidatsiyalangan** toza o'rnatish fayli, demak hozir
**noldan o'rnatish BUZUQ**: yangi muhitda uchta jadval ham, enum qiymati ham
yaratilmaydi → TypeORM entity'lari mavjud bo'lmagan jadvalga murojaat qiladi va
`role-permissions-consistency.spec.ts` yiqiladi.

Bu — loyihada ALLAQACHON bir marta sodir bo'lgan nuqson sinfi (SXEMA bo'limi:
"toza o'rnatish buzuq edi — tuzatildi"). Ogohlantirish darvozani qizartirmagani
uchun takrorlandi — kelgusida bu tekshiruv **FAIL** darajasiga ko'tarilishi
ko'rib chiqilsin.

### Ishchi qoldirgan halol ochiq bandlar
1. Bitta **flaky** frontend progoni (201/202) bir marta ko'rindi, 8+ qayta urinishda
   takrorlanmadi, sababi aniqlanmadi.
   **TUZATISH (nachalnik ko'rigi, 2026-11-25):** managerning "ikkita darvoza bir
   vaqtda `binokor_test`ga yozgani uchun" degan gipotezasi **NOTO'G'RI edi** —
   pastdagi nachalnik bo'limiga qarang, asl sabab butunlay boshqa va test
   bazaga umuman tegmaydi.
2. **SUPERADMIN uchun user-level override yo'q** — `user_permissions` store-skopli,
   SUPERADMIN `storeId=null`. Amaliy ta'siri hozir yo'q (bitta platforma admin),
   lekin bir nechta SUPERADMIN paydo bo'lsa ko'rinadigan cheklov.
3. **Hujjat raqam xatosi:** `PRM-RUXSATLAR.md` "49 kod" deydi, haqiqiy son **50**
   (46 mavjud + 4 platforma). SQL/testlar haqiqiy songa mos, hujjat matni
   o'zgartirilmagan.
4. `DELETE .../permissions/:code` (standart holatga qaytarish) ham
   `PERMISSION_REVOKED` deb yoziladi — "qaytarish" va "aniq DENY" orasidagi
   semantik farq audit yozuvida ko'rinmaydi.

---

## PRM nachalnik ko'rigi yakunlandi (2026-11-25)

Ko'rik ishchi ishini tasdiqladi va **to'rtta haqiqiy nuqsonni tuzatdi**. Manager
natijani mustaqil o'lchadi.

### O'lchov (manager, `--unit 2 --e2e 3 --front 3`)
backend unit **258/258** ×2 · backend e2e **358/358** ×3 (356 + ko'rikda qo'shilgan
2 test) · frontend **202/202** ×3 · tsc/lint/build ✅ · strukturaviy invariantlar ✅ ·
`binokor_db` **48/18/110/94** ✅ · **UMUMIY NATIJA: PASS**.

### 🔴→✅ `01-schema.sql` bo'shlig'i yopildi va AMALDA sinaldi
- `01-schema.sql` ga `SUPERADMIN` enum qiymati, uchta ruxsat jadvali,
  `user_permissions` uchun `ENABLE`+`FORCE ROW LEVEL SECURITY` va `store_isolation`
  policy, `binokor_app` GRANT'lari va 50 kodli seed qo'shildi (25 → **28**
  `CREATE TABLE`).
- `tekshiruvlar.sh` — bu tekshiruv **ogohlantirishdan FAIL darajasiga ko'tarildi**.
  Asos: invariant ikki marta buzilgan va ikkinchi safar ogohlantirish natijani
  qizartirmagani uchun ko'rikgacha yetib kelgan.
- **Manager mustaqil tasdiqladi:** bo'm-bo'sh `binokor_clean_test` bazasiga FAQAT
  `01-schema.sql` qo'llandi (xatosiz, 28 jadval / 50 kod / `SUPERADMIN` enumda),
  so'ng shu bazada butun e2e yuritildi → **358/358**. Ya'ni toza o'rnatish endi
  faqat "nom solishtiruvi" darajasida emas, **ishlayotgani bilan** isbotlangan.
  Vaqtinchalik baza sinovdan keyin o'chirildi.

### 🔬 Flaky test — asl sabab topildi (managerning gipotezasi NOTO'G'RI edi)
Manager buni "ikkita darvoza bir vaqtda `binokor_test`ga yozgani" bilan izohlagan
edi. Nachalnik buni rad etdi va haqiqiy sababni ko'rsatdi:

> `NewOrderPage.test.tsx` dagi `typeSequence` komponentning 50ms chegarasini
> (`barcode-scanner.util.ts`, `performance.now()` asosida) faqat haqiqiy
> `setTimeout` kechikishi orqali nazorat qilardi. `setTimeout` **kamida**
> shuncha kutishni kafolatlaydi, YUQORI chegarasi yo'q — mashina yuklanganda
> nominal 5ms amalda 50ms dan oshib ketardi va skaner evristikasi ishlamay qolardi.

Tasdiq: **9 progondan 4 tasida** aynan o'sha test yiqilgan. Test butunlay jarayon
ichida ishlaydi va bazaga **umuman tegmaydi** — demak managerning gipotezasining
asosi yo'q edi. Tuzatilgandan keyin 3 ketma-ket progon 202/202.

Saboq: "parallel jarayon aybdor" — qulay, lekin tekshirilmagan taxmin edi. Flaky
testning sababi **o'lchanmaguncha** noma'lum deb qolishi kerak.

### Boshqa tuzatishlar
- **`PERMISSION_RESET`** — uchinchi audit harakati (16 belgi, `VARCHAR(30)` ichida).
  Endi "standart holatga qaytarish" (`DELETE`) va "aniq DENY" (`PATCH`) audit
  yozuvida farqlanadi (ishchi ochiq bandi №4 yopildi).
- **Privilege-escalation e2e testi** — `PATCH /users/:id {role:'SUPERADMIN'}` ADMIN
  tokeni bilan **400** qaytarishi endi test bilan qotirildi. Tuzatishning o'zi
  ishchida bor edi, lekin uni hech narsa ushlab turmasdi.
- **`PRM-RUXSATLAR.md`** — "49 kod" → **50** (46 mavjud + 4 platforma), izohli
  tuzatish bilan (ishchi ochiq bandi №3 yopildi).

### Qolgan ochiq band
**SUPERADMIN uchun user-level override yo'q** — `user_permissions` store-skopli,
SUPERADMIN `storeId=null`. Amaliy ta'siri hozir yo'q (bitta platforma admin), lekin
bir nechta SUPERADMIN paydo bo'lsa ko'rinadigan cheklov bo'lib qoladi.

### Yangilangan navbat
1. ~~PRM ishchi + nachalnik ko'rigi~~ — ✅ yopildi.
2. ~~`assignDelivery()` e2e testi; `POST /orders` HTTP kod izchilligi~~ — ✅ yopildi.
3. ~~**SA-backend**~~ — ✅ bajarildi.
4. ~~**SA-frontend** + **AUD-02..05**~~ — ✅ bajarildi. **2-BOSQICH 33/33 YOPILDI** (eng pastga qarang).

---

## ORD navbati yopildi + darvoza diagnostikasi tuzatildi (2026-11-25)

### Bajarilgani
- **`assignDelivery()` qoplanmagan tekshiruvi** (`orders.service.ts:903-906`) endi e2e test
  bilan qotirildi: boshqa do'konga biriktirilgan xodimni yetkazuvchi qilib tayinlash → **400**.
  Yonidagi ikki tekshiruv (noto'g'ri rol, bloklangan xodim) ALLAQACHON qoplangan ekan —
  tekshirilib, takrorlanmadi.
- **`POST /orders` HTTP kod izchilligi**: `product_id` topilmaganda 400 → **404**
  (`orders.service.ts:376`). Asos — MT-03 ning 4-bandi: boshqa do'kon resursiga FK orqali
  bog'lanish urinishi "topilmadi" qaytarishi kerak, chunki so'rovchi uni UMUMAN ko'rmaydi.
  Endi uchlik (`customer_id`/`warehouse_id`/`product_id`) izchil.
  Yangi e2e test: B do'koni ADMINi A mahsulotini sotishga urinsa → **404**.
- **Frontendga ta'siri YO'Q** (tekshirildi): `apiErrorMessage()` avval backend `message`
  matnini ko'rsatadi, status-kod `switch` faqat matn bo'sh bo'lganda ishlaydi. Xabar matni
  o'zgarmagani uchun kassir ko'radigan toast bir xil qoladi.
- **Manager kengaytmasi:** ishchi doirasidan tashqarida qolgan AYNAN o'sha naqsh
  (`supplies.service.ts:199`, `warehouse-transfers.service.ts:191`) ham 404 ga keltirildi —
  aks holda ORD ishi YANGI izchilsizlik (orders 404, qolgan ikkisi 400) hosil qilardi.
  Avval tekshirildi: o'sha fayllardagi mavjud `expect(400)` testlari boshqa validatsiyalarga
  tegishli, shuning uchun buzilmadi.

### 🔬 Flaky fiskal audit testi — asl sabab topildi va tuzatildi
`fiscal.e2e-spec.ts` dagi `FISCAL_NULL_ADAPTER` audit tasdig'i vaqti-vaqti bilan yiqilardi.
Sabab: `waitForFiscalStatus()` FAQAT `fiscal_receipts` qatorini kutadi, audit yozuvi esa
fon-vazifada UNDAN KEYIN, alohida yoziladi — ya'ni kutish sharti **tekshiriladigan narsaga
emas, boshqa narsaga qaratilgan** edi. Yangi `waitForAuditRow()` yordamchisi (mavjud
`waitForFiscalStatus` bilan bir xil naqshda) buni to'g'riladi. `retry`/`skip` ishlatilmadi.

### 🔴 OCHIQ BAND — kamdan-kam uchraydigan 12 tali e2e yiqilishi
Bir darvoza progonida uchinchi e2e yurishi **347/359 (12 yiqildi)** berdi, barchasi bitta
faylda, barchasi `supertest` `_assertStatus` da (kutilgan HTTP kod kelmagan). Shundan keyin
**12 ta ketma-ket toza progon** (359/359) qayd etildi — qayta ishlab chiqarib bo'lmadi va
**sabab NOMA'LUM**. Qaysi fayl ekani ham aniqlanmadi, chunki darvoza o'sha paytda logni
o'chirib yuborardi (pastga qarang). Gipoteza bor edi (ketma-ket progonlarda to'planib
qolgan holat / limitlar), lekin u TEKSHIRILMAGAN, shuning uchun yozib qo'yilmaydi —
bu suhbatda tekshirilmagan gipoteza ikki marta noto'g'ri chiqqan.

### 🛠️ Darvoza diagnostikasi tuzatildi (asosiy saboq)
`tekshiruvlar.sh` yiqilgan progonda faqat `tail -n 15` chiqarib, vaqtinchalik logni DARHOL
o'chirardi. Vitest esa yiqilgan testlar ro'yxatini chiqish BOSHIDA, xulosani OXIRIDA yozadi
— demak oxirgi 15 qator deyarli har doim faqat "Tests N failed" xulosasi bo'lib, **qaysi
test yiqilgani yo'qolardi**. Bu kamchilik **uch marta** vaqt yo'qotdi (flaky frontend testi —
nachalnik "log fayli o'chib ketgani uchun aniqlab bo'lmadi" deb yozgan; flaky fiskal audit
testi; yuqoridagi 12 tali yiqilish, bu esa umuman qaytmadi).

Endi: yiqilgan progonning **to'liq logi** `.tekshiruv-loglar/` ga saqlanadi va yo'li
chiqariladi, yiqilgan testlar ro'yxati (`×`/`FAIL` qatorlari) esa darhol ko'rsatiladi.
Papka `.gitignore` da. Bu nosozlik SABABINI tuzatmaydi — keyingi safar u takrorlanganda
javob BIR progonda topilishini ta'minlaydi.

### O'lchov (manager, `--unit 2 --e2e 3 --front 2`)
backend unit **258/258** ×2 · backend e2e **359/359** ×3 · frontend **202/202** ×2 ·
tsc/lint/build ✅ · strukturaviy invariantlar ✅ · `binokor_db` **48/18/110/94** ✅ ·
**UMUMIY NATIJA: PASS**.

---

## SA-BACKEND bajarildi (2026-11-25)

SA bo'limi ikkiga bo'lindi: **backend** (shu yerda) va **frontend** (keyingi agent).
Sabab: frontend backend javob shakllarini talab qiladi, shuning uchun ketma-ket.

### O'lchov (manager mustaqil, `--unit 2 --e2e 3 --front 2`)
backend unit **258/258** ×2 · backend e2e **413/413** ×3 (359 + **54 yangi**) ·
frontend **202/202** ×2 · tsc/lint/build ✅ · strukturaviy invariantlar ✅ ·
`binokor_db` **48/18/110/94** ✅ · **UMUMIY NATIJA: PASS**.

Yangi migratsiya KERAK BO'LMADI — `stores`/`user_stores` MT bosqichida,
`SUPERADMIN` enum qiymati va ruxsat jadvallari PRM bosqichida
`01-schema.sql` ga allaqachon qo'shilgan edi (tasdiqlandi).

### Bajarilgani
- **SA-01/02** `POST/GET /superadmin/stores`, `GET /superadmin/stores/:id`.
  Ro'yxatda har qatorda xodimlar soni, faol omborlar soni, oxirgi sotuv sanasi —
  **N+1 YO'Q**: 3 ta batch guruhlash so'rovi (`suppliers.service.ts#computeDebts` naqshi).
- **SA-03/04** `POST /superadmin/users`, do'konga biriktirish/ajratish.
  `DELETE .../stores/:storeId` bitta tranzaksiyada avval `user_permissions`, keyin
  `user_stores` ni o'chiradi (FK CASCADE yo'q — bog'liqlik `(user_id, store_id)` jufti
  orqali, shuning uchun ilova darajasida qo'lda).
- **SA-05** do'konsiz foydalanuvchi login qilsa: token YO'Q, `{blocked: true, message}`.
  Maydon nomi ATAYLAB `pending` emas — SEC-01 dagi "hisob tasdiqlanmagan" bilan
  "hisob faol, lekin biriktirilmagan" ikki xil tashxis, frontend ularni ajratishi shart.
- **SA-06 (backend)** 2+ do'konli login → `{pending_store_selection, stores, preauth_token}`
  (2 daqiqalik, `scope: 'pre-auth'`) + yangi `POST /auth/select-store`.
  `JwtStrategy.validate()` pre-auth tokenni **darhol rad etadi** — u boshqa hech bir
  endpointda ishlamaydi. `payload.storeId` ga ko'r-ko'rona ishonilmaydi: biriktirish
  `user_stores` dan qayta tasdiqlanadi (MT-02). `refresh()` tanlangan do'konni saqlaydi
  — aks holda yangilashdan keyin "eng ilk do'kon"ga sirpanib ketardi (ishchi testda topdi).
- **SA-07** do'kon ADMINi tomoni PRM da allaqachon yopilgan edi (`ASSIGNABLE_USER_ROLES`),
  tegilmadi; `POST /superadmin/users {role:'SUPERADMIN'}` endi ishlaydi.
- **SA-09** `TenancyInterceptor` — SUPERADMIN `@Roles` siz ("ochiq") endpointga kirsa,
  controllergacha yetmasdan aniq **403** (bo'sh `200 []` emas). Istisnolar:
  `AuthController` (o'z profili), `UnitsController` (global jadval),
  `ShopConfigController` (bazaga umuman tegmaydi).
  **Manager tekshirdi:** butun blok `if (role === SUPERADMIN)` ichida — mavjud 4 rol
  uchun bitta qator ham o'zgarmaydi, global interceptor bo'lgani uchun bu muhim edi.

### Ishchi topgan va tuzatgan haqiqiy ziddiyat
Dastlab `login()` biriktirishlarni `is_active` bo'yicha filtrlardi — bu
`mt07-store-deactivation.e2e-spec.ts` ni BUZDI (MT-07: do'kon nofaol bo'lsa ham login
muvaffaqiyatli, rad etish KEYINGI so'rovda). Tuzatish: `login()` endi faqat biriktirish
SONIGA (0/1/2+) qaraydi, `is_active` tekshiruvi ataylab keyingi bosqichga
(`JwtStrategy.validate()` yoki `selectStore()`) qoldirilgan.

### 🔴 OCHIQ BAND — spetsifikatsiya talabi bajarilmagan
`ACCEPTANCE-2.md` B-bo'lim xavf jadvalida SA-01/SA-04 uchun **parallel-so'rov (poyga)
testi "MAJBURIY"** deb belgilangan — bir vaqtda ikki SUPERADMIN bitta foydalanuvchini
biriktirishga urinishi. Ishchi uni yozmagan (o'zi halol qayd etgan). Himoyaning o'zi
bazada BOR (`UNIQUE(user_id, store_id)`), lekin **test bilan qotirilmagan**.
Bu loyihada poyga holatlari ilgari ikki marta haqiqiy nuqson bo'lgan (D1 — uchta,
D2 — bitta kritik), shuning uchun ko'rikda MAJBURIY bajariladi.

### Boshqa ochiq bandlar (ishchi halol qayd etgan)
1. **Nofaol do'konlar login tanlov ro'yxatida ko'rsatiladi** — MT-07 izchilligi uchun
   ataylab; tanlansa 403. SA-frontend UI da buni "nofaol" belgisi bilan ko'rsatishi kerak.
2. **`/superadmin/*` yo'llari uchun `AUDIT_ENTITY_REGISTRY` kaliti yo'q** — audit
   avtomatik yoziladi, lekin diff/snapshot emas, faqat tozalangan fallback. AUD-02..05
   doirasiga tegishli bo'lishi mumkin.
3. **`POST /superadmin/users`** faqat bitta `store_id` qabul qiladi (`store_ids[]` emas);
   ko'p do'kon uchun SA-04 alohida chaqiriladi. Spetsifikatsiya ikkisini ham taklif qilgan.

### SA-frontend agenti uchun javob shakllari
`POST /auth/login` endi **uch xil** javob beradi: oddiy `AuthResult` (1 do'kon),
`{blocked: true, message}` (SA-05), `{pending_store_selection: true, stores, preauth_token}`
(SA-06). Oxirgisida UI do'kon tanlash modalini ko'rsatib,
`POST /auth/select-store {preauth_token, store_id}` chaqiradi.
`GET /superadmin/stores` qatorlarida `employee_count`, `active_warehouse_count`,
`last_sale_at`; `:id` da qo'shimcha `staff[]`.
**`USER_ROLES` ga `SUPERADMIN` QO'SHILMAYDI** — `SA-PANEL-SPEC.md` ning "0. Oldindan
shart" bandi eskirgan (sabab `domain.ts:10-20` izohida).

---

# 2-BOSQICH YAKUNLANDI — 33/33 (2026-11-27)

Oxirgi to'rtta band (SA-frontend, AUD-02..05, majburiy poyga testi va ikki
endpoint bo'shlig'i) yopildi.

## Yakuniy o'lchov (manager mustaqil, `--unit 3 --e2e 3 --front 2`)
backend unit **258/258** ×3 · backend e2e **453/453** ×3 · frontend **253/253** ×2 ·
tsc/lint/build (ikkala tomon) ✅ · strukturaviy invariantlar ✅ ·
`binokor_db` **48/18/110/94** ✅ · **UMUMIY NATIJA: PASS**.

## SA-frontend (SA-08, SA-06 UI, SA-10)
Beshta sahifa testlari bilan: do'konlar, do'kon tafsiloti (xodimlar jadvali),
foydalanuvchilar, foydalanuvchi tafsiloti (ruxsat matritsasi — *Roldan* /
*Qo'lda berilgan* / *Qo'lda taqiqlangan*, xavfli ruxsatlar uchun `ConfirmModal`),
audit. Alohida `SuperadminLayout` — `AppLayout` dagi do'kon-skopli so'rovlar
(`useLowStockProducts`, `useGlobalSearch`) u yerda **strukturaviy ravishda mavjud
emas**, shuning uchun SA-09 bo'yicha 403 xavfi kod darajasida yo'qoladi.

`USER_ROLES` ga `SUPERADMIN` **qo'shilmadi** (spetsifikatsiyaning eskirgan
"0. Oldindan shart" bandi ataylab bajarilmadi) — faqat `USER_ROLE_LABEL` ga
yorliq qo'shildi.

### Yo'l-yo'lakay topilgan haqiqiy nuqson — `Modal.tsx`
Fokus/overflow effekti `[open, onClose]` ga bog'liq edi. `onClose` odatda inline
funksiya bo'lgani uchun **har bir ota-render** effektni qayta ishga tushirib,
fokusni birinchi maydonga qaytarardi — ko'p maydonli formalarda ikkinchi
maydondan boshlab matn noto'g'ri joyga yozilardi. Effekt ikkiga bo'lindi:
fokus faqat `[open]`, Escape tinglovchisi `[open, onClose]`.
Bu **barcha** modal formalarga ta'sir qiladi — SA ishi butun ilovadagi
nuqsonni ochib berdi.

## AUD-02..05 + majburiy poyga testi
- **Poyga testi** (SA ishchisi qoldirgan, spetsifikatsiya "MAJBURIY" degan):
  `Promise.all` bilan **10 ta parallel** `POST /superadmin/users/:id/stores` →
  aynan bittasi 201, qolgani 409, bazada bitta qator.
  SA-01 uchun ataylab yozilmadi va asoslandi: `stores.name` UNIQUE EMAS
  (MT-01 qarori), demak raqobat qiladigan cheklov umuman yo'q — bu poyga
  holati emas.
- **AUD-02** `GET /audit-logs` → `@Roles(ADMIN, SUPERADMIN)`, javobda `store`
  relation, ixtiyoriy `?storeId=` filtri.
  Bu o'zgarish PRM konsistentlik testini buzishi muqarrar edi (u kod
  `@Roles` ini bazadagi `role_permissions` bilan AYNAN solishtiradi) — shuning
  uchun `role_permissions` ga `('SUPERADMIN','audit_logs.read')` qo'shildi,
  yangi migratsiya `29-audit-superadmin-permission.sql` **va** `01-schema.sql`
  ga yozildi, ikkala bazaga qo'llandi.
  Alohida `platform.audit.read` kodi ATAYLAB ishlatilmadi: `PermissionsGuard`
  ko'p kodni **AND** mantiqda tekshiradi, OR emas.
- **AUD-03** yangi harakat kodlari (`STORE_CREATED`, `STORE_DEACTIVATED`,
  `STORE_REACTIVATED`, `USER_ASSIGNED_TO_STORE`, `USER_REMOVED_FROM_STORE`),
  `/superadmin/*` uchun `AUDIT_ENTITY_REGISTRY` kalitlari.
- **AUD-04** `STORE_SELECTED` audit yozuvi.
- **AUD-05** o'zgarish talab qilmadi — `audit-prune` MT-10 da allaqachon
  `withSuperadminContext()` bilan ishlaydi, ikki-do'konli testi ham bor.

## 🔴 Manager topgan ikkita bo'shliq (topshiriq kamchiligi)
Parallel ishlagan ikki agentning kontraktlari to'liq tutashmagan edi:
1. **`GET /superadmin/users` va `GET /superadmin/users/:id` YO'Q edi** —
   frontend ularni chaqirardi. Sabab: manager topshirig'ida SA-03 faqat
   `POST` sifatida yozilgan, holbuki B.3 sahifasi ro'yxat endpointini talab
   qiladi.
2. **`PATCH` va `DELETE /superadmin/users/:id` YO'Q edi** — `SuperadminUsersPage`
   da "Tahrirlash", "O'chirish", "Faollashtirish" tugmalari **ko'rinardi va
   404 qaytarardi**.

Ikkalasi ham yopildi. `DELETE` da `modules/users` dagidan **ko'proq** FK himoyasi:
7 ta jadval (`orders` ikki ustun, `stock_movements`, `payments`, `cash_shifts`
ikki ustun, `supplies`, `supplier_payments`, `warehouse_transfers` ikki ustun) —
har biri aniq **409**, 500 emas. O'zini o'chirish → **400**.

**Saboq:** frontend testlari API qatlamini mock qiladi, shuning uchun ular
yashil bo'lishi integratsiya ishlashini **isbotlamaydi**. Parallel agentlar
bilan ishlaganda kontraktlarni kod darajasida solishtirish SHART — manager
`PlatformUser`, `SuperadminStoreAssignment` va audit `store` relation'ini
aynan shunday tekshirdi.

## 🔬 `stock.service.spec.ts` — uchinchi "flaky" holat, asl sababi topildi
Unit to'plamining bir progonida `DAT-01 (SQL vs oracle)` testi yiqildi.
Ishchi agent buni "allaqachon ma'lum flaky test" deb baholadi — **bu
asossiz edi**: bu fayl hech qayerda flaky deb qayd etilmagan, oldingi
tuzatishlar butunlay boshqa fayllarga (`NewOrderPage.test.tsx`,
`fiscal.e2e-spec.ts`) tegishli.

Haqiqiy sabab: `Error: Test timed out in 5000ms` — test **5088ms** ishlagan.
Bu to'rtta test haqiqiy bazada `runIsolated()` orqali butun `stock` jadvalini
JS da qayta hisoblaydi (~5s), lekin ularga ANIQ timeout berilmagan, shuning
uchun Vitest standart **5000ms** ni qo'llagan — byudjet bajariladigan ishdan
kichik edi. Shu fayldagi `beforeAll` bloklari esa allaqachon `60_000`
ishlatadi. To'rttasiga ham aniq timeout qo'shildi (`retry` EMAS — muammo
beqarorlikda emas, chegarada).

**Darvoza diagnostikasi tuzatishi o'zini oqladi:** manager unit to'plamini
4 marta qayta yurgizdi — to'rttasi ham toza (qayta ishlab chiqarib bo'lmadi),
sabab esa `.tekshiruv-loglar/backend-unit-2-progon.log` dan BIR QARASHDA
topildi. Ilgari bu log o'chirilardi — aynan shuning uchun oldingi 12 tali
e2e yiqilishi hamon sababi noma'lum bo'lib qolgan.

## Qolgan ochiq bandlar (kichik, hujjatlashtirilgan)
1. **Bir marta kuzatilgan 12 tali e2e yiqilishi** — sababi NOMA'LUM, qayta
   ishlab chiqarib bo'lmadi, o'shanda log saqlanmasdi. Takrorlansa endi
   diagnoz qilinadi.
2. **SUPERADMIN uchun user-level ruxsat override yo'q** (`user_permissions`
   store-skopli, SUPERADMIN `storeId=null`).
3. **PRM-08** — mavjud 48 endpoint hamon `@Roles` bilan; `@RequirePermission`
   ga ko'chirish ataylab backlog (har safar bitta controller).
4. `/superadmin/*` audit yozuvlari snapshot-diff bermaydi (faqat tozalangan
   fallback); `entity_id` biriktirish yozuvlarida do'kon id'siga tushadi.
5. `FK RESTRICT` tekshiruvi `supplies`/`supplier_payments`/`warehouse_transfers`
   uchun kodda bor, lekin e2e da faqat `stock_movements`/`cash_shifts` bilan
   sinalgan.
6. `PATCH /superadmin/stores/:id` faqat `{is_active}` qabul qiladi (do'kon
   ma'lumotini tahrirlash endpointi yo'q — UI da ham ataylab yo'q).

- 2026-12-18 | arxitektor | tashqi kod ko'rigi: ro'yxatdagi barcha da'volar kodda tekshirildi — 18 tasi tasdiqlanib tuzatildi (avval yiqiladigan test, keyin tuzatish), 1 tasi qisman noto'g'ri (`suppliers/:id/statement?from=abc` 500 emas 200), 1 tasi ochiq (`Barcha qurilmalardan chiqish` serverda token bekor qilmaydi — `users.token_version` kerak), qolganlari nuqson emas | muhim: SQL view'lar RLS ni aylanib o'tardi (migratsiya 34, ADR-18), 7 xil audit yozuvi `store_id=NULL` edi, `POST /users` formasi parolni yubormasdi, `GET /auth/me` 401 da refresh qilinmasdi | tafsilot: docs/NUQSONLAR-REGISTRI.md 9-bo'lim | testlar: ✅ `./tekshiruvlar.sh --integratsiya 1` PASS (unit 717 ×2, e2e 680 ×3, frontend 801 ×2, integratsiya 174/174, invariantlar 01..34) | migratsiya 34 `binokor_db` ga HALI qo'llanmagan
## ADR-15/16/17 — tarif, Payme obunasi, ABC tahlil (2026-12-18)

**Topshiriq:** superadmin boshqaradigan tarif tizimi; Payme (Merchant API va Subscribe API) to'liq integratsiyasi; obuna tugaganda do'konni avtomatik cheklash; ABC tahlil.

**Ish tartibi:** reja va shartnoma (`SPEC`) tuzildi → Payme rasmiy hujjati o'qildi → backend A (tarif/obuna/Payme), backend B (ABC), frontend (ABC) parallel → frontend (superadmin/obuna) → reviewer → tuzatishlar → darvoza.

**Nima qilindi**
- Migratsiya `33-subscriptions.sql` (idempotent, `01/02` ga ham): `tariffs`, `store_subscriptions`, `subscription_invoices` (+`prev_*` ustunlari), `payme_transactions` (RLS), `stores.access_restricted`; 5 ruxsat (`platform.tariffs.manage`, `platform.subscriptions.manage`, `subscription.read`, `subscription.pay`, `reports.abc`). Faqat `binokor_test` ga qo'llangan.
- Backend: `modules/payme`, `modules/subscription`, superadmin tarif/obuna servislari, `SubscriptionGuard`, limit servisi, `database/subscription-expiry.ts`, `GET /reports/abc`.
- Frontend: superadmin Tariflar/Obunalar/To'lovlar, do'kon tafsilotida Obuna bo'limi, `/subscription`, banner, 402 yo'naltirish, ABC sahifa.

**Reviewer topilmalari (barchasi tuzatildi):** Create/Perform/Cancel deadlock (yagona qulf tartibi + parallel test), ABC noto'g'ri sana 500 → 400, cron'ga qaramlik (lazy cheklash), qo'lda EXPIRED/unrestrict teshigi, limitni aylanib o'tish yo'llari, Payme auth throttle, qaytarish qoidasi (oxirgi to'lov, `prev_*` tiklash), karta throttle, prod'da `PAYME_MODE` majburiyligi.

**Darvoza:** `./tekshiruvlar.sh --integratsiya 1` PASS — unit 717 ×2, e2e 674 ×3, frontend 781 ×2, integratsiya 174/174, tsc/lint/build/invariantlar toza. Birinchi yurishda integratsiya skripti kutilgan jadval/FK sonini (29/67) yangilanmagani uchun yiqildi (33/73 bo'lishi kerak edi); skript tuzatilib qayta yuritildi.

**Ochiq / siz qiladigan ishlar**
- ~~Migratsiya 33 ni `binokor_db` ga qo'llash~~ — bajarildi (2026-12-18): zaxira `~/binokor_db-2026-12-18.dump`, natija permissions 58, role_permissions 137, 33 jadval, 73 FK, RLS+FORCE yoqilgan, do'kon 2027-01-17 gacha TRIAL.
- Payme kalitlari va sandbox sinovi; hujjatda Basic auth logini aniq emas (`PAYME_LOGIN`, standart `Paycom`).
- Refund qoidasi to'liq qayta ishlandi (2026-12-18): istalgan to'langan hisob-faktura, uning bloki ishlatilmagan bo'lsa (`SUBSCRIPTION_REFUND_GRACE_HOURS`, standart 24), nisbiy muddat hisobi, tarif faqat oxirgi to'lovda tiklanadi; tafsilot ADR-16. Biznes tomonidan tasdiqlash kerak.
- Eslatmalar faqat audit va banner (SMS/email yo'q). Throttle hisoblagichlari jarayon xotirasida.
- UI brauzerda qo'lda ko'rilmagan; frontend mock kontrakt bo'yicha yozilgan.
- `/superadmin/stores` ro'yxatida cheklov belgisi qo'shildi (Obuna tugagan / Cheklangan).
- UI mock rejimida brauzerda ko'rildi: `/reports/abc` (Pareto grafik, jadval) va `/subscription` ishlaydi.


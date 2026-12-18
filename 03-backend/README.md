# 3-bosqich — Backend

> **Mavzu:** Qurilish materiallarini sotish va ombor hisobini yuritish web ilovasi (BINOKOR)
> **Maqsad:** Foydalanuvchilarni autentifikatsiya qilish, ma'lumotlarni qayta ishlash,
> CRUD operatsiyalari va REST API ni amalga oshirish.

---

## Texnologiyalar

| Qatlam | Tanlov | Nega |
|---|---|---|
| Karkas | **NestJS 12** + TypeScript (strict) | Modulli tuzilma, DI, dekoratorlar — katta loyihada tartib saqlanadi |
| ORM | **TypeORM** | Entity'lar bevosita ma'lumotlar modelini ifodalaydi; tranzaksiya va lock qo'llab-quvvatlanadi |
| Baza | **PostgreSQL 18** | `NUMERIC` aniq pul hisobi uchun, `ENUM` holatlar uchun, tranzaksiya kafolati |
| Auth | **Passport JWT** + **bcrypt** | Stateless token, parol 10 round bilan hashlanadi |
| Validatsiya | **class-validator** + **Joi** | So'rov tanasi va muhit o'zgaruvchilari uchun |
| Hujjat | **Swagger** | `/api/docs` da interaktiv API |
| Test | **Vitest** | NestJS 12 skeletining standarti |

---

## Ishga tushirish

Avval baza yaratiladi (repo ildizidagi `README.md`, "Noldan o'rnatish"). So'ng:

```bash
cd 03-backend && npm install && cp .env.example .env
```

`.env` da kamida `DB_USER`, `DB_PASSWORD`, `DB_APP_USER=binokor_app`, `DB_APP_PASSWORD`,
`JWT_SECRET` va `JWT_REFRESH_SECRET` ni to'ldiring.

> ⚠️ `DB_APP_USER` bo'sh qolsa ilova baza egasi bilan ulanadi va RLS jimgina chetlab o'tiladi.

```bash
npm run start:dev
```

| Manzil | Tavsif |
|---|---|
| <http://localhost:3000/api/v1> | REST API |
| <http://localhost:3000/api/docs> | Swagger hujjatlari (production'da standart o'chiq) |

| Buyruq | Vazifa |
|---|---|
| `npm run start:dev` | Ishlab chiqish serveri (kuzatuv rejimida) |
| `npm run build` | TypeScript tekshiruvi + yig'ish |
| `npm test` | Unit testlar (`binokor_test` kerak bo'ladi) |
| `npm run test:e2e` | Uchidan-uchiga testlar (faqat nomida `test` bo'lgan bazada) |
| `npm run lint` | Kod tekshiruvi |
| `npm run seed -- --force` | Demo ma'lumotlar (`build` dan keyin) |
| `npm run prod:check` | Production sozlamalarini tekshirish |
| `npm run audit:prune` | Eskirgan audit yozuvlarini tozalash |
| `npm run fiscal:retry` | Yuborilmagan fiskal cheklarni qayta yuborish |
| `npm run subscription:expire` | Muddati tugagan obunalarni yopish va eslatma yozish (cron) |

### Tanlangan sozlamalar

| O'zgaruvchi | Standart | Vazifa |
|---|---|---|
| `PRINTER_TEST_ALLOWED_CIDRS` | production: bo'sh; boshqa muhit: `127.0.0.0/8,10.0.0.0/8,172.16.0.0/12,192.168.0.0/16` | `POST /cash-registers/:id/test-print` ulanishi mumkin bo'lgan IPv4 tarmoqlar (vergul bilan, CIDR). Bo'sh — funksiya o'chiq (403). Bulutdagi server do'kon LAN printeriga ulanmaydi (buni desktop ilova qiladi); do'kon ichidagi server aniq tarmoqni yozadi, masalan `192.168.1.0/24`. `0.0.0.0/8`, `169.254.0.0/16`, multicast va IPv6 ro'yxatda bo'lsa ham rad etiladi. Printer porti faqat `9100`–`9109`. |
| `FISCAL_OPERATOR` | `generic` | Fiskal operator adapteri (ADR-14, `src/modules/fiscal/fiscal-adapter.registry.ts`). `generic` — `RealFiscalAdapter`: operatorga bog'liq bo'lmagan to'liq so'rovni (`FiscalizeOrderInput`) `<FISCAL_OPERATOR_BASE_URL>/receipts` ga JSON qilib yuboradi. Ro'yxatda yo'q nom — ishga tushishda validatsiya xatosi. Faqat `FISCAL_OPERATOR_API_KEY` va `FISCAL_OPERATOR_BASE_URL` ikkalasi berilganda ishlaydi, aks holda `NullFiscalAdapter`. Yangi operator: `FiscalAdapter` ni amalga oshiruvchi klass yoziladi va registrga nom bilan qo'shiladi. |

---

## Tuzilma

```
src/
├── config/                  Muhit o'zgaruvchilari, Joi validatsiyasi, prod:check
├── database/                entity'lar, seed va fon skriptlari
├── common/                  Butun ilova bo'ylab umumiy qatlam
│   ├── dto/                    PaginationDto, paginated()
│   ├── interceptors/           tenant konteksti, javobni {data, meta} ga o'rash
│   ├── filters/                xatolarni yagona shaklga keltirish
│   ├── guards/                 ruxsat (permission) va rol tekshiruvi
│   ├── permissions/            marshrut -> ruxsat kodi xaritasi, standart matritsa
│   ├── tenancy/                RLS konteksti
│   └── decorators/             @RequirePermission, @Roles, @Public, @CurrentUser
└── modules/                 18 modul
    ├── auth/  users/  superadmin/               kirish, xodimlar, platforma boshqaruvi
    ├── categories/  units/  products/           ma'lumotnoma va mahsulotlar
    ├── suppliers/  supplies/                    ta'minotchilar, fakturalar
    ├── warehouses/  stock/  warehouse-transfers/   ombor
    ├── customers/  orders/  cash-shifts/        savdo va kassa
    ├── fiscal/  shop-config/                    fiskal chek, do'kon rekvizitlari
    └── reports/  audit-logs/                    hisobot va audit
```

---

## Ko'p do'konlilik

Ikki qatlam: servisdagi `store_id` filtri va PostgreSQL Row-Level Security. `storeId` faqat
tokendagi foydalanuvchidan aniqlanadi, so'rov tanasidan olinmaydi. HTTP'siz kod (skript,
test) kontekstni aniq berishi shart. Batafsil: `docs/ARCHITECTURE.md`.

---

## Asosiy qarorlar

### Javob va xato formati — bitta joyda

`ResponseInterceptor` har qanday javobni `{ data: ... }` ga o'raydi, ro'yxatlar esa
`{ data: [...], meta: { page, limit, total, totalPages } }` ko'rinishida chiqadi.
Shu sababli kontrollerlar oddiy obyekt qaytaradi — o'rash haqida o'ylamaydi.

`HttpExceptionFilter` barcha xatolarni brief 6-bo'limidagi shaklga keltiradi va
**PostgreSQL xato kodlarini o'zbekcha matnga aylantiradi**:

| PG kodi | Holat | Foydalanuvchi ko'radigan xabar |
|---|---|---|
| `23505` | unikal cheklov | `Bu SKU allaqachon mavjud` |
| `23503` | tashqi kalit | `Bu yozuv boshqa ma'lumotlar bilan bog'langan` |
| `23514` | CHECK cheklovi | `Kiritilgan qiymat ruxsat etilgan chegaradan tashqarida` |

Frontend `message` maydonini to'g'ridan-to'g'ri foydalanuvchiga ko'rsatadi —
shuning uchun barcha xabarlar o'zbekcha.

### Xavfsiz standart: global JWT guard

`JwtAuthGuard` butun ilovaga qo'llanadi. Yangi endpoint yozilganda u **avtomatik
himoyalangan** bo'ladi; ochiq qilish uchun aniq `@Public()` yozish kerak.
Teskarisi (har bir endpointga qo'lda guard qo'yish) bitta joyni unutib qo'yish
xavfini tug'dirardi.

### `NUMERIC` ustunlar uchun transformer

PostgreSQL `NUMERIC` ni `pg` drayveri **satr** sifatida qaytaradi (aniqlikni
yo'qotmaslik uchun). JSON javobda esa `"48000.00"` emas, `48000` kerak. Shuning
uchun barcha pul va miqdor ustunlarida `numericTransformer` ishlatiladi.

### Tranzaksiya va qulflash

Sotuv yaratish va ombor harakati — bir nechta jadvalni o'zgartiradi, shuning
uchun ular **bitta tranzaksiya** ichida bajariladi. Qoldiq qatori
`pessimistic_write` lock bilan o'qiladi: ikkita sotuvchi bir vaqtda oxirgi
mahsulotni sotmoqchi bo'lsa, ikkinchisi kutadi va qoldiq yetmasligini ko'radi.
Bu bo'lmaganda qoldiq manfiy bo'lib ketishi mumkin edi.

### `min_stock` — bitta ombor uchun chegara

Mahsulotning kritiklik holati **eng yomon ombordagi** holat bo'yicha aniqlanadi:
bitta filialda tugab qolgan bo'lsa, boshqasida ko'p bo'lsa ham bu muammo —
mijozga o'sha filialda sotib bo'lmaydi. 2-bosqichda aynan shu qoida buzilgani
uchun boshqaruv panelida ko'rsatkich bilan ro'yxat bir-biriga mos kelmagan edi.

---

## API

To'liq va interaktiv hujjat: <http://localhost:3000/api/docs>

Tezkor sinov:

```bash
curl -s -X POST http://localhost:3000/api/v1/auth/login \
  -H 'Content-Type: application/json' \
  -d '{"email":"admin@binokor.uz","password":"Parol123!"}'
```

Qaytgan `access_token` ni keyingi so'rovlarda ishlating:

```bash
curl -s http://localhost:3000/api/v1/products \
  -H "Authorization: Bearer <token>"
```

### Rollar va ruxsatlar

| Rol | Nimalarga ruxsat |
|---|---|
| `ADMIN` | Hamma narsa + foydalanuvchilar va omborlarni boshqarish |
| `MENEJER` | Mahsulot, kategoriya, mijoz, yetkazib beruvchi, hisobotlar |
| `OMBORCHI` | Ombor kirim/chiqim, qoldiqlar, filiallararo ko'chirish, yetkazib berish |
| `SOTUVCHI` | Sotuv, to'lov, kassa smenasi, mijoz qo'shish va tahrirlash |
| `SUPERADMIN` | Do'konlardan tashqarida: do'kon, xodim, ruxsat, audit |

Jadval — rollarning **standart** ruxsatlari (`role_permissions`). Do'kon
endpointlari `@RequirePermission('<kod>')` bilan himoyalangan; SUPERADMIN bitta
foydalanuvchiga ruxsat qo'shishi yoki olib qo'yishi mumkin
(`/superadmin/users/:id/permissions`), o'zgarish keyingi so'rovdanoq kuchga
kiradi. Cheklovlar:

- `platform.*`, `units.read`, `shop_config.read` foydalanuvchi darajasida o'zgartirilmaydi.
- Boshqa xodimga tayinlangan yetkazishni va boshqa xodim ochgan kassa smenasini
  faqat ADMIN/MENEJER yakunlaydi/yopadi.
- `users.manage` berilgan, lekin ADMIN bo'lmagan xodim faqat omborchi va sotuvchi
  hisoblarini yaratadi, o'zgartiradi va o'chiradi; o'z rolini o'zgartira olmaydi.
  Boshqa do'konga ham biriktirilgan yoki unda yo'q ruxsat berilgan hamkasbni
  o'zgartira ham, o'chira ham olmaydi.
- ADMIN ham o'zidan kengroq ruxsatli hisobni o'zgartira olmaydi va o'zida yo'q ruxsatli rolni
  bera olmaydi; boshqa do'konga ham biriktirilgan hisobni faqat SUPERADMIN boshqaradi.
- Kontaktni ko'ra olmaydigan rol mijozni faqat ism bo'yicha qidiradi.
- Narx, mijoz kontakti va moliyaviy ko'rsatkichlarni niqoblash rolga bog'liq.

---

## Tariflar, obuna va Payme (ADR-15, ADR-16)

Har do'konning bitta obunasi bor (`store_subscriptions`): tarif, holat
(`TRIAL`, `ACTIVE`, `PAST_DUE`, `EXPIRED`) va tugash vaqti (`period_end`). Yangi
do'kon (`POST /superadmin/stores`) `trial` tarifi bilan 30 kunlik `TRIAL` oladi;
migratsiya (`33-subscriptions.sql`) mavjud do'konlarga ham shuni beradi.

### Modullar

| Modul | Vazifa |
|---|---|
| `superadmin` (tariflar, obunalar) | Tarif CRUD, do'konga tarif/muddat/holat tayinlash, qo'lda cheklash/ochish, obunalar va to'lovlar ro'yxati |
| `subscription` | Do'konning o'z obunasi, tariflar, hisob-fakturalar, Payme checkout havolasi, kartali to'lov; tarif limitlari (`SubscriptionLimitsService`) |
| `payme` | `POST /payme` — Payme Merchant API (JSON-RPC 2.0) va Subscribe API mijozi |

Ruxsatlar: `platform.tariffs.manage`, `platform.subscriptions.manage`
(SUPERADMIN), `subscription.read` (ADMIN, MENEJER), `subscription.pay` (ADMIN).

### Kirishni cheklash

`stores.access_restricted = true` bo'lsa, do'kon xodimlarining har bir so'rovi
**402** `SUBSCRIPTION_REQUIRED` bilan rad etiladi (`SubscriptionGuard`, global,
`PermissionsGuard` dan keyin). Faqat `@AllowWhenRestricted()` belgili yo'llar
ochiq: `/auth/*` va `/subscription/*` — ADMIN kirib to'lay olishi uchun.
Ma'lumot o'chirilmaydi. SUPERADMIN hech qachon cheklanmaydi. Xato javobida
`code: "SUBSCRIPTION_REQUIRED"` maydoni bor; `GET /auth/me` ham
`store_restricted` qaytaradi.

Cheklash sababi (`restricted_reason`): `SUBSCRIPTION_EXPIRED` (fon-job qo'yadi,
to'lov olib tashlaydi) yoki `MANUAL` (faqat SUPERADMIN qo'yadi va oladi).

**Lazy cheklash.** Fon-job ishlamagan bo'lsa ham do'kon cheklangan hisoblanadi:
obuna holati `TRIAL`/`ACTIVE` bo'lmasa yoki `period_end < hozir` bo'lsa, `JwtStrategy`
har so'rovda `storeRestricted = true` beradi (`GET /subscription` va `/auth/me` ham
shu samarali qiymatni qaytaradi). `PATCH /superadmin/stores/:id/subscription` da
`EXPIRED`/`PAST_DUE` holat yoki o'tgan `period_end` do'konni darhol cheklaydi.

**`unrestrict` qoidasi.** Obuna hayotda bo'lmasa (holat `TRIAL`/`ACTIVE` emas yoki
`period_end` o'tgan) `POST /superadmin/stores/:id/unrestrict` **409** "avval muddatni
uzaytiring" qaytaradi: avval `PATCH .../subscription` bilan muddatni uzaytiring
(bu `SUBSCRIPTION_EXPIRED` cheklovni o'zi olib tashlaydi, `MANUAL` ga tegmaydi).

### Muddat tugashi (fon-job)

`npm run subscription:expire` (avval `npm run build`) — `fiscal:retry` kabi mustaqil
skript. Cron namunasi (har soatda):

```
5 * * * * cd /path/to/03-backend && node --env-file=.env dist/database/subscription-expiry.js >> /var/log/binokor-subscription-expire.log 2>&1
```

- `TRIAL`/`ACTIVE` obuna `period_end < hozir` bo'lsa (va har qanday `PAST_DUE` obuna): `EXPIRED`, do'kon cheklanadi
  (`SUBSCRIPTION_EXPIRED`), audit `SUBSCRIPTION_EXPIRED`.
- Tugashiga 7, 3 va 1 kun qolganda `last_reminder_days` yoziladi va audit
  `SUBSCRIPTION_REMINDER` qo'shiladi (har chegara uchun bir marta).
- Qayta ishga tushirish xavfsiz (idempotent); `MANUAL` cheklovga tegmaydi.

### Payme sozlamalari

`.env.example` dagi `PAYME_*` o'zgaruvchilari (haqiqiy kalitlar faqat `.env` da):

| O'zgaruvchi | Izoh |
|---|---|
| `PAYME_MODE` | `test` (standart) yoki `prod`. `test` — `PAYME_TEST_KEY`, `prod` — `PAYME_KEY` |
| `PAYME_MERCHANT_ID` | Checkout havolasi uchun; bo'sh bo'lsa hisob-faktura yaratish 503 "Payme sozlanmagan" |
| `PAYME_LOGIN` | Merchant API login (standart `Paycom`) |
| `PAYME_KEY`, `PAYME_TEST_KEY` | Merchant API kaliti; faol rejim kaliti bo'sh bo'lsa `/payme` har so'rovni -32504 bilan rad etadi |
| `PAYME_CHECKOUT_URL` | Bo'sh: test `https://test.paycom.uz`, prod `https://checkout.paycom.uz` |
| `PAYME_SUBSCRIBE_API_URL` | Bo'sh: test `https://checkout.test.paycom.uz/api`, prod `https://checkout.paycom.uz/api` |
| `PAYME_SUBSCRIBE_ID`, `PAYME_SUBSCRIBE_KEY` | Kartali to'lov (Subscribe API) |
| `PAYME_RETURN_URL` | To'lovdan keyin qaytish manzili |
| `PAYME_IKPU_CODE`, `PAYME_PACKAGE_CODE`, `PAYME_VAT_PERCENT` | Fiskal chek qatori |
| `SUBSCRIPTION_REFUND_GRACE_HOURS` | To'lovni qaytarish oynasi, soat (standart 24) |

`NODE_ENV=production` bilan `PAYME_MODE=test` va kalit birga bo'lsa, ishga tushishda
(va `prod:check` da) ogohlantirish chiqadi. `NODE_ENV=production` da kalit berilgan,
lekin `PAYME_MODE` aniq yozilmagan bo'lsa — XATO: `main.ts` ishga tushmaydi, `prod:check`
yiqiladi (jim "test" rejimiga tushib qolmaslik uchun). Kalitlar logga yozilmaydi.

Payme kabinetida Merchant API manzili: `https://<domen>/api/v1/payme`, kirish
`Authorization: Basic base64(Paycom:<kalit>)`.

### Payme Merchant API (`POST /payme`)

Yagona JSON-RPC 2.0 endpoint; JWT, tezlik cheklovi va `{data}` o'rami yo'q; HTTP
holati doim 200, xato javob tanasida. `account` = `{"invoice_id": "<id>"}`,
summa tiyinda (`round(narx * 100)`).

| Metod | Natija |
|---|---|
| `CheckPerformTransaction` | `allow: true` + fiskal `detail` (`receipt_type: 0`, `items`) |
| `CreateTransaction` | `state 1`; bir xil `id` qayta kelsa o'sha natija; boshqa faol tranzaksiya bo'lsa -31008 |
| `PerformTransaction` | `state 2`; hisob-faktura `PAID`, obuna `max(hozir, period_end) + period_days` ga uzayadi (bitta DB tranzaksiya) |
| `CancelTransaction` | `state 1` -> `-1`; `state 2` -> `-2` (qaytarish, obuna muddati orqaga qaytadi) |
| `CheckTransaction`, `GetStatement` | Holat; `create_time` oralig'idagi ro'yxat |

Xato kodlari: -32300 (POST emas), -32700 (JSON), -32600, -32601, -32504 (auth),
-32400, -31001 (summa), -31003 (tranzaksiya yo'q), -31007 (bekor qilib bo'lmaydi),
-31008 (holat mos emas), -31050 (hisob-faktura topilmadi/to'langan, `data: "invoice_id"`).

- 12 soat (43 200 000 ms) ichida bajarilmagan `state 1` tranzaksiya `-1` (sabab 4) ga o'tadi.
- **Qaytarish qoidasi** (`CancelTransaction`, `state 2` -> `-2`):
  1. Do'konning HAR QANDAY to'langan hisob-fakturasi qaytarilishi mumkin, agar uning
     o'z to'lov bloki hali ishlatilmagan bo'lsa:
     `block_start = max(paid_at, prev_period_end ?? paid_at)`; ruxsat `hozir - block_start <= grace`.
     `grace` = `SUBSCRIPTION_REFUND_GRACE_HOURS` (soat, `>= 0`, standart 24). Aks holda -31007.
  2. Ta'sir NISBIY: `period_end -= period_days` — SUPERADMIN qo'lda o'zgartirgan muddat saqlanadi.
  3. Tarif va holat hisob-faktura saqlagan oldingi holatdan (`prev_tariff_id`, `prev_status`)
     faqat shu hisob-faktura do'konning OXIRGI to'langani bo'lsa VA obuna tarifi hali shu
     hisob-faktura tarifiga teng bo'lsa tiklanadi; aks holda joriy tarif/holat qoladi.
  4. Natijada obuna hayotda bo'lmasa (`TRIAL`/`ACTIVE` emas yoki `period_end < hozir`) u
     `EXPIRED` bo'ladi va do'kon cheklanadi (`SUBSCRIPTION_EXPIRED`); eslatma belgisi tozalanadi.
  5. Hisob-faktura `CANCELLED`, tranzaksiya `state -2`; audit `SUBSCRIPTION_REVERTED`
     (eski/yangi qiymat va sabab kodi). Qayta `CancelTransaction` o'sha natijani qaytaradi.
- Bloklash tartibi doim bir xil: hisob-faktura qatori, keyin tranzaksiya qatori
  (Create/Perform/Cancel orasida deadlock yo'q). `GetStatement` ko'pi bilan 10 000 qator.
- Noto'g'ri autentifikatsiya IP bo'yicha cheklanadi: bir daqiqada 10 ta muvaffaqiyatsiz
  urinishdan keyin shu IP ga HTTP 429 (sarlavha va kalit logga yozilmaydi, faqat urinish soni).
  To'g'ri so'rovlar hisoblanmaydi va umumiy throttler'ga tushmaydi.
- Har o'zgarish audit jurnaliga yoziladi: `PAYME_CREATE`, `PAYME_PERFORM`,
  `PAYME_CANCEL`, `SUBSCRIPTION_PAID`, `SUBSCRIPTION_REVERTED`. Karta ma'lumoti yozilmaydi.

### Kartali to'lov (Subscribe API)

`POST /subscription/cards` -> `/cards/verify-code` -> `/cards/verify` ->
`POST /subscription/invoices/:id/pay-by-card`. Har bir karta endpointi foydalanuvchi
va endpoint bo'yicha daqiqasiga 5 ta so'rov bilan cheklangan (keyin 429). Karta raqami va tokeni faqat Payme
ga uzatiladi: bazaga, logga va auditga yozilmaydi (`/subscription/cards*` yo'llari
umumiy audit interseptoridan chiqarilgan). HTTP transport `PAYME_FETCH` tokeni orqali
almashtiriladi (testlarda soxta fetch).

### Tarif limitlari

`max_users`, `max_warehouses`, `max_products` (`NULL` — cheksiz). Xodim, ombor va
mahsulot yaratishda `SubscriptionLimitsService.assertCanAdd` tekshiradi (yaratish
tranzaksiyasi ichida `store_subscriptions` qatori `FOR UPDATE` bilan bloklanadi —
parallel so'rovlar limitdan oshira olmaydi); limit to'lsa **409** `TARIFF_LIMIT_REACHED`.
Limit yana tekshiriladigan yo'llar: `POST /superadmin/users` (`store_id` bilan; rad
etilsa foydalanuvchi qoldirilmaydi), `POST /superadmin/users/:id/stores`, ochiq
`POST /auth/register` (faol hisob), hamda nofaol xodim/ombor/mahsulotni qayta faollashtirish
(`is_active: true`). Sanaladi: faol xodimlar, faol omborlar, faol mahsulotlar.
`GET /subscription` limit va joriy foydalanishni ko'rsatadi.

---

## Frontend bilan bog'lanish

Javob shakli (`docs/LOYIHA-BRIEF.md`, 6-bo'lim) frontend va mock API bilan bir xil.
Frontend ishlab chiqish rejimida so'rovlarni Vite proxy orqali shu serverga yuboradi.

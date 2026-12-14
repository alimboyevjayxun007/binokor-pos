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

## Frontend bilan bog'lanish

Javob shakli (`docs/LOYIHA-BRIEF.md`, 6-bo'lim) frontend va mock API bilan bir xil.
Frontend ishlab chiqish rejimida so'rovlarni Vite proxy orqali shu serverga yuboradi.

# BINOKOR — Production'ga chiqarish checklisti

> **Manba:** bu checklist soha mutaxassisi auditlari (A++, DE-QABUL) va
> `docs/ishlar/HOLAT.md`da qayd etilgan topilmalar asosida tuzilgan. Har bir band
> uchun — **nega kerak**, **qanday tekshiriladi**, **kod/hujjat qayerda**.
> Kod 24/25 vazifa bo'yicha tayyor (`PROBLEM_FIX_27_10_2026.md`ga qarang), lekin
> **ishga tushirish — qo'shimcha operatsion qadamlar talab qiladigan alohida
> bosqich**. Quyidagi bandlar bajarilmaguncha tizimni haqiqiy do'konga chiqarish
> tavsiya etilmaydi.

---

## 0. Har bir chiqarishdan oldin — tekshiruv darvozasi

Quyidagi 1-10 bandlarga o'tishdan **oldin**, repo ildizida:

```bash
./tekshiruvlar.sh --integratsiya 2
```

ishga tushirilishi tavsiya etiladi — bu statik tahlil (`tsc`/lint), backend
unit/e2e va frontend testlarni bir necha marta ketma-ket, ikkala buildni,
strukturaviy invariantlarni (`store_id`/RLS mosligi, indekssiz tashqi kalit
yo'qligi va h.k.) va to'liq `04-database/testlar/integratsiya-test.py` ni
(2 marta, `binokor_test`da) bitta buyruqda tekshiradi. `binokor_db`ga hech narsa
yozilmaydi. Oxirida chiqqan `PASS`/`FAIL` jadvali — chiqarishga tayyorlik
bo'yicha birinchi signal (batafsil: repo ildizidagi `README.md`, "Tekshiruv
darvozasi" bo'limi).

> **Docker:** `docker compose up --build` (repo ildizidagi `README.md`, "Docker bilan ishga tushirish")
> bu checklistning 1–2-bandlarini o'zi bajaradi: `NODE_ENV=production`, majburiy maxfiy
> qiymatlar va `binokor_app` roli bilan ulanish. 3–6-bandlar baribir qo'lda.

## 1. `NODE_ENV=production` — yagona eng muhim kalit

`NODE_ENV=production` butun production himoyalar to'plamini (DB_SYNCHRONIZE taqiqi,
kuchli JWT majburiyati, Swagger yopilishi, ochiq ro'yxatdan o'tishda avtomatik
faollashtirish taqiqi) yoqadigan **yagona** o'zgaruvchi. Shuni unutish — tizim
**xavfsiz ko'rinib, himoyalarsiz ishlab ketishiga** olib keladi (yagona nuqtali
muvaffaqiyatsizlik — A++ soha mutaxassisi auditi, band 4).

- [ ] `.env` da `NODE_ENV=production` qo'yilgan.
- [ ] `npm run build && npm run prod:check` ishga tushirilgan va **nol chiqish kodi**
  (0) qaytargan. `prod:check` joriy `.env`ni (haqiqiy `process.env`ni) production
  qoidalari bo'yicha tekshiradi — `NODE_ENV` qaysi bo'lishidan qat'iy nazar, shunday
  qilib hali `development`da turganda ham oldindan sinash mumkin.
- [ ] `main.ts`dagi ishga tushirish ogohlantirishi (sozlamalar real serverga o'xshasa-yu
  `NODE_ENV!=='production'` bo'lsa chiqadi) loglarga qarab tekshirilgan.

## 2. JWT va asosiy xavfsizlik sozlamalari

- [ ] `JWT_SECRET` va `JWT_REFRESH_SECRET` — `openssl rand -base64 48` bilan yaratilgan,
  kamida 32 belgi, standart (dev) qiymat emas. Joi (`config/validation.ts`) production
  rejimida standart qiymat bilan ishga tushishni **rad etadi** — bu avtomatik tekshiriladi,
  lekin qo'lda ham tasdiqlang.
- [ ] `DB_SYNCHRONIZE=false` (production'da `true` Joi tomonidan rad etiladi — TypeORM
  ustun/indekslarni ogohlantirishsiz o'chirib yuborishi mumkin, 4-bosqich integratsiya
  testida aynan shu sabab bilan indekslar yo'qolgan edi).
- [ ] `CORS_ORIGIN` — aniq domen (masalan `https://binokor.uz`), `*` yoki bo'sh emas.
- [ ] `SWAGGER_ENABLED=false` (yoki umuman ko'rsatmang — sukut bo'yicha o'chiq).
  Demo kirish ma'lumotlari (`admin@binokor.uz / Parol123!`) ochiq internetga
  chiqib qolmasligi uchun.
- [ ] `TRUST_PROXY` — agar nginx/reverse-proxy orqasida ishga tushsa `true`
  (shunda `X-Forwarded-For`dan haqiqiy mijoz IP si olinadi — rate-limit va audit
  jurnali shu IP ni ishlatadi).

## 3. Ochiq ro'yxatdan o'tish (SEC-01)

- [ ] `AUTH_PUBLIC_REGISTER_AUTO_ACTIVATE` — qo'ying ham, qo'ymang ham, **production'da
  Joi uni majburan `false` qiladi** (yangi hisob `is_active=false` bilan yaratiladi,
  ADMIN tasdiqlashi shart). Tekshiring: yangi ro'yxatdan o'tish darhol login
  qila olmasligi kerak.
- [ ] ADMIN hisobi kutayotgan ro'yxatdan o'tishlarni `Xodimlar` sahifasida
  ("Hammasi/Faol/Kutmoqda" filtri, B3 bo'limida qo'shilgan) ko'ra oladimi — tasdiqlang.

## 4. Do'kon rekvizitlari (chekda qonuniy ma'lumot chiqishi uchun SHART)

Bu maydonlar bo'sh qolsa chek **"—"/"sozlanmagan"** ko'rsatadi — soxta qiymat
hech qachon chiqmaydi, lekin rasmiy chek sifatida **ishlatib bo'lmaydi**:

- [ ] `SHOP_LEGAL_NAME` — do'konning yuridik nomi.
- [ ] `SHOP_INN` — STIR/INN.
- [ ] `SHOP_ADDRESS` — yuridik/savdo manzili.
- [ ] `SHOP_PHONE` — aloqa telefoni.
- [ ] `FISCAL_MODULE_NUMBER` — kassa/fiskal modul raqami (943-son Qaror talabi).

Tekshirish: `GET /config/receipt` orqali barcha 5 maydon to'liq qaytishini
tasdiqlang; chekda (`ReceiptPrint.tsx`) STIR, manzil, telefon, modul raqami va
qator darajasidagi QQS stavkasi ko'rinishini bosib ko'ring.

### 4a. Kassa apparatlari va do'kon rekvizitlari (ADR-13)
Har do'kon ADMINi rekvizitlarni "Kassa apparatlari" sahifasida (`PATCH /store/requisites`) to'ldiradi. `SHOP_*` va `FISCAL_MODULE_NUMBER` faqat platformada bitta do'kon bo'lganda zaxira sifatida ishlatiladi; ikkinchi do'kon qo'shilishi bilan ular chekka chiqmaydi va har do'kon o'z rekvizitlarini to'ldirishi shart (bo'sh maydon chekda "—").

- [ ] Har do'konda rekvizitlar to'ldirilgan (STIR 9 yoki JSHSHIR 14 raqam).
- [ ] Har kassa qo'shilgan: ombor, printer ulanishi, qog'oz kengligi, zavod raqami, fiskal modul raqami.
  - Tarmoq printeri: IP va port (odatda `9100`, ruxsat `9100`–`9109`). Printer IP manzilini bilish: printer o'chiq holda FEED tugmasini bosib turib yoqing — sozlamalar sahifasi chop etiladi.
  - USB printer: tizimdagi printer nomi (Linux CUPS navbati yoki Windows printer nomi, masalan `XP_Q260`) — desktop ilova ishlatadi.
- [ ] `PRINTER_TEST_ALLOWED_CIDRS`: bulutdagi serverda bo'sh qoldiriladi (server orqali sinov cheki o'chiq); faqat do'kon tarmog'idagi serverda shu tarmoq yoziladi, masalan `192.168.1.0/24`.
- [ ] Migratsiya `31-cash-registers.sql` dan oldin bitta foydalanuvchida ikkita ochiq smena yo'qligini tekshiring (migratsiya sarlavhasidagi SQL), aks holda migratsiya to'liq bekor bo'ladi.

## 4c. Payme va obuna (ADR-15/16)

- [ ] Payme Business kabinetida veb-kassa yarating; **Merchant ID**, **key** (ishchi) va **TEST_KEY** (sandbox) ni oling. Kassa sozlamalarida Endpoint URL: `https://<domen>/api/v1/payme`.
- [ ] `03-backend/.env` ga (kalitlar repoga yozilmaydi; `.env.example` da faqat joy-to'ldiruvchi):
  - `PAYME_MODE=test` (sandbox, standart) yoki `prod`; `PAYME_MERCHANT_ID`, `PAYME_LOGIN` (standart `Paycom`), `PAYME_KEY`, `PAYME_TEST_KEY`;
  - `PAYME_CHECKOUT_URL` — sandbox `https://test.paycom.uz`, ishchi `https://checkout.paycom.uz`;
  - `PAYME_RETURN_URL` — to'lovdan keyin qaytish manzili (masalan `https://<domen>/subscription`);
  - `PAYME_IKPU_CODE`, `PAYME_PACKAGE_CODE`, `PAYME_VAT_PERCENT` — fiskal `detail` uchun (xizmat IKPU kodi; soliq maslahatchisi bilan aniqlashtiring);
  - ixtiyoriy karta yo'li (Subscribe API): `PAYME_SUBSCRIBE_API_URL` (sandbox `https://checkout.test.paycom.uz/api`, ishchi `https://checkout.paycom.uz/api`), `PAYME_SUBSCRIBE_ID`, `PAYME_SUBSCRIBE_KEY`.
- [ ] Qaytarish oynasi: `SUBSCRIPTION_REFUND_GRACE_HOURS` (soat, standart 24; `.env` da bo'lmasa ham standart ishlaydi) — to'lov bloki ishlatilmagan qaytarish muddati (ADR-16).
- [ ] Kalitlar bo'sh bo'lsa `/payme` barcha so'rovni -32504 bilan rad etadi, to'lov yaratish 503 "Payme sozlanmagan" beradi. Production da `PAYME_MODE=test` bo'lsa ishga tushishda ogohlantirish chiqadi.
- [ ] **Sandbox tekshiruvi** (Payme "pesochnitsa"): test kabinetida ikki senariy — tasdiqlanmagan tranzaksiyani yaratib bekor qilish; yaratib, tasdiqlab, bekor qilish. Noto'g'ri autentifikatsiya -32504, noto'g'ri summa -31001, mavjud bo'lmagan hisob-faktura -31050 qaytarishi kerak. Create/Perform/Cancel ikki marta yuboriladi va javob bir xil bo'lishi kerak. Test karta va SMS kodi (`666666`) Payme hujjatida.
- [ ] Birinchi ishga tushirishdan oldin: `trial` tarifi va mavjud do'konlarga 30 kunlik TRIAL migratsiya 33 bilan beriladi; superadmin panelida haqiqiy tariflarni yarating.
- [ ] Fon-job (kuniga kamida bir marta, tavsiya: har soatda) `/etc/cron.d/binokor-subscription-expire`:
  ```
  0 * * * * www-data cd /opt/binokor/03-backend && npm run subscription:expire >> /var/log/binokor/subscription-expire.log 2>&1
  ```
  Job muddati o'tgan do'konlarni cheklaydi va 7/3/1 kun eslatmasini auditga yozadi. Eslatma faqat ilova ichida (banner) ko'rinadi; SMS/email yuborilmaydi.
- [ ] Cheklangan do'kon ma'lumoti o'chirilmaydi. Superadmin uni `POST /superadmin/stores/:id/unrestrict` yoki obuna muddatini o'zgartirish bilan ochadi.

## 5. Fiskal operator (POS-05) — eng og'ir va eng muhim band

> **⚠️ Kalitsiz tizim rasmiy fiskal savdo qila olmaydi** (943-son Qaror talabi).
> Bu — kod bilan hal qilinmaydigan, **tashkiliy** masala.

- [ ] Akkreditatsiyadan o'tgan onlayn-NKM/virtual kassa operatori (masalan
  Multikassa, VirtualKassa) bilan **shartnoma imzolangan** va `FISCAL_OPERATOR_API_KEY`
  + `FISCAL_OPERATOR_BASE_URL` qiymatlari olingan.
- [ ] `RealFiscalAdapter` **haqiqiy** operator muhitida (sandbox yoki prod) kamida
  bir marta qo'lda sinalgan — `PROBLEM_FIX_27_10_2026.md` POS-05 bandida aniq
  yozilganidek, bu **hali qilinmagan** va kod darajasidagi testlar (mock HTTP
  server bilan) buni almashtira olmaydi.
- [ ] `FISCAL_ENFORCEMENT` bosqichma-bosqich o'tkaziladi, bitta sakrashda emas:
  1. **`OFF`** (hozirgi standart) — operator ulanmaguncha ishlatiladi, savdo
     bloklanmaydi.
  2. **`WARN`** (1-production bosqich, operator ulangandan keyin, ishonch
     hosil bo'lgunicha) — sotuv davom etadi, ADMIN dashboardida doimiy
     ogohlantirish banneri chiqadi (bu banner alohida tekshirilishi kerak —
     kod mavjud, lekin jonli operator bilan ko'rilmagan).
  3. **`BLOCK`** (operator shartnoma imzolanib, ishonch hosil bo'lgandan **keyin**
     yoqiladi) — kalitsiz holatda yangi `POST /orders` 503 bilan rad etiladi.
     Bu rejim hali jonli serverda real operator bilan sinalmagan.
- [ ] `FISCAL_OFFLINE_WINDOW_HOURS` (standart 48 soat, 943-son Qaror) va
  `FISCAL_MAX_BACKGROUND_RETRIES` (standart 10) qiymatlari tasdiqlangan.
- [ ] `GET /fiscal/offline-warnings` ADMIN/MENEJER tomonidan kuzatiladigan
  jarayonga kiritilgan (kim va qanday tez-tez tekshiradi).

- [ ] `FISCAL_OPERATOR` — operator adapteri nomi (standart `generic`: to'liq so'rov JSON qilib `<FISCAL_OPERATOR_BASE_URL>/receipts` ga). Operator API shakli farq qilsa, alohida adapter yoziladi va `fiscal-adapter.registry.ts` ga qo'shiladi; noma'lum nom ilovani ishga tushirmaydi (ADR-14).
- [ ] Operator yoqilishidan oldin: har sotiladigan mahsulotda 17 raqamli MXIK va qadoq kodi, har do'konda STIR, har kassada fiskal modul raqami (kassasiz sotuvda — bitta do'konli o'rnatishda `FISCAL_MODULE_NUMBER`) to'ldirilgan. Aks holda sotuvlar operatorga yuborilmaydi va `XATOLIK` ("ma'lumot to'liq emas: …") bilan qoladi.

## 6. Fon-job (cron) sozlamalari — hali serverda o'rnatilmagan

> **✅ 2026-11-15, 14:40 yakuniy holati (manager o'zi ishga tushirib
> tasdiqladi):** `npm run fiscal:retry` va `npm run audit:prune` buyruqlari
> endi standalone ishga tushirilganda **xatosiz ishlaydi**. Ilgari (2026-11-15
> ertalab) ikkisi ham darhol qulardi — sabab, entity ro'yxatining eskirib
> qolgani edi; `database/entities/index.ts`dan yagona `ALL_ENTITIES` manbasiga
> o'tkazilgandan keyin tuzatildi. Tasdiqlangan natija:
> `audit-prune.js` → "0 ta eski audit_logs yozuvi o'chirildi (1095 kundan
> eski, O'RQ-547)"; `fiscal-retry.js` → "149 ta sotuv tekshirildi, 0 ta
> MUVAFFAQIYATLI"; haqiqiy parallel progon bilan ham sinaldi —
> `fiscal_receipts`da 0 dublikat. Tafsilot: `docs/NUQSONLAR-REGISTRI.md`
> 6.2-band.

Shuning uchun quyidagi cron namunalari endi serverga o'rnatilishi mumkin:

- [x] **Oldindan shart (bajarildi):** `npm run fiscal:retry` va
  `npm run audit:prune` standalone ishga tushirilib, xatosiz tugashi
  tasdiqlangan (2026-11-15, 14:40).
- [ ] `fiscal:retry` — har **10 daqiqada** (POS-05 fon-job qayta urinishi va
  offlayn oyna kuzatuvi uchun). Namuna `/etc/cron.d/binokor-fiscal-retry`:
  ```
  */10 * * * * www-data cd /opt/binokor/03-backend && npm run fiscal:retry >> /var/log/binokor/fiscal-retry.log 2>&1
  ```
- [ ] `audit:prune` — **kuniga bir marta** (SYS-02, `AUDIT_RETENTION_DAYS` bo'yicha
  eski yozuvlarni tozalash). Namuna `/etc/cron.d/binokor-audit-prune`:
  ```
  15 3 * * * www-data cd /opt/binokor/03-backend && npm run audit:prune >> /var/log/binokor/audit-prune.log 2>&1
  ```
- [ ] Ikkala cron yozuvi uchun `.env` ni o'qiydigan ishga tushirish usuli
  (`node --env-file=.env dist/...`) to'g'ri yo'lga sozlangan — `package.json`dagi
  skriptlar shu formatda yozilgan, faqat ishlaydigan papka (`cwd`) to'g'ri bo'lishi kerak.
- [ ] Cron loglari aylanishi (logrotate) sozlangan — doimiy yozilib boruvchi
  log fayllari diskni to'ldirmasligi uchun.

## 7. Audit jurnali saqlash muddati (SYS-02, O'RQ-547)

- [ ] `AUDIT_RETENTION_DAYS` — standart **1095 kun (3 yil)**, buxgalteriya
  hujjatlari muddati bilan uyg'un. 30 kundan kam qiymat Joi tomonidan rad etiladi.
- [ ] `/privacy` sahifasidagi "Saqlash muddati" bandi shu qiymatga mos
  ekanligi tasdiqlangan (matn qo'lda yozilgan, `.env`dagi qiymat o'zgarsa
  matn ham yangilanishi kerak — avtomatik sinxronlanmaydi).

## 8. Migratsiyalarni qo'llash tartibi va zaxira

- [ ] **Yangi server:** faqat `01-schema.sql` → `02-indexes.sql` → `03-views.sql`.
  `01-schema.sql` ga `-v app_password=...` bilan `binokor_app` roli paroli beriladi
  (repoda parol saqlanmaydi; shu qiymat `DB_APP_PASSWORD` ga yoziladi).
- [ ] **Mavjud serverni yangilash:** hali qo'llanmagan `04..33` fayllar raqam
  tartibida. Ular toza bazaga qayta qo'llanmaydi (mazmuni `01-03` da).
- [ ] Parol repoda ilgari yozilgan edi va git tarixida qolgan — mavjud
  o'rnatishlarda uni almashtiring: `ALTER ROLE binokor_app PASSWORD '...'`.
- [ ] `01-schema.sql` 2026-11-15da tuzatilgan (`SET search_path = public;`) —
  undan **oldingi** nusxa bilan noldan o'rnatish urinilmasin (215 xato bilan
  butunlay ishlamaydi, SXEMA bo'limida tasdiqlangan).
- [ ] Mavjud `binokor_db`ga **DROP/TRUNCATE qilinmaydi** — barcha yangi SQL
  idempotent (`IF NOT EXISTS`/`ON CONFLICT`) yozilgan, shuning uchun qayta
  ishga tushirish xavfsiz, lekin **ishga tushirishdan oldin to'liq `pg_dump`
  zaxirasi** olinishi tavsiya etiladi (bu loyiha hujjatlarida alohida
  avtomatlashtirilmagan — qo'lda bajariladigan operatsion qadam).
- [ ] `DB_SYNCHRONIZE=false` bo'lgani uchun TypeORM entity o'zgarishlari **endi
  avtomatik bazaga tushmaydi** — har yangi entity maydoni uchun mos SQL
  migratsiya fayli qo'lda yozilishi va qo'llanishi shart (bu loyihadagi
  mavjud konventsiya — `04-...sql` dan `25-...sql`gacha barchasi shunday
  yozilgan).

## 8b. "Noma'lum xaridor" standart mijozi (UX-2-FIX, faqat MAVJUD o'rnatishlar uchun)

- [ ] `seed.ts`ga qo'shilgan "Noma'lum xaridor" (ko'cha xaridori uchun bir
  bosishda tanlanadigan standart mijoz, `NewOrderPage.tsx` POS ekrani) FAQAT
  **yangi** o'rnatishlarda (`npm run seed`) avtomatik yaratiladi — mavjud
  `binokor_db`ga BRIEF.md 3-band bo'yicha qo'lda yozilmagan (mavjud 18 mijoz
  o'zgarmagan).
- [ ] Mavjud (produksion) o'rnatishda bu tugma ishlashi uchun **bitta martalik**
  qo'lda qadam kerak: ADMIN sifatida `/customers` sahifasida (yoki
  `POST /customers`) nomi aynan **"Noma'lum xaridor"** bo'lgan JISMONIY mijoz
  qo'shiladi (telefon/INN shart emas) — `NewOrderPage.tsx` bu nomni ro'yxatdan
  topib tugmani ko'rsatadi, topilmasa tugma oddiygina ko'rinmaydi (funksional
  regress yo'q, faqat qisqartirilgan yo'l yo'q bo'ladi).

## 9. MXIK kodlarini to'ldirish (operatsion yuk, API yo'q)

- [ ] `products.mxik_code` — **8000 SKU uchun qo'lda kiritiladigan** maydon.
  Rasmiy `tasnif.soliq.uz` ochiq/hujjatlashtirilgan API'si topilmagan
  (`docs/tahlil/03-QONUNCHILIK-VA-INTEGRATSIYALAR.md`da tasdiqlangan) —
  bu avtomatlashtirilmaydi, ommaviy import vositasi yo'q.
  `ProductsPage.tsx`da "MXIK to'ldirilmagan" ogohlantirish belgisi bor — shu
  ro'yxat bo'yicha mahsulotlar birma-bir to'ldirilishi kerak (operatsion jarayon,
  real sarmoyaviy vaqt talab qiladi).
- [ ] `mxik_code` berilsa aniq 17 raqam bo'lishi tekshiriladi (`@Matches(/^\d{17}$/)`)
  — noto'g'ri format kiritilganda 400 qaytishi tasdiqlangan.

## 10. Yakuniy tasdiqlash

- [ ] Yuqoridagi 1-9 bandlarning barchasi bajarilgan.
- [ ] `npm run prod:check` yana bir bor ishga tushirilgan — nol chiqish kodi.
- [ ] Jonli muhitda (staging yoki production) kamida bitta real sotuv, bitta
  fiskal urinish (hatto `WARN` rejimida bo'lsa ham) va bitta audit yozuvi
  qo'lda tekshirilgan.
- [ ] `docs/KELGUSI-BOSQICH.md`dagi bandlar ACCEPTANCE talab qilmagani uchun
  ishga tushirishni **bloklamaydi** — ular keyingi bosqich.

---

> Bu checklist statik hujjat — `.env.example` ichidagi izohlar bilan birga
> o'qilishi kerak (`03-backend/.env.example` boshida xuddi shu ro'yxatning
> qisqartirilgan nusxasi bor). Checklist yangi production talab paydo
> bo'lganda shu faylga qo'shiladi.

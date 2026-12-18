# Muhim qarorlar (ADR)

## ADR-1. Tenant izolyatsiyasi ikki qatlamda
- **Kontekst:** faqat ilova filtriga tayanish bir necha marta teshik bergan.
- **Qaror:** servis filtri + PostgreSQL RLS, ilova cheklangan `binokor_app` roli bilan.
- **Oqibat:** HTTP'siz kod (skript, test) kontekstni aniq berishi shart.

## ADR-2. RLS konteksti ulanish olinayotganda beriladi
- **Kontekst:** so'rovni tranzaksiyaga o'rash ichki tranzaksiyalar bilan to'qnashgan (eskirgan o'qish).
- **Qaror:** `AsyncLocalStorage` + `pg.Pool.connect` patchi.
- **Oqibat:** kontekst `connect()` chaqirilgan paytda o'qilishi shart. Callback ichida o'qish navbatdagi so'rovga boshqa do'kon kontekstini bergan (2026-12-01 da tuzatildi, `pg-rls.patch.spec.ts`).

## ADR-3. Ruxsatlar: `@Roles` saqlanadi, `@RequirePermission` yangi kod uchun
- **Holat:** bekor qilindi, o'rniga ADR-9 (2026-12-01).
- **Kontekst:** barcha endpointlarni birdan ko'chirish regressiya xavfi.
- **Qaror:** eski endpointlar `@Roles` da qoladi; ikkalasi birga bo'lsa AND.
- **Oqibat:** foydalanuvchiga qo'lda berilgan ruxsat eski endpointlarga ta'sir qilmaydi.

## ADR-4. `SUPERADMIN` do'kon ADMINi tomonidan tayinlanmaydi
- **Qaror:** do'kon darajasidagi DTO va UI faqat 4 rolni qabul qiladi.
- **Oqibat:** `USER_ROLES` massiviga `SUPERADMIN` qo'shilmaydi.

## ADR-5. Test bazasi har yurishda qayta yaratiladi
- **Kontekst:** e2e qoldiqlari bazani shishirib, testlarni sekinlashtirgan; eski baza sxemadagi kamchilikni yashirgan.
- **Qaror:** `reset-test-db.sh` (nom qattiq yozilgan: `binokor_test`); tezlik testi oldidan `ANALYZE`.
- **Oqibat:** testlar mavjud ma'lumotga tayanmaydi.

## ADR-6. Demo seed himoyalangan
- **Qaror:** `NODE_ENV=production` da rad etiladi; baza egasi roli bilan ulanadi.
- **Oqibat:** bazada foydalanuvchi, mahsulot yoki sotuv bo'lsa `--force` yetmaydi, `--wipe=<baza>` ham kerak.

## ADR-7. Parollar repoda saqlanmaydi
- **Qaror:** rol paroli `psql -v app_password=...` orqali; skriptlar muhitdan oladi.
- **Oqibat:** eski parol git tarixida — almashtirilishi kerak. Demo hisob paroli (seed) ochiq demo ma'lumot bo'lib qoladi.

## ADR-8. Sahifalashda barqaror tartib
- **Qaror:** serverda `addStableOrder`, frontendda `usePageClamp`.
- **Oqibat:** yangi ro'yxatlar ikkalasini ishlatadi.

## ADR-9. Do'kon endpointlari effektiv ruxsat bilan himoyalanadi
- **Kontekst:** superadmin bergan yoki olib qo'ygan ruxsat do'kon endpointlariga ta'sir qilmagan (PRM-02 bajarilmagan).
- **Qaror:** 68 endpoint `@RequirePermission` ga o'tdi; `@Roles` faqat superadmin kontrollerlarida. Interfeys (menyu, marshrut, tugma) ham `GET /auth/me` ruxsatlariga ergashadi, bu PRM-RUXSATLAR D.2 dagi "marshrut rolda qoladi" bandidan ataylab chetlanish. Standart matritsa va endpoint-kod bog'lanishi testda muzlatilgan.
- **Rol bo'yicha qoladi:** maydonlarni yashirish (tannarx, mijoz kontakti, moliyaviy ko'rsatkich), qarz limitidan oshirish, birovning yetkazmasi va kassa smenasini yopish hamda ko'rish (`GET /cash-shifts/current` boshqa rol uchun faqat o'zi ochgan smenani qaytaradi; birovnikini faqat ADMIN/MENEJER).
- **Oqibat:** bazada oldin yozilgan ruxsat va taqiqlar darhol kuchga kiradi; chiqarishdan oldin `user_permissions` ko'rib chiqiladi. `units.read`, `shop_config.read` va `platform.*` foydalanuvchi darajasida o'zgartirilmaydi.

## ADR-10. `users.manage` rollar orasidagi chegarani kafolatlamaydi (qabul qilingan xavf)
- **Kontekst:** ADMIN bo'lmagan egasi faqat omborchi va sotuvchi hisoblarini boshqaradi; boshqa do'konga biriktirilgan yoki unda yo'q ruxsat berilgan hisobga tega olmaydi.
- **Qolgan xavf:** sotuvchi omborchining parolini almashtirib (yoki yangi omborchi yaratib) o'sha rol ruxsatlarini oladi: kirim-chiqim, filiallararo ko'chirish, yetkazishni yakunlash. Teskarisida omborchi sotuv, to'lov, kassa smenasi va mijoz tahririni oladi. Standart ruxsati olib qo'yilgan egasi o'z rolida yangi hisob yaratib uni qaytarib oladi.
- **Qaror:** xavf qabul qilindi (foydalanuvchi, 2026-12-01). Muqobil (ruxsatlar to'plami egasinikidan oshmasin) sotuvchi va omborchining bir-birini boshqarishini taqiqlar edi.
- **Oqibat:** superadmin `users.manage` ni faqat ishonchli xodimga beradi. Biror xodimga taqiq ishlashi kerak bo'lsa, undan `users.manage` ham olinadi.

## ADR-11. ADMIN o'z ruxsatlaridan kengroq huquq bera olmaydi; olingan ruxsat ma'lumotni ham yopadi
- **Kontekst:** ruxsati olib qo'yilgan ADMIN yangi ADMIN yaratib cheklovdan qutulardi. `orders.read`/`customers.read` olingan foydalanuvchi o'sha ma'lumotni boshqaruv paneli, sotuvlar va hisobotdan ko'rardi; `orders.payments.create` olingani `customers.payments.create` orqali to'lov yozishni to'xtatmasdi.
- **Qaror:** ADMIN faqat standart ruxsatlari o'zida bor rolni beradi va effektiv ruxsatlari o'zinikidan kengroq hisobni o'zgartirmaydi (o'z hisobi bundan mustasno). `orders.read` bo'lmasa `recent_orders` qaytmaydi; `customers.read` bo'lmasa sotuv javoblarida mijoz telefoni va manzili, panelda telefon, hisobotda `top_customers` qaytmaydi. Mijoz qarzini to'lash `orders.payments.create` ni ham talab qiladi.
- **Ataylab o'zgartirilmadi:**
  - Yangi sotuvdagi boshlang'ich to'lov faqat `orders.create` ni talab qiladi. POS har sotuvda to'lov yuboradi; uni taqiqlash har sotuvni nasiyaga aylantirib, qarz limitiga urilardi. `orders.payments.create` keyingi to'lovlarni boshqaradi.
  - Sotuvlarda mijoz ismi `customers.read` siz ham qoladi, aks holda sotuv ro'yxati ma'nosiz bo'ladi; faqat kontakt yashiriladi.
  - (Keyinroq o'zgardi, 2026-12-09.) `GET /users` har qatorga `manageable` qo'shadi — o'zgartirish/o'chirishda ishlaydigan qoidaning o'zi; interfeys `false` bo'lsa tugmalarni yashiradi. Bu faqat ko'rsatma: ruxsatni baribir `update`/`remove` beradi. Oqibat: do'kon ADMINi ro'yxatdan qaysi hisob boshqa do'konga ham biriktirilganini yoki o'zinikidan kengroq ekanini bilib oladi (avval 403 matnidan bilardi); bu qabul qilindi. Qator uchun 2–3 so'rov ketadi (rol standartlari sahifaga bir marta o'qiladi).
- **Ko'p do'konli hisob:** boshqa do'konga ham biriktirilgan xodimni ADMIN o'zgartira ham, o'chira ham olmaydi (parol orqali boshqa do'konga kirish yo'li); uni faqat superadmin boshqaradi.
- **Oqibat:** standart ruxsatli ADMIN uchun o'zgarish faqat ikkita: do'konga bog'liq qolgan SUPERADMIN hisobi va ko'p do'konli xodim hisobi endi uning qo'lida emas. Ruxsati qisqartirilgan ADMIN kengroq hisobni tahrirlashda 403 oladi. ADMIN bo'lmaganlar uchun ADR-10 o'zgarmagan.

## ADR-12. OMBORCHI faqat o'z omborlarini ko'radi, pul va mijozlarni ko'rmaydi
- **Kontekst:** omborchi butun do'konning sotuv, qoldiq va harakatlarini summalari bilan ko'rardi, "Mijozlar" bo'limi ochiq edi. Boshqaruv panelida "Kritik qoldiq" kartasi umumiy qoldiq bo'yicha 0 ko'rsatardi, ro'yxat esa ombor kesimida 5 qator — brief (7-qoida) esa kritikni `stock.quantity <= products.min_stock` deb ombor qatori bo'yicha belgilaydi.
- **Qaror:**
  - Omborchining "o'z omborlari" — do'konning `warehouses.manager_id = user.id` omborlari (`resolveOwnWarehouseIds`). Boshqarayotgan ombori yo'q omborchi hech narsa ko'rmaydi (hech qachon "hammasini" emas). ADMIN, MENEJER, SOTUVCHI uchun cheklov yo'q.
  - Qoldiq, ombor harakati, ko'chirish, sotuv, ombor, mahsulotdagi qoldiq sonlari va panel (kritik qoldiq, `recent_orders`) faqat o'z omborlari bo'yicha. Begona ombor: o'qishda `404`, yozishda (harakat, ko'chirishni yuborish va qabul qilish) `403`; ko'chirish ikki ombordan biri o'zinikiga tegsa ko'rinadi.
  - Omborchi javobida pul maydonlari butunlay olib tashlanadi (`canSeeMoney`): sotuv summalari, to'lov maydonlari va to'lovlar, qator narxlari, mahsulotning sotuv narxi va narx toifalari, harakat `unit_price`, panelda `recent_orders` summalari va `active_customers`. Shu narxlar bo'yicha saralash va `paymentStatus` filtri e'tiborga olinmaydi.
  - `customers.read` omborchining standart ruxsatidan olindi (migratsiya `30`, `role_permissions` 126 -> 125). Sotuv javoblarida mijoz `id`, `full_name`, `type` qoladi (ADR-11).
  - Panel kartasi `low_stock_count` — kamida bitta kritik ombor qatori bor FARQLI faol mahsulotlar soni; ro'yxat bilan bir xil shart. Mahsulotlar sahifasi (`findLowStock`, `stock_level`) umumiy qoldiq bo'yicha qoladi.
- **Oqibat:** karta va ro'yxat endi mos keladi, lekin mahsulotlar sahifasidagi "kritik" soni undan farq qilishi mumkin (ataylab: sahifa umumiy qoldiqni, karta har ombor qatorini baholaydi). Yetkazishga tayinlangan omborchi `customers.read` siz ham o'z tugallanmagan yetkazmasidagi mijoz telefoni va manzilini ko'radi; tayinlash o'zi kirish huquqi: u shu buyurtmani (har qanday ombordan) ko'radi, ro'yxatda ko'radi va yakunlaydi. Boshqa rollar uchun olib qo'yilgan `customers.read` kontaktni yopishda davom etadi (ADR-11). Kirim-chiqim formasida omborchi narx kiritmaydi va ko'rmaydi (`unit_price` yuborilmaydi). Sotuv yaratish, holat, to'lov va yetkazishni tayinlash omborchida standart ruxsat sifatida yo'q, shuning uchun ular omborga qarab cheklanmadi; shu ruxsatlar berilsa, ular uchun cheklov alohida qo'shiladi.


## ADR-13. Kassa apparatlari do'kon va ombor bo'yicha bazada; smena kassaga bog'lanadi
- **Kontekst:** chek printeri, kassa zavod raqami va fiskal modul raqami `.env` da butun tizim uchun bitta edi (`SHOP_*`, `FISCAL_MODULE_NUMBER`); chek faqat brauzer orqali chiqardi. Bir do'konda bir nechta kassa bo'ladi, keyinchalik har do'kon kompyuterida desktop app (Windows, Electron) printer, skaner va fiskal modul bilan ishlaydi.
- **Qaror:**
  - Yangi `cash_registers` jadvali (migratsiya `31`, RLS): `store_id`, `warehouse_id`, `name` (ombor ichida noyob), `printer_connection` (`BROWSER` | `NETWORK` | `USB`), `printer_host` va `printer_port` (`NETWORK` da majburiy; port standart 9100, RAW/JetDirect), `printer_name` (`USB` da majburiy: tizimdagi printer nomi, masalan `XP_Q260`), `paper_width` (58 | 80), `serial_number` (kassa zavod raqami), `fiscal_module_number`, `is_active`. O'chirilmaydi, faqat nofaol qilinadi.
  - `POST /cash-registers/:id/test-print` (ADMIN): faqat `NETWORK` kassa uchun server printerga TCP orqali ESC/POS sinov chekini yuboradi (3 s timeout). SSRF himoyasi: host faqat IPv4 ga resolve qilinadi va manzil `PRINTER_TEST_ALLOWED_CIDRS` ro'yxatidagi tarmoqda bo'lishi shart (aks holda 400); ro'yxat bo'sh bo'lsa funksiya o'chiq (403), production'da standart bo'sh. `0.0.0.0/8`, `169.254/16`, multicast va IPv6 har doim rad etiladi; port faqat 9100–9109.
  - Ruxsatlar: `cash_registers.read` — SALES (ADMIN, MENEJER, SOTUVCHI); `cash_registers.manage` — faqat ADMIN. Do'kon rekvizitlarini tahrirlash (`stores.requisites.manage`) — faqat ADMIN, `PATCH /store/requisites`.
  - `cash_shifts.cash_register_id` (ixtiyoriy). Omborda faol kassa bo'lsa, smena ochishda kassa majburiy; bo'lmasa kassa berilmaydi (eski xatti-harakat). Bitta kassada bitta ochiq smena; bitta foydalanuvchida bitta ochiq smena. "Omborda bitta ochiq smena" qoidasi faqat kassasiz smenalarga qoladi.
  - Kassali smenaning kutilgan naqdi (`expected_cash`) faqat shu smenani ochgan kassirning naqd to'lovlaridan hisoblanadi (`payments.user_id = opened_by`); kassasiz smena avvalgidek butun ombor bo'yicha.
  - Naqd sotuv tekshiruvi (`CASH_SHIFT_REQUIRED`): omborda faol kassa bo'lsa, sotuvchining shu omborda O'Z ochiq smenasi bo'lishi shart (409 "Naqd sotuv uchun avval o'z kassangizda smena oching"); kassasiz omborda avvalgidek istalgan ochiq smena yetarli.
  - `GET /config/receipt` rekvizitlarni joriy do'kon qatoridan (`stores`) oladi. `.env` (`SHOP_*`, `FISCAL_MODULE_NUMBER`) zaxirasi faqat platformada bitta do'kon bo'lganda ishlatiladi; bir nechta do'konda bo'sh maydon `null` (yuridik nom o'rniga do'kon nomi). `?cashRegisterId=` berilsa fiskal modul raqami, zavod raqami, qog'oz kengligi va kassa nomi o'sha kassadan; printer sozlamalari bu yerda qaytarilmaydi (endpointda ruxsat guard'i yo'q), ular `GET /cash-registers` orqali o'qiladi.
- **Oqibat:** mavjud bazalar o'zgarishsiz ishlaydi (kassa qo'shilmaguncha). Kassali omborda ochiq smenasi yo'q foydalanuvchi olgan naqd pul hech qaysi smenaga hisoblanmaydi (`CASH_SHIFT_REQUIRED=true` bunga yo'l qo'ymaydi). Sotuvni kassaga bog'lash, ESC/POS chop etish va fiskal so'rovni kassa rekvizitlari bilan to'ldirish keyingi bosqichlarda. `USB` printer nomi hozircha faqat saqlanadi, uni desktop app ishlatadi. Server orqali sinov cheki faqat server do'kon tarmog'ida turganda ishlaydi; bulutdagi serverdan do'kon printeriga desktop app chop etadi. Kirill matni va kod sahifasi (codepage) tanlash desktop app bilan keladi.

## ADR-14. Fiskal so'rov to'liqligi: sotuv kassaga bog'lanadi, qaytarish cheki, operator registri, grafik oraliqlari
- **Kontekst:** ADR-13 dan keyin fiskal so'rovda faqat summa va mahsulot nomi bor edi (MXIK/qadoq kodi, to'lov turi, sotuvchi rekvizitlari, kassa va fiskal modul yo'q), operator adapteri qattiq kodlangan edi, fiskallangan sotuv bekor qilinganda qaytarish cheki chiqmasdi. Dashboard grafigi faqat oxirgi 6 oyni ko'rsatardi, "Oy / Chorak / Yil" tugmalari ishlamasdi.
- **Qaror:**
  - Migratsiya `32`: `orders.cash_register_id` (FK RESTRICT). Server uni sotuvchining shu ombordagi o'z ochiq smenasi kassasidan qo'yadi, mijozdan qabul qilinmaydi (yuborilsa 400); aks holda `NULL`. Javobda `cash_register_id` va `cash_register: {id, name} | null`.
  - `fiscal_receipts.receipt_type` (`SALE` | `REFUND`) va `refund_of_receipt_id` (o'ziga FK, NO ACTION — sotuv o'chirilganda CASCADE ikkala chekni birga o'chiradi).
  - `FiscalizeOrderInput` operatorga bog'liq bo'lmagan to'liq shaklda: chek turi, asl chek, vaqt, kassir, sotuvchi rekvizitlari (ADR-13 qoidasi, `/config/receipt` bilan umumiy), kassa (zavod va fiskal modul raqami), qatorlar (MXIK, qadoq kodi, birlik, miqdor, sotilgan birlik narxi `order_items.unit_price` (QQS narx ustiga qo'shilgan bo'lsa QQS bilan), chegirma, summa, QQS; har qatorda `unitPrice × miqdor − chegirma = summa`, yig'indi `total_amount`/`vat_total` ga aniq teng, QQS qoldig'i QQS bor oxirgi qatorga), fiskal modul raqami (kassa bo'lmasa bitta do'konli `.env` zaxirasi), to'lovlar, jami, mijoz (faqat YURIDIK, `customers.inn`), `idempotencyKey` (`SALE-<id>` / `REFUND-<id>-<asl chek id>`: har bir mantiqiy chek uchun barqaror, timeoutdan keyingi qayta urinish ikkinchi chek chiqarmasligi uchun). To'lovlar: faqat sotuv bilan BIR tranzaksiyada yozilgan TOLOV (`paid_at <= created_at`; ikkalasi `now()` = tranzaksiya vaqti, keyingi to'lov qat'iy kechroq), to'lanmagan qoldiq `CREDIT` qatori — yig'indi `totals.total`. Qaytarish cheki sotuv chekining qatorlari va to'lov bo'linishini aynan takrorlaydi. Yagona quruvchi `fiscal-payload.ts` (`FiscalService` va `fiscal:retry`).
  - Pre-flight (faqat haqiqiy adapter oldidan): 17 raqamli MXIK, qadoq kodi, do'kon STIR, kassa bo'lsa fiskal modul raqami, qaytarishda asl fiskal belgi. Fiskal modul raqami kassadan yoki (kassa bo'lmasa) `.env` zaxirasidan bo'lishi shart. Yetishmasa operator chaqirilmaydi, urinish `XATOLIK` ("ma'lumot to'liq emas: MXIK kodi yo'q: Sement M400; …"); fon-job olmaydi, tuzatilgach qo'lda qayta urinish.
  - Bekor qilingan sotuv hech qachon SALE sifatida yuborilmaydi (yuklashda, har ichki qayta urinishdan oldin, `POST /fiscal/orders/:id/retry` va fon-job (qulf ostida) tekshiradi). Qaytarish cheki: bekor qilish commit bo'lgach fire-and-forget, faqat muvaffaqiyatli SALE cheki bo'lsa; SALE bekor qilish paytida yuborilayotgan bo'lsa, SALE muvaffaqiyatli yozilgach holat qayta o'qiladi va qaytarish shu yerda chiqariladi. Qaytarish buyurtma qatoriga `SELECT … FOR UPDATE` bilan bitta tranzaksiyada ketma-ketlashtiriladi; avtomatik chaqiriq KUTILMOQDA yoki muvaffaqiyatli qaytarish bor bo'lsa o'tkazib yuboradi (KUTILMOQDA ni faqat qo'lda retry uradi). `orders.fiscal_status` sotuv holatini saqlaydi. `POST /fiscal/orders/:id/retry`: bekor qilingan fiskallangan sotuvda qaytarishni qayta uradi; bekor qilingan fiskallanmagan, allaqachon fiskallangan yoki qaytarilgan sotuvda 409.
  - Operator registri: `FISCAL_OPERATOR` (standart `generic`); noma'lum nom ishga tushishda xato. Adapter `isReal` bayrog'iga ega (Null = false, `generic` = true): pre-flight faqat `isReal` adapter oldidan. Yangi operator `FiscalAdapter` ni amalga oshirib registrga qo'shiladi.
  - `GET /reports/sales-chart?range=month|quarter|year` (`reports.dashboard`): Asia/Tashkent, bekor qilinganlarsiz, nol bilan to'ldirilgan — 30 kun / 13 hafta (dushanba) / 12 oy; SOTUVCHI faqat o'zi, OMBORCHI 403.
- **Oqibat:** tashqi kalitlar 65 → 67. Qaytarish chekini fon-job qayta urmaydi (faqat qo'lda). Nasiyaga keyin qo'shilgan to'lovlar alohida chek bo'lib chiqmaydi (sotuv cheki to'lanmagan qismni `CREDIT` deb ko'rsatadi); qisman qaytarish yo'q; ular operator talabi aniqlangach. Qaytarish davomida buyurtma qatori qulflanadi (operator chaqiruvi shu vaqtda). `generic` so'rov shakli hali hech bir operator bilan sinalmagan.

## ADR-15. Tariflarni superadmin boshqaradi; do'kon obunasi va tarif limitlari bazada
- **Kontekst:** platformada narx va foydalanish muddati tushunchasi yo'q edi; do'konni faqat qo'lda bloklash (`stores.is_active`) mumkin edi. Talab: superadmin tariflarni (nom, narx, davr, limit, imkoniyat) yaratib, tahrirlab, do'konlarga tayinlaydi.
- **Qaror:**
  - Migratsiya `33`: `tariffs` (umumiy, `store_id` yo'q, RLS yo'q; `code` noyob va o'zgarmaydi, narx so'mda, `period_days`, `trial_days`, `max_users` / `max_warehouses` / `max_products` — `NULL` cheksiz, `features` jsonb, `is_active`; o'chirilmaydi, faqat nofaol qilinadi), `store_subscriptions` (do'konga bitta qator, RLS; holat `TRIAL` | `ACTIVE` | `PAST_DUE` | `EXPIRED`, `period_end`, `last_reminder_days`), `stores.access_restricted` / `restricted_reason` / `restricted_at`.
  - Mavjud do'konlarga `trial` tarifi (narx 0, 30 kun) va 30 kunlik TRIAL beriladi, shunda eskilari to'satdan yopilmaydi. Yangi do'kon (`SuperadminStoresService.create`) ham TRIAL bilan boshlanadi.
  - Superadmin: `platform.tariffs.manage` (tariflar CRUD) va `platform.subscriptions.manage` (tayinlash, muddat, holat, cheklash/ochish, obunalar va to'lovlar ro'yxati). Do'kon: `subscription.read` (ADMIN, MENEJER), `subscription.pay` (ADMIN). Ruxsatlar 53 → 58, `role_permissions` 130 → 137.
  - Limitlar `SubscriptionLimitsService.assertCanAdd` orqali faqat xodim, ombor va mahsulot yaratishda majburlanadi (oshsa 409 `TARIFF_LIMIT_REACHED`); `trial` tarifida limit yo'q.
- **Oqibat:** tarif o'chirilmagani uchun eski obuna va hisob-fakturalar butun qoladi. Limit faqat yaratishda tekshiriladi: tarif pasaytirilganda mavjud ma'lumot o'chmaydi.

## ADR-16. Payme (Merchant API + Subscribe API) va muddat tugaganda do'konni avtomatik cheklash
- **Kontekst:** obuna to'lovi Payme orqali olinadi; muddat tugaganda do'kon ma'lumotini o'chirmasdan kirish va sotuvni to'xtatish kerak. Manba: developer.help.paycom.uz (2026-12-18 o'qildi).
- **Qaror:**
  - `POST /api/v1/payme` — ochiq (`@Public`, `@RawResponse`) yagona JSON-RPC endpoint, HTTP har doim 200. Autentifikatsiya: `Authorization: Basic base64(PAYME_LOGIN:kalit)`, taqqoslash `timingSafeEqual`; xato `-32504`. Kalit: `PAYME_MODE=test` (standart) da `PAYME_TEST_KEY`, `prod` da `PAYME_KEY`. Hujjat misolda `Login:Pass` ko'rsatadi, shuning uchun login sozlanadi (standart `Paycom`) — sandboxda tasdiqlash kerak.
  - Metodlar: `CheckPerformTransaction` (fiskal `detail` bilan), `CreateTransaction`, `PerformTransaction`, `CancelTransaction`, `CheckTransaction`, `GetStatement`. Xato kodlari: -32300, -32700, -32600, -32601, -32504, -32400, -31001, -31003, -31007, -31008, -31050. Summa tiyinda. `account = {invoice_id}`.
  - Idempotentlik: `payme_transactions.payme_id` noyob; takroriy `Create`/`Perform`/`Cancel` birinchi javobni qaytaradi. Hisob-fakturada ikkinchi faol tranzaksiya `-31008`. 12 soatdan eski `state=1` tranzaksiya `-1` (sabab 4) ga o'tadi. `Perform` hisob-fakturani qulflab (`FOR UPDATE`) bitta DB tranzaksiyada obunani uzaytiradi.
  - Qaytarish (`CancelTransaction`, `state 2 → -2`): do'konning istalgan PAID hisob-fakturasi qaytarilishi mumkin, agar uning o'z to'lov bloki ishlatilmagan bo'lsa: `block_start = max(paid_at, prev_period_end ?? paid_at)`, ruxsat `now - block_start <= SUBSCRIPTION_REFUND_GRACE_HOURS` (standart 24 soat, chegara kiradi; boshlanmagan blok doim qaytariladi); aks holda `-31007`. Ta'sir nisbiy (`period_end -= period_days`), shuning uchun superadmin qo'lda o'zgartirgan muddat saqlanadi. Tarif va holat hisob-faktura snapshotidan (`prev_*`) faqat u do'konning oxirgi to'langan hisob-fakturasi bo'lsa va obuna tarifi hali shu hisob-faktura tarifiga teng bo'lsa tiklanadi, aks holda joriy tarif qoladi. Natija hayotda bo'lmasa obuna `EXPIRED` va do'kon cheklanadi, eslatma hisoblagichi tozalanadi. Hisob-faktura `CANCELLED`, audit `SUBSCRIPTION_REVERTED` (eski/yangi qiymat, sabab kodi, `snapshot_restored`). Qisman qaytarish va ishlatilgan kunlar uchun proporsional qaytarish yo'q (ataylab: Payme qaytarish butun summa). Bu qoida hujjatda yo'q, biz tanlaganmiz.
  - Himoya: Create/Perform/Cancel bir xil qulf tartibida ishlaydi (tranzaksiyani qulfsiz o'qib `invoice_id` olinadi → hisob-faktura → tranzaksiya qatori; deadlock parallel testda tekshirilgan). `/payme` da IP bo'yicha 1 daqiqada 10 ta muvaffaqiyatsiz autentifikatsiyadan keyin 429 (xotirada, bitta jarayon); karta endpointlari foydalanuvchi bo'yicha daqiqasiga 5 ta. `GetStatement` 10 000 qator bilan cheklangan. `NODE_ENV=production` da kalit berilsa `PAYME_MODE` aniq yozilishi shart (`prod:check` va ishga tushish tekshiradi).
  - Subscribe API (ixtiyoriy karta yo'li): `cards.create` → `cards.get_verify_code` → `cards.verify` → `receipts.create` + `receipts.pay`. Karta tokeni va raqami bazaga, logga va auditga yozilmaydi; `/subscription/cards*` va `/payme` audit interceptordan chiqarilgan (Payme tranzaksiyalari o'zining jadvalida).
  - Checkout: `POST /subscription/invoices` hisob-faktura va `checkout_url` (`base64("m=..;ac.invoice_id=..;a=<tiyin>;l=uz;c=..")`) beradi. Sozlanmagan bo'lsa 503.
  - Cheklash kechiktirilmaydi: `JwtStrategy` har so'rovda obunani o'qiydi va saqlangan bayroq yoki (holat TRIAL/ACTIVE emas, yoki `period_end` o'tgan) bo'lsa do'konni cheklangan hisoblaydi — cron ishlamasa ham. `stores.access_restricted=true` yoki shunday holatda global `SubscriptionGuard` SUPERADMIN bo'lmagan foydalanuvchini 402 `SUBSCRIPTION_REQUIRED` bilan rad etadi; faqat `@AllowWhenRestricted` yo'llar (`/auth/*`, `/subscription/*`) ochiq. Kirish (login) ruxsat — ADMIN to'lashi uchun. Ma'lumot o'chirilmaydi.
  - Fon-job `npm run subscription:expire` (`database/subscription-expiry.ts`, cron): TRIAL/ACTIVE da `period_end` o'tgan bo'lsa `EXPIRED` va do'konni cheklaydi (`SUBSCRIPTION_EXPIRED`), 7/3/1 kun qolganda eslatma yozadi (`SUBSCRIPTION_REMINDER`, qayta yozmaydi). Job `PAST_DUE` ni ham qamraydi; `PATCH /superadmin/stores/:id/subscription` EXPIRED/PAST_DUE yoki o'tgan muddat bilan do'konni darhol cheklaydi. To'lov `restricted_reason=SUBSCRIPTION_EXPIRED` cheklovini avtomatik ochadi; `MANUAL` cheklovni faqat superadmin ochadi. Obuna hayotda bo'lmasa `unrestrict` 409 "avval muddatni uzaytiring" beradi (avval muddat uzaytiriladi). Audit: `SUBSCRIPTION_EXPIRED`, `SUBSCRIPTION_PAID`, `STORE_RESTRICTED`, `STORE_UNRESTRICTED`, `SUBSCRIPTION_ASSIGNED`.
  - Yangi jadvallar `subscription_invoices` va `payme_transactions` (`store_id`, RLS). Payme so'rovida foydalanuvchi yo'q, shuning uchun servis bypass kontekstida ishlaydi.
- **Oqibat:** haqiqiy Payme kalitlari bilan sinov hali o'tkazilmagan (kalit yo'q); mantiq rasmiy hujjat va sandbox senariylari bo'yicha testlarda tekshirilgan. Migratsiya 33 dan oldingi to'langan hisob-fakturalarda `prev_*` bo'sh (hali to'lov yo'q), qaytarishda faqat muddat orqaga suriladi. Throttle hisoblagichlari jarayon xotirasida: ko'p nusxada umumiy emas (Nginx darajasida IP cheklovi qo'shimcha tavsiya). Limitlar (`assertCanAdd`) xodim, ombor, mahsulot yaratish, ro'yxatdan o'tish, do'konga biriktirish va qayta faollashtirishda tekshiriladi; yaratishda `store_subscriptions` qatori `FOR UPDATE` bilan qulflanadi.

## ADR-17. ABC tahlil (Pareto) hisoboti
- **Kontekst:** mahsulotlarni daromad ulushiga ko'ra A/B/C ga ajratish zarur edi.
- **Qaror:**
  - `GET /reports/abc?dimension=product|category|customer&metric=revenue|profit|quantity&from&to&aShare=80&bShare=95&warehouseId` — `reports.abc` (ADMIN, MENEJER). Sana chegaralari Asia/Tashkent, bekor qilingan sotuvlarsiz, daromad chegirmani hisobga oladi (mavjud proratsiya SQL), foyda = daromad − miqdor × `purchase_price`.
  - Foyda ko'rsatkichi `reports.stock` talab qiladi, mijoz o'lchovi `customers.read` — aks holda 403. OMBORCHI va SOTUVCHIda `reports.abc` yo'q (ADR-11, ADR-12).
  - Sinflash `abc-math.util.ts`: qiymat bo'yicha kamayish (teng bo'lsa nom); element o'zidan oldingi kumulyativ ulush `aShare` dan kichik bo'lsa A, `bShare` dan kichik bo'lsa B, qolgani C; qiymati 0 yoki manfiy — doim C va jamiga kirmaydi.
  - Frontend: `reports/abc` sahifasi — filtrlar, xulosa kartalari, Pareto grafik (birinchi 30 element), jadval, CSV (`;`, UTF-8 BOM).
- **Oqibat:** bu hisobot kun chegarasini Asia/Tashkent bilan hisoblaydi, mavjud sotuv va top-mahsulot hisobotlari esa UTC chegarasidan foydalanadi, shuning uchun bir xil sana oralig'ida ikki hisobotning jami farq qilishi mumkin. Kategoriya o'z kategoriyasi bo'yicha (ota kategoriyaga yig'ilmaydi); mijozsiz sotuvlar mijoz o'lchovida hisoblanmaydi.

## ADR-18. SQL view'lar `security_invoker`, audit yozuvi do'konni kontekstdan oladi
- **Kontekst:** tashqi kod ko'rigi (2026-12-18, `docs/NUQSONLAR-REGISTRI.md` 9-bo'lim) ikkita tizimli teshikni tasdiqladi: (1) 7 ta view `security_invoker`siz yaratilgan edi, shuning uchun view orqali o'qish jadval egasining huquqi bilan bajarilib RLS'ni aylanib o'tardi (begona tenant kontekstida `v_stock_overview` 315 qator ko'rsatdi); (2) `AuditLogsService.record()` qo'lda chaqirilganda `store_id` ni bermasa `NULL` yozardi va do'kon ADMINi o'z do'konining narx/qarz limiti/yetkazish/fiskal yozuvlarini ko'rmasdi.
- **Qaror:** migratsiya `34` va `03-views.sql` — barcha view `WITH (security_invoker = true)`. `record()` `entry.store_id ?? tenantContext.storeId ?? null` ni yozadi.
- **Oqibat:** API view'larni hali o'qimaydi, shuning uchun xatti-harakat o'zgarmaydi; kelajakdagi o'qish RLS ostida bo'ladi. Tenant kontekstisiz yozuvlar (fon-job, superadmin, skriptlar) avvalgidek `NULL`. `rls-views.e2e-spec.ts` har yangi view'ni avtomatik tekshiradi.

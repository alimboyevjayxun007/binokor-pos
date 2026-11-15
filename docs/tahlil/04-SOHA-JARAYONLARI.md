# 04 — Soha jarayonlari tahlili: real qurilish materiallari do'koni vs BINOKOR

> **Maqsad:** BINOKOR hozirgi modeli (`docs/LOYIHA-BRIEF.md`, 4 va 5-bo'lim) bilan real qurilish
> materiallari do'konining kundalik ishi orasidagi bo'shliqlarni aniqlash va har biri uchun
> aniq jadval/maydon darajasida modellashtirish taklifini berish.
>
> **Metodologiya eslatmasi:** Quyida har bir raqamli fakt (zichlik, og'irlik, muddat, foiz) uchun
> veb-qidiruv manbasi ko'rsatilgan. Ko'p manbalar Rossiya/xalqaro bozor uchun — O'zbekiston uchun
> **soha vakili/do'kon egasi bilan tasdiqlanishi tavsiya etiladi**, bu alohida belgilangan.
> Ishonchli manba topilmagan joylarda "manba topilmadi" deb ochiq yozilgan — o'ylab topilmagan.
>
> **⚠️ YANGILANISH (2026-11-15):** bu tahlil 2026-10-17 holatiga yozilgan va bu yerda
> taklif qilingan yechimlarning bir qismi (1-bo'lim unit konvertatsiya modeli, 4-bo'lim
> pul qaytarish modeli) `PROBLEM_FIX_27_10_2026.md`da **aynan shu hujjatga asoslanib**
> qabul qilindi va kod bilan amalga oshirildi. Quyida har bir bo'limning oxirida
> **"Hozirgi holat (2026-11-15)"** eslatmasi bor; qolgan matn 2026-10-17dagi tahlil
> sifatida o'zgarishsiz saqlanadi (tarixiy qiymati uchun).

---

## 1. O'lchov birliklari va konvertatsiya

### Real hayotda qanday
Qurilish materiallari **ikki xil birlikda** yuritiladi: yetkazib beruvchidan **yirik birlikda**
(tonna, mashina, palet) keladi, mijozga esa **kichik/qulay birlikda** (qop, dona, m²) sotiladi.
Bitta tovar bir vaqtning o'zida bir necha birlikda so'raladi — mijoz "2 tonna sement" ham,
"40 qop sement" ham deyishi mumkin, ikkisi bir xil narsa.

Topilgan konkret konvertatsiya koeffitsientlari:
- **Sement**: 1 tonna = 20 qop × 50 kg; palette odatda 20–30 qop (~1–1.5 tonna) sig'adi.
  ([salecement.ru](https://salecement.ru/skolko-meshkov-tsementa-v-palete/), [calculatorov.ru](https://calculatorov.ru/meshok-cementa-tonna/))
- **Armatura A500C**: og'irlik diametrga bog'liq, formula `0.006165 × d²` kg/m.
  Masalan Ø12 = 0.888 kg/m (1126 m/tonna), Ø16 = 1.578 kg/m (634 m/tonna), Ø20 = 2.466 kg/m
  (405 m/tonna). ([moshimstal.ru](https://www.moshimstal.ru/armatura_ves_1_metra.html), [e-metall.ru](https://e-metall.ru/ves/armatura/a500s-12/))
- **G'isht**: standart yevro-palette (1200×800mm) ga bir qatorli (oddiy) g'ishtdan 480–500 dona,
  bir yarim qatorlidan 380–400 dona, ikki qatorlidan 240–260 dona sig'adi; yuklangan palette
  og'irligi 1.5–2 tonna. ([stroy-podskazka.ru](https://stroy-podskazka.ru/kirpich/skolko-v-poddone/))
- **Qum**: zichlik 1.5–1.6 t/m³ (quruq holatda), ho'l holatda 1.9 t/m³ gacha — namlik natijani
  kuchli o'zgartiradi, shuning uchun amalda **aniq partiyaning zichligi** kerak bo'ladi.
  ([buildingclub.ru](https://buildingclub.ru/pesok-m3-v-tonny/), [asfaltirovanie.ru](https://asfaltirovanie.ru/articles/plotnost-ili-udelnyy-ves-peska-kg-m3))
- **Bo'yoq**: suv-emulsion bo'yoqning zichligi ~1.2–1.5 kg/l (ishlab chiqaruvchiga bog'liq,
  idishda ko'rsatiladi). ([egocolor.ru](https://www.egocolor.ru/poleznaya-informatsiya/stati-po-lkm/1-kg-kraski-eto-skolko-litrov-kalkulyator-tablitsa-plotnostey-i-formula-2026.html))
- **Kafel**: quti ichidagi m² miqdori **plitka o'lchami va ishlab chiqaruvchiga qarab turlicha**
  (masalan 30×30 — quti bosib 1.35 m², 15 dona) — bitta universal koeffitsient yo'q, har bir
  mahsulot uchun alohida belgilanadi. ([dillmart.ru](https://dillmart.ru/428-kak-rasschitat-kolichestvo-plitki-ili-laminata-v-korobkakh-perevesti-m2-ili-shtuki-v-upakovki.html))

### BINOKOR da hozir qanday
`products` jadvalida **bitta** `unit_id` va **bitta** `sale_price`/`purchase_price` bor
(`03-backend/src/database/entities/product.entity.ts`). `units` jadvali — faqat ism/qisqartma
ro'yxati, konvertatsiya koeffitsienti yo'q (`unit.entity.ts`). `stock.quantity` bitta birlikda
yuritiladi. Demak mahsulot faqat **bir** birlikda sotiladi — "sement" yoki qopda, yoki tonnada,
ikkisida emas.

### Bo'shliq
- Bir mahsulotni ikki+ birlikda sotib bo'lmaydi (qop VA tonna VA palet bir vaqtda).
- Qoldiq qaysi birlikda yuritilishi va boshqa birlikka avtomatik o'girilishi mumkin emas.
- Zichlikka bog'liq konvertatsiya (qum, shag'al) mahsulot partiyasiga qarab o'zgaradi — statik
  koeffitsient real hayotga to'liq mos kelmaydi, lekin **o'rtacha koeffitsient** bilan boshlash
  amaliy yechim.

### Taklif (jadval/maydon darajasida)
1. **`unit_conversions`** jadvali: `id`, `product_id → products(id)`, `unit_id → units(id)`,
   `factor_to_base NUMERIC(14,6)` (shu birlikning bazaviy birlikka nisbati), `is_base BOOLEAN`.
   *Nega:* har bir mahsulot o'z asosiy birligida (masalan sement — kg) qoldiq yuritadi, lekin
   sotuvda bir nechta birlik (qop, tonna) tanlash imkonini beradi — koeffitsient mahsulotga xos
   bo'lgani uchun alohida jadval kerak, `units`ga statik ustun qo'shib bo'lmaydi.
2. **`order_items.unit_id`** va **`stock_movements.unit_id`** maydoni qo'shiladi — qaysi
   birlikda sotilgani/kirim qilingani yozilsin, `quantity` esa har doim **bazaviy birlikka**
   konvertatsiya qilib `stock`ga yoziladi. *Nega:* qoldiqni bitta birlikda yuritish hisobni
   soddalashtiradi, lekin savdo tarixida qaysi birlik ishlatilgani yo'qolib qolmasligi kerak.
3. **`products.base_unit_id`** — barcha hisob-kitob shu birlikda yuritiladi, `unit_conversions`
   esa qo'shimcha sotuv birliklarini bera oladi.

### ✅ Hozirgi holat (2026-11-15)
Yuqoridagi taklif **aynan shu jadval strukturasi bilan** amalga oshirildi (RET-01,
`PROBLEM_FIX_27_10_2026.md`): `products.base_unit_id`, `unit_conversions.factor_to_base`,
`order_items.unit_id`. Faqat bitta farq: `stock_movements.unit_id` qo'shilmadi — RET-01
qabul mezonlarida bu talab qilinmagan (qoldiq harakati har doim bazaviy birlikda
yoziladi, tanlangan birlik faqat sotuv darajasida saqlanadi). Kasrli miqdor
(`NewOrderPage.tsx`dagi `min={1}` olib tashlandi) ham ishga tushdi.

---

## 2. Narx siyosati

### Real hayotda qanday
- Odatiy amaliyot: **chakana** va **ulgurji** narx farqi ~20% atrofida, to'g'ridan-to'g'ri
  ishlab chiquvchidan ulgurji xarid 20–40% arzonroq bo'lishi mumkin.
  ([t-j.ru](https://t-j.ru/stroimaterialy-rastut/))
- Hajmga qarab chegirma: masalan 1 palettadan 3–5%, 5 palettadan 5–10%, 10+ palette/katta
  summadan yanada yuqori chegirma — bu **xalqaro B2B amaliyot**, O'zbekiston uchun aynan shu
  foizlar tasdiqlanmagan. ([sgm.by](https://sgm.by/pricelist-minsk/articles/pricelist-minsk))
- Doimiy mijozlarga (qurilish kompaniyalari, pudratchilar) shaxsiy chegirma/narx darajasi
  keng tarqalgan amaliyot (distribyutorlarning b2b platformalarida "har bir hamkor o'z chegirma
  darajasini oladi"). ([intervolga.ru](https://www.intervolga.ru/blog/projects/prodavayte-bolshe-cherez-individualnye-skidki-i-personalnye-tseny-dlya-optovikov/))
- **Narx dollarizatsiyasi**: O'zbekistonda import qilinadigan materiallar (bo'yoq, metall,
  sanitariya-tex.) uchun ichki narx kursi o'zgarishiga qarab tez-tez qayta hisoblanishi — bu
  amaliyotni **tasdiqlovchi aniq manba topilmadi**, do'kon egasi bilan tekshirish kerak.

### BINOKOR da hozir qanday
`products.sale_price` — bitta statik qiymat barcha mijozlar uchun bir xil. `orders.discount`
bor, lekin u **bitta buyurtma darajasida qo'l bilan kiritiladigan summa**, mijoz toifasiga,
miqdorga yoki narx tarixiga bog'lanmagan. Narx o'zgarishi tarixi yo'q — `sale_price`
`UPDATE` qilinganda eski qiymat yo'qoladi.

### Bo'shliq
- Chakana/ulgurji/doimiy mijoz narx darajasi yo'q — `customers.type` (`JISMONIY`/`YURIDIK`) bor,
  lekin narxga bog'lanmagan.
- Miqdorga qarab avtomatik chegirma yo'q.
- Narx tarixi yo'q — qachon qancha bo'lgani ko'rinmaydi, hisobotda "marja" tahlili qiyin.
- Valyuta asosli narxlash imkoni yo'q.

### Taklif
1. **`price_lists`** / **`product_prices`** jadvali: `id`, `product_id`, `price_type`
   ENUM (`CHAKANA`,`ULGURJI`,`DOIMIY_MIJOZ`), `price NUMERIC(14,2)`, `min_quantity NUMERIC(14,3)
   DEFAULT 0`, `valid_from TIMESTAMPTZ`. *Nega:* bitta mahsulotning bir nechta narx darajasini
   va miqdor chegarasini saqlash uchun — `products` jadvaliga ustun qo'shish skalanmaydi.
2. **`price_history`** jadvali: `id`, `product_id`, `old_price`, `new_price`, `changed_by →
   users(id)`, `changed_at`. *Nega:* narx o'zgarishi tarixini saqlab, keyinchalik marja/trend
   hisobotini chiqarish uchun — hozirgi modelda bu ma'lumot `UPDATE` bilan yo'qoladi.
3. **`customers.price_type`** maydoni (default `CHAKANA`) — sotuvda mijozning narx darajasiga
   qarab avtomatik narx tanlanadi.
4. Valyuta uchun: `products.price_currency` ENUM (`UZS`,`USD`) + `price_usd NUMERIC(14,2)` va
   sotuv vaqtida kundalik kursga ko'ra `unit_price`ni so'mga o'girib yozish — *nega:* import
   tovarlar narxi dollarda barqaror, lekin sotuv har doim so'mda amalga oshadi.

### 🟡 Hozirgi holat (2026-11-15)
**Narx darajalari bajarildi** (RET-02): `customers.price_type`
(`CHAKANA`/`USTA`/`ULGURJI` — taklif qilingan `DOIMIY_MIJOZ` o'rniga `USTA` nomi
tanlandi, qurilish sohasiga xosroq) + `product_prices` jadvali, mijoz tanlanganda
avtomatik narx. **Hali bajarilmagan:** `price_history` (narx o'zgarishi tarixi —
o'rniga kassir qo'lda narx o'zgartirganda `PRICE_OVERRIDE` audit yozuvi bor, lekin
bu `sale_price`ning o'zi o'zgarganda emas), miqdorga qarab avtomatik chegirma
(`docs/KELGUSI-BOSQICH.md` 1-band), valyuta asosli narxlash.

---

## 3. Yetkazib berish (dostavka)

### Real hayotda qanday
Qurilish materiallari og'ir va hajmli bo'lgani uchun **ko'pchilik yirik xarid yetkazib berish
bilan birga keladi** — bu soha uchun keng tarqalgan amaliyot, lekin aniq foiz/protsedura
bo'yicha **ishonchli manba topilmadi** (sayt qidiruvi umumiy "og'ir material = dostavka kerak"
darajasida javob berdi, O'zbekiston bozori uchun aniqlanishi kerak). Umumiy mantiqdan kelib
chiqadigan taxminlar (do'kon egasi bilan tasdiqlanishi shart):
- Masofa va og'irlikka qarab narx (benzin + mashina turi + yuk ko'tarish).
- Qisman yetkazish amaliyoti bor bo'lishi mumkin (katta buyurtmani bir nechta mashinada yoki
  kunda yetkazish) — qurilish maydonchasida joy yo'qligi sababli tez-tez uchraydi.
- Haydovchi/mashina/yuk xati (nakladnoy) — yuridik mijozlar (`YURIDIK`) uchun hisobdorlik
  hujjati sifatida talab qilinishi mumkin.

### BINOKOR da hozir qanday
`orders` jadvalida yetkazib berish bilan bog'liq **hech qanday maydon yo'q** — manzil, masofa,
haydovchi, mashina, holat (yetkazilmoqda/yetkazildi) umuman modellashtirilmagan.
`order_status` da `YETKAZILGAN` qiymati bor, lekin bu faqat umumiy status, dostavka tafsiloti
emas.

### Bo'shliq
- Yetkazib berish xizmati alohida kuzatilmaydi — qaysi buyurtma dostavka bilan, qaysi
  o'zi olib ketgan — farqlanmaydi.
- Dostavka narxi, haydovchi, mashina, qisman yetkazish bosqichlari yo'q.

### Taklif
1. **`deliveries`** jadvali: `id`, `order_id → orders(id)`, `address TEXT`, `driver_name
   VARCHAR(120)`, `vehicle_number VARCHAR(20)`, `delivery_fee NUMERIC(14,2) DEFAULT 0`,
   `status` ENUM (`REJALASHTIRILGAN`,`YULDA`,`YETKAZILDI`,`BEKOR_QILINGAN`), `scheduled_at`,
   `delivered_at`. *Nega:* yetkazib berish buyurtmadan mantiqan ajralgan jarayon (o'z holati,
   o'z vaqti bor) — buni `orders` ichiga qo'shib yuborish jadvalni haddan tashqari
   kengaytiradi va qisman yetkazishni ifodalay olmaydi.
2. Qisman yetkazish uchun `deliveries.order_id` bir buyurtmaga **bir nechta** yozuvga ruxsat
   beradi (1:N), har birida qaysi `order_items` qancha miqdorda ketganini ko'rsatish uchun
   qo'shimcha `delivery_items (delivery_id, order_item_id, quantity)` jadvali kerak bo'ladi.
   *Nega:* "bugun yarmi, ertaga qolgani" holatini faqat shu darajada aniq ifodalash mumkin.

### 🟡 Hozirgi holat (2026-11-15)
To'liq `deliveries` modeli emas, lekin **tor doirada yetkazishni kuzatish** qo'shildi
(SEC-04/D3 bo'limi, `PROBLEM_FIX_27_10_2026.md`): `orders.delivery_user_id`,
`delivery_status` (`TAYINLANMAGAN`/`TAYINLANDI`/`YETKAZILDI`),
`GET /orders/delivery-candidates`, `PATCH /orders/:id/delivery`. **Hali
bajarilmagan:** manzil/masofa/haydovchi ismi/mashina raqami/dostavka narxi
alohida saqlanmaydi (mijozning mavjud `address`i ishlatiladi), qisman yetkazish
(bitta buyurtmani bir nechta yetkazishga bo'lish) yo'q — `docs/KELGUSI-BOSQICH.md`
2-bandi (haydovchining moliyaviy javobgarligi) shu bo'shliqning davomi.

---

## 4. Qaytarish va almashtirish

### Real hayotda qanday
- Rossiya iste'molchi huquqi amaliyotida sifatli tovarni 14 kun ichida qaytarish mumkin, LEKIN
  **o'lchov bo'yicha sotilgan (mernыy) material qaytarib olinmaydi** — bu qoida qurilish
  materiallari uchun alohida ta'kidlangan. Quruq aralashmalar (sement, klei) uchun qaytarish —
  **germetik qop ochilmagan va yaroqlilik muddati o'tmagan** bo'lsa, 14–30 kun.
  ([els24.com](https://els24.com/article/355-vozvrat-stroitelnykh-materialov-nadlezhashchego/))
  **Eslatma:** bu — Rossiya qonunchiligi, O'zbekiston uchun aynan shu muddat/qoida
  tasdiqlanmagan, faqat amaliyot patterni sifatida ko'rsatilmoqda.
- Amalda do'konlar o'z siyosatini belgilaydi: ochilmagan qop qaytariladi, ochilgan/qisman
  ishlatilgan — qaytarilmaydi yoki faqat do'kon xohishiga ko'ra.
- Qaytarilganda pul naqd qaytarilishi yoki keyingi xaridga hisob (kredit-eslatma) qilinishi
  ikkala amaliyot ham uchraydi.

### BINOKOR da hozir qanday
`order_status` da `BEKOR_QILINGAN` bor va 5.3-qoidada "sotuv bekor qilinganda qoldiq ortga
qaytariladi (`KIRIM`)" deyilgan — lekin bu **butun buyurtmani bekor qilish**, qisman qaytarish
(masalan 10 qopdan 2 tasini qaytarish) uchun mexanizm yo'q. Pulni qaytarish/kreditga yozish
uchun alohida oqim yo'q — `payments` jadvali faqat kirim (mijozdan olingan pul) yozadi.

### Bo'shliq
- Qisman qaytarish (buyurtmaning bir qismi) modellashtirilmagan.
- Pul qaytarish (refund) yozuvi yo'q — `payments.amount` CHECK `> 0`, manfiy/refund yoza olmaydi.
- Qaytarilgan tovar holati (ochilgan/ochilmagan, qayta sotishga yaroqli/yaroqsiz) kuzatilmaydi.

### Taklif
1. **`returns`** jadvali: `id`, `order_id → orders(id)`, `customer_id`, `reason TEXT`,
   `refund_method` ENUM (`NAQD_QAYTARISH`,`KREDIT_HISOB`), `status` ENUM
   (`KUTILMOQDA`,`TASDIQLANGAN`,`RAD_ETILGAN`), `created_by → users(id)`, `created_at`.
2. **`return_items`** jadvali: `id`, `return_id`, `order_item_id`, `quantity`, `condition`
   ENUM (`OCHILMAGAN`,`OCHILGAN_YAROQLI`,`YAROQSIZ`). *Nega:* qaytarish buyurtmaning faqat bir
   qismiga tegishli bo'lishi mumkin, shuning uchun `order_items` darajasida, butun `orders`
   darajasida emas.
3. Qaytarish tasdiqlanganda: `OCHILMAGAN`/`OCHILGAN_YAROQLI` bo'lsa `stock_movements`ga `KIRIM`
   (qoldiq ortadi), `YAROQSIZ` bo'lsa qoldiqqa qaytmaydi (chiqindiga yoziladi). Pul
   `KREDIT_HISOB` bo'lsa `customers.debt` kamayadi, `NAQD_QAYTARISH` bo'lsa kassadan chiqim
   sifatida alohida yoziladi (hozirgi `payments` CHECK `amount > 0` buzilmasligi uchun alohida
   `refunds` yozuvi yoki `payments.type` ENUM (`TOLOV`,`QAYTARISH`) kengaytmasi kerak).

### ✅🟡 Hozirgi holat (2026-11-15)
**Butun buyurtmani bekor qilishda pul qaytarish** yuqorida taklif qilingan
**aynan shu `payments.type` ENUM kengaytmasi** bilan bajarildi (RET-08,
`PROBLEM_FIX_27_10_2026.md` — bu hujjat to'g'ridan-to'g'ri manba sifatida
ko'rsatilgan). Bekor qilish endi idempotent (nachalnik ko'rigida 5-parallel
poyga holati topilib tuzatilgan — `docs/NUQSONLAR-REGISTRI.md` 2.2-band).
**Hali bajarilmagan:** `returns`/`return_items` jadvallari va **qisman**
qaytarish (10 qopdan 2 tasi) — faqat butun buyurtma bekor qilinadi, bitta
qatorni qisman qaytarish yo'q (`docs/KELGUSI-BOSQICH.md` 6a-band). Qaytarilgan
tovar holati (`OCHILMAGAN`/`OCHILGAN_YAROQLI`/`YAROQSIZ`) ham modellashtirilmagan.

---

## 5. Qarz va o'zaro hisob

### Real hayotda qanday
Qurilish materiallari savdosida qarzga sotish (mijozga, ayniqsa tanish pudratchi/brigadirga)
keng tarqalgan amaliyot ekanligi umumiy bilim sifatida ma'lum, lekin **buni raqamlar bilan
tasdiqlovchi maxsus manba qidiruvda topilmadi** — bu haqiqatan ham do'kon egasi bilan
tekshirilishi kerak bo'lgan nuqta. Topilgan narsa — O'zbekiston hukumati tomonidan qum-shag'al
narxini barqarorlashtirish bo'yicha 2026-yil 30-yanvardagi 39-son qarori bor, demak davlat ham
narx/qarz muammosini soha muammosi deb tan olgan, lekin bu bevosita do'kon ichi amaliyotini
tasdiqlamaydi.

### BINOKOR da hozir qanday
`customers.debt` bor va 5.6-qoidada qanday hisoblanishi aniq yozilgan (`Σ(total_amount -
paid_amount)`). Bu **mijozning do'konga qarzi**. Lekin:
- **Yetkazib beruvchiga qarz** (do'konning o'ziga qarzi) umuman yo'q — `suppliers` jadvalida
  hech qanday moliyaviy ustun yo'q.
- Qarz **limiti** (masalan "bu mijozga 5 mln so'mdan ortiq qarz berilmasin") yo'q.
- Qarz **muddati** (qachongacha to'lashi kerak) yo'q — faqat joriy qarz summasi bor, "necha kun
  muddati o'tgan" tushunchasi yo'q.
- Qarz eslatma/bildirishnoma mexanizmi yo'q.

### Bo'shliq
- Faqat bir tomonlama (mijoz→do'kon) qarz yuritiladi, ikkinchi tomon (do'kon→yetkazib beruvchi)
  yo'q.
- Qarz nazorati (limit, muddat) yo'q — bu amaliy jihatdan qarzni "qo'yib yuborish" xavfini
  oshiradi.

### Taklif
1. **`customers.debt_limit`** `NUMERIC(14,2) DEFAULT 0` — sotuv yaratishda `debt + yangi_summa >
   debt_limit` bo'lsa ogohlantirish/ruxsat so'rash. *Nega:* real hayotda do'konlar "shu
   mijozga ko'proq qarz bermaymiz" chegarasini qo'yadi, dastur buni avtomatik kuzatmasa
   sotuvchi xato qilib ketaveradi.
2. **`supplier_payments`** jadvali: `id`, `supplier_id → suppliers(id)`, `amount`, `type`
   (`QARZ_BERISH`/`TOLOV`), `paid_at`, `note`. Va `suppliers.debt` ustuni (do'konning
   yetkazib beruvchiga qarzi, `stock_movements` orqali `KIRIM` qilingan tovar summasidan
   hisoblanadi). *Nega:* do'kon ham tovarni qarzga oladi — bu alohida moliyaviy oqim, aks
   holda ERP faqat "yarim" hisobni yurituvchi bo'lib qoladi.
3. **`customers.payment_due_date`** yoki har bir `orders.due_date` — qachongacha to'lash
   kerakligini belgilash, dashboardda "muddati o'tgan qarzlar" ro'yxati chiqarish uchun.

### ✅ Hozirgi holat (2026-11-15)
Uchta taklifning hammasi bajarildi: `customers.debt_limit` (RET-03, aynan shu
nomda) — va **nachalnik ko'rigida qulfsiz ekani aniqlanib tuzatilgan** (10
parallel sotuv limitni 3 barobar oshirib yuborayotgan edi,
`docs/NUQSONLAR-REGISTRI.md` 2.1-band); `orders.due_date` (taklif qilingan
`customers.payment_due_date` o'rniga sotuv darajasida, moslashuvchanroq);
`supplies`/`supplier_payments`/`suppliers.debt` (RET-05, akt sverka bilan).
Qarz eslatma/bildirishnoma mexanizmi (push/SMS) hali yo'q — bu
`docs/KELGUSI-BOSQICH.md`da alohida band sifatida kiritilmagan, kerak bo'lsa
qo'shilishi mumkin.

---

## 6. Xizmatlar

### Real hayotda qanday
Qurilish do'konlarida tovar bilan birga pullik qo'shimcha xizmatlar keng tarqalgan: taxta/metall
kesish, kafel kesish, bo'yoqni rangga moslab aralashtirish (koloryalash), yuklash-tushirish.
Bu — soha bo'yicha umumiy bilim, lekin **O'zbekiston qurilish do'konlari uchun narxlangan
aniq misol manba qidiruvda topilmadi**, do'kon egasi bilan tasdiqlanishi kerak.

### BINOKOR da hozir qanday
Faqat **tovar** (`products`) sotiladi. Xizmat tushunchasi umuman yo'q — `order_items.product_id`
har doim `products` jadvaliga ishora qiladi, tovarsiz qator yo'q.

### Bo'shliq
- Kesish, aralashtirish, yuklash kabi xizmatlarni sotishning umuman imkoni yo'q.

### Taklif
1. **`products.is_service`** `BOOLEAN DEFAULT false` ustuni qo'shish (yoki alohida
   `services` jadvali). Oddiyroq yechim: `products` jadvalini xizmat uchun ham ishlatish —
   `is_service = true` bo'lsa `unit_id`, `category_id` baribir bor (masalan "xizmat" kategoriyasi,
   "dona"/"soat" birligi), lekin `stock`/`stock_movements`da qatnashmaydi (xizmat omborda
   saqlanmaydi). *Nega:* yangi jadval ochish `order_items` mantiqini ikki marta yozishga
   majbur qiladi — `is_service` flag bilan mavjud `order_items` strukturasi o'zgarmasdan
   xizmat sotilishi mumkin, faqat stock yozilishi shartli bo'ladi.
2. `order_items.service_note` (ixtiyoriy) — masalan "12mm kafel kesish, 1.5 m²" kabi tavsif
   uchun.

---

## 7. Partiya, sifat, sertifikat

### Real hayotda qanday
- Sement **yaroqlilik muddati chegaralangan**: qop ichida standart holatda ~1 yil (ochilmagan,
  quruq joyda), lekin amalda 2 oyda marka pasayishi boshlanadi (M500 → M400), 1 yildan keyin
  butunlay yaroqsiz bo'lib qoladi. ([agicocement.ru](https://agicocement.ru/sroki-hraneniya-czementa/),
  Rossiya manbalaridan — O'zbekiston issiq/qurigan iqlimida muddat farq qilishi mumkin,
  tasdiqlash kerak)
- Sertifikat/sifat passporti — sanoat amaliyotida keng tarqalgan, ishlab chiqaruvchi tomonidan
  partiyaga biriktiriladi, ayniqsa yuridik mijozlar (qurilish kompaniyalari) rasmiy hujjat
  sifatida talab qiladi. Aniq O'zbekiston amaliyoti bo'yicha **alohida manba topilmadi**.
- FIFO yoki o'rtacha narx — turli partiyalar turli narxda kelganda qaysi narxda sotilishi
  do'kondan-do'konga farq qiladigan buxgalteriya siyosati masalasi, umumiy standart yo'q.

### BINOKOR da hozir qanday
`products` jadvalida **partiya** tushunchasi yo'q — bitta mahsulot uchun bitta `purchase_price`
va bitta `sale_price`, qachon va qancha narxda kelgani eslab qolinmaydi. Yaroqlilik muddati,
sertifikat maydoni yo'q. `stock_movements.unit_price` bor — bu har bir kirim operatsiyasining
narxini saqlaydi, lekin bu partiyalarni alohida kuzatish uchun ishlatilmaydi (shunchaki jurnal
yozuvi).

### Bo'shliq
- Yaroqlilik muddati nazorati yo'q (eskirgan sement ogohlantirmasdan sotilishi mumkin).
- Sertifikat fayli/raqami saqlanmaydi.
- Partiyalar bo'yicha narx farqi (FIFO/o'rtacha) hisoblanmaydi — faqat oxirgi `purchase_price`
  qo'lda yangilanadi.

### Taklif
1. **`stock_batches`** jadvali: `id`, `product_id`, `warehouse_id`, `batch_number
   VARCHAR(40)`, `quantity NUMERIC(14,3)`, `purchase_price NUMERIC(14,2)`, `expiry_date DATE
   NULL`, `certificate_url VARCHAR(500) NULL`, `received_at`. *Nega:* `stock` jadvali faqat
   joriy jamlangan qoldiqni bilsa, muddat/sertifikat/narx partiyaga xos bo'lgani uchun
   alohida yozuv kerak — aks holda "qaysi partiya eskiryapti" degan savolga javob yo'q.
2. `products.shelf_life_days` (ixtiyoriy, faqat sement/kimyo kategoriyasi uchun) — muddati
   yaqinlashayotgan partiyalarni dashboardda ko'rsatish uchun.
3. Narxlash siyosati: oddiy va amaliy yechim — **o'rtacha tortilgan narx** (moving average)
   `products.purchase_price`ni har `KIRIM`da avtomatik qayta hisoblash
   (`new_avg = (old_qty*old_price + new_qty*new_price) / (old_qty+new_qty)`). *Nega:* FIFO
   partiya darajasida kuzatishni talab qiladi (`stock_batches` kerak), o'rtacha narx esa
   mavjud `stock` strukturasida ham ishlaydi — ikkinchisi boshlang'ich bosqich uchun yetarli.

---

## 8. Inventarizatsiya va yo'qotish

### Real hayotda qanday
Sanoat miqyosida sochma materiallar (qum, shag'al, sement) tabiiy kamayish (shamolda uchish,
namlik ta'sirida qotish, ortishda to'kilish) bilan tanilgan muammo — bu umumiy bilim, lekin
**aniq foiz normasi (masalan "1.5% tabiiy kamayish normasi") O'zbekiston uchun qidiruvda
topilmadi**, buxgalteriya/soliq me'yorlari bo'yicha alohida tekshirish kerak.

### BINOKOR da hozir qanday
`movement_type` da `KORREKSIYA` bor va 5-bo'limdagi izohga ko'ra "qoldiqni KAMAYTIRADI
(inventarizatsiya farqi, yaroqsizlik)" uchun ishlatiladi. Demak **farqni yozish mexanizmi bor**,
lekin:
- Inventarizatsiya **sessiyasi** (bitta sanada butun ombor bo'yicha hisoblash hodisasi,
  kim o'tkazgani, qachon) alohida jadval sifatida yo'q — faqat yakka `stock_movements` yozuvlari
  bor, ular bir-biriga bog'lanmagan.
- "Tabiiy kamayish" va "o'g'irlik/sinish" `KORREKSIYA` ichida farqlanmaydi — ikkisi ham bir xil
  yozuv turi, sababi faqat erkin matn (`note`) orqali.

### Bo'shliq
- Inventarizatsiya hodisasi (bosh-oxiri, kim, qancha mahsulot tekshirilgani) kuzatilmaydi.
- Yo'qotish sababi bo'yicha tasniflash (tabiiy kamayish / o'g'irlik / sinish / muddat o'tishi)
  yo'q — faqat erkin matn, hisobot chiqarib bo'lmaydi.

### Taklif
1. **`stock_audits`** (inventarizatsiya sessiyasi) jadvali: `id`, `warehouse_id`, `started_by
   → users(id)`, `started_at`, `finished_at`, `status` (`JARAYONDA`,`YAKUNLANGAN`).
2. **`stock_audit_items`**: `id`, `audit_id`, `product_id`, `system_quantity` (dastur bo'yicha
   bo'lishi kerak bo'lgan), `counted_quantity` (haqiqatda sanalgan), `difference`,
   `loss_reason` ENUM (`TABIIY_KAMAYISH`,`OGIRLIK`,`SINISH`,`MUDDAT_OTISHI`,`BOSHQA`).
   Tasdiqlanganda farq avtomatik `stock_movements`ga `KORREKSIYA` sifatida yoziladi,
   `reference_type = 'AUDIT'`, `reference_id = audit_id`. *Nega:* hozirgi modelda
   `KORREKSIYA` sababsiz erkin matn bilan yoziladi — bu hisobotda "qancha yo'qotish nimadan"
   degan savolga javob bermaydi, aniq sabab ENUM kerak.

---

## 9. Mavsumiylik va narx tebranishi

### Real hayotda qanday
Qurilish-ta'mirlash faolligi iliq faslga (bahor-yoz, taxminan may-sentyabr) to'g'ri keladi,
qish oylarida sotuv 30–50% ga tushishi mumkin — bu umumiy Rossiya bozori ma'lumoti,
O'zbekiston iqlimi uchun fasllar siljigan bo'lishi mumkin (issiqroq, qish qisqaroq), lekin
**aniq O'zbekiston raqami topilmadi**. ([optitraderus.ru](https://optitraderus.ru/articles/sezonnost-v-stroitelstve/))
Narxlar mavsumga qarab ham o'zgaradi — past mavsumda (qish) ba'zi do'konlar chegirma qiladi.

### BINOKOR da hozir qanday
`reports/sales` sana oralig'ida hisobot beradi, lekin **mavsumiy taqqoslash** (masalan "shu
oy o'tgan yilning shu oyiga nisbatan") yoki prognoz funksiyasi yo'q. Demo ma'lumot talab
qilingan "oxirgi 6 oy" bo'yicha sotuv (`LOYIHA-BRIEF.md` 9-bo'lim) bor, lekin bu faqat test
ma'lumoti, tizim mavsumiylikni **tahlil qilish** imkonini bermaydi.

### Bo'shliq
- Yil/oy bo'yicha solishtirma hisobot (YoY, MoM) yo'q.
- Mavsumiy kam sotiladigan mahsulotlar uchun maxsus chegirma mexanizmi yo'q (bu 2-bo'limdagi
  narx siyosati bilan bog'liq bo'shliq bilan ustma-ust tushadi).

### Taklif
1. `/reports/sales` endpointiga **solishtirish parametri** qo'shish: `compareWith` (masalan
   o'tgan yilning shu davri) — frontendda ikkita chiziq (joriy vs o'tgan davr) grafik sifatida
   ko'rsatiladi. *Nega:* mavjud ma'lumotlar bazasi strukturasini o'zgartirmasdan, faqat
   so'rov darajasida qo'shiladigan funksiya — yangi jadval talab qilmaydi.
2. Buni **majburiy 10 ta funksiya** ro'yxatiga kiritmadik, chunki bu analitik "qulaylik",
   kundalik operatsion ishni to'xtatmaydi (pastroq ustuvorlik).

---

## 10. Kundalik ish oqimi

### Real hayotda qanday (umumiy POS/do'kon mantig'idan kelib chiqqan taxmin — **aniq
vaqt o'lchash manbasi topilmadi**, do'kon kuzatuvi bilan tasdiqlanishi kerak)
Taxminiy oqim: mijoz keladi → nima kerakligini aytadi (ko'pincha o'lchov birligi aniq emas —
"menga sement kerak" degani qop yoki tonna ekanligini sotuvchi so'rab aniqlaydi) → sotuvchi
mavjudlikni va narxni tekshiradi → agar yetkazib berish kerak bo'lsa manzil/vaqt kelishiladi →
to'lov (ko'pincha qisman yoki qarzga) → chek/nakladnoy beriladi → ombordan jo'natish. Eng ko'p
vaqt oluvchi bosqich odatda **narx/qoldiq/konvertatsiyani qo'lda hisoblash** (masalan "3 m³ qum
necha tonna, necha mashina") va **qarz holatini tekshirish** (mijoz avval qancha qarz qilgan).

### BINOKOR da hozir qanday
`/orders/new` POS-uslubidagi sahifa bor (mahsulot qidirish, savat, jami, to'lov) — bu asosiy
oqimni qoplaydi. Lekin yuqoridagi bo'shliqlar sababli: konvertatsiya yo'qligi uchun sotuvchi
baribir qo'lda hisoblashi kerak bo'ladi (1-band), qarz limiti ko'rinmaydi (5-band), yetkazib
berish rejalashtirilmaydi (3-band).

### Bo'shliq
- Sotuvchi ekranida mijozning joriy qarzi/limiti **sotuv yaratish vaqtida** ko'rinmaydi
  (faqat `customers` sahifasida alohida ko'rish mumkin, bu qo'shimcha qadam).
- Birlik konvertatsiyasi yo'qligi sababli savatga "2 tonna" deb kiritib, qoldiqni qopda
  kamaytirish imkoni yo'q.

### Taklif
1. `/orders/new` sahifasida mijoz tanlangach **qarz va limit** inline ko'rsatilsin
   (backend: `GET /customers/:id` javobiga `debt`, `debt_limit`, `is_over_limit` qo'shish).
   *Nega:* sotuvchi alohida sahifaga o'tmasdan xavfni ko'rib, qarorni tezroq qabul qiladi —
   bu "eng ko'p vaqt oluvchi bosqich"ni qisqartiradi.
2. Savatga mahsulot qo'shishda birlik tanlovi (1-bo'lim takliflari asosida) — tanlangan birlik
   avtomatik bazaviy birlikka o'girilib qoldiqdan ayriladi.

---

## Soha uchun majburiy 10 ta funksiya

*Muhimlik tartibida — ularsiz qurilish materiallari do'koni dasturni "jiddiy" vosita deb
qabul qilmaydi.*

1. **Ko'p birlikda sotish va konvertatsiya** (1-bo'lim) — sement qop/tonna, armatura metr/tonna
   muammosi hal qilinmasa, dastur kundalik savdoning yarmini noto'g'ri hisoblaydi.
2. **Mijoz qarz limiti va muddati** (5-bo'lim) — qarzga sotish sohaning asosiy xavfi, nazoratsiz
   qarz — do'kon uchun eng katta moliyaviy xavf.
3. **Narx darajalari (chakana/ulgurji/doimiy mijoz)** (2-bo'lim) — bitta statik narx B2B va
   B2C mijozni bir xil ko'radi, bu real biznes modeliga mos emas.
4. **Qisman qaytarish** (4-bo'lim) — ortiqcha olingan materialni qaytarish kundalik holat,
   buning yo'qligi mijoz ishonchini pasaytiradi.
5. **Yetkazib berish kuzatuvi** (3-bo'lim) — og'ir materiallar uchun dostavka asosiy xizmat,
   buni alohida boshqarmasa, operatsion jarayon ko'rinmas qoladi.
6. **Yetkazib beruvchiga qarz (ikki tomonlama moliya)** (5-bo'lim) — faqat mijoz qarzini
   yuritish ERP'ni "yarim" tizimga aylantiradi.
7. **Inventarizatsiya sessiyasi va yo'qotish sababi** (8-bo'lim) — `KORREKSIYA` bor, lekin
   tashkiliy jarayon (kim, qachon, nega) yo'qligi hisobotni ishonchsiz qiladi.
8. **Partiya/narx tarixi (kamida o'rtacha narx)** (7-bo'lim) — bir xil tovar turli narxda
   kelganda haqiqiy tannarxni bilmasdan, foyda hisobot noto'g'ri bo'ladi.
9. **Xizmat sifatida sotish (kesish, yuklash)** (6-bo'lim) — qo'shimcha daromad manbai, hozir
   umuman yo'q.
10. **Sement/kimyo uchun yaroqlilik muddati nazorati** (7-bo'lim) — eskirgan tovarni bilmasdan
    sotish — mijoz shikoyati va yuridik xavf.

*(Mavsumiylik tahlili — 9-bo'lim — ro'yxatga qasddan kiritilmadi: bu analitik qo'shimcha,
kundalik operatsiyani to'xtatmaydi, ustunlik past.)*

---

## Manba topilmagan / tasdiqlash kerak bo'lgan savollar ro'yxati

- O'zbekistonda qurilish do'konlarida brigadir/pudratchiga qarz berish amaliyotining aniq
  ko'lami va shartlari (5-bo'lim).
- Yetkazib berish narxini hisoblash formulasi (masofa/og'irlik/mashina turi) — O'zbekiston
  bozori uchun (3-bo'lim).
- Kesish/aralashtirish xizmatlarining O'zbekistondagi narx darajasi (6-bo'lim).
- Sertifikat/sifat passportini mijozga berish talabi — O'zbekiston amaliyoti (7-bo'lim).
- Tabiiy kamayish normasi (foizda) — O'zbekiston buxgalteriya/soliq me'yori (8-bo'lim).
- O'zbekistonda qurilish mavsumiyligi aniq oylar va foiz farqi (9-bo'lim).
- Sotuvchining kundalik ish vaqtini qaysi bosqich eng ko'p yeyishi — real kuzatuv/suhbat kerak
  (10-bo'lim).

Bularning hammasi — **do'kon egasi/sotuvchi bilan intervyu** orqali aniqlanishi va shu fayl
yangilanishi tavsiya etiladi.

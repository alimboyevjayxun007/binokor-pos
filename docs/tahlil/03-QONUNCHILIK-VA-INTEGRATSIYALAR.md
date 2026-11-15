# BINOKOR — O'zbekiston qonunchiligi va davlat integratsiyalari tahlili

> **OGOHLANTIRISH:** Men huquqshunos emasman va bu hujjat yuridik maslahat emas.
> Bu — ochiq manbalar (qonun matnlari, soliq.uz/gov.uz rasmiy sahifalari, buxgalterlik
> jurnallari) asosida qilingan dasturiy-texnik tadqiqot. Har qanday real tadbirkorlik
> qarori oldidan buxgalter/auditor va yurist bilan tekshiring. **Ma'lumotlar 2026-yil
> 17-oktyabr holatiga** to'plangan — O'zbekiston soliq va kassa qonunchiligi tez-tez
> o'zgaradi, shuning uchun amalga tatbiq etishdan oldin manbalarni qayta tekshiring.

> **YANGILANISH (2026-11-15):** quyidagi "Kontekst" bo'limi va 2/4-bo'limlar
> 2026-10-17dagi kod holatiga yozilgan. Shundan beri `PROBLEM_FIX_27_10_2026.md`
> (POS-04, POS-05) bu yerda tasvirlangan bo'shliqlarning aksarini yopdi —
> `mxik_code`, `vat_percent`/`price_includes_vat` qo'shildi, fiskal adapter
> (`FiscalAdapter`) yozildi. Pastdagi matn tarixiy tahlil sifatida saqlanadi;
> har bir bo'lim oxirida "Hozirgi holat (2026-11-15)" eslatmasi bor.

## Kontekst — BINOKOR hozir nima qiladi

Kodni ko'rib chiqish natijasi (`03-backend/src/database/entities/`):

- **`orders` / `order_items` / `payments`** — sotuv bazaga yoziladi, `order_number` formati
  `SOT-2026-000001`, to'lov usuli faqat `NAQD | PLASTIK | OTKAZMA` enum (`payment.entity.ts`,
  `enums.ts`). Fiskal chek raqami, fiskal belgi, QR-kod, MXIK/soliq operatori bilan bog'liq
  **hech qanday maydon yo'q**.
- **`products`** — `sku`, `name`, narx, `min_stock` bor, lekin **MXIK/IKPU kodi yo'q**, QQS
  stavkasi yoki "narx QQS bilan/QQSsiz" belgisi yo'q.
- **`customers`** — `type: JISMONIY | YURIDIK` va `inn` maydoni **bor** — bu ESF
  (elektron hisob-faktura) uchun foydali boshlang'ich nuqta, lekin ESF yuborish/qabul
  qilish funksiyasi yo'q.
- Hech qanday tashqi integratsiya (soliq.uz, kassa, to'lov tizimi, markirovka) kodda
  topilmadi.

Xulosa: dastur hozircha **sof ichki ombor/sotuv hisobi** — u hozirgi holida O'zbekistonda
**naqd/plastik qabul qilib, mijozga chek bermasdan** savdo qiluvchi real do'kon uchun
qonuniy ishlay olmaydi, chunki kassa-fiskal talablari umuman yo'q.

---

## 1. Fiskal talablar — onlayn-NKM va virtual kassa

**Talab:** Naqd pul yoki plastik karta qabul qiladigan **har qanday** tadbirkorlik
subyekti (yuridik shaxs, YaTT, oilaviy korxona) onlayn nazorat-kassa mashinasi (NKM)
yoki **virtual kassa** orqali fiskal chek chiqarishi shart. Bu talab 2020-yil 1-aprel
qonun o'zgarishlaridan boshlangan va 943-son Qarorda (23.11.2019, "Onlayn nazorat-kassa
mashinalari va virtual kassa tizimi qo'llanilishini ta'minlash chora-tadbirlari
to'g'risida", lex.uz/docs/-4603329) tartibga solingan. Faqat o'zini-o'zi band qilgan
shaxslar (self-employed) ixtiyoriy tarzda foydalanishi mumkin.

Virtual kassa — bu alohida qurilma emas, balki kompyuter/noutbuk/planshetga o'rnatiladigan,
fiskal modulga ulanib fiskal hujjat (chek) hosil qiluvchi **dasturiy mahsulot**; bazaviy
dasturiy qismini Davlat soliq qo'mitasi bepul taqdim etadi (manba: soliq.uz, regos.uz
sharhi). Ro'yxatdan o'tish: texnik xizmat markaziga (TXM) murojaat → 4 ish soat ichida
qayd etish → 8 ish soat ichida soliq organi tasdiqlashi, to'lovsiz.

Fiskal chekda bo'lishi shart bo'lgan rekvizitlar (buxgalter.uz, bss.uz maqolalari
asosida): tovar/xizmat nomi, **IKPU/MXIK kodi**, shtrix-kod, o'lchov birligi, miqdor,
narx, **QQS stavkasi va summasi**, fiskal modul raqami, fiskal belgi (FB/FM) va
**30x30 mm QR-kod** — QR-kod OFD (fiskal ma'lumotlar operatori) serveridagi elektron
chek nusxasiga tirik havola bo'ladi. Fiskal ma'lumotlar operator tomonida **5 yil**
saqlanadi; offlayn rejimda chek 48 soat ichida operatorga yetkazilishi kerak.

Chek bermaslik uchun jarima bo'yicha: bir nechta ikkinchi darajali manba (masalan
kovchegpremium/buxgalter sharhlari) "besh million so'm" raqamini keltiradi, biroq men
buni Ma'muriy javobgarlik to'g'risidagi kodeksning aniq moddasiga bevosita bog'lab
tasdiqlay olmadim — qidirganimda topilgan 174-modda umumiy soliqdan bo'yin tovlashga
tegishli, NKM-specific modda raqamini ishonchli manbadan topa olmadim. **Bu band
bo'yicha huquqshunos/buxgalter bilan tekshirish kerak.**

- **BINOKOR da hozir:** Yo'q — hech qanday fiskal/kassa integratsiyasi yo'q.
- **Nima qo'shish kerak:** (1) Virtual kassa yoki NKM provayderi bilan integratsiya —
  sotuv yakunlangach fiskal chek so'rovini yuborish, fiskal belgi/QR/chek raqamini
  `payments` yoki yangi `fiscal_receipts` jadvalida saqlash; (2) chekni chop etish/PDF
  ko'rinishida chiqarish imkoniyati.
- **Murakkablik:** **Qiyin** — bu eng katta integratsiya: sertifikatlangan fiskal
  modul/operator tanlash, texnik shartnoma, test muhiti kerak bo'ladi.

### 🟡 Hozirgi holat (2026-11-15)
Bashorat ("eng katta integratsiya", "Qiyin") to'g'ri chiqdi — bu hamon yagona
jiddiy ochiq band. **Kod darajasida bajarildi** (POS-05, `PROBLEM_FIX_27_10_2026.md`):
`FiscalAdapter` interfeysi, `NullFiscalAdapter` (kalit yo'q holatda — hech
qachon soxta "muvaffaqiyatli" bermaydi), `RealFiscalAdapter`, `fiscal_receipts`
jadvali, `FISCAL_ENFORCEMENT` (`OFF`/`WARN`/`BLOCK`) bosqichma-bosqich o'tish
mexanizmi, 48 soatlik offlayn oyna kuzatuvi (`GET /fiscal/offline-warnings`).
**Hali bajarilmagan — aynan shu tahlil bashorat qilgan "sertifikatlangan
fiskal modul/operator tanlash, texnik shartnoma" qismi:** haqiqiy operator
bilan shartnoma yo'q, `RealFiscalAdapter` **hech qachon jonli tarmoqqa
ulanib sinalmagan** (`docs/ISHGA-TUSHIRISH.md` 5-band, `docs/NUQSONLAR-REGISTRI.md`).
Demak kod tayyor, lekin bu bo'limda bashorat qilingan tashkiliy to'siq hamon
real.

**Manbalar:**
- [943-son Qaror, 23.11.2019 — lex.uz](https://lex.uz/docs/-4603329)
- [Онлайн-кассы в Узбекистане в 2026 году — moysklad.uz](https://www.moysklad.uz/poleznoe/shkola-torgovli/online-kassa-v-uzbekistane/)
- [Как выглядит фискальный чек — gov.uz/soliq](https://gov.uz/ru/soliq/news/view/19443)
- [Где найти фискальный признак в чеке — bss.uz](https://www.bss.uz/article/1162-chto-takoe-fiskalnyy-priznak-v-cheke)
- [Virtual kassa — soliqservis.uz](https://vk.soliqservis.uz/)
- [Onlayn-NKM va virtual kassa qanday o'rnatiladi — norma.uz](https://www.norma.uz/oz/qonunchilikda_yangi/onlayn-nkm_va_virtual_kassa_qanday_urnatiladi_va_ruyhatdan_utkaziladi)

---

## 2. MXIK / IKPU — tovar klassifikatori

**Talab:** MXIK (Mahsulot va Xizmatlar Identifikatsiya Kodi, rus. ИКПУ) — har bir
tovar/xizmatga davlat tomonidan berilgan identifikatsiya kodi. Fiskal chekda va
elektron hisob-fakturada MXIK ko'rsatilishi talab qilinadi; to'g'ri MXIK ko'rsatilishi
ba'zi QQS imtiyozlarining avtomatik qo'llanishi uchun ham muhim (manba: moysklad.uz,
buxgalter.uz sharhlari).

Kodlar `tasnif.soliq.uz` portalida joylashgan va qurilish materiallari (sement, g'isht,
armatura va boshqalar) uchun ham alohida bo'lim bor — buxgalter.uz'da "qurilish
materiallari uchun MXIKni qanday tez topish" nomli amaliy qo'llanma mavjud va 2024-yil
sentyabrida qurilish materiallari MXIK'lari yangilangani alohida yozilgan. Men bu
yerda **aniq MXIK raqamlarini (masalan sement = XXXXXXX) o'zim to'qib yozmayman** —
bu kodlar vaqt o'tishi bilan o'zgaradi va ularni portaldan bevosita olish kerak, soxta
raqam keltirish xavfli.

API bo'yicha: qidiruvda `api-tasnif.soliq.uz` manzili uchraydi va soliq xizmati
"API dasturchilar uchun" taqdim etishi aytiladi, lekin men rasmiy, versiyalangan API
hujjatini (masalan Swagger/OpenAPI sahifasi) topa olmadim — topilgan narsa asosan
jamoat tomonidan yozilgan wrapper (`github.com/aslbekkucharov/ikpu-mxik`, norasmiy
community loyihasi). **Xulosa: rasmiy, hujjatlashtirilgan ochiq API mavjudligi
ishonchli tasdiqlanmadi — bu nuqtada soliq.uz bilan bevosita yoki sertifikatlangan
fiskal operator orqali tekshirish kerak**, chunki ko'pchilik amaliyotda MXIK integratsiyasi
fiskal modul/ESF operatori orqali amalga oshadi, alohida emas.

- **BINOKOR da hozir:** `products` jadvalida MXIK/IKPU maydoni yo'q.
- **Nima qo'shish kerak:** `products` jadvaliga `mxik_code varchar` maydoni qo'shish;
  mahsulot yaratish/tahrirlash formasida majburiy maydon qilish; MXIK qiymatini
  tasnif.soliq.uz'dan qo'lda yoki (agar rasmiy API tasdiqlansa) avtomatik olish.
- **Murakkablik:** **Oson** (faqat ustun qo'shish va qo'lda kiritish) → **O'rta**
  (agar avtomatik tekshirish/API integratsiyasi qo'shilsa).

**Manbalar:**
- [Tasnif.soliq.uz'da qurilish materiallari uchun MXIK — buxgalter.uz](https://buxgalter.uz/en/publish/doc/text204215_qurilish_materiallari_uchun_mhikni_qanday_tez_topish_mumkin)
- [ИКПУ в 2026 — moysklad.uz](https://www.moysklad.uz/poleznoe/shkola-torgovli/kody-ikpu/)
- [Обновлены ИКПУ стройматериалов, сентябрь 2024 — buxgalter.uz](https://buxgalter.uz/publish/doc/text202497_vnimanie_obnovleny_ikpu_stroymaterialov)
- Norasmiy wrapper (tasdiqlanmagan rasmiylik darajasi): [github.com/aslbekkucharov/ikpu-mxik](https://github.com/aslbekkucharov/ikpu-mxik)

### ✅🟡 Hozirgi holat (2026-11-15)
"Oson" deb belgilangan qism bajarildi (POS-04): `products.mxik_code VARCHAR(17)`
qo'shildi, 17 raqamli format tekshiriladi (`@Matches(/^\d{17}$/)`). **"O'rta"
qism (avtomatik API integratsiyasi) bajarilmadi** — bu tahlilda aniqlangan
sababga ko'ra (rasmiy, hujjatlashtirilgan ochiq API topilmadi): har bir SKU
uchun MXIK kodi hamon **qo'lda** kiritiladi, 8000 SKU uchun bu sezilarli
operatsion yuk (`docs/ISHGA-TUSHIRISH.md` 9-band, `docs/KELGUSI-BOSQICH.md`
5-band — ommaviy import).

---

## 3. Elektron hisob-faktura (ESF)

**Talab:** 2020-yil 1-yanvardan boshlab O'zbekistonda yuridik shaxslar o'rtasidagi
(va ko'p hollarda YaTT bilan) savdo-sotiqda **elektron hisob-faktura (ESF) majburiy**
(podrobno.uz yangiligi, 2020). ESF `my.soliq.uz` shaxsiy kabineti orqali (minimal,
bepul yo'l, elektron imzo talab qiladi) yoki akkreditlangan operatorlar — **Didox.uz**,
soliqservis.uz, faktura.uz, e-invoice.uz, onlinefactura.uz, edocs.uz va boshqalar
orqali chiqariladi/qabul qilinadi.

Didox va shunga o'xshash operatorlarning integratsiya uchun API/SDK taqdim etishi
keng tarqalgan amaliyot (ko'p ERP/1C integratorlari shu orqali ishlaydi), lekin men
bu tadqiqot doirasida Didox'ning rasmiy ochiq API texnik hujjatiga (nashr etilgan
Swagger/REST spec) bevosita havola topa olmadim — faqat umumiy tasvirlovchi maqolalar
chiqdi. **Aniq API endpointlari va autentifikatsiya sxemasi haqida ishonchli birlamchi
manba topilmadi — Didox (yoki tanlangan operator) bilan to'g'ridan-to'g'ri
bog'lanib texnik hujjat so'rash kerak.**

- **BINOKOR da hozir:** `customers.inn` maydoni bor (YURIDIK mijozlar uchun foydali
  asos), lekin ESF yaratish/yuborish/qabul qilish funksiyasi yo'q; `orders` da ESF
  raqami/holati saqlanmaydi.
- **Nima qo'shish kerak:** Yuridik mijoz bilan sotuv yopilganda ESF operatori
  (masalan Didox) API'siga chaqiruv qilish, ESF raqami/holatini `orders` ga bog'lash;
  hech bo'lmaganda — ESF kerak bo'lgan holatlarni belgilab, buxgalterga qo'lda
  chiqarish uchun kerakli ma'lumotlarni (MXIK, miqdor, summa, INN) eksport qilish.
- **Murakkablik:** **O'rta/Qiyin** — operator shartnomasi, elektron imzo (EIMZO)
  infratuzilmasi talab qilinishi mumkin.

**Manbalar:**
- [Davlat soliq qo'mitasi — elektron hisob-fakturalar — gov.uz/soliq](https://www.gov.uz/oz/soliq/services-facilities/electronic-invoices?lang=ru)
- [2020-yil 1-yanvardan ESF majburiy — podrobno.uz](https://podrobno.uz/cat/economic/v-uzbekistane-s-1-yanvarya-2020-goda-v-obyazatelnom-poryadke-vvodyatsya-elektronnye-schet-faktury-gl/)
- [Счет-фактура в Узбекистане 2026 — bss.uz](https://www.bss.uz/article/45-schet-faktura-v-uzbekistane-podrobnyy-obzor-i-novye-formy-na-2019-god)
- [Руководство по ЭСФ — buxgalter.uz](https://buxgalter.uz/publish/group5039_esf)

---

## 4. Soliqlar (QQS va soddalashtirilgan tartib)

**QQS stavkasi:** 2026-yil uchun standart QQS (NDS) stavkasi — **12%**, eksport
operatsiyalari — **0%**. 2026-yil 1-iyundan asosiy faoliyati umumiy ovqatlanish,
savdo yoki xizmat ko'rsatish bo'lgan tadbirkorlar uchun QQS hisoblash-to'lashning
**soddalashtirilgan tartibi** ixtiyoriy tanlanishi mumkin bo'lib, bu holda QQS
stavkasi barcha aylanmalarga nisbatan **6%** qilib belgilanadi va foyda solig'i
stavkasi **0%** bo'ladi (manba: Senat tasdiqlagan 2026-yil soliq-byudjet siyosati
sharhlari — kursiv.media, sputniknews.ru).

**Soddalashtirilgan tartib chegarasi:** 2026-yil 1-iyundan kichik biznes uchun umumiy
soliq rejimiga (QQS + foyda solig'i) o'tish chegarasi **1 mlrd so'mdan ~4,944 mlrd
so'mga (taxminan 5 mlrd so'm)** oshirildi — bu chegaragacha bo'lgan aylanma bilan
ishlaydigan do'kon aylanmadan soliq (soddalashtirilgan tartibda) to'lashda davom
etishi mumkin.

- **BINOKOR da hozir:** `products.sale_price` / `purchase_price` bor, lekin bu
  narxning **QQS bilan yoki QQSsiz** ekanligi, qo'llaniladigan QQS stavkasi (12%/6%/0%)
  kodda hech qayerda ko'rsatilmagan. `orders` da `subtotal`/`discount`/`total_amount`
  bor, ammo QQS alohida ustun sifatida ajratilmagan.
- **Nima qo'shish kerak:** (1) `products` ga `vat_rate` (yoki global sozlama) va
  "narx QQS bilan/QQSsiz" belgisi; (2) `orders`/`order_items` da QQS summasini alohida
  hisoblash va saqlash — bu fiskal chek va ESF uchun ham zarur bo'ladi; (3) do'konning
  qaysi soliq rejimida (soddalashtirilgan aylanma vs umumiy QQS) ishlashini sozlash
  imkoniyati.
- **Murakkablik:** **O'rta** — hisob-kitob mantig'i to'g'ri loyihalansa, texnik
  jihatdan murakkab emas, lekin buxgalteriya qoidalarini to'g'ri tushunish talab
  qiladi.

### ✅ Hozirgi holat (2026-11-15)
Barcha 3 banddagi taklif bajarildi (POS-04): `products.vat_percent`
(qattiq kodlanmagan — `.env`dagi `TAX_DEFAULT_VAT_PERCENT` dan, mahsulot
override qiladi) va `price_includes_vat` (narx QQS bilan/QQSsiz belgisi);
`order_items.vat_percent/vat_amount` + `orders.vat_total` sotuv paytida
**muhrlanadi** (stavka keyin o'zgarsa eski sotuv o'zgarmaydi). Standart
QQS **narx ichidan** ajratiladi (O'zbekiston chakana amaliyoti), B2B/ulgurji
uchun narx ustidan rejimi mijoz toifasi bo'yicha avtomatik tanlanadi (DE-FIX).
**Nachalnik ko'rigida topilgan va tuzatilgan muhim xato:** chegirma
berilganda QQS oshirib ko'rsatilardi (proratsiya qilinmagan edi) —
`docs/NUQSONLAR-REGISTRI.md` 3.1-band. Soddalashtirilgan rejim (6%) va umumiy
rejim (12%) o'rtasida tanlov hali **do'kon darajasida qo'lda** (`.env`
orqali) — avtomatik rejim aniqlash/almashtirish UI si yo'q.

**Manbalar:**
- [НДС в Узбекистане в 2026 году — kursiv.media](https://uz.kursiv.media/2025-12-18/nds-bez-izmenenij-senatory-utverdili-stavku-12-na-2026-god/)
- [Какими будут основные налоговые ставки в 2026 — sputniknews.ru](https://uz.sputniknews.ru/20251202/osnovnye-nalogovye-stavki-uzbekistan-2026-53876549.html)
- [QQS chegarasi 5 mlrd so'mgacha oshirilmoqda — yuz.uz](https://yuz.uz/uz/news/qqs-chegarasi-1-iyundan-5-mlrd-somgacha-oshirilmoqda)
- [Kichik biznes uchun chegara oshirildi — sputniknews.uz](https://oz.sputniknews.uz/20260601/kichik-biznes-soliq-chegara-oshirilish-57996963.html)

---

## 5. To'lov tizimlari integratsiyasi (Payme, Click, Uzum, Humo/Uzcard)

**Mavjud infratuzilma:** Payme, Click va Uzum Bank uchun rasmiy **Merchant API**
mavjud. Payme uchun rasmiy texnik hujjat `developer.help.paycom.uz` da joylashgan —
protokol **JSON-RPC 2.0**, HTTP POST + TLS (HTTPS) orqali ishlaydi; asosiy metodlar:
`CheckPerformTransaction`, `CreateTransaction`, `PerformTransaction`,
`CancelTransaction`, `CheckTransaction`, `GetStatement`. Ikki integratsiya yondashuvi
bor: **Merchant API** (to'lov tizimi serverga callback yuboradi — holat/sotuvni
tekshiradi) va **Subscribe API** (ilova o'zi so'rov yuboradi, saqlangan karta/
tokenizatsiya uchun qulay).

Click uchun ham shunga o'xshash merchant portal (`merchant.click.uz`) va texnik hujjat
mavjud (rasmiy manbani alohida tekshirish tavsiya etiladi — bu tadqiqotda faqat
ikkilamchi/community havolalar topildi, masalan `docs.click.uz` nomi qidiruvda
chiqdi, lekin men uning tirikligini bevosita fetch qila olmadim).

**Jarayon:** biznesni ro'yxatdan o'tkazish va bank hisobi ochish → to'lov tizimiga
ariza (biznes tavsifi + hujjatlar) → ~3-7 ish kunida tasdiqlash, shartnoma va API
kalitlari beriladi → texnik integratsiya (API serverga ulanish). Narx/komissiya haqida
ishonchli, aniq foiz ko'rsatuvchi birlamchi manba (rasmiy tarif sahifasi) bu
qidiruvda topilmadi — **bu band bo'yicha Payme/Click bilan bevosita yoki ularning
rasmiy tarif sahifasidan tekshirish kerak**, chunki komissiya vaqt o'tishi bilan
va shartnoma turiga qarab o'zgaradi.

QR orqali to'lov — mijoz savdo nuqtasida ko'rsatilgan statik/dinamik QR-kodni
Payme/Click/Uzum ilovasi bilan skanerlaydi, bu checkout-link/QR generatsiyasi
Merchant API orqali amalga oshadi (ochiq-source kutubxonalar: `paytechuz`,
`uzpay` buni ixtiyoriy namuna sifatida ko'rsatadi — bular rasmiy emas, community
kutubxonalar).

- **BINOKOR da hozir:** `payments.method` enum'ida faqat `NAQD/PLASTIK/OTKAZMA` bor
  — bu "qanday to'langani"ni qayd etish, lekin **real onlayn to'lov integratsiyasi
  yo'q** (POS-terminal orqali plastik to'lov ham tashqi tizim, dasturda faqat holat
  belgilanadi).
- **Nima qo'shish kerak:** Agar onlayn/QR to'lov kerak bo'lsa — Payme va/yoki Click
  Merchant API bilan integratsiya (callback endpoint, transaction holatini `payments`
  bilan bog'lash). Agar faqat do'kondagi POS-terminal orqali naqd/plastik qabul
  qilinsa — bu qonuniy jihatdan **majburiy emas**, chunki NKM/virtual kassa fiskal
  chekni mustaqil chiqaradi.
- **Murakkablik:** **O'rta** (asosiy savdo uchun shart emas, qo'shimcha qulaylik) —
  agar onlayn to'lov qo'shilsa.

**Manbalar:**
- [Протокол Merchant API — developer.help.paycom.uz](https://developer.help.paycom.uz/protokol-merchant-api/)
- [Методы Merchant API — developer.help.paycom.uz](https://developer.help.paycom.uz/metody-merchant-api/)
- [Протокол Subscribe API — developer.help.paycom.uz](https://developer.help.paycom.uz/protokol-subscribe-api/)
- Community havolalar (rasmiy emas, faqat amaliy namuna sifatida): [github.com/bek-shoyatbek/payme-uzum-click-integration-example](https://github.com/bek-shoyatbek/payme-uzum-click-integration-example)

---

## 6. Markirovka (tovar markirovkasi) — "Asl belgisi"

**Holat:** O'zbekistonda majburiy raqamli markirovka bosqichma-bosqich kengayib
boryapti — hozircha suv va salqin ichimliklar, alkogol, dori vositalari, maishiy
texnika va shu kabi toifalar qamrab olingan (CRPT Turon operatorlik qiladigan
"Asl belgisi" milliy axborot tizimi orqali).

**Qurilish materiallariga aloqasi:** To'g'ridan-to'g'ri **qurilish materiallari**
(sement, g'isht, armatura, panel) uchun markirovka talabi bu tadqiqotda topilmadi.
Biroq diqqat qilinishi kerak bo'lgan **chegara holatlar**:
- **203-son Qaror (08.04.2025, lex.uz/docs/-7468249)** — mineral o'g'itlar va
  o'simliklarni himoya qilish kimyoviy vositalari uchun majburiy raqamli markirovka
  **2026-yil 1-maydan** joriy etildi.
- Maishiy kimyo mahsulotlari uchun majburiy markirovka **muhokama bosqichida**
  (2026-yil iyun xabari, hali qonun emas).
- O'simlik yog'i uchun markirovka tatbiq etish **rejalashtirilayotgan** holatda
  (2026-yil oktyabr xabari).

Agar BINOKOR ishlatuvchi do'kon qurilish materiallaridan tashqari **bo'yoq, lak,
gidroizolyatsiya kimyosi** kabi tovarlarni sotsa — bu toifalar markirovka ro'yxatiga
kelajakda kiritilishi ehtimoli bor, lekin hozirda (2026-yil 17-oktyabr holatiga)
**bo'yoq/qurilish kimyosi uchun aniq majburiy markirovka qarori topilmadi** —
bu xulosani keyingi oylarda qayta tekshirish tavsiya etiladi.

- **BINOKOR da hozir:** Markirovka (DataMatrix kod o'qish/yuborish) bilan bog'liq
  hech narsa yo'q — bu hozircha **kerak emas**, chunki asosiy assortiment (sement,
  g'isht, armatura va sh.k.) markirovka ro'yxatida emas.
  **Agar do'kon bo'yoq/kimyo sotsa — bu bandni kuzatib borish zarur.**
- **Nima qo'shish kerak:** Hozircha hech narsa shart emas; kelajakda agar
  mahsulot toifasi markirovka ro'yxatiga kirsa — `products` ga
  `datamatrix_code`/markirovka holati maydoni va "Asl belgisi" tizimi bilan
  integratsiya (kassa orqali kod o'qish → OFD'ga yuborish → tizimdan chiqarish)
  qo'shiladi.
- **Murakkablik:** Hozircha **talab qilinmaydi** → kelajakda **qiyin** (agar joriy
  etilsa, chunki NKM/virtual kassa bilan birga ishlashi kerak).

**Manbalar:**
- [203-son Qaror, 08.04.2025 — lex.uz](https://lex.uz/docs/-7468249)
- [O'zbekistonda maishiy kimyo markirovkalanishi mumkin — gazeta.uz](https://www.gazeta.uz/oz/2026/06/03/household-chemicals/)
- [O'simlik yog'iga markirovka tatbiq etish rejalashtirilmoqda — gazeta.uz](https://www.gazeta.uz/oz/2026/10/10/oil-marking/)
- [Majburiy markirovka — Smartpos](https://smartpos.uz/markirovka-obyazatelna)

---

## 7. Boshqa amaliy talablar

### 7.1. POS-terminal majburiymi?
Qonun bevosita "POS-terminal bo'lishi shart" demaydi — majburiy bo'lgan narsa fiskal
chek chiqarish (NKM/virtual kassa). Plastik karta orqali to'lov qabul qilish uchun
POS-terminal amaliy zarurat, ammo faqat naqd pul bilan ishlaydigan (plastikni
qabul qilmaydigan) do'kon uchun bu alohida qonuniy majburiyat emas — asosiysi,
har qanday holatda ham fiskal chek chiqarilishi kerak. **Bu bandni aniq
tasdiqlovchi alohida normativ topilmadi — umumiy mantiq shu, lekin tekshirish
tavsiya etiladi.**

### 7.2. Hujjatlarni saqlash muddati
"Buxgalteriya hisobi to'g'risida" Qonuni (279-I-son, 30.08.1996, lex.uz/docs/-90762,
keyingi o'zgartirishlar bilan) asosida: buxgalteriya hisobi hujjatlari (shu jumladan
mikrofilm/elektron ko'rinishdagilar) kamida **3 yil**, hisobni tashkil etish va
yuritishga oid hujjatlar kamida **5 yil** (hisobot yilidan keyin) saqlanishi kerak.
2024-yil 1-yanvardan (O'RQ-891, 28.12.2023) soliq nizolariga oid muddat 5 yildan
3 yilga qisqartirilgan. Ba'zi hujjat turlari (masalan ba'zi kadr/mehnat hujjatlari)
bundan ham uzoqroq — 10 yildan ortiq — saqlanishi talab qilinishi mumkin, bu
hujjat turiga bog'liq va bu tadqiqot doirasida to'liq ro'yxat berilmaydi.

- **BINOKOR da hozir:** Ma'lumotlar bazasida yozuvlar o'chirilmaydi (brief 5.9 —
  bog'liq yozuvlar RESTRICT bilan himoyalangan), bu amalda cheksiz saqlashga
  o'xshaydi — bu minimal talabni (3-5 yil) qondiradi, lekin rasmiy arxivlash/backup
  siyosati sifatida hujjatlashtirilmagan.
- **Nima qo'shish kerak:** Rasmiy backup/arxiv siyosati va eksport (hisobotlarni
  PDF/Excel'ga chiqarish) imkoniyatini kafolatlash — bu allaqachon qisman mavjud
  (`reports` moduli).
- **Murakkablik:** **Oson** — texnik jihatdan deyarli tayyor, faqat siyosat sifatida
  rasmiylashtirish kerak.

### 7.3. Shaxsiy ma'lumotlar qonuni
"Shaxsga doir ma'lumotlar to'g'risida" Qonuni (O'RQ-547-son, 02.07.2019,
lex.uz/docs/-4396419) mijozlarning F.I.Sh., telefon, manzil kabi ma'lumotlarini
qayta ishlashni tartibga soladi. 2026-yil yanvar-fevral oyida Qonunchilik kengashi
ma'lumotlarni O'zbekiston hududidan tashqarida saqlash talablarini yumshatuvchi
tuzatishlarni ma'qulladi — faqat **biometrik, genetik ma'lumotlar** va
telekommunikatsiya operatorlari foydalanuvchilarining ma'lumotlari O'zbekiston
hududida saqlanishi **shart**; qolgan turdagi shaxsiy ma'lumotlar, muayyan xavfsizlik
shartlari bajarilsa, chet elda ham saqlanishi mumkin. Saqlash muddati — ma'lumotni
yig'ish maqsadiga erishilgan sanagacha belgilanadi (ya'ni "nima uchun kerak bo'lsa,
shuncha vaqt").

- **BINOKOR da hozir:** `customers` jadvalida F.I.Sh., telefon, email, manzil, INN
  saqlanadi — bular O'RQ-547 nazarida "shaxsga doir ma'lumot". Ma'lumotlar bazasi
  (kod ko'rinishidan) O'zbekiston hududida joylashtirilishi mumkin (lokal server) —
  bu holda hech qanday qo'shimcha chora shart emas. Agar kelajakda **cloud/xorijiy
  server** ishlatilsa — yuqoridagi shartlarni tekshirish kerak bo'ladi.
- **Nima qo'shish kerak:** Mijozdan ma'lumot yig'ish uchun rozilik (consent) oluvchi
  mexanizm, ma'lumotlarni himoya qilish siyosati (kim ko'ra oladi — `UserRole`
  orqali qisman bor), va kerak bo'lmay qolgan ma'lumotlarni o'chirish/anonimlashtirish
  tartibi hozircha yo'q.
  **Diqqat — vendor tanlovi bilan bog'liq eslatma:** `02-frontend` kodida *qaysi
  hosting/bulut xizmati ishlatilishi* men ko'rib chiqmadim; agar loyiha kelajakda
  xorijiy bulutga (masalan, ma'lumotlar O'zbekistondan tashqarida saqlanadigan
  hosting) ko'chirilsa, bu band qayta ko'rib chiqilishi kerak.
- **Murakkablik:** **O'rta** — texnik emas, ko'proq siyosat/jarayon darajasida.

**Manbalar:**
- ["Buxgalteriya hisobi to'g'risida" Qonuni — lex.uz](https://lex.uz/docs/-90762)
- [Buxgalteriya hujjatlarini necha yil saqlash kerak — buxgalter.uz](https://buxgalter.uz/oz/publish/doc/text195984_buhgalteriya_va_soliq_hisobi_hujjatlarini_necha_yil_saqlash_kerak)
- ["Shaxsga doir ma'lumotlar to'g'risida" Qonuni, O'RQ-547 — lex.uz](https://lex.uz/docs/-4396419)
- [Senat shaxsiy ma'lumotlarni saqlash talablarini yumshatishni ma'qulladi — gazeta.uz](https://www.gazeta.uz/oz/2026/02/05/personal-data-act/)

---

## Qonuniy ishlash uchun minimal to'plam (muhimlik tartibida)

Quyidagi ro'yxat — do'kon BINOKOR'ni O'zbekistonda **qonuniy** ishlata boshlashi
uchun, eng muhimidan boshlab:

1. **Fiskal chek (onlayn-NKM yoki virtual kassa) integratsiyasi** — **majburiy va
   birinchi o'ringa qo'yiladigan talab.** Chekni chiqarmasdan naqd/plastik qabul
   qilib savdo qilish — to'g'ridan-to'g'ri qonunbuzarlik (943-son Qaror). Buning
   ichiga: fiskal modul/operator tanlash, chek rekvizitlari (MXIK, QQS, fiskal
   belgi, QR) ni generatsiya qilish kiradi.
2. **Har bir mahsulotga MXIK/IKPU kodi biriktirish** — fiskal chek va ESF uchun
   old shart, (1)-band bilan birga amalga oshishi kerak.
3. **QQS hisobi (stavka, QQS bilan/QQSsiz narx)ni to'g'ri yuritish** — do'kon
   qaysi soliq rejimida (soddalashtirilgan aylanma 6% yoki umumiy 12% QQS)
   ishlashiga qarab sozlanishi kerak; buxgalter bilan rejimni aniqlashtirish shart.
4. **Yuridik mijozlar bilan ishlaganda ESF chiqarish imkoniyati** — agar do'kon
   faqat jismoniy shaxslarga chakana sotsa, bu band kechiktirilishi mumkin; agar
   qurilish kompaniyalariga ulgurji sotsa — bu tezda zarur bo'ladi.
5. **Hujjat/ma'lumot saqlash siyosatini rasmiylashtirish** (3-5 yil, zaxira
   nusxalash) va mijoz shaxsiy ma'lumotlari uchun minimal rozilik/xavfsizlik
   chorasi — texnik jihatdan kam kuch talab qiladi, lekin huquqiy risk past bo'lsa ham
   mavjud.
6. *(Ixtiyoriy, majburiy emas)* Payme/Click orqali onlayn/QR to'lov — savdo
   qulayligi uchun, lekin qonuniylik uchun shart emas.
7. *(Hozircha shart emas, kuzatib boriladi)* Markirovka — faqat agar assortimentga
   bo'yoq/kimyo kabi markirovka ro'yxatiga potentsial kiruvchi tovarlar qo'shilsa.

**Eng muhim ogohlantirish takrorlanadi:** 1–4-bandlar bo'yicha aniq modda raqamlari,
jarima miqdorlari va API texnik tafsilotlari qisman ikkilamchi manbalardan olindi —
amalga oshirishdan oldin **soliq.uz rasmiy sahifasi, tanlangan fiskal operator va
buxgalter/yurist bilan** tasdiqlang.

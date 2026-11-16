# BINOKOR — Kelgusi bosqich (backlog)

> **Nima bu hujjat:** `docs/ishlar/ACCEPTANCE.md` **talab qilmagan**, lekin soha
> mutaxassisi auditlari (DE-QABUL, D/E qabul auditi, 2026-11-14) va bozor tahlili
> (`docs/tahlil/00-XULOSA-VA-YOL-XARITASI.md`) davomida aniqlangan bandlar. Bular
> **nuqson emas** — joriy 25 vazifa doirasidan tashqarida qolgan, kelajakda
> qarash mumkin bo'lgan funksiyalar. Hech biri ishga tushirishni bloklamaydi
> (`docs/ISHGA-TUSHIRISH.md`ga qarang — faqat o'sha hujjatdagi bandlar majburiy).

---

## 1. Miqdorga qarab chegirma (bulk pricing)

**Nima:** 10 qopdan ko'p sement olinsa boshqa (arzonroq) narx avtomatik qo'llanishi.

**Hozir:** faqat mijoz toifasi (CHAKANA/USTA/ULGURJI) bo'yicha narx darajasi bor
(RET-02) — miqdor bo'yicha pog'onali narxlash yo'q.

**Sabab nega hozir qilinmagan:** ACCEPTANCE RET-02 faqat mijoz-toifa narxini talab
qilgan; miqdor bo'yicha pog'onalash alohida ma'lumotlar modeli (`price_tiers`
jadvaliga `min_quantity` ustuni yoki butunlay yangi jadval) va POS ekranida
qayta hisoblash mantig'ini talab qiladi.

**Taxminiy foyda:** ulgurji bo'lmagan, lekin bir martalik katta xarid qiladigan
mijozlarni (masalan uy quruvchi usta) ushlab qolish — bozor tahlilida (02-BOZOR)
raqobatchilarda kam uchraydigan farqlash nuqtasi sifatida belgilangan.

---

## 2. Haydovchining moliyaviy javobgarligi

**Nima:** yetkazib berish paytida tovar yo'qolsa/buzilsa, aynan qaysi haydovchi
moddiy javobgar ekanini tizimda belgilash va kuzatish.

**Hozir:** D3 bo'limida "yetkazishga tayinlash" (`delivery_user_id`,
`delivery_status`) qo'shildi — kim tayinlangan va yetkazilganligi bor, lekin
moliyaviy javobgarlik/kompensatsiya mexanizmi yo'q.

**Sabab nega hozir qilinmagan:** ACCEPTANCE D-bo'limi faqat yetkazishni
**kuzatishni** talab qildi (B2 qabul auditida "D bo'limiga kiritiladi" deb
qayd etilgan funksiya), moliyaviy javobgarlik zanjiri alohida huquqiy/buxgalteriya
jarayoni.

**Taxminiy foyda:** yo'qotish holatlarida aybdorni tezroq aniqlash, ichki
nazoratni kuchaytirish.

---

## 3. Qum/shag'al zichligi partiya bo'yicha

**Nima:** qum, shag'al kabi materiallar partiyadan partiyaga zichligi (va shuning
uchun m³ ↔ tonna konvertatsiya koeffitsienti) farq qiladi — har bir yetkazib
berish partiyasi uchun alohida koeffitsient saqlash.

**Hozir:** RET-01 `unit_conversions.factor_to_base` **mahsulot darajasida** bitta
qiymat saqlaydi — barcha partiyalar uchun bir xil.

**Sabab nega hozir qilinmagan:** ACCEPTANCE RET-01 mahsulot darajasidagi
konvertatsiyani talab qildi (va bu "tuzatilgan yechim" sifatida
`PROBLEM_FIX_27_10_2026.md`da alohida asoslangan); partiya darajasidagi
zichlik `supplies`/`supply_items`ga qo'shimcha ustun va sotuv paytida qaysi
partiyadan sotilgani (FIFO/lot tracking) talab qiladi — bu butunlay yangi
inventar modeli.

**Taxminiy foyda:** aniqroq og'irlik/hajm hisob-kitobi, ayniqsa yuridik
mijozlarga (qurilish kompaniyalari) hisob-kitob qilishda.

---

## 4. ESF — elektron hisob-faktura

**Nima:** yuridik mijozlarga (B2B) rasmiy elektron hisob-faktura chiqarish
(soliq.uz integratsiyasi).

**Hozir:** `customers.inn` maydoni bor (yuridik mijozni belgilash uchun),
B2B QQS rejimi (DE-FIX) ishlaydi, lekin ESF hujjatining o'zi — yo'q.

**Sabab nega hozir qilinmagan:** `docs/tahlil/00-XULOSA-VA-YOL-XARITASI.md`
3-bo'limda aniq "ACCEPTANCE doirasidan tashqarida" deb belgilangan; D/E qabul
auditida yana bir bor tasdiqlangan. ESF — alohida soliq integratsiyasi, fiskal
operator integratsiyasidan (POS-05) mustaqil va o'zining akkreditatsiya
talablari bor.

**Taxminiy foyda:** yuridik mijozlar bilan ishlashni to'liq rasmiylashtirish —
hozir ularga faqat oddiy chek beriladi, rasmiy ESF kerak bo'lsa tashqarida
qo'lda tuzilishi kerak.

---

## 5. MXIK kodlarini ommaviy import qilish

**Nima:** 8000 SKU uchun MXIK kodini birma-bir emas, Excel/CSV orqali ommaviy
yuklash.

**Hozir:** `mxik_code` maydoni bor, validatsiya ishlaydi, `ProductsPage.tsx`da
"to'ldirilmagan" belgisi bor — lekin faqat **bitta-bitta** (`PATCH /products/:id`
orqali) to'ldiriladi.

**Sabab nega hozir qilinmagan:** rasmiy `tasnif.soliq.uz` ochiq API'si
topilmadi (`03-QONUNCHILIK-VA-INTEGRATSIYALAR.md`da tasdiqlangan) — demak
avtomatik moslashtirish (mahsulot nomidan MXIK kodini topish) imkonsiz;
ommaviy import faqat **qo'l bilan tayyorlangan** jadvalni yuklash bo'lardi,
bu `docs/ISHGA-TUSHIRISH.md` 9-bandidagi operatsion yukni kamaytiradi, lekin
yangi funksiya emas, mavjud CRUD'ning CSV-import kengaytmasi.

**Taxminiy foyda:** 8000 SKU uchun qo'lda kiritish vaqtini sezilarli qisqartiradi
— bu ishga tushirish oldidan eng katta operatsion to'siqlardan biri.

---

## 6a. Qisman qaytarish (sotuv ichidagi bitta qatorni qaytarish)

**Nima:** butun sotuvni bekor qilish o'rniga, xaridor 10 qopdan 2 tasini qaytarsa,
faqat shu 2 qopni qaytarib, qolgan sotuvni ochiq qoldirish.

**Hozir:** RET-08 bilan butun sotuvni bekor qilishda to'liq pul qaytarish ishlaydi
(`payments.type='QAYTARISH'`), lekin **bitta qatorni** qisman qaytarish yo'q.

**Sabab nega hozir qilinmagan:** `docs/tahlil/00-XULOSA-VA-YOL-XARITASI.md`da
2026-10-17da "B. Sohaviy" bo'shliq sifatida belgilangan, lekin
`PROBLEM_FIX_27_10_2026.md`ning 25 bandiga (RET-01..08) kiritilmagan — faqat
to'liq bekor qilish ko'rib chiqilgan.

**Taxminiy foyda:** real do'konda eng tez-tez uchraydigan holat — mijoz
olgan tovarning bir qismini qaytaradi, qolganini saqlab qoladi; hozirgi
yechim (butun sotuvni bekor qilib, yangi sotuv ochish) kassir uchun qo'shimcha
qadam talab qiladi.

---

## 6. Dark mode

**Nima:** interfeys uchun qora rejim.

**Hozir:** yo'q, faqat yorug' tema.

**Sabab nega hozir qilinmagan:** `docs/LOYIHA-BRIEF.md` dizayn tizimi bo'limida
talab qilinmagan; Frontend/UI-UX soha mutaxassisi auditi (2026-11-14) buni
aniq "kuzatuv (bug emas)" deb belgilagan — hujjatlarda talab yo'qligi sababli.

**Taxminiy foyda:** kam yoritilgan omborlarda/kechki smenada ishlaydigan
xodimlar uchun qulaylik — past ustuvorlik, funksional ahamiyati yo'q.

---

## 7. Hisobotlarni PDF formatida eksport qilish

**Nima:** `/reports` sahifasida CSV'dan tashqari, hisobotni to'g'ridan-to'g'ri
PDF faylga (chop etish/elektron pochtaga biriktirish uchun qulay) eksport
qilish.

**Hozir:** faqat "Mahsulotlar CSV" va "Mijozlar CSV" ishlaydi; PDF tugmasi
yo'q — dizayn-moslik auditi (2026-11-16) ishlamaydigan `disabled` PDF
tugmasini aniqladi ("PDF keyingi versiyada" yozuvi bilan), bu mavjud bo'lmagan
funksiyani UI'da reklama qilgani uchun olib tashlandi
(`02-frontend/src/features/reports/ReportsPage.tsx`).

**Sabab nega hozir qilinmagan:** PDF generatsiyasi (jadval+grafik render qilib
faylga chiqarish) alohida kutubxona/server-side render yondashuvini talab
qiladi — ACCEPTANCE/LOYIHA-BRIEF hech birida PDF eksport majburiy deb
talab qilinmagan, CSV yetarli bo'lgan.

**Taxminiy foyda:** rasmiy hisobotni (masalan rahbariyatga) tezroq, tayyor
ko'rinishda yuborish imkoniyati.

---

## 8. Profilda xodimning "uy-ombori" selecti

**Nima:** `/profile` sahifasida xodim qaysi omborga biriktirilganini
ko'rsatish/tanlash (maketda bor — `02-figma-dizayn` profil freymi).

**Hozir:** `users` jadvalida/entity'sida bunday maydon **umuman yo'q** —
faqat teskari bog'lanish bor (`warehouses.manager_id → users.id`, ya'ni ombor
menejerni bildiradi, aksincha emas). Dizayn-moslik auditi (2026-11-16) buni
aniqladi (`docs/NUQSONLAR-REGISTRI.md` 7.2-band).

**Sabab nega hozir qilinmagan:** yangi ustun ma'lumotlar modeliga o'zgarish
(migratsiya + entity + DTO + frontend) talab qiladi — bu FIGMA-FIX ishi
doirasidan (`02-frontend/**`, `docs/**`) tashqarida, va ayni paytda boshqa
agent backend/DB'da faol ishlagani uchun ushbu bosqichda amalga oshirilmadi.

**Taxminiy foyda:** omborchi xodimlarni o'z omboriga avtomatik filtrlash/
ko'rsatish (hisobotlar, harakatlar) qulayroq bo'lardi.

---

## Qo'shimcha (D/E qabul auditida ko'rilgan, lekin alohida band sifatida
ajratilmagan) ochiq kuzatuvlar

Quyidagilar nuqson emas, lekin kelgusida qaytib ko'rilishi mumkin bo'lgan
dizayn qarorlari (`docs/ishlar/HOLAT.md`da "to'g'ri qaror" deb baholangan):

- **Shtrix-kod ixtiyoriy + qidiruv gibrid** (POS-01) — qurilish mollarida ko'p
  tovarda shtrix-kod yo'qligi hisobga olingan; agar kelajakda barcha
  mahsulotlarga shtrix-kod yopishtirilsa, "faqat skanerlash" rejimiga
  o'tish mumkin.
- **`CASH_SHIFT_REQUIRED=false` standart** (POS-03) — kichik do'konlar smena
  intizomiga hali o'tmagan; xodimlar tayyor bo'lgach `true`ga o'tkazish
  tavsiya etiladi.
- **Yetkazib beruvchiga qarz (`supplier_payments`) aniq fakturaga
  bog'lanmagan** (RET-05) — hozirgi FIFO bookkeeping modeli kifoya, lekin
  agar kelajakda har bir faktura uchun alohida to'lov tarixi talab qilinsa,
  `supply_id` bog'lanishi qo'shilishi mumkin.

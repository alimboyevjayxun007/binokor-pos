# BINOKOR — xulosa va rivojlanish yo'l xaritasi

> Bu hujjat to'rtta alohida tahlilning umumlashmasi:
> [mahsulot auditi](01-MAHSULOT-AUDITI.md) · [bozor va raqobatchilar](02-BOZOR-VA-RAQOBATCHILAR.md) ·
> [qonunchilik](03-QONUNCHILIK-VA-INTEGRATSIYALAR.md) · [soha jarayonlari](04-SOHA-JARAYONLARI.md)
>
> **Ogohlantirish:** bu hujjat huquqiy yoki moliyaviy maslahat emas. Qonunchilik va bozor
> ma'lumotlari 2026-yil 17-oktyabr holatiga, ochiq manbalardan. Soliq rejimi va fiskal
> talablar bo'yicha buxgalter va soliq maslahatchisi bilan tasdiqlash shart.
>
> ---
> **⚠️ YANGILANISH (2026-11-15, hujjatlashtiruvchi agent):** bu hujjat 2026-10-17
> holatiga yozilgan va aynan shu tahlil asosida `PROBLEM_FIX_27_10_2026.md` (25
> vazifa) tuzilgan edi. O'shandan beri **3-bo'limdagi "A. Qonuniy" va "B. Sohaviy"
> bo'shliqlarining aksari yopildi** — fiskal chek adapteri, MXIK/QQS, ko'p birlikli
> sotish, narx darajalari, qarz limiti, yetkazib beruvchiga qarz hammasi kod
> darajasida bajarildi va test bilan tasdiqlandi (`PROBLEM_FIX_27_10_2026.md`ga
> qarang). Pastdagi jadvallar **tarixiy holat** sifatida saqlanadi (bu — aynan
> "evolyutsiya" fanining dalili: boshida nima yo'q edi, oxirida nima paydo bo'ldi),
> lekin har bir qatorga **"Hozir (2026-11-15)"** ustuni qo'shildi. "Qisqacha javob"
> va "Yakuniy baho" bo'limlari ham shu holatga moslashtirildi — asl matn pastda
> o'chirilmagan, faqat yangilangan.
> ---

---

## Qisqacha javob

**Savol:** BINOKOR'ni real qurilish materiallari do'koni ishlata oladimi?

**Javob (2026-10-17 holatiga): hozir yo'q.** Lekin poydevor yaxshi qurilgan va yo'l aniq.

**Javob (2026-11-15 yangilanish):** ikkinchisi butunlay, birinchisi deyarli yopildi —
qolgani endi **tashkiliy**, kod emas:

| № | To'siq (2026-10-17) | Hozir (2026-11-15) |
|---|---|---|
| 1 | **Fiskal chek yo'q** | 🟡 Kod to'liq (`FiscalAdapter`, `FISCAL_ENFORCEMENT` 3 bosqichli, soxta muvaffaqiyat hech qachon qaytmaydi), lekin **haqiqiy operator bilan shartnoma va ulanish hali yo'q** — bu endi sof tashkiliy to'siq (`docs/ISHGA-TUSHIRISH.md`) |
| 2 | **O'lchov birligi bitta** | ✅ `base_unit_id` + `unit_conversions` bilan yopildi, kasrli miqdor mumkin (RET-01) |
| 3 | **4 ta roldan 2 tasi uchun ilova ochilmaydi** | ✅ Bu 2026-10-17dagi "0-bosqich" fixi edi — tuzatilgan va shundan beri regress bo'lmagan (ACCEPTANCE A-bo'limi tasdiqlaydi) |

Birinchi ikkitasi — **arxitektura darajasidagi ish** edi, ikkisi ham bajarildi.
Uchinchisi — bir kunlik tuzatish edi, allaqachon yopilgan.

**Muhim nuanс:** bu universitet amaliyot loyihasi sifatida **topshiriq talablarini to'liq
bajargan** (12 jadval, 49 endpoint, 17 marshrut, 123 test). Quyidagi tanqid akademik
bahoga emas, **tijoriy mahsulotga aylantirish** masalasiga tegishli.

---

## 1. Darhol tuzatilishi kerak — 0-bosqich

> **✅ BAJARILDI** (2026-10-17). Quyidagi jadval tarixiy yozuv sifatida qoldirildi —
> qaysi xato bo'lgani va qanday topilgani ko'rinib tursin. Tuzatish `agy` CLI
> (Gemini 3.8 Flash) subagentlari bilan qilindi, tekshiruv alohida o'tkazildi.

Bular yangi funksiya emas, **buzilgan narsalar**. Audit topdi, men amalda tasdiqladim:

| Xato | Dalil | Og'irlik |
|---|---|---|
| Bosh sahifa `SOTUVCHI` va `OMBORCHI` uchun **403** | `reports.controller.ts:11` butun kontrollerni `@Roles(ADMIN, MENEJER)` bilan yopgan, lekin brief `/reports/dashboard` ni "auth" deb belgilagan (`LOYIHA-BRIEF.md:246`) | **Kritik** — 4 roldan 2 tasi ilovadan foydalana olmaydi |
| Profilni saqlash 3 ta rol uchun **403** | `users.controller.ts:13` → `@Roles(ADMIN)`, `ProfilePage.tsx:152` → `PATCH /users/:id` | **Yuqori** |
| Refresh token hech qachon chaqirilmaydi | Backend `/auth/refresh` ishlaydi, lekin `api.ts:103-115` 401 da shunchaki `/login` ga yuboradi. Token 15 daqiqa | **Yuqori** — har 15 daqiqada majburiy chiqish |
| Parol o'zgartirish formasi backendga bormaydi | `ProfilePage.tsx:172-175` — faqat toast. Ishlaydigan `/auth/change-password` chaqirilmaydi | O'rta |
| Hisobot eksporti ishlamaydi | `ReportsPage.tsx:69-71` — Excel/PDF faqat toast. (Taqqoslash: mahsulotlarda CSV **haqiqatan** ishlaydi) | O'rta |
| `GET /stock` sahifalashni xotirada bajaradi | `stock.service.ts:37-46` — `products` da bu SQL ga ko'chirilgan, `stock` da qolib ketgan | Past (hozir) |

### Bu nega mening tekshiruvimdan o'tib ketdi

3-bosqichda integratsiya testi `"SOTUVCHI hisobotlarga kira olmaydi → 403"` ni **to'g'ri**
deb belgilagan. Bu `/reports/sales` uchun haqiqatan to'g'ri. Lekin **bosh sahifani**
menejer bo'lmagan rol uchun hech qachon sinamaganman. Natijada "37/37 o'tdi" degan
natija yolg'on ishonch bergan.

Saboq: test nimani tekshirayotganini emas, **foydalanuvchi nimani ko'rishini** tekshirish
kerak. Har bir rol uchun "login qil → bosh sahifa ochildimi" degan oddiy test bu xatoni
birinchi kunida topardi.

**Hajmi:** 1–2 kun. Bulardan keyin tizim demo sifatida ishonchli bo'ladi.

### Natija

| Rol | Bosh sahifa (oldin → keyin) | Profil saqlash (oldin → keyin) |
|---|---|---|
| Sotuvchi | 403 → **200** | 403 → **200** |
| Omborchi | 403 → **200** | 403 → **200** |
| Menejer | 200 → 200 | 403 → **200** |
| Admin | 200 → 200 | 200 → 200 |

Moliyaviy hisobotlar (`/reports/sales`, `/reports/stock`) ataylab ADMIN va MENEJER
uchun yopiq qoldi — bu to'g'ri cheklov.

Profil saqlash uchun `/users/:id` ni ADMIN'dan ochish **noto'g'ri** bo'lardi (u boshqa
xodimlarni boshqarish uchun). O'rniga `PATCH /auth/me` qo'shildi — foydalanuvchi faqat
o'zini, faqat `full_name` va `phone` ni o'zgartira oladi; email va rol himoyalangan.

**Test qoplamasi kengaytirildi:** integratsiya testiga har bir rol uchun "login qildi →
bosh sahifa ochildimi → profilini saqlay oladimi" tekshiruvi qo'shildi (37 → 49 test).
Aynan shu tur test dastlab bo'lmagani uchun xato sezilmay qolgan edi.

---

## 2. Bozordagi o'rin

### Asosiy topilma

O'rganilgan 12 ta yechimdan (Billz, Smartup, MySklad, 1C, YesPOS, mDokon, Optimo,
Virtual Kassa, Spruce, BisTrack, DMSi Agility va b.) **hech biri O'zbekistonda
qurilish materiallari savdosiga maxsuslashtirilmagan**:

- **Mahalliy yechimlar** — umumiy chakana POS. Kiyim do'koni uchun ham, qurilish bazasi
  uchun ham bir xil. Birlik konvertatsiyasi, dostavka marshruti, kesish xizmati yo'q.
- **Global LBM-ERP'lar** (Spruce, BisTrack) — aynan shu funksiyalarga ega, lekin narxi
  $10 000/yil dan boshlanadi va O'zbekistonda sotilmaydi, lokalizatsiya yo'q.

Ya'ni **"sohaga moslashtirilgan, mahalliy narxdagi"** segment bo'sh.

### Narx manzarasi

| Segment | Narx (oyiga) | Kim |
|---|---|---|
| Arzon | 80 000 – 300 000 so'm | kichik do'kon, umumiy POS |
| O'rta/yuqori | 400 000 – 1 200 000 so'm | Billz, Smartup |
| Litsenziya | ~6 mln so'm (bir martalik) | 1C |

### Pozitsiyalash tavsiyasi

Kim bilan **urushmaslik** kerak: 1C (fiskal + offline + buxgalteriya, chuqur ildiz) va
Smartup (2000+ mijoz, 14 yil). Ularning kuchli tomoni — ishonch va qamrov, uni narx
bilan yengib bo'lmaydi.

Nimada **ajralib turish** mumkin: qurilish materiallari sohasining aniq og'riqlari —
birlik konvertatsiyasi, dostavka, qarz nazorati, kesish xizmati. Bu funksiyalar global
ERP'larda bor, mahalliy raqobatchilarda yo'q.

> **Ochiq savol:** do'konlarning aniq soni, segmentatsiyasi va ERP'ga real to'lov
> statistikasi bo'yicha ishonchli ochiq manba topilmadi. Pozitsiyalashni tasdiqlash uchun
> 5–10 ta do'kon egasi bilan suhbat kerak. Bu hujjatdagi bozor xulosalari **gipoteza**,
> tasdiqlangan fakt emas.

---

## 3. Bo'shliqlar xaritasi

Uch toifaga bo'linadi. Tartib muhim — yuqoridagisi quyidagisini bloklaydi.

### A. Qonuniy (bularsiz rasmiy savdo mumkin emas)

| Talab | Hozir (2026-10-17) | Hajmi | **Hozir (2026-11-15)** |
|---|---|---|---|
| Fiskal chek (onlayn-NKM / virtual kassa) | yo'q | **Katta** | 🟡 Kod to'liq (POS-05), real operator ulanishi yo'q |
| MXIK/IKPU kodi har bir mahsulotga | `products` da maydon yo'q | O'rta | ✅ `mxik_code` qo'shildi (POS-04); 8000 SKU uchun qo'lda to'ldirish operatsion yuk sifatida qoladi |
| QQS hisobi (12% yoki soddalashtirilgan 6%) | narxlarda QQS ajratilmagan | O'rta | ✅ `vat_percent`, sotuvda muhrlanadi, chegirmaga proratsiya qilinadi (POS-04) |
| ESF (elektron hisob-faktura) — yuridik mijozlar uchun | yo'q (`customers.inn` bor) | O'rta | ❌ hali yo'q — `docs/KELGUSI-BOSQICH.md`ga o'tkazildi |

### B. Sohaviy (bularsiz ma'lumot noto'g'ri bo'ladi)

| Funksiya | Hozir (2026-10-17) | Hajmi | **Hozir (2026-11-15)** |
|---|---|---|---|
| Ko'p birlikda sotish + konvertatsiya | bitta `unit_id` | **Katta** | ✅ `base_unit_id` + `unit_conversions` (RET-01) |
| Narx darajalari (chakana/ulgurji/mijoz narxi) | bitta `sale_price` | O'rta | ✅ `price_type` + `product_prices` (RET-02) |
| Qisman qaytarish | faqat butun sotuvni bekor qilish | O'rta | ❌ hali yo'q (butun sotuvni bekor qilish + pul qaytarish bor — RET-08 — lekin **qisman** qaytarish yo'q) |
| Mijoz qarz limiti va muddati | `debt` bor, limit yo'q | Kichik | ✅ `debt_limit` + `due_date`, poyga holatisiz (RET-03) |
| Yetkazib beruvchiga qarz | umuman yo'q | O'rta | ✅ `supplies` + `supplier_payments` + akt sverka (RET-05) |
| Partiya / tannarx tarixi | yo'q | O'rta | 🟡 Tarixiy COGS bor (DAT-02, sotuv paytida muhrlanadi) va o'rtacha og'irlikli tannarx qayta hisoblanadi (D1), lekin **partiya bo'yicha** (lot-level) tarix yo'q — `docs/KELGUSI-BOSQICH.md` 3-band |

### C. Operatsion (bularsiz tizim "yarim" qoladi)

Yetkazib berish kuzatuvi · kassa qoldig'i · inventarizatsiya sessiyasi ·
xizmat sifatida sotish (kesish, yuklash) · yaroqlilik muddati · audit jurnali ·
mahsulot rasmi yuklash · chek/nakladnoy chop etish

---

## 4. Yo'l xaritasi

Tartib tasodifiy emas — har bosqich o'zidan keyingisini mumkin qiladi.

### 0-bosqich · Buzilganlarni tuzatish — 1–2 kun

1-bo'limdagi 6 ta xato. **Nega birinchi:** buzilgan tizim ustiga funksiya qurish —
qarzni ko'paytirish. Va bularsiz hech kimga ko'rsatib bo'lmaydi.

### 1-bosqich · Soha poydevori — 3–4 hafta

**Ko'p birlikli sotish** va **narx darajalari**.

**Nega ikkinchi, fiskaldan oldin:** bu ikkisi **ma'lumotlar modelini** o'zgartiradi
(`order_items`, `stock_movements`, `products` ga yangi maydonlar). Fiskal chek esa
shu ma'lumotlardan **chiqadi** — chekda miqdor, birlik va narx bo'ladi. Teskari
tartibda qilinsa, fiskal integratsiyani ikki marta yozishga to'g'ri keladi.

Kerakli jadvallar: `unit_conversions`, `product_prices`, `price_history`;
`customers.price_type`, `customers.debt_limit`.

### 2-bosqich · Qonuniylik — 4–6 hafta

Fiskal chek + MXIK + QQS. ESF — agar yuridik mijozlar bo'lsa.

**Nega uchinchi:** 1-bosqichdan keyin chekka chiqariladigan ma'lumot to'g'ri bo'ladi.
Bu bosqichdan keyin do'kon tizimni **rasmiy** ishlata boshlashi mumkin — ya'ni bu
birinchi "haqiqiy foydalanuvchi" nuqtasi.

> Fiskal integratsiya — eng noaniq qism. Rasmiy, hujjatlashtirilgan ochiq API topilmadi;
> sertifikatlangan operator bilan to'g'ridan-to'g'ri bog'lanish kerak. Rejalashtirishda
> bu bosqichga zaxira vaqt qo'ying.

### 3-bosqich · Kundalik operatsiyalar — 3–4 hafta

Qisman qaytarish · yetkazib beruvchiga qarz · kassa · yetkazib berish kuzatuvi ·
inventarizatsiya sessiyasi.

**Nega to'rtinchi:** bularsiz ham savdo qilish mumkin (qo'lda hisoblab), lekin tizim
to'liq moliyaviy manzarani ko'rsatmaydi.

### 4-bosqich · Kengaytmalar — keyin

Mobil ilova (omborchi uchun) · shtrix-kod skaneri · Payme/Click · offline rejim ·
ko'p filial · Telegram bot orqali qoldiq so'rash.

**Shartli:** bu bosqichni **faqat haqiqiy foydalanuvchi bo'lgandan keyin** boshlash
kerak. Aks holda hech kim so'ramagan narsani qurish xavfi bor.

---

## 5. UI o'zgarishlari

### O'zgartirish kerak

| Ekran | Nima | Nega |
|---|---|---|
| **Yangi sotuv** (`/orders/new`) | Savat qatoriga **birlik tanlovi** (qop / tonna / palet) | Sotuvchi hozir konvertatsiyani qo'lda hisoblaydi — bu eng ko'p vaqt oladigan qadam |
| **Yangi sotuv** | Mijoz tanlangach **qarz va limit** darhol ko'rinsin | Hozir alohida sahifaga o'tish kerak; qaror paytida xavf ko'rinmaydi |
| **Yangi sotuv** | Narx maydoni **narx darajasiga** qarab avtomatik to'lsin | Ulgurji mijozga chakana narx qo'yilishi — real xato manbai |
| **Mahsulot kartochkasi** | Birliklar jadvali + MXIK kodi + QQS stavkasi | Fiskal chek uchun majburiy maydonlar |
| **Bosh sahifa** | Rolga qarab turli ko'rinish | Omborchiga sotuv summasi emas, kirim/chiqim va kritik qoldiq kerak |
| **Profil** | "Ko'rsatish uchun" bo'limlarni **olib tashlash yoki ishlatish** | Ishlamaydigan tugma — ishonchni yo'qotadi |

### Qo'shish kerak

| Ekran | Nega |
|---|---|
| **Qaytarish** (`/returns`) | Ortiqcha material qaytarish — kundalik holat |
| **Kassa** (`/cash`) | Naqd qoldiq, kun yakuni, inkassatsiya |
| **Yetkazib beruvchiga to'lov** | Ikki tomonlama qarz — hozir faqat mijoz tomoni bor |
| **Yetkazib berish** (`/deliveries`) | Manzil, haydovchi, holat kuzatuvi |
| **Inventarizatsiya** (`/inventory`) | Sanash sessiyasi, farq va sabab |
| **Narx ro'yxati** (chop etish) | Mijozga beriladigan, eng ko'p so'raladigan hujjat |

### Tezkorlik — alohida mavzu

Sotuvchi kuniga 50–100 sotuv qiladi. Hozirgi POS ekrani ishlaydi, lekin:

- **Shtrix-kod skaneri** qo'llab-quvvatlanmaydi — har bir mahsulot qo'lda qidiriladi
- **Klaviatura yorliqlari** yo'q (F2 — qidiruv, F4 — to'lov, Enter — yakunlash)
- Savatga qo'shish **sichqoncha bilan 2 marta bosish** talab qiladi

Bu uchtasi alohida funksiya emas, lekin kundalik tezlikka eng ko'p ta'sir qiladi.

---

## 6. Nima qilmaslik kerak

Diqqatni saqlash uchun aniq **yo'q** ro'yxati:

- **Buxgalteriya moduli** — 1C bilan raqobat. O'rniga: 1C ga eksport.
- **O'z fiskal modulini yozish** — sertifikatlash og'ir. O'rniga: mavjud operator API si.
- **Mijozlar uchun onlayn do'kon** — boshqa mahsulot, boshqa bozor.
- **Ko'p valyuta / xalqaro** — hozircha mahalliy bozor yetarli.
- **AI/bashorat** — ma'lumot kam, foyda noaniq. Avval ma'lumot to'plansin.

---

## 7. Tasdiqlanishi kerak bo'lgan taxminlar

Quyidagilar tahlilda **gipoteza** sifatida qoldi — manba topilmadi yoki boshqa
mamlakatga tegishli. **Kod yozishdan oldin 5–10 ta do'kon egasi bilan suhbat kerak:**

| Taxmin | Nega muhim |
|---|---|
| Qarzga sotish qanchalik keng tarqalgan | Qarz moduli ustuvorligi shunga bog'liq |
| Dostavkani do'kon qiladimi yoki mijoz o'zi oladimi | Butun bosqichni o'zgartiradi |
| Qaytarish qanchalik tez-tez bo'ladi | Hozirgi manbalar Rossiya bozoriga tegishli |
| Do'kon oyiga qancha to'lashga tayyor | Narx modeli |
| Sotuvchi vaqti qaysi qadamga ketadi | UI ustuvorliklari |
| Mavsumiylik (qaysi oylar) | O'zbekiston uchun aniq ma'lumot topilmadi |

Bu suhbatlar bir hafta oladi va butun yo'l xaritasini o'zgartirishi mumkin — shuning
uchun 1-bosqichni boshlashdan oldin qilish arziydi.

---

## Yakuniy baho

| Jihat | Baho (2026-10-17) | **Baho (2026-11-15)** |
|---|---|---|
| Texnik poydevor (arxitektura, testlar, tranzaksiyalar) | **Yaxshi** — tijoriy mahsulot uchun asos bo'la oladi | ✅ o'zgarmadi, 25 vazifa bilan yanada mustahkamlandi (639 avtomatik test) |
| Universitet topshirig'i sifatida | **To'liq bajarilgan** | ✅ o'zgarmadi |
| Real do'konda hozir ishlatish | **Mumkin emas** — fiskal chek va birlik konvertatsiyasi yo'q | 🟡 **Deyarli mumkin** — birlik konvertatsiyasi, QQS/MXIK, qarz nazorati, ta'minotchi balansi, kassa smenasi hammasi bajarildi. Yagona qolgan to'siq — real fiskal operator shartnomasi (kod tayyor, tashkiliy masala) |
| Bozorda o'rin | **Bor** — sohaga moslashtirilgan mahalliy yechim yo'q | ✅ o'zgarmadi — bozor tahlili yangilanmagan, pozitsiyalash hali tasdiqlanishi kerak |
| To'siq | Fiskal integratsiya (texnik emas, tashkiliy qiyinchilik) | ✅ bashorat to'g'ri chiqdi — qolgan yagona to'siq aynan shu |

**Minimal real foydalanuvchiga yo'l (2026-10-17dagi baho):** 0-bosqich (1–2 kun) →
1-bosqich (3–4 hafta) → 2-bosqich (4–6 hafta) ≈ **2–2.5 oy**, agar fiskal operator
bilan muzokaralar cho'zilmasa.

**Haqiqatda qancha vaqt ketdi (2026-11-15 holatiga):** 0/1/2-bosqichlarning
texnik qismi (0-bosqich fixlari + RET-01..08 + POS-01..04) **~3 hafta ichida**
(2026-10-27 → 2026-11-15, ko'p-agentli parallel ish bilan) bajarildi — rejadagi
2-2.5 oydan ancha tezroq, chunki ko'p-agentli jarayon ketma-ket emas, parallel
yurdi. **Fiskal operator bilan muzokaralar hali boshlanmagan** — bu qism
rejadagi baho bo'yicha davom etmoqda.

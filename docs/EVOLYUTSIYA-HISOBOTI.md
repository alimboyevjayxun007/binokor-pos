# Loyiha evolyutsiyasi — hisobot

> **Loyiha:** BINOKOR — qurilish materiallarini sotish va ombor hisobini yuritish web ilovasi
> **Fan:** Dasturiy ta'minot qurilmasi va evolyutsiyasi
> **Maqsad:** loyihaning dastlabki prototipdan yakuniy ishlaydigan versiyagacha bo'lgan yo'lini,
> qabul qilingan qarorlarni va ular o'zgarishiga sabab bo'lgan omillarni qayd etish.

---

## 1-bosqich — Figma dizayni

**Teg:** `v0.1-figma`

### Nima qilindi

| Deliverable | Hajm |
|---|---|
| Dizayn tokenlari (CSS + W3C JSON) | 106 ta o'zgaruvchi |
| Umumiy uslublar kutubxonasi (`_shell.css`) | 166 ta komponent klassi |
| Komponentlar kutubxonasi freymi | 10 bo'lim |
| Sahifa maketlari | 13 ta freym, har biri 1440×1024 px |
| PNG eksportlar | 2× (Retina) |
| Hujjatlar | `DESIGN-SYSTEM.md`, Figma import qo'llanmasi |

Minimal talab — 5 ta sahifa dizayni. Bajarildi — **13 ta freym**.

### Ish usuli

Dizayn to'g'ridan-to'g'ri Figma'da emas, **HTML/CSS maket** sifatida ishlab chiqildi va
`html.to.design` plugini orqali Figma'ga tahrirlanadigan qatlamlar bo'lib import qilinadi.

Bu yondashuv quyidagi sabablarga ko'ra tanlandi:

1. **Dizayn va kod orasida uzilish bo'lmaydi.** `tokens/tokens.css` fayli 2-bosqichda
   React loyihasiga o'zgarishsiz ko'chiriladi. Ya'ni maketdagi rang va o'lcham bilan
   dasturdagi rang va o'lcham **jismonan bir xil fayldan** keladi — qo'lda ko'chirishdan
   kelib chiqadigan farq imkonsiz.
2. **Tokenlar ikki tomonga ham ishlaydi.** `design-tokens.json` — W3C Design Tokens
   formatida, Figma "Tokens Studio" plugini uni Figma Variables sifatida yuklaydi.
3. **Versiyalash.** Maket matn fayl bo'lgani uchun Git tarixida har bir o'zgarish
   ko'rinadi — bu fanning asosiy mavzusi (dasturiy ta'minot evolyutsiyasi) uchun muhim.

### Jarayondagi o'zgarishlar va ularning sabablari

| № | Nima o'zgardi | Nima uchun |
|---|---|---|
| 1 | `--brand-800` va `--brand-900` tokenlari bir xil HEX qiymatga ega edi (`#1E3A8A`) | Texnik topshiriqdagi terish xatosi. `--brand-900` → `#1C3375` ga o'zgartirildi, shkala uzluksiz bo'ldi |
| 2 | Barcha freymlar uchun yagona `_partials.html` skeleti joriy etildi | Dastlab har bir sahifa sidebar/topbar'ni mustaqil yozishi mumkin edi — bu nomuvofiqlikka olib kelardi. Kanonik skelet buni oldini oldi |
| 3 | `.table td { height: 52px }` ko'p freymda qatorlarni cho'zib yubordi | CSS'da `height` jadval katakchasi uchun **minimal** balandlik sifatida ishlaydi. Ikki qatorli katakchalarda qator 61px ga chiqib, pagination freymdan tashqariga chiqdi. Freymlarda padding orqali tuzatildi |
| 4 | Jadvallarga `white-space: nowrap` va `table-layout: fixed` qo'shildi | `SOT-2026-000184` va `09.10.2026 14:35` kabi qiymatlar tor ustunlarda bo'linib ketardi |
| 5 | Hisobotlar sahifasidagi raqamlar qayta hisoblandi | "Jami tushum 232 450 000 so'm" deyilgan, lekin eng ko'p sotilgan 6 ta mahsulot yig'indisi 1.29 mlrd chiqqan edi — mantiqiy nomuvofiqlik. Barcha qiymatlar jami tushumga mos qilib qayta hisoblandi |
| 6 | Mahsulotlar sahifasi ikkita freymga ajratildi (`04` va `04b`) | Ochiq modal jadvalni to'liq to'sib qo'yardi, natijada asosiy CRUD ekranining dizayni ko'rinmay qolgandi |

### Olingan xulosa

Eng ko'p vaqt **dizaynni o'ylab topishga emas, uni belgilangan ramkaga sig'dirishga** ketdi.
1440×1024 px qat'iy chegara qo'yilgani foydali bo'ldi: u har bir freymda ortiqcha elementni
kesib tashlashga majbur qildi va natijada sahifalar zich, lekin o'qiladigan bo'lib chiqdi.
Agar chegara qo'yilmaganda maketlar cheksiz uzun bo'lib ketardi va haqiqiy ekranga mos
kelmasdi.

---

## 2-bosqich — Frontend

**Teg:** `v0.2-frontend`

### Nima qilindi

| Deliverable | Hajm |
|---|---|
| Marshrutlar | 17 ta (lazy yuklash bilan) |
| Sahifalar | 16 ta + 404 |
| Umumiy UI komponentlar | 30+ |
| Mock API (MSW) endpointlari | 35+ |
| Testlar | 29 ta (format va CSV) |
| Kod hajmi | ~8 500 qator TypeScript |

Minimal talab — 5 ta ishlaydigan sahifa. Bajarildi — **17 ta marshrut**.

### Asosiy qaror: dizayn fayllarini ko'chirish

1-bosqichdagi `tokens.css` va `_shell.css` React loyihasiga **jismonan ko'chirildi**
(`src/styles/`). Komponent ko'rinishi (tugma, jadval, badge, karta) o'sha fayldan
keladi, TailwindCSS esa faqat joylashuv uchun ishlatiladi.

Sabab: odatda dizayndan kodga o'tishda ranglar qo'lda ko'chiriladi va vaqt o'tib maket
bilan dastur bir-biridan uzoqlashadi. Bitta manba ishlatilganda bu imkonsiz bo'ladi.

Maketda bo'lmagan, lekin ishlaydigan ilovada zarur bo'lgan narsa — **responsiv qatlam**:
1280px da sidebar ikonkalarga qisqaradi, 1024px da chetdan chiqadigan panelga aylanadi,
768px da jadvallar gorizontal aylanadi.

### Mock API — nega MSW

Backend 3-bosqichda yoziladi, lekin frontend hozir ishlashi kerak edi. MSW brauzerda
Service Worker sifatida ishlab, so'rovlarni **tarmoq darajasida** ushlaydi. Natijada
ilova kodida bironta ham `if (mock)` sharti yo'q — komponentlar haqiqiy HTTP so'rov
yuboradi.

Mock API biznes-qoidalarni ham bajaradi: sotuvda qoldiq kamayadi va `CHIQIM` harakati
yoziladi, qoldiq yetmasa `409` qaytariladi, bekor qilinganda qoldiq tiklanadi.

4-bosqichda `VITE_USE_MOCK=false` kifoya — frontend kodiga tegilmaydi.

### Jarayonda topilgan va tuzatilgan xatolar

| № | Xato | Qanday topildi | Sabab |
|---|---|---|---|
| 1 | `formatQuantity(240)` → `"24"` | Birlik test | Ortiqcha nollarni kesish regex'i butun sondan ham nol olib tashlagan. Endi kesish faqat kasr qismiga qo'llanadi |
| 2 | Kirish sahifasida chap panel ekranning faqat yarmini egallagan | Brauzerda DOM o'lchash | Maketda ota element qat'iy 1024px edi, ilovada esa `min-height` ishlatiladi. CSS da foizli balandlik `min-height` ga nisbatan hisoblanmaydi va `auto` ga tushadi. Flex stretch bilan almashtirildi |
| 3 | Dashboardda "Kritik qoldiq = 0", lekin yonidagi kartada ro'yxat to'la | Brauzerda solishtirish | KPI uchala ombor yig'indisini minimal qoldiq bilan solishtirgan, karta esa har bir omborni alohida. `min_stock` — bitta ombor uchun chegara, shuning uchun mahsulot holati eng yomon ombor bo'yicha aniqlanadigan qilindi |
| 4 | POS ekranida mahsulot kartochkasida uchala ombor yig'indisi ko'rsatilgan | Uchidan-uchiga sinov | Sotuv faqat tanlangan ombordan bo'ladi — sotuvchi 370 ta deb o'ylab, aslida 20 tasi bor mahsulotni sotmoqchi bo'lardi |
| 5 | `useDebouncedValue` hooki uch joyda takrorlangan | Lint + ko'rib chiqish | Parallel ishlagan agentlar bir-biridan xabarsiz bir xil hook yozgan. `src/shared/hooks/` ga birlashtirildi |

### Uchidan-uchiga sinov natijasi

POS orqali haqiqiy sotuv yaratildi va quyidagilar tasdiqlandi:

| Ko'rsatkich | Sotuvdan oldin | Sotuvdan keyin |
|---|---|---|
| Markaziy ombor qoldig'i (Sement M400) | 20 qop | **15 qop** |
| Jami qoldiq | 370 | **365** |
| Sotuvlar soni | 96 | **97** |
| Ombor harakati | — | `CHIQIM · 5 qop · SOT-2026-000097` |

Qoldiqdan ko'p miqdor kiritilganda tizim `409` qaytardi, o'zbekcha xabar ko'rsatdi
(`Omborda yetarli qoldiq yo'q: Sement M400 50kg qop`) va **savat saqlanib qoldi** —
foydalanuvchi miqdorni tuzatib qayta urinishi mumkin.

### Qabul mezonlari

| Mezon | Natija |
|---|---|
| `npm run build` | ✅ xatosiz |
| `npm run lint` | ✅ 0 ogohlantirish, 0 xato |
| `npm test` | ✅ 29/29 |
| Marshrutlar | ✅ 17/17 brauzerda tekshirildi |
| Responsive | ✅ 375px da sidebar drawer, jadval scroll, gorizontal overflow yo'q |
| Rolli ruxsat | ✅ Sotuvchi 7 ta menyu ko'radi, `/reports` ga kirsa "Ruxsat yo'q" |

---

## 3-bosqich — Backend

**Teg:** `v0.3-backend`

### Nima qilindi

| Deliverable | Hajm |
|---|---|
| Modullar | 11 ta (auth, users, categories, units, suppliers, warehouses, products, stock, customers, orders, reports) |
| Endpointlar | **49 ta** |
| Entity (jadval) | 12 ta |
| Unit testlar | 43 ta |
| E2E testlar | 14 ta (haqiqiy PostgreSQL ga qarshi) |

Minimal talab — API, CRUD va foydalanuvchi autentifikatsiyasi. Bajarildi.

### Texnik qarorlar

**ESM majburiyati.** NestJS 12 paketlari faqat ESM. Avval CommonJS ga o'tkazishga
urinildi (nisbiy importlarda `.js` kengaytmasi yozilmasligi uchun), lekin
`@nestjs/*` paketlarini `require` qilib bo'lmasligi aniqlandi va ESM ga
qaytarildi. Shu sababli loyihada barcha nisbiy importlar `.js` bilan tugaydi.

**Xavfsiz standart — global JWT guard.** `JwtAuthGuard` butun ilovaga qo'llanadi;
ochiq endpoint aniq `@Public()` bilan belgilanadi. Teskarisi (har bir endpointga
qo'lda guard qo'yish) bitta joyni unutib qo'yish xavfini tug'dirardi.

**Parol himoyasi uch qatlamli:** `select: false` (bazadan umuman yuklanmaydi),
`@Exclude()` (serializer kesib tashlaydi) va bog'langan foydalanuvchilar uchun
`pickUser()` oq ro'yxati (faqat `id` va `full_name`).

**Tranzaksiya va qulflash.** Sotuv yaratish, ombor harakati va sotuvni bekor
qilish — bir nechta jadvalni o'zgartiradi, shuning uchun ular bitta tranzaksiya
ichida. Qoldiq qatori `pessimistic_write` lock bilan o'qiladi: ikkita sotuvchi
bir vaqtda oxirgi mahsulotni sotmoqchi bo'lsa, ikkinchisi kutadi va qoldiq
yetmasligini ko'radi. Bu bo'lmaganda qoldiq manfiy bo'lib ketishi mumkin edi.

**`NUMERIC` transformer.** PostgreSQL `NUMERIC` ni `pg` drayveri satr sifatida
qaytaradi. JSON javobda `"48000.00"` emas, `48000` kerak — shuning uchun barcha
pul va miqdor ustunlarida transformer ishlatiladi.

### Jarayonda topilgan va tuzatilgan xatolar

| № | Xato | Qanday topildi | Yechim |
|---|---|---|---|
| 1 | `import * as Joi` ESM da ishlamadi | Server ishga tushmadi | `import Joi from 'joi'` — CommonJS paketlar uchun default import |
| 2 | Qoldiq darajasi qoidasi **uch joyda uch xil** edi | Agentlar hisobotlarini solishtirish | `min_stock = 0` holatini `stock`/`products` KRITIK, `reports` esa YETARLI deb hisoblagan. Qoida `common/stock-level.util.ts` ga birlashtirildi, SQL varianti ham shu fayldan (`CRITICAL_STOCK_SQL`) |
| 3 | `stock-level.util.ts` ikki modulda takrorlangan | Kod ko'rib chiqish | Parallel ishlagan agentlar bir-biridan xabarsiz bir xil fayl yozgan — umumiy qatlamga ko'chirildi |
| 4 | Tokensiz so'rovda xabar inglizcha ("Unauthorized") | API sinovi | Passport standart xabarini `handleRequest` da o'zbekchaga almashtirildi, token muddati tugaganligi alohida xabar bilan |

### Qabul mezonlari

| Mezon | Natija |
|---|---|
| `npm run build` | ✅ xatosiz |
| `npm test` | ✅ 43/43 |
| `npm run test:e2e` | ✅ 14/14 (haqiqiy bazaga qarshi) |
| Swagger | ✅ `/api/docs` ochiladi |
| Jadvallar | ✅ 12 jadval, 7 ENUM tipi, 17 tashqi kalit |
| Biznes-qoidalar | ✅ qoldiq yetmasa 409 va tranzaksiya bekor; bekor qilinganda qoldiq qaytadi (70 → 100); to'lov holati avtomatik; mijoz qarzi qayta hisoblanadi |
| Rolli ruxsat | ✅ SOTUVCHI mahsulot qo'sha olmaydi (403) |

### 3-bosqichda ochiq qolgan ikki cheklov — 4-bosqichda yopildi

Dastlab bu ikkisi "keyinroq" deb qoldirilgan edi; keyin ikkalasi ham tuzatildi.

**1. `no-misused-spread` ogohlantirishlari (7 ta).** Servislar javobni
`{ ...entity, qoshimcha }` ko'rinishida qurardi. Spread entity nusxasining
prototipini yo'qotadi, natijada `class-transformer` dekoratorlari (`@Exclude()`)
ishlamay qoladi — ya'ni himoya qatlamlaridan biri jimgina yo'qoladi.

Bu yerda parol baribir sizib chiqmasdi (`select: false` uni bazadan umuman
yuklamaydi, bog'langan foydalanuvchilar esa `pickUser()` oq ro'yxatidan o'tadi),
lekin himoya tasodifan saqlanib qolgandi, qoida bo'yicha emas.

Yechim: har bir servisda maydonlarni aniq sanab chiqadigan moslashtirgich
(`toResponse`, `pickOrder`, `withStats`). Endi javobga nima chiqayotgani kodda
ko'rinib turadi. **`npm run lint` → 0 ogohlantirish.**

**2. `GET /products` sahifalashni xotirada bajarardi.** Barcha mahsulotlar
yuklanib, `stock_level` JS da hisoblanib, keyin `slice()` bilan kesilardi.

To'siq shunda ediki, `stock_level` bir nechta ombor qatoridan hisoblanadi.
Yechim esa bitta kuzatuvda: **eng yomon ombor — eng kichik qoldiqli ombor**,
chunki daraja funksiyasi qoldiqqa nisbatan monoton. Demak `MIN(quantity)`
kifoya va butun hisob SQL ga sig'adi:

```sql
LEFT JOIN (SELECT product_id, SUM(quantity) AS total, MIN(quantity) AS worst
           FROM stock GROUP BY product_id) sa ON sa.product_id = p.id
```

Endi filtrlash ham, saralash ham, sahifalash ham bazada bajariladi. So'rov
rejasi buni tasdiqlaydi: `Limit → top-N heapsort` — PostgreSQL faqat
so'ralgan 10 qatorni xotirada saqlaydi.

Natija eski variant bilan aynan bir xil ekani tekshirildi (SQL dagi haqiqat
bilan solishtirib): KRITIK 7, KAM 0, YETARLI 41, jami 48. Sahifalashda
takrorlanish ham, yo'qolgan yozuv ham yo'q.

---

## 4-bosqich — Ma'lumotlar bazasi va integratsiya

**Teg:** `v1.0-integratsiya`

### Nima qilindi

| Deliverable | Hajm |
|---|---|
| Jadvallar | 12 ta (minimal talab — 4 ta) |
| Tashqi kalitlar | 17 ta |
| Indekslar | 53 ta |
| Ko'rinishlar (VIEW) | 7 ta |
| Demo yozuvlar | 48 mahsulot · 18 mijoz · 96 sotuv · 374 ombor harakati |
| Integratsiya testlari | 37 ta |

### Indekslar — nega alohida ish bo'ldi

PostgreSQL birlamchi kalit va `UNIQUE` cheklovlarni avtomatik indekslaydi, lekin
**tashqi kalit ustunlarini indekslamaydi**. Loyihada 16 ta indekssiz tashqi kalit
aniqlandi. Bu JOIN larni ham, o'chirishni ham sekinlashtiradi (ota yozuvni
o'chirishdan oldin PostgreSQL bog'langan bolalarni qidiradi).

Qo'shimcha: `ILIKE '%matn%'` qidiruvi uchun **trigram indekslar** (`pg_trgm`).
Oddiy B-tree indeks bunday shartga yordam bermaydi, chunki naqsh `%` bilan
boshlanadi.

### Mock API dan haqiqiy backendga o'tish

2-bosqichda frontend MSW mock API bilan ishlagan edi. Mock brief 6-bo'limidagi
shartnomaga aynan amal qilgani uchun o'tish bitta o'zgaruvchi bilan amalga oshdi:

```bash
# 02-frontend/.env
VITE_USE_MOCK=false
```

**Frontend kodiga bitta qator ham o'zgarish kiritilmadi.** Bu — shartnomani
oldindan belgilab olishning amaliy natijasi.

### Jarayonda topilgan va tuzatilgan xatolar

| № | Xato | Qanday topildi | Yechim |
|---|---|---|---|
| 1 | **Indekslar yo'q bo'lib ketdi** | Integratsiya testi (`indekssiz FK = 16`) | `DB_SYNCHRONIZE=true` bo'lganda TypeORM entity'da e'lon qilinmagan hamma narsani — jumladan SQL fayl orqali qo'shilgan indekslarni — server qayta ishga tushganda o'chiradi. Sxema yaratilgach `synchronize` o'chirildi |
| 2 | **Sotuv bekor qilinganda izchillik buzildi** | Integratsiya testi (`v_stock_consistency` 1 qator qaytardi) | Backend bekor qilishda `KORREKSIYA` yozib qoldiqni OSHIRARDI, invariant esa `KORREKSIYA` ni AYIRADI. Sabab: `quantity` ustuni ishorasiz (`CHECK > 0`), demak yo'nalishni harakat TURI aniqlaydi. Bekor qilish endi `KIRIM` yozadi — mahsulot jismonan omborga qaytadi. Brief ham tuzatildi |
| 3 | POS da noto'g'ri ombor tanlangan | Brauzerda qoldiq 278 ko'rinardi, Markaziy omborda 20 ta edi | `/warehouses` standart holatda `created_at DESC` qaytarardi, ya'ni eng yangi filial ro'yxat boshida turardi va formalarda standart tanlov bo'lib qolardi. Ma'lumotnoma ro'yxatlari uchun `id ASC` to'g'riroq |

### Uchidan-uchiga tasdiqlash

Brauzerdan (React) sotuv yaratilib, natija to'g'ridan-to'g'ri SQL bilan tekshirildi:

| Tekshiruv | Natija |
|---|---|
| Sotuv bazada | `SOT-2026-000097` · "Mega Qurilish" MChJ · Markaziy ombor |
| Tarkibi | 8 × 48 000 = 384 000 so'm |
| Ombor harakati | `CHIQIM 8` · `reference_type=ORDER` |
| Qoldiq | 20 → **12** |
| Qoldiqdan ko'p sotishga urinish | `409` + o'zbekcha xabar, savat saqlanib qoldi |

### Figma — 1-bosqichga qaytish

4-bosqichda Figma connector ulandi va ma'lum bo'ldiki, unda `html_to_figma`
vositasi bor — ya'ni maketlarni Figma'ga **avtomatik** import qilish mumkin.
1-bosqichda "connector faqat o'qiy oladi" deb hisoblagan edim; bu noto'g'ri
baho edi.

13 ta maket bitta o'zini-o'zi ta'minlovchi HTML hujjatga birlashtirilib
(barcha CSS ichkariga ko'chirildi, chunki tashqi resurslar yuklanmaydi)
import qilindi va **tahrirlanadigan Figma qatlamlari** sifatida joylashdi:

<https://www.figma.com/design/RDLUP8qD7nnQtGKgOEptET>

### Qabul mezonlari

| Mezon | Natija |
|---|---|
| Baza yaratilgan va to'ldirilgan | ✅ 12 jadval, 17 FK, 53 indeks, 7 VIEW |
| Qoldiq izchilligi | ✅ 0 nomuvofiqlik (`v_stock_consistency`) |
| Frontend ↔ backend ↔ baza | ✅ brauzerdan yaratilgan sotuv bazada tasdiqlandi |
| Integratsiya testlari | ✅ 37/37 |
| Barcha avtomatik testlar | ✅ 43 backend unit + 14 e2e + 29 frontend = 86 |
| ERD | ✅ `04-database/erd/` |

---

## Umumiy xulosa

### Raqamlarda

| Ko'rsatkich | Qiymat |
|---|---|
| Figma freymlar | 14 ta (talab: 5) |
| Frontend marshrutlar | 17 ta (talab: 5) |
| Backend endpointlar | 49 ta |
| Ma'lumotlar bazasi jadvallari | 12 ta (talab: 4) |
| Avtomatik testlar | 86 ta |
| Integratsiya testlari | 37 ta |
| Git commitlar | 10 ta, 4 ta teg |

### Nimani o'rgandim

**1. Shartnomani oldindan belgilash eng ko'p vaqtni tejaydi.** `docs/LOYIHA-BRIEF.md`
boshida yozilgani uchun frontend mock API va keyinroq yozilgan backend bir xil
javob shaklini bergan — natijada integratsiya bir qator o'zgarish bilan amalga
oshdi. Agar shartnoma bo'lmaganda, har bir endpoint uchun frontendni qayta
yozishga to'g'ri kelardi.

**2. Bir xil qoida bir necha joyda yozilsa, albatta ajralib ketadi.** Qoldiq
darajasi qoidasi loyiha davomida uch marta mustaqil yozildi va har safar biroz
boshqacha chiqdi. Dastlab bu boshqaruv panelida ko'rinib qoldi: ko'rsatkich
"0 ta kritik" deb turgan holda yonidagi ro'yxat to'la edi. Yechim — qoidani
bitta faylga chiqarish va SQL varianti ham shu fayldan kelishi.

**3. Test faqat "ishlayaptimi" degan savolga javob bermaydi — u modeldagi
qarama-qarshilikni ham ochadi.** Sotuvni bekor qilish testi qoldiq to'g'ri
qaytarilganini ko'rsatdi, lekin izchillik nazorati buzildi. Sabab — modelda
`quantity` ishorasiz, `KORREKSIYA` esa ikki tomonlama edi. Bu test bo'lmaganda
xato bazada jimgina to'planib borardi.

**4. `synchronize: true` qulay, lekin xavfli.** U entity'da e'lon qilinmagan
hamma narsani o'chiradi. Qo'lda yozilgan indekslar shunday yo'qoldi — va buni
faqat integratsiya testi aniqladi.

**5. "Bazada hisoblab bo'lmaydi" degan xulosa ko'pincha shoshilinch bo'ladi.**
`stock_level` bir nechta ombor qatoridan hisoblangani uchun uni SQL ga ko'chirish
imkonsiz ko'rinardi. Aslida bitta kuzatuv yetarli edi: daraja qoldiqqa nisbatan
monoton, demak eng yomon ombor — eng kichik qoldiqli ombor, ya'ni `MIN(quantity)`.
Shundan keyin butun filtr va sahifalash bazaga ko'chdi.

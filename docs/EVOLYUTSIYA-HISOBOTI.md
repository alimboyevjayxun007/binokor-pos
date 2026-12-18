# Loyiha evolyutsiyasi — hisobot

> **Loyiha:** BINOKOR — qurilish materiallarini sotish va ombor hisobini yuritish web ilovasi
> **Fan:** Dasturiy ta'minot qurilmasi va evolyutsiyasi
> **Maqsad:** loyihaning dastlabki prototipdan yakuniy ishlaydigan versiyagacha bo'lgan yo'lini,
> qabul qilingan qarorlarni va ular o'zgarishiga sabab bo'lgan omillarni qayd etish.
>
> **Qamrov:** 2026-10-09 → 2026-12-01, sakkiz bosqich. 1–5 bo'limlar o'z davri yakunidagi
> holatni ko'rsatadi (raqamlar keyinroq o'sgan); hozirgi raqamlar «Umumiy xulosa»da.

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

## 5-bosqich — Ikkinchi evolyutsiya davri: 25 vazifa, ko'p-agentli ko'rik

**Hujjat:** `PROBLEM_FIX_27_10_2026.md` · **Davr:** 2026-10-27 → 2026-11-15

### Boshlang'ich holat → hozirgi holat

4-bosqich (`v1.0-integratsiya`) ACCEPTANCE mezonlariga ko'ra **to'liq bajarilgan**
edi, lekin loyiha shu holatda **real qurilish materiallari do'konida ishlatib
bo'lmaydigan** edi. Buni ikkita mustaqil audit tasdiqladi:

- `docs/tahlil/00-XULOSA-VA-YOL-XARITASI.md` (2026-10-17, mahsulot/bozor tahlili):
  "hozir yo'q" — fiskal chek, bitta o'lchov birligi, 2 roldan birining ilova
  ochilmasligi uchta eng og'ir to'siq sifatida sanaldi.
- `PROBLEM_FIX_27_10_2026.md` (2026-10-27, Katta Data Analitik + 15 yillik Qurilish
  Materiallari Savdo Tarmoqlari Egasi auditi): 25 ta aniq ID (SEC-01..05, DAT-01..05,
  RET-01..08, POS-01..05, SYS-01..02) — har biri fayl:qator darajasida dalillangan.

Ikkinchi evolyutsiya davri aynan shu 25 bandni **demo rejimdan haqiqiy ishlaydigan
rejimga** o'tkazdi:

| Jihat | Boshida (2026-10-27) | Oxirida (2026-11-15) |
|---|---|---|
| Ro'yxatdan o'tish | Istalgan kishi `{"role":"ADMIN"}` bilan Admin yaratardi | Rol maydoni butunlay yo'q, hisob kutish holatida yaratiladi, ADMIN tasdiqlaydi |
| Tannarx | Barcha rolga ochiq (sotuvchi/omborchi ham ko'rardi) | Rol asosida niqoblangan — 6+ joyda (products, stock, stock-movements, barcode) |
| Qoldiq hisobi | Butun jadval xotiraga tortilib O(N×M) hisoblanardi | Bitta SQL agregatsiyasi, 8000 SKU × 10 ombor ≈150ms |
| Nasiya (qarz) | Limit yo'q, kim xohlasa cheksiz nasiya chiqarardi | `debt_limit` + poyga holatisiz tekshiruv (409) |
| O'lchov birligi | Bitta `unit_id`, kasrli miqdor yo'q | `base_unit_id` + `unit_conversions`, kasrli miqdor mumkin |
| Audit (kim nima qildi) | Umuman yo'q | `audit_logs` — `old_value`/`new_value`, 3 yil saqlash muddati |
| Fiskal chek | Umuman yo'q | `FiscalAdapter` (Null/Real), `FISCAL_ENFORCEMENT` 3 bosqichli — **operator kaliti kelgunicha `NullFiscalAdapter` soxta muvaffaqiyat bermaydi** |
| Soliq (QQS/MXIK) | Narxlarda QQS ajratilmagan, MXIK maydoni yo'q | `vat_percent`/`mxik_code`, sotuv paytida muhrlanadi |

### Ish tartibi — nega ko'p agentli

Oldingi (1-4) bosqichlardan farqli, bu davrda ish **bitta ishchi emas, to'rt
rolli zanjir** orqali o'tdi: **ishchi** (kod yozadi) → **nachalnik** (kodni
qayta ko'rib chiqadi, parallel yuklama bilan sinaydi) → **soha mutaxassisi**
(ACCEPTANCE bo'yicha hisobot beradi, kod yozmaydi) → **tester** (jonli
serverda, haqiqiy HTTP so'rovlar bilan tekshiradi). Sabab — 25 bandning aksari
**bitta ssenariyda to'g'ri ko'ringan, lekin parallel yuklamada buzilgan** kod
(poyga holatlari); bitta ishchi/bitta ko'rik bosqichi bularni deyarli hech
qachon topa olmaydi.

### Ko'p-agentli jarayon qanday haqiqiy nuqsonlarni ochdi — raqamlar bilan

To'liq ro'yxat `docs/NUQSONLAR-REGISTRI.md`da. Eng ko'rsatkichli to'rttasi —
**faqat parallel yuklama sinovi bilan** ochilgan, yagona-so'rov testi ularni
hech qachon ko'rsatmasdi:

| Nuqson | Sinov | Tuzatishdan oldin | Tuzatishdan keyin |
|---|---|---|---|
| Qarz limiti (RET-03) ishlamasdi | 10 parallel nasiya sotuv, limit 100 000 | 10/10 o'tdi, qarz 300 000 | 3/10 o'tdi, qarz 90 000 |
| Bekor qilish idempotent emasdi (RET-08) | 5 parallel bekor qilish | 5/5 o'tdi, qoldiq 99→104, 5 `QAYTARISH` yozuvi | 1/5 o'tdi, 1 yozuv |
| Ko'chirish qoldiqni ikkilantirardi (RET-06) | 8 parallel qabul | 4/8 muvaffaqiyatli (kutilgani 1) | 1/8 muvaffaqiyatli, 7/8 → 409 |
| Kassa smenasi yopishda "lost update" (POS-03) | 8 parallel yopish | ikkisi ham 200, biri ikkinchisini ezib yuborardi | 1/8 → 200, 7/8 → 409 |

Bulardan tashqari **uch ta maxfiylik teshigi** (`stock-movements` tannarxi,
`orders` ichidagi mijoz telefoni, dashboard `recent_orders` PII sizishi), bir
**soliq hisob-kitob xatosi** (chegirmada QQS 24 000 o'rniga 21 600 bo'lishi
kerak edi — oshirib ko'rsatilgan), bir **infratuzilma falokati** (toza
o'rnatish 215 xato bilan butunlay ishlamasligi) va audit jurnalining ba'zi
yozuvlarni **jim yo'qotishi** ham xuddi shu ko'rik zanjiri orqali topildi.

### Qabul qilingan va asoslangan qarorlar

Har bir topilma avtomatik "tuzatish" emas edi — ba'zi holatlarda boshlang'ich
tavsiyaning o'zi loyihaning boshqa qoidasiga zid edi:

- **SEC-01:** "`/auth/register`ni o'chirish" tavsiyasi `LOYIHA-BRIEF.md`dagi
  majburiy `/register` sahifasi bilan ziddiyat qildi → yechim: endpoint ochiq
  qoladi, lekin yangi hisob `is_active=false` bilan kutadi.
- **DAT-03:** global `SEQUENCE` yillik "qaytadan boshlash" qoidasini buzardi →
  yechim: yil bo'yicha hisoblagich jadvali + atomik UPSERT.
- **RET-01:** `from_unit_id/to_unit_id` juftlik modeli 3+ birlikda kombinatorika
  berardi → yechim: `base_unit_id` + bitta `factor_to_base`.
- **RET-08:** "manfiy to'lov yozuvi" `CHECK (amount>0)`ni buzardi → yechim:
  `payments.type` (`TOLOV`/`QAYTARISH`), `amount` doim musbat.

Bu to'rttasi — **kodga tegishdan oldin** hujjat darajasida tutilgan
nomuvofiqliklar. Ular `ACCEPTANCE.md` boshida alohida qayd etilgan.

### Yakuniy o'lchov (2026-11-15)

| Mezon | 4-bosqich oxiri | Ikkinchi evolyutsiya davri oxiri |
|---|---|---|
| Backend unit testlar | 43 | **175** |
| Backend e2e testlar | 14 | **278** |
| Frontend testlar | 29 | **186** |
| Ma'lumotlar bazasi jadvallari | 12 | **23** |
| SQL migratsiya fayllari | 3 | **25** |
| Integratsiya testi (`integratsiya-test.py`) | 37 | **174/174** (2 marta ketma-ket, toza bazada) |
| `binokor_db` demo ma'lumotlar | 48/18/96/374 | **48/18/109** (o'zgarmagan — barcha ishlar `binokor_test`da) |

Yakuniy jonli sinovda topilgan 9 qo'shimcha nuqson (`v_stock_consistency`,
`fiscal:retry`/`audit:prune` standalone ishga tushmasligi, flaky test, 7 ta
yo'qolgan FK indeksi, test bazasi ifloslanishi, va `seed.ts`dagi 2 nuqson —
shu jumladan `order_number_counters`ni to'ldirmagani, bu toza o'rnatishni
amalda buzgan) **hammasi tuzatildi va o'lchov bilan tasdiqlandi**
(`docs/NUQSONLAR-REGISTRI.md` 6-bo'lim).

### Ochiq qolgan, yashirilmagan cheklov

**Real fiskal operator bilan ulanish sinalmagan** (POS-05) — kod darajasida
`RealFiscalAdapter` yozilgan va soxta muvaffaqiyat qaytarmasligi tasdiqlangan,
fon-job (`fiscal:retry`) ham endi standalone ishlaydi va amalda sinalgan
(dublikat yubormasligi parallel progon bilan tasdiqlangan), lekin haqiqiy
operator (Multikassa/VirtualKassa) shartnomasi va API kaliti yo'qligi
sababli jonli tarmoqqa hech qachon ulanib ko'rilmagan. Bu —
`docs/ISHGA-TUSHIRISH.md`da ishga tushirish sharti sifatida ochiq qoldirilgan,
"bajarilgan" deb yozilmagan.

### Olingan xulosa

**Ko'rik — ishlab chiqarishning bir qismi, qo'shimcha bosqich emas.** Agar
har bir band faqat "ishchi yozdi → qabul qilindi" tartibida o'tganida, kamida
4 ta jiddiy poyga holati va 3 ta maxfiylik teshigi production'ga yetib borardi.
Nachalnik bosqichining o'zi — parallel yuklama bilan **faol sinash**, shunchaki
kodni o'qish emas — bu nuqsonlarni ochgan asosiy omil bo'ldi.

---

## 6-bosqich — Ko'p do'konlilik, ruxsatlar, superadmin va audit

**Davr:** 2026-11-15 → 2026-11-27 · **Hujjat:** `docs/ishlar/ACCEPTANCE-2.md` (33 vazifa)

### Talab va asosiy qaror

Yangi talab: bir tizimda bir nechta do'kon, ularni boshqaradigan superadmin, xodimlarga
alohida ruxsat va to'liq audit. Bu loyihadagi eng xavfli o'zgarish edi: bitta unutilgan
filtr boshqa do'konning ma'lumotini jimgina oshkor qiladi. Shu sabab izolyatsiya qatlamli
qilindi:

- `storeId` faqat tokendan aniqlanadi, mijoz so'rovidan olinmaydi;
- PostgreSQL **Row-Level Security** ikkinchi himoya chizig'i;
- servis darajasidagi filtr saqlanadi;
- ORM subscriber varianti rad etildi (`createQueryBuilder` so'rovlarini ko'rmaydi).

### Jarayonda topilgan jiddiy muammolar

| № | Muammo | Sabab | Yechim |
|---|---|---|---|
| 1 | RLS qoidalari yozilgan, lekin **hech qachon qo'llanmagan** (ishchi agent o'zi oshkor qildi) | Ilova `postgres` superuser bilan ulangan, u RLS ni chetlab o'tadi. Testlar faqat qoida borligini tekshirgan | Cheklangan `binokor_app` roli va **xatti-harakat** testlari: kontekstsiz 0 qator (11-24) |
| 2 | **E2E testlar haqiqiy bazaga yozib yubordi** (11-23) | `DB_NAME` berilmasa `.env` dagi haqiqiy baza ishlatilgan; himoya faqat izohda yozilgan | Himoya test konfiguratsiyasining o'ziga qo'yildi. Zaxira olinib ~11 400 sinov qatori o'chirildi, bitta haqiqiy sotuv saqlab qolindi |
| 3 | Toza o'rnatish yana buzildi | 3 yangi jadval `01-schema.sql` ga qo'shilmagan; darvoza faqat ogohlantirgan | Qo'shildi va bo'sh bazada sinaldi; tekshiruv FAIL darajasiga ko'tarildi |
| 4 | Sahifalarda qator takrorlanishi yoki yo'qolishi | Unikal bo'lmagan `ORDER BY` | Barqaror ikkinchi kalit (`addStableOrder`) |
| 5 | Modal oynada matn noto'g'ri maydonga yozilgan | Har renderda fokus birinchi maydonga qaytgan | Fokus effekti ajratildi |
| 6 | «Beqaror» deb hisoblangan test | Taxmin (parallel jarayon) noto'g'ri chiqdi; sabab testdagi vaqt chegarasi | O'lchab topildi va tuzatildi |

### Yakun (2026-11-27)

33/33 vazifa yopildi deb qayd etildi: backend unit 258, e2e 453, frontend 253. Keyinroq
ruxsatlar bo'limidagi bitta mezon amalda bajarilmagani aniqlandi (8-bosqich).

---

## 7-bosqich — Qoidalar bo'yicha qayta ko'rik

**Davr:** 2026-11-30 → 2026-12-01 · **Hujjatlar:** `STATE.md`, `docs/ARCHITECTURE.md`, `docs/DECISIONS.md`

Loyihaga yagona ish qoidalari kiritildi (alohida branch, kichik commitlar, review, tasdiqsiz
push yo'q) va butun dastur shu qoidalar bo'yicha qayta ko'rildi.

| Yo'nalish | Topilgan | Natija |
|---|---|---|
| Test bazasi | Qoldiqlardan shishgan baza; tezlik testi planner statistikasisiz sekinlashgan, ilgari timeout oshirib yashirilgan | Baza har yurishda qayta yaratiladi, timeout yamog'i olib tashlandi |
| **Tenant konteksti (kritik)** | Ulanishlar navbatida so'rov **boshqa so'rovning do'kon kontekstini** olgan: 30 parallel sotuvdan faqat 11–19 tasi o'tgan | Kontekst ulanish so'ralgan paytda biriktiriladi; regress testlari |
| Demo seed va parollar | RLS dan keyin `seed` ishlamay qolgan; parol repoda yozilgan | Himoya qo'shildi, parollar repodan olib tashlandi (git tarixida qolgani uchun almashtirilishi kerak) |
| Sahifalash | Ro'yxat qisqarganda bo'sh sahifa | `usePageClamp` |
| Sifat | Lint ogohlantirishlari | 0 |

Yakun: unit 283, e2e 453, frontend 256, integratsiya 174/174.

---

## 8-bosqich — Foydalanuvchi ruxsatlarini majburlash

**Davr:** 2026-12-01 · **Qarorlar:** ADR-9, ADR-10

### Kamchilik qanday topildi

Hujjatlardagi holatni kod bilan solishtirishda aniqlandi: superadmin xodimga ruxsat berishi
yoki olib qo'yishi mumkin edi, lekin bu **do'kon amallariga ta'sir qilmasdi**. Ruxsat
tekshiruvi faqat superadmin endpointlarida turgan. Testlar ruxsatlar ro'yxati o'zgarishini
tekshirgan, endpoint ochilishi yoki yopilishini esa yo'q.

### Yechim

1. Avval kamchilikni ko'rsatadigan, yiqiladigan testlar yozildi.
2. Almashtirishdan oldin ochilishi mumkin bo'lgan teshiklar yopildi: birovning yetkazmasi va
   kassa smenasini yopish, `users.manage` orqali ADMIN ga yetish, platforma kodlarini berish,
   superadminning do'kon kontekstiga kirishi.
3. 68 endpoint rol tekshiruvidan ruxsat tekshiruviga o'tkazildi. Mavjud rol testlari
   o'zgartirilmasdan o'tdi.
4. Interfeys (menyu, sahifa, tugma) effektiv ruxsatga ergashadigan qilindi.

### Ko'rik topgan narsalar

Avtomatik code review 8 ta topilma berdi, hammasi tuzatildi. Mustaqil `reviewer` agenti esa
yuqori darajali teshik topdi: `users.manage` olgan xodim ikkinchi do'konga ham biriktirilgan
hamkasbining parolini almashtirib, o'sha do'konga kira olardi. Test buni tasdiqladi (403
kutilganda 200 qaytdi), so'ng yopildi.

**Qabul qilingan xavf (ADR-10):** `users.manage` olgan sotuvchi omborchi hisobini boshqarib,
o'sha rol ruxsatlarini olishi mumkin. Qolgan ochiq bandlar `STATE.md` da.

### Yakuniy o'lchov

| Tekshiruv | Natija |
|---|---|
| Backend unit | 363 (ikki progon) |
| Backend e2e | 520 (uch progon) |
| Frontend | 527 (ikki progon) |
| Integratsiya | 174/174 |
| Lint va build | toza |

---

## 9-bosqich — Tarif, Payme obunasi va ABC tahlil (2026-12-18)

### Talab
Platformaga pul va muddat tushunchasini qo'shish: superadmin tariflarni boshqaradi, do'kon obunani Payme orqali to'laydi, muddat tugasa do'kon ma'lumotini yo'qotmasdan avtomatik cheklanadi; boshqaruv uchun ABC (Pareto) tahlil.

### Qaror va yechim
- ADR-15 (tariflar va limitlar), ADR-16 (Payme + cheklash), ADR-17 (ABC). Tafsilot: `docs/DECISIONS.md`.
- Payme protokoli rasmiy hujjatdan olindi; hujjatda aniq bo'lmagan joylar (Basic auth logini, qaytarish muddati) sozlanadigan yoki hujjatlangan tanlov sifatida qoldirildi.
- Ish bo'lingan: backend (tarif/Payme), backend (ABC), ikki frontend agenti, so'ng mustaqil reviewer.

### Jarayonda topilgan jiddiy muammolar
- **Deadlock:** Create bir tartibda (hisob-faktura → tranzaksiya), Perform/Cancel teskari tartibda qulflagan. Mavjud parallel testlar faqat bir xil metodlarni juftlagan edi, shuning uchun topilmagan; Create + Perform + Cancel testi eski tartibda yiqilishi tekshirildi.
- **Cheklash cron'ga bog'liq edi:** job ishlamasa muddati o'tgan do'kon ishlayveradi. Endi har so'rovda `period_end` tekshiriladi.
- **Limit teshiklari:** faqat uchta `create` tekshirilgan edi; ro'yxatdan o'tish, biriktirish va qayta faollashtirish aylanib o'tardi.
- **Sana 500:** `IsDateString` vaqtli qiymatni o'tkazib yuborib, servisda `RangeError` berdi.
- Integratsiya skriptining kutilgan jadval/FK soni (29/67) yangi migratsiyadan keyin eskirib, darvozani yiqitdi.

### Yakuniy o'lchov
| Tekshiruv | Natija |
|---|---|
| Backend unit (2 marta) | 709/709 |
| Backend e2e (3 marta) | 669/669 |
| Frontend vitest | 781/781 (gate 780 ×2 + do'kon ro'yxati belgisi testi) |
| Integratsiya | 174/174 (kutilgan jadval/FK soni 33/73 ga yangilangandan keyin) |
| tsc, lint, build, invariantlar | toza |

### Ochiq qolgan
Haqiqiy Payme kalitlari bilan sinov, `binokor_db` ga migratsiya 33, SMS/email eslatma, ko'p nusxali throttle, UI ni brauzerda qo'lda ko'rish.

---

## Umumiy xulosa

### Raqamlarda

| Ko'rsatkich | 4-bosqich oxiri | 5-bosqich oxiri | Hozir (8-bosqich) |
|---|---|---|---|
| Figma freymlar (talab: 5) | 14 | 14 | 14 |
| Frontend (talab: 5 sahifa) | 17 marshrut | 17 marshrut | **26 sahifa** |
| Backend modullar / endpointlar | 11 / 49 | aniq soni qayd etilmagan | **18 / 95** |
| Jadvallar (talab: 4) | 12 | 23 | **28** (62 FK) |
| SQL fayllar | 3 | 25 | **29** |
| Avtomatik testlar | 86 | 639 | **1410** |
| Integratsiya tekshiruvlari | 37 | 174 | 174 |
| Git | 6 ta teg bosqichi | commit qilinmagan edi | `main` da 50 dan ortiq commit, GitHub ga yuborilgan |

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

**6. "Hammasi yashil" — faqat bitta so'rov bilan sinalgan degani.** 5-bosqichda
(ikkinchi evolyutsiya davri) eng og'ir to'rt nuqson — qarz limiti, bekor qilish,
filiallararo ko'chirish, kassa smenasi yopish — barchasida kod **bitta so'rov
bilan sinalganda to'g'ri ishlardi** va mavjud testlar yashil edi. Ularning
hammasi faqat **parallel** (5-10 bir vaqtdagi) so'rov yuborilganda ochildi.
Xulosa: moliyaviy yoki qoldiqni o'zgartiradigan har bir operatsiya uchun kamida
bitta parallel-yuklama regress testi yozilishi shart — yagona-so'rov testi
qulflash xatolarini tamoman ko'rmaydi.

**7. Himoya yozilgani uning ishlayotganini bildirmaydi.** RLS qoidalari bor edi, strukturaviy
testlar yashil edi, lekin ulanish roli ularni chetlab o'tardi. Xavfsizlik testi qoida
borligini emas, **taqiqlangan so'rov haqiqatan rad etilishini** tekshirishi kerak.

**8. Hujjatdagi ogohlantirish himoya emas.** «Testlar faqat test bazasida» degan izoh haqiqiy
bazaga yozilishining oldini olmadi. Himoya buyruq yoki konfiguratsiyaning o'ziga qo'yilganda
ishlaydi.

**9. «Bajarildi» belgisi qabul mezoni bajarilganini kafolatlamaydi.** Ruxsatlar bo'limi yopilgan
deb turgan holda asosiy talab ishlamagan, chunki test natijani emas, oraliq ro'yxatni
tekshirgan. Test foydalanuvchi ko'radigan ta'sirni o'lchashi kerak.

**10. Yangi imkoniyat eski taxminlarni buzadi.** «Bu endpointga faqat omborchi kiradi» degan
taxminga qurilgan tekshiruvlar ruxsat berish ishlagan zahoti teshikka aylanishi mumkin edi.
Cheklov «kimni taqiqlash» emas, **«kimga ruxsat»** ko'rinishida yozilishi kerak.

<div align="center">

# BINOKOR

### Qurilish materiallarini sotish va ombor hisobini yuritish web ilovasi

**Toshkent axborot texnologiyalari universiteti**
Dasturiy ta'minot qurilmasi va evolyutsiyasi · 4-kurs, 7-semestr · Amaliyot loyihasi

Alimboyev Jayxun

</div>

---

## Loyiha haqida

BINOKOR — qurilish materiallari savdosi bilan shug'ullanadigan korxona uchun web ERP tizimi.
Tizim bir vaqtning o'zida uchta vazifani hal qiladi:

1. **Savdo** — mijozga mahsulot sotish, chegirma qo'llash, to'lovni qabul qilish va chek chiqarish
2. **Ombor hisobi** — bir nechta ombor bo'yicha qoldiqlarni real vaqtda yuritish, kirim/chiqim
   harakatlarini jurnalga yozish, kritik qoldiq haqida ogohlantirish
3. **Tahlil** — sotuv dinamikasi, eng ko'p sotilgan mahsulotlar, mijozlar qarzi va foyda hisoboti

Asosiy biznes-qoida: **sotuv va ombor qoldig'i hech qachon bir-biridan ajralmaydi.** Har bir
sotuv bitta tranzaksiya ichida qoldiqni kamaytiradi va harakat jurnaliga yozuv qo'shadi;
qoldiq yetmasa sotuv umuman yaratilmaydi.

---

## Texnologiyalar

| Qatlam | Texnologiya |
|---|---|
| Dizayn | Figma · design tokens · komponentlar kutubxonasi |
| Frontend | React 19 · TypeScript · Vite · TailwindCSS · React Router · TanStack Query |
| Backend | NestJS 11 · TypeScript · TypeORM · Passport JWT · Swagger |
| Ma'lumotlar bazasi | PostgreSQL 18 |
| Test | Jest (unit + e2e) · Vitest + React Testing Library |

---

## Bosqichlar

| № | Bosqich | Papka | Holat |
|---|---|---|---|
| 1 | Figma — dastur dizaynini yaratish | [`01-figma-dizayn/`](01-figma-dizayn/) · [Figma fayl](https://www.figma.com/design/RDLUP8qD7nnQtGKgOEptET) | ✅ **tugallandi** (`v0.1-figma`) |
| 2 | Frontend — foydalanuvchi interfeysi | [`02-frontend/`](02-frontend/) | ✅ **tugallandi** (`v0.2-frontend`) |
| 3 | Backend — server qismi | [`03-backend/`](03-backend/) | ✅ **tugallandi** (`v0.3-backend`) |
| 4 | Ma'lumotlar bazasi va integratsiya | [`04-database/`](04-database/) | ✅ **tugallandi** (`v1.0-integratsiya`) |

> Har bir bosqich o'zidan oldingisining qabul mezonlaridan to'liq o'tgandan keyin boshlanadi.

---

## Minimal talablarning bajarilishi

| Talab | Minimal | Loyihada (4-bosqich oxiri) |
|---|---|---|
| Figma — sahifa dizayni | 5 ta | **14 ta freym**, 13 tasi Figma faylida ✅ |
| Frontend — ishlaydigan sahifa | 5 ta | **17 ta marshrut** ✅ |
| Backend — API, CRUD, autentifikatsiya | bor | **11 modul, 49 endpoint**, JWT + rolli ruxsat ✅ |
| Ma'lumotlar bazasi — bog'langan jadval | 4 ta | **12 ta jadval**, 17 FK ✅ |
| Integratsiya | to'liq | Frontend → REST API → PostgreSQL ✅ |
| Testlash | asosiy funksiyalar | **86 avtomatik + 37 integratsiya** ✅ |

> **2-evolyutsiya bosqichi (2026-10-27 → 2026-11-15):** 4-bosqich qabulidan keyin
> loyiha yana 25 ta qo'shimcha vazifa (xavfsizlik, ma'lumot/algoritm, savdo
> jarayonlari, POS/fiskal — `PROBLEM_FIX_27_10_2026.md`) bo'yicha ko'p-agentli
> ko'rik jarayonidan o'tdi. Hozirgi (yakuniy) holat:
>
> | Ko'rsatkich | 4-bosqich oxiri | Hozir |
> |---|---|---|
> | Ma'lumotlar bazasi jadvallari | 12 | **23** |
> | SQL migratsiya fayllari | 3 (`01`-`03`) | **25** (`01`-`25`) |
> | Backend modullari | 11 | **17** (+ `audit-logs`, `supplies`, `warehouse-transfers`, `cash-shifts`, `fiscal`, `shop-config` va boshqalar) |
> | Backend unit testlar | 43 | **175** |
> | Backend e2e testlar | 14 | **278** |
> | Frontend testlar | 29 | **186** |
> | Integratsiya testi (`integratsiya-test.py`) | 37 | **174/174** (2 marta ketma-ket, toza bazada) |
>
> Batafsil: `PROBLEM_FIX_27_10_2026.md` (25 vazifaning har biri qanday bajarilgani
> va qaysi test tasdiqlagani), `docs/NUQSONLAR-REGISTRI.md` (ko'rik jarayonida
> topilgan real nuqsonlar — poyga holatlari, maxfiylik teshiklari, soliq xatosi),
> `docs/ISHGA-TUSHIRISH.md` (production checklist), `docs/KELGUSI-BOSQICH.md`
> (ACCEPTANCE talab qilmagan, lekin aniqlangan backlog).

---

## Noldan o'rnatish (amalda sinalgan ketma-ketlik)

> SXEMA bo'limida (2026-11-15) `01-schema.sql` boshidagi `search_path` nuqsoni
> tuzatilgan (qarang: `docs/NUQSONLAR-REGISTRI.md` 4.1-band) — quyidagi retsept
> shu tuzatilgan fayl bilan **0 xato** ishlaganligi yangi `binokor_sxema_sinov`
> bazasida tasdiqlangan.

```bash
# 1) Baza yaratish
createdb -h 127.0.0.1 -U postgres binokor_db

# 2) Sxema, indeks, ko'rinish — toza o'rnatish uchun shu uch fayl YETARLI.
#    `app_password` — ilova ulanadigan cheklangan `binokor_app` roli paroli
#    (repoda saqlanmaydi; xuddi shu qiymat .env dagi DB_APP_PASSWORD ga yoziladi).
psql -h 127.0.0.1 -U postgres -d binokor_db -v app_password="${APP_PASSWORD:?APP_PASSWORD ni o'rnating}" -f 04-database/sql/01-schema.sql
psql -h 127.0.0.1 -U postgres -d binokor_db -f 04-database/sql/02-indexes.sql
psql -h 127.0.0.1 -U postgres -d binokor_db -f 04-database/sql/03-views.sql

# 3) 04..29 raqamli fayllar FAQAT mavjud (eski) o'rnatishni yangilash uchun;
#    ularning mazmuni 01-03 ga jamlangan, toza bazaga qayta qo'llanmaydi.

# 4) Backend
cd 03-backend
cp .env.example .env   # DB parolingizni va boshqa qiymatlarni to'ldiring
npm install
npm run build
npm run seed -- --force   # demo ma'lumotlar: 48 mahsulot / 18 mijoz / 109 sotuv
#   Bazada ma'lumot bo'lsa rad etiladi; ataylab o'chirish: --force --wipe=<baza nomi>

# 5) Frontend
cd ../02-frontend
cp .env.example .env   # VITE_USE_MOCK=false — real backendga ulanish
npm install
npm run dev
```

Tekshirish: repo ildizida `./tekshiruvlar.sh` (testlar `binokor_test` da yuritiladi). Production uchun qo'shimcha qadamlar
`docs/ISHGA-TUSHIRISH.md`da.

---

## Tekshiruv darvozasi

Har bir bo'lim oxirida qo'lda yurgiziladigan bir xil tekshiruvlar (tsc, lint, unit,
e2e, build, strukturaviy invariantlar, integratsiya skripti) **bitta buyruq**qa
jamlangan — repo ildizidagi `tekshiruvlar.sh`:

```bash
./tekshiruvlar.sh                    # standart: unit x2, e2e x3, frontend x2, buildlar, struktura
./tekshiruvlar.sh --bazani-saqla     # binokor_test ni qayta yaratmaydi (standart: har yurishda toza)
./tekshiruvlar.sh --tez              # tezkor: faqat statik tahlil + har testdan bir progon
./tekshiruvlar.sh --integratsiya 2   # + 04-database/testlar/integratsiya-test.py 2 marta
./tekshiruvlar.sh --yordam           # barcha bayroqlar
```

Nimani tekshiradi: backend `tsc --noEmit`/lint, frontend `tsc -b`/lint, backend
unit va e2e testlar (`binokor_test`da, ketma-ket bir necha marta — flaky holatlarni
ushlash uchun), frontend `vitest`, ikkala build, hamda strukturaviy invariantlar
(`store_id`/RLS mosligi, indekssiz tashqi kalit yo'qligi, test fayllarida
`.skip`/`.only` yo'qligi, prod buildda MSW yo'qligi, migratsiya raqamlari
uzluksizligi, `ALL_ENTITIES` ro'yxati mosligi, `binokor_db` qator sonlari) — **faqat
o'qish**, `binokor_db`ga hech narsa yozilmaydi. Oxirida ✅/❌ jadval va umumiy
`PASS`/`FAIL` (chiqish kodi 0/1) chiqadi.

---

## Hujjatlar

- [`PROBLEM_FIX_27_10_2026.md`](PROBLEM_FIX_27_10_2026.md) — 25 ta SEC/DAT/RET/POS/SYS
  vazifasining **holati, qanday bajarilgani va qaysi test tasdiqlagani**
- [`docs/NUQSONLAR-REGISTRI.md`](docs/NUQSONLAR-REGISTRI.md) — ko'rik jarayonida
  topilgan real nuqsonlar (maxfiylik teshiklari, poyga holatlari, soliq xatosi) —
  qanday topilgani va o'lchangan dalili bilan
- [`docs/ISHGA-TUSHIRISH.md`](docs/ISHGA-TUSHIRISH.md) — production'ga chiqarish checklisti
- [`docs/KELGUSI-BOSQICH.md`](docs/KELGUSI-BOSQICH.md) — ACCEPTANCE talab qilmagan,
  lekin aniqlangan backlog
- [`docs/tahlil/00-XULOSA-VA-YOL-XARITASI.md`](docs/tahlil/00-XULOSA-VA-YOL-XARITASI.md) —
  **bozor va mahsulot tahlili:** tizim real do'konda ishlaydimi, nima yetishmaydi,
  qanday ketma-ketlikda rivojlantirish kerak (2026-10-17 holatiga — keyin ko'p
  band bajarilgan, hujjat boshida yangilanish eslatmasi bor)

- [`docs/LOYIHA-BRIEF.md`](docs/LOYIHA-BRIEF.md) — **texnik topshiriq va yagona haqiqat manbasi**:
  ma'lumotlar modeli, biznes-qoidalar, API shartnomasi, dizayn tokenlari, demo ma'lumotlar
- [`01-figma-dizayn/DESIGN-SYSTEM.md`](01-figma-dizayn/DESIGN-SYSTEM.md) — dizayn tizimi
- [`01-figma-dizayn/README.md`](01-figma-dizayn/README.md) — Figma'ga import qilish qo'llanmasi

---

## Loyiha evolyutsiyasi

Loyihaning dastlabki prototipdan yakuniy ishlaydigan versiyagacha bo'lgan yo'li Git tarixida
qayd etilgan. Teglar bosqichlarga mos keladi:

```
v0.1-figma  →  v0.2-frontend  →  v0.3-backend  →  v1.0-integratsiya  →  v1.1-sifat  →  v1.2-tuzatish
```

`v1.2-tuzatish`dan keyingi **25 ta SEC/DAT/RET/POS/SYS vazifasi** (xavfsizlik,
ma'lumot/algoritm, savdo jarayonlari, POS/fiskal — `PROBLEM_FIX_27_10_2026.md`)
loyiha qoidasiga ko'ra ("Git commit/push qilinmaydi — hamma narsa ishchi
daraxtda qoladi", `docs/ishlar/HOLAT.md`) **hali commit qilinmagan**, faqat
ishchi daraxtda mavjud. `git status`da ko'p fayl `M` (modified) sifatida
ko'rinishi shu sababdan — bu holat o'zgarmaguncha yangi teg qo'yilmaydi.

Har bir bosqichda nima o'zgargani va nima uchun shunday qaror qabul qilingani
`docs/EVOLYUTSIYA-HISOBOTI.md` faylida yozib boriladi (3-bosqichdan keyingi
ikkinchi evolyutsiya davri ham o'sha faylga qo'shilgan).

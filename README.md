<div align="center">

# BINOKOR

### Qurilish materiallarini sotish va ombor hisobini yuritish web ilovasi

**Toshkent axborot texnologiyalari universiteti**
Dasturiy ta'minot qurilmasi va evolyutsiyasi · 4-kurs, 7-semestr · Amaliyot loyihasi

Alimboyev Jayxun

</div>

---

## Loyiha haqida

BINOKOR — qurilish materiallari savdosi bilan shug'ullanadigan korxonalar uchun ko'p-do'konli
web ERP/POS tizimi. Asosiy vazifalari:

1. **Savdo** — ko'p birlikda sotish, mijozga qarab narx darajasi, nasiya limiti, kassa smenasi, chek
2. **Ombor hisobi** — bir nechta ombor bo'yicha qoldiq, kirim/chiqim jurnali, filiallararo
   ko'chirish, ta'minotchi fakturalari va qarzi
3. **Tahlil** — sotuv dinamikasi, eng ko'p sotilgan mahsulotlar, mijoz qarzi va foyda hisoboti
4. **Boshqaruv** — bir nechta do'kon, xodimlar, ruxsatlar va audit jurnali (superadmin paneli)

Asosiy biznes-qoida: **sotuv va ombor qoldig'i hech qachon bir-biridan ajralmaydi.** Har bir
sotuv bitta tranzaksiya ichida qoldiqni kamaytiradi va harakat jurnaliga yozuv qo'shadi;
qoldiq yetmasa sotuv umuman yaratilmaydi.

---

## Texnologiyalar

| Qatlam | Texnologiya |
|---|---|
| Dizayn | Figma · design tokens · komponentlar kutubxonasi |
| Frontend | React 19 · TypeScript · Vite 8 · TailwindCSS 4 · React Router 7 · TanStack Query 5 · Zustand |
| Backend | NestJS 12 · TypeScript · TypeORM · Passport JWT · Swagger |
| Ma'lumotlar bazasi | PostgreSQL 18 (Row-Level Security) |
| Test | Vitest (backend unit + e2e, frontend) · Supertest · React Testing Library · Python integratsiya skripti |

---

## Bosqichlar

| № | Bosqich | Davr (2026) | Holat |
|---|---|---|---|
| 1 | Figma dizayni — [`01-figma-dizayn/`](01-figma-dizayn/) · [Figma fayl](https://www.figma.com/design/RDLUP8qD7nnQtGKgOEptET) | oktyabr | ✅ `v0.1-figma` |
| 2 | Frontend — [`02-frontend/`](02-frontend/) | oktyabr | ✅ `v0.2-frontend` |
| 3 | Backend — [`03-backend/`](03-backend/) | oktyabr | ✅ `v0.3-backend` |
| 4 | Ma'lumotlar bazasi va integratsiya — [`04-database/`](04-database/) | oktyabr | ✅ `v1.0-integratsiya` |
| 5 | 25 ta vazifa: xavfsizlik, ma'lumot, savdo, kassa/fiskal | 27.10 – 15.11 | 🟡 24/25, fiskal operator ulanmagan |
| 6 | Ko'p do'konlilik, RLS, ruxsatlar, superadmin, audit | 15.11 – 27.11 | ✅ |
| 7 | Qoidalar bo'yicha qayta ko'rik, tenant xatosini tuzatish | 30.11 – 01.12 | ✅ |
| 8 | Foydalanuvchi ruxsatlarini majburlash | 01.12 | ✅ |

Har bir bosqich tafsiloti: [`docs/EVOLYUTSIYA-HISOBOTI.md`](docs/EVOLYUTSIYA-HISOBOTI.md).

---

## Minimal talablarning bajarilishi

| Talab | Minimal | 4-bosqich oxiri | Hozir (01.12.2026) |
|---|---|---|---|
| Figma — sahifa dizayni | 5 ta | 14 freym | 14 freym |
| Frontend — ishlaydigan sahifa | 5 ta | 17 marshrut | **26 sahifa** |
| Backend — API, CRUD, autentifikatsiya | bor | 11 modul, 49 endpoint | **18 modul, 95 endpoint** |
| Ma'lumotlar bazasi — bog'langan jadval | 4 ta | 12 jadval, 17 FK | **28 jadval, 62 FK**, 7 VIEW |
| Integratsiya | to'liq | ✅ | Frontend → REST API → PostgreSQL ✅ |
| Avtomatik testlar | asosiy | 86 | **1410** (backend unit 363, e2e 520, frontend 527) |
| Integratsiya tekshiruvlari | — | 37 | **174** |

---

## Rollar va ruxsatlar

| Rol | Standart vazifasi |
|---|---|
| `ADMIN` | Do'kon ichida to'liq boshqaruv, xodimlar |
| `MENEJER` | Mahsulot, ta'minotchi, sotuv, hisobotlar |
| `OMBORCHI` | Ombor kirim/chiqim, ko'chirish, yetkazib berish |
| `SOTUVCHI` | Sotuv, mijozlar, kassa smenasi |
| `SUPERADMIN` | Do'konlardan tashqarida: do'kon, xodim, ruxsat va audit |

- Rol **standart ruxsatlarni** beradi. Superadmin bitta xodimga ruxsat qo'shishi yoki olib
  qo'yishi mumkin; o'zgarish keyingi so'rovdanoq kuchga kiradi, menyu va tugmalar ham moslashadi.
- Do'konlar bir-biridan ikki qatlamda ajratilgan: servisdagi `store_id` filtri va PostgreSQL RLS.
- Narx, mijoz kontakti va moliyaviy ko'rsatkichlarni yashirish rolga bog'liq bo'lib qoladi.
- Qabul qilingan cheklovlar: [`docs/DECISIONS.md`](docs/DECISIONS.md) (ADR-9, ADR-10).

---

## Noldan o'rnatish

Kerak: Node.js 24, npm, PostgreSQL 18. Buyruqlar repo ildizidan boshlanadi.

**1) Baza.** Toza o'rnatish uchun uch fayl yetarli. `APP_PASSWORD` — ilova ulanadigan cheklangan
`binokor_app` roli paroli (repoda saqlanmaydi).

```bash
createdb -h 127.0.0.1 -U postgres binokor_db
psql -h 127.0.0.1 -U postgres -d binokor_db -v app_password="${APP_PASSWORD:?APP_PASSWORD ni o'rnating}" -f 04-database/sql/01-schema.sql
psql -h 127.0.0.1 -U postgres -d binokor_db -f 04-database/sql/02-indexes.sql
psql -h 127.0.0.1 -U postgres -d binokor_db -f 04-database/sql/03-views.sql
```

`04..29` raqamli fayllar **faqat eski o'rnatishni yangilash** uchun; toza bazaga qo'llanmaydi.

**2) Backend.**

```bash
cd 03-backend
cp .env.example .env
npm install
npm run build
npm run seed -- --force
npm run start:dev
```

`.env` da kamida shularni to'ldiring (`seed` dan oldin):

| O'zgaruvchi | Qiymat |
|---|---|
| `DB_USER`, `DB_PASSWORD` | baza egasi (migratsiya va seed uchun) |
| `DB_APP_USER` | `binokor_app` |
| `DB_APP_PASSWORD` | 1-qadamdagi `APP_PASSWORD` |
| `JWT_SECRET`, `JWT_REFRESH_SECRET` | `openssl rand -base64 48` |

> ⚠️ `DB_APP_USER` bo'sh qolsa ilova baza egasi bilan ulanadi va **RLS jimgina chetlab o'tiladi**.

`seed` demo ma'lumot yaratadi: 48 mahsulot, 19 mijoz, 96 sotuv, 3 ombor. Bazada ma'lumot bo'lsa
rad etiladi; ataylab o'chirib qayta yozish: `--force --wipe=<baza nomi>`.

API: <http://localhost:3000/api/v1> · Swagger: <http://localhost:3000/api/docs>

**3) Frontend** (ikkinchi terminalda).

```bash
cd 02-frontend
cp .env.example .env
npm install
npm run dev
```

`.env` da `VITE_USE_MOCK=false` bo'lsa real backendga ulanadi. Manzil: <http://localhost:5173>.

**Demo hisoblar:** `admin@binokor.uz`, `menejer@binokor.uz`, `omborchi@binokor.uz`,
`sotuvchi@binokor.uz`. Demo parol [`02-frontend/README.md`](02-frontend/README.md) da; u faqat
sinov uchun, serverga chiqarishda almashtiring.

**4) Birinchi superadmin.** `seed` superadmin yaratmaydi, panel orqali esa uni faqat boshqa
superadmin yarata oladi. Shuning uchun birinchisi bir marta tayinlanadi: `/register`
sahifasida yangi hisob oching, so'ng (email o'rniga o'zingiznikini yozing):

```bash
cd 03-backend && npm run build && npm run superadmin:promote -- egasi@example.com
```

Skript hisobni SUPERADMIN qiladi va uni barcha do'konlardan ajratadi (biriktirilgan qolsa, o'sha
do'kon ADMINi bu hisobni o'zgartira olardi); ikkalasi bitta tranzaksiyada. Qayta kirgach panel
`/superadmin` da ochiladi.

Production uchun qo'shimcha qadamlar: [`docs/ISHGA-TUSHIRISH.md`](docs/ISHGA-TUSHIRISH.md).

---

## Docker bilan ishga tushirish

Baza, backend va frontend uchta konteynerda ([`docker-compose.yml`](docker-compose.yml)). Maxfiy
qiymatlarning standarti yo'q: biri yetishmasa `docker compose` xabar bilan to'xtaydi.

```bash
export DB_PASSWORD="..." APP_DB_PASSWORD="..."
export JWT_SECRET="$(openssl rand -base64 48)" JWT_REFRESH_SECRET="$(openssl rand -base64 48)"
docker compose up --build
```

Ilova <http://localhost:8080> da (port `WEB_PORT`, brauzer manzili `CORS_ORIGIN` bilan mos bo'lsin).
Baza faqat birinchi ishga tushishda yaratiladi (`01–03` fayllar, `04-database/docker-init.sh`),
backend esa `NODE_ENV=production` bilan ishlaydi, shuning uchun demo ma'lumot yo'q va ro'yxatdan
o'tgan hisob ADMIN tasdig'ini kutadi. Birinchi superadmin:

```bash
docker compose exec backend node dist/database/promote-superadmin.js egasi@example.com
```

Skript `DB_APP_USER` orqali ulanadi, shuning uchun konteynerda qo'shimcha sozlash kerak emas.
Konteynerlar `NODE_ENV=production` bilan ishlagani uchun [`docs/ISHGA-TUSHIRISH.md`](docs/ISHGA-TUSHIRISH.md)
dagi do'kon rekvizitlari va fiskal sozlamalar hamon kerak.

GitHub Actions ([`.github/workflows/ci.yml`](.github/workflows/ci.yml)) har `push` va pull request
da darvozaning asosiy bosqichlarini yuritadi: frontend (tip, lint, test, build) va backend (tip, lint,
build, unit, e2e, PostgreSQL 18 bilan). `binokor_db` ni solishtiruvchi invariantlar va integratsiya
skripti faqat mahalliy darvozada qoladi.

---

## Tekshiruv darvozasi

Statik tahlil, testlar, buildlar, strukturaviy invariantlar va integratsiya bitta buyruqda:

```bash
./tekshiruvlar.sh                    # standart: unit x2, e2e x3, frontend x2, buildlar, struktura
./tekshiruvlar.sh --integratsiya 1   # + Python integratsiya skripti
./tekshiruvlar.sh --tez              # tezkor: statik tahlil + har testdan bir progon
./tekshiruvlar.sh --yordam           # barcha bayroqlar
```

- Testlar faqat `binokor_test` da yuritiladi; darvoza uni har safar qayta yaratadi
  (`--bazani-saqla` bilan saqlanadi).
- `binokor_db` dan faqat o'qiladi: mahsulot/mijoz/sotuv/to'lov soni tekshiriladi. Standart qiymat
  muallif bazasiga mos, boshqa o'rnatishda `--db-kutilgan "a/b/c/d"` bering.
- `--integratsiya` uchun 3000-port bo'sh bo'lishi kerak.

---

## Hozirgi cheklovlar

- Real fiskal operator ulanmagan: kod tayyor, shartnoma va kalit yo'q.
- Serverga chiqarilmagan. Docker (`docker-compose.yml`) va GitHub Actions CI bor, lekin CI hali GitHub da yuritilmagan; HTTPS/domen va zaxira nusxa qo'lda sozlanadi.
- Qisman qaytarish, inventarizatsiya, elektron hisob-faktura va onlayn to'lov yo'q
  ([`docs/KELGUSI-BOSQICH.md`](docs/KELGUSI-BOSQICH.md)).
- Ruxsatlar bo'yicha ochiq bandlar va ma'lum muammolar: [`STATE.md`](STATE.md).

---

## Hujjatlar

| Hujjat | Mazmun |
|---|---|
| [`docs/LOYIHA-BRIEF.md`](docs/LOYIHA-BRIEF.md) | Boshlang'ich texnik topshiriq: model, biznes-qoidalar, API, dizayn tokenlari |
| [`docs/ARCHITECTURE.md`](docs/ARCHITECTURE.md) · [`docs/DECISIONS.md`](docs/DECISIONS.md) | Hozirgi arxitektura va qarorlar |
| [`STATE.md`](STATE.md) | Joriy holat, keyingi qadamlar |
| [`docs/EVOLYUTSIYA-HISOBOTI.md`](docs/EVOLYUTSIYA-HISOBOTI.md) | Loyiha evolyutsiyasi |
| [`PROBLEM_FIX_27_10_2026.md`](PROBLEM_FIX_27_10_2026.md) | 25 ta vazifaning holati va tasdiqlovchi testlari |
| [`docs/ishlar/`](docs/ishlar/) | Qabul mezonlari, spetsifikatsiyalar, ish tarixi |
| [`docs/NUQSONLAR-REGISTRI.md`](docs/NUQSONLAR-REGISTRI.md) | Ko'riklarda topilgan nuqsonlar |
| [`docs/ISHGA-TUSHIRISH.md`](docs/ISHGA-TUSHIRISH.md) · [`docs/KELGUSI-BOSQICH.md`](docs/KELGUSI-BOSQICH.md) | Production ro'yxati va backlog |
| [`docs/tahlil/`](docs/tahlil/00-XULOSA-VA-YOL-XARITASI.md) | Bozor, mahsulot va qonunchilik tahlili |
| [`01-figma-dizayn/`](01-figma-dizayn/README.md) | Dizayn tizimi va Figma import qo'llanmasi |

---

## Versiyalar

Teglar dastlabki bosqichlarni belgilaydi:

```
v0.1-figma → v0.2-frontend → v0.3-backend → v1.0-integratsiya → v1.1-sifat → v1.2-tuzatish
```

Keyingi bosqichlar (5–8) `main` branchida teglarsiz commit qilingan.

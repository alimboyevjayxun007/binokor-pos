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

| Talab | Minimal | Loyihada |
|---|---|---|
| Figma — sahifa dizayni | 5 ta | **14 ta freym**, 13 tasi Figma faylida ✅ |
| Frontend — ishlaydigan sahifa | 5 ta | **17 ta marshrut** ✅ |
| Backend — API, CRUD, autentifikatsiya | bor | **11 modul, 49 endpoint**, JWT + rolli ruxsat ✅ |
| Ma'lumotlar bazasi — bog'langan jadval | 4 ta | **12 ta jadval**, 17 FK ✅ |
| Integratsiya | to'liq | Frontend → REST API → PostgreSQL ✅ |
| Testlash | asosiy funksiyalar | **86 avtomatik + 37 integratsiya** ✅ |

---

## Hujjatlar

- [`docs/tahlil/00-XULOSA-VA-YOL-XARITASI.md`](docs/tahlil/00-XULOSA-VA-YOL-XARITASI.md) —
  **bozor va mahsulot tahlili:** tizim real do'konda ishlaydimi, nima yetishmaydi,
  qanday ketma-ketlikda rivojlantirish kerak

- [`docs/LOYIHA-BRIEF.md`](docs/LOYIHA-BRIEF.md) — **texnik topshiriq va yagona haqiqat manbasi**:
  ma'lumotlar modeli, biznes-qoidalar, API shartnomasi, dizayn tokenlari, demo ma'lumotlar
- [`01-figma-dizayn/DESIGN-SYSTEM.md`](01-figma-dizayn/DESIGN-SYSTEM.md) — dizayn tizimi
- [`01-figma-dizayn/README.md`](01-figma-dizayn/README.md) — Figma'ga import qilish qo'llanmasi

---

## Loyiha evolyutsiyasi

Loyihaning dastlabki prototipdan yakuniy ishlaydigan versiyagacha bo'lgan yo'li Git tarixida
qayd etilgan. Teglar bosqichlarga mos keladi:

```
v0.1-figma  →  v0.2-frontend  →  v0.3-backend  →  v1.0-integratsiya
```

Har bir bosqichda nima o'zgargani va nima uchun shunday qaror qabul qilingani
`docs/EVOLYUTSIYA-HISOBOTI.md` faylida yozib boriladi.

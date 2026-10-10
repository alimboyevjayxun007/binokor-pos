# 2-bosqich — Frontend

> **Mavzu:** Qurilish materiallarini sotish va ombor hisobini yuritish web ilovasi (BINOKOR)
> **Maqsad:** 1-bosqichdagi Figma dizayni asosida ishlaydigan, moslashuvchan (responsive)
> React interfeysini qurish.

---

## Texnologiyalar

| Qatlam | Tanlov | Nega |
|---|---|---|
| Karkas | **React 19** + **TypeScript** (strict) | Talab bo'yicha `.tsx`; strict rejim tiplardagi xatoni kompilyatsiyada tutadi |
| Build | **Vite 8** | Tez HMR, `lazy()` bilan marshrut bo'yicha kod bo'lish |
| Marshrutlash | **React Router 7** | Ichma-ich (nested) layout va himoyalangan marshrutlar |
| Server holati | **TanStack Query 5** | Kesh, qayta so'rov, `invalidateQueries` bilan izchillik |
| Mahalliy holat | **Zustand** | Auth va toast uchun — Redux ortiqcha bo'lardi |
| Formalar | **React Hook Form** + **Zod** | Validatsiya sxemasi va TS tiplari bitta manbadan |
| Grafiklar | **Recharts** | Dashboard va hisobotlar uchun |
| Uslub | **1-bosqichdagi CSS** + **TailwindCSS 4** | Quyida tushuntirilgan |
| Mock API | **MSW 2** | Backend 3-bosqichda yoziladi |

---

## Ishga tushirish

```bash
cd 02-frontend && npm install && npm run dev
```

Brauzerda: <http://localhost:5173> · Demo hisob: `admin@binokor.uz` / `Parol123!`

| Buyruq | Vazifa |
|---|---|
| `npm run dev` | Ishlab chiqish serveri (mock API bilan) |
| `npm run build` | TypeScript tekshiruvi + ishlab chiqarish uchun yig'ish |
| `npm run preview` | Yig'ilgan versiyani ko'rish |
| `npm run lint` | Kod tekshiruvi (oxlint) |
| `npm run test` | Vitest testlari |

---

## Dizayn bilan bog'liqlik — eng muhim qaror

Odatda dizayndan kodga o'tishda ranglar va o'lchamlar qo'lda ko'chiriladi va vaqt o'tib
maket bilan dastur bir-biridan uzoqlashadi. Bu loyihada bunday bo'lmasligi uchun
**1-bosqichdagi CSS fayllar jismonan ko'chirildi**:

```
01-figma-dizayn/tokens/tokens.css   →  02-frontend/src/styles/tokens.css
01-figma-dizayn/frames/_shell.css   →  02-frontend/src/styles/shell.css
01-figma-dizayn/frames/01,02-*.html →  02-frontend/src/styles/auth.css
   (maketlardagi <style> bloklari yig'ib olingan)
```

Shu sababli tugma, jadval, badge va karta **aynan maketdagidek** ko'rinadi — chunki
ularning uslubi aynan o'sha fayldan keladi.

TailwindCSS esa faqat **joylashuv** uchun ishlatiladi (`grid`, `flex`, `gap-5`,
`lg:grid-cols-2`, `hidden`). Komponent ko'rinishi uchun emas. Shu ikkisi aralashib
ketmasligi uchun tokenlar Tailwind temasiga ham e'lon qilingan (`src/index.css`).

**Qo'shilgan narsa:** maketda bo'lmagan **responsiv qatlam**. Freymlar 1440×1024 qat'iy
o'lchamda edi; ishlaydigan ilovada esa:

| Ekran | Sidebar | Jadval | Boshqa |
|---|---|---|---|
| > 1280px | to'liq, 260px | normal | — |
| 1024–1280px | faqat ikonkalar, 72px | normal | yorliqlar yashirinadi |
| < 1024px | chetdan chiqadigan panel (drawer) | normal | topbar'da menyu tugmasi |
| < 768px | drawer | gorizontal aylanadi | filtrlar ustunga tushadi |
| < 480px | drawer | gorizontal aylanadi | qidiruv yashirinadi, tugmalar faqat ikonka |

---

## Papka tuzilmasi

```
src/
├── app/                  Ilova karkasi
│   ├── router.tsx           17 marshrut, lazy yuklash
│   ├── guards.tsx           RequireAuth / RequireGuest / RequireRole
│   ├── providers.tsx        QueryClient + sessiyani tiklash
│   └── layouts/             AppLayout (sidebar+topbar), AuthLayout (split-screen)
├── shared/               Butun ilova bo'ylab ishlatiladigan qism
│   ├── types/domain.ts      12 jadval tiplari + o'zbekcha yorliqlar va badge xaritasi
│   ├── lib/                 api · format · queryKeys · cn
│   └── ui/                  30+ komponent (Button, Form, Table, Modal, KpiCard...)
├── features/             Har bir bo'lim o'z papkasida
│   ├── auth/  dashboard/  products/  warehouse/
│   ├── orders/  customers/  suppliers/  categories/
│   └── users/  reports/  profile/
├── mocks/                MSW mock API (2-bosqich uchun)
│   ├── db.ts                seed ma'lumotlar
│   ├── handlers.ts          brief 6-bo'limidagi API shartnomasi
│   └── browser.ts
└── styles/               tokens.css · shell.css · auth.css
```

---

## Marshrutlar (17 ta)

| Marshrut | Sahifa | Ruxsat |
|---|---|---|
| `/login` · `/register` | Kirish · Ro'yxatdan o'tish | faqat mehmon |
| `/` | Boshqaruv paneli | hamma |
| `/products` · `/products/:id` | Mahsulotlar · Tafsilot | hamma |
| `/warehouse` · `/warehouse/movements` | Qoldiqlar · Kirim/Chiqim | hamma |
| `/orders` · `/orders/new` · `/orders/:id` | Sotuvlar · Yangi sotuv · Tafsilot | hamma |
| `/customers` | Mijozlar | hamma |
| `/categories` · `/suppliers` · `/reports` | Kategoriyalar · Yetkazib beruvchilar · Hisobotlar | ADMIN, MENEJER |
| `/users` | Foydalanuvchilar | ADMIN |
| `/profile` | Profil va sozlamalar | hamma |
| `/404` | Topilmadi | hamma |

Minimal talab 5 ta ishlaydigan sahifa edi — **17 ta marshrut** tayyorlandi.

---

## Mock API — nega va qanday

Backend 3-bosqichda yoziladi, lekin frontend hozir ishlashi kerak. Shuning uchun
**MSW (Mock Service Worker)** ishlatildi: u brauzerda Service Worker sifatida
ishlab, `fetch`/`axios` so'rovlarini **tarmoq darajasida** ushlaydi.

Bu oddiy "fake data" dan farq qiladi: ilova kodida hech qanday `if (mock)` sharti yo'q.
Komponentlar haqiqiy HTTP so'rov yuboradi, javobni esa `src/mocks/handlers.ts` beradi —
brief 6-bo'limidagi shartnoma bo'yicha, haqiqiy status kodlari (`401`, `404`, `409`) va
o'zbekcha xato matnlari bilan.

Mock API biznes-qoidalarni ham bajaradi (brief 5-bo'lim):

- sotuv yaratilganda qoldiq kamayadi va `CHIQIM` harakati yoziladi
- qoldiq yetmasa `409 Conflict` va xabar: `Omborda yetarli qoldiq yo'q: <mahsulot>`
- sotuv bekor qilinganda qoldiq ortga qaytariladi (`KORREKSIYA`)
- to'lov qo'shilganda `payment_status` avtomatik hisoblanadi
- mijoz qarzi sotuvlardan qayta hisoblanadi

**4-bosqichda** mockni o'chirish uchun bitta o'zgaruvchi yetarli:

```bash
VITE_USE_MOCK=false npm run dev
```

Shunda o'sha so'rovlar Vite proxy orqali `http://127.0.0.1:3000` dagi NestJS serveriga
ketadi. Frontend kodiga **bitta qator ham o'zgarish kiritilmaydi** — API shartnomasi
ikkala tomonda bir xil bo'lgani uchun.

---

## Demo hisoblar

| Rol | Email | Parol |
|---|---|---|
| Administrator | `admin@binokor.uz` | `Parol123!` |
| Menejer | `menejer@binokor.uz` | `Parol123!` |
| Omborchi | `omborchi@binokor.uz` | `Parol123!` |
| Sotuvchi | `sotuvchi@binokor.uz` | `Parol123!` |

Rollar haqiqatan ham farq qiladi: `SOTUVCHI` bilan kirsangiz sidebar'da Hisobotlar,
Kategoriyalar, Yetkazib beruvchilar va Foydalanuvchilar bo'limlari **ko'rinmaydi**, va
manzilni qo'lda yozsangiz ham "Ruxsat yo'q" ekrani chiqadi.

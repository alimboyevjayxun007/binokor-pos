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
| Mock API | **MSW 2** | Backendsiz ishlash uchun (faqat dev rejimida) |

---

## Ishga tushirish

```bash
cd 02-frontend && npm install && npm run dev
```

Brauzerda: <http://localhost:5173> · Demo hisob: `admin@binokor.uz` / `Parol123!`

| Buyruq | Vazifa |
|---|---|
| `npm run dev` | Ishlab chiqish serveri (standart: real backend, Vite proxy orqali) |
| `VITE_USE_MOCK=true npm run dev` | Mock API bilan, backendsiz |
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
│   ├── router.tsx           marshrutlar, lazy yuklash
│   ├── guards.tsx           RequireAuth / RequireGuest / RequirePermission / RequireRole / HomeRoute
│   ├── providers.tsx        QueryClient + sessiyani tiklash
│   └── layouts/             AppLayout, AuthLayout, SuperadminLayout
├── shared/               Butun ilova bo'ylab ishlatiladigan qism
│   ├── types/               domen tiplari, ruxsat kodlari
│   ├── hooks/               useDebouncedValue, useNow, usePageClamp
│   ├── lib/                 api, format, csv, queryKeys
│   └── ui/                  umumiy komponentlar (Button, Form, Table, Modal ...)
├── features/             Har bir bo'lim o'z papkasida
│   ├── auth/  dashboard/  products/  warehouse/  orders/  cash-shifts/  fiscal/
│   ├── customers/  suppliers/  categories/  users/  reports/  audit-logs/
│   └── profile/  legal/  superadmin/
├── mocks/                MSW mock API
└── styles/               tokens.css · shell.css · auth.css
```

---

## Marshrutlar (26 sahifa)

Sahifa va menyu foydalanuvchining **effektiv ruxsatlariga** qarab ochiladi
(`GET /auth/me`, qoidalar: `src/features/auth/access.ts`).

| Marshrut | Sahifa | Kerakli ruxsat |
|---|---|---|
| `/login` · `/register` | Kirish · Ro'yxatdan o'tish | faqat mehmon |
| `/privacy` | Maxfiylik siyosati | hamma |
| `/` | Boshqaruv paneli | `reports.dashboard` (bo'lmasa birinchi ochiq bo'limga o'tadi) |
| `/products` · `/products/:id` | Mahsulotlar · Tafsilot | `products.read` |
| `/warehouse` · `/warehouse/movements` | Qoldiqlar · Kirim/Chiqim | `stock.read` · `stock_movements.read` |
| `/warehouse/transfers` | Filiallararo ko'chirish | `warehouse_transfers.manage` |
| `/orders` · `/orders/:id` · `/orders/new` | Sotuvlar · Tafsilot · Yangi sotuv | `orders.read` · `orders.create` |
| `/cash-shifts` | Kassa smenasi | `cash_shifts.current.read` yoki `cash_shifts.read` |
| `/customers` | Mijozlar | `customers.read` |
| `/categories` | Kategoriyalar | `categories.read` + `categories.manage` |
| `/suppliers` · `/suppliers/:id` | Yetkazib beruvchilar · Tafsilot | `suppliers.read` |
| `/reports` | Hisobotlar | `reports.sales` |
| `/reports/abc` | ABC tahlil (Pareto, CSV) | `reports.abc` |
| `/subscription` | Obuna, tariflar, Payme/karta bilan to'lash, hisob-fakturalar | `subscription.read` (to'lash: `subscription.pay`) |
| `/users` · `/audit-logs` | Foydalanuvchilar · Audit | `users.manage` · `audit_logs.read` |
| `/profile` | Profil va sozlamalar | hamma |
| `/superadmin/...` (8 sahifa) | Do'konlar, xodimlar, ruxsatlar, audit, tariflar (`platform.tariffs.manage`), obunalar va to'lovlar (`platform.subscriptions.manage`) | faqat `SUPERADMIN` roli |

Tugmalar ham shu ruxsatlarga ergashadi (`can(user, 'kod')`). Narx, mijoz kontakti va
moliyaviy ko'rsatkichlarni yashirish rolga bog'liq.

---

## Mock API — nega va qanday

2-bosqichda backend hali yo'q edi, frontend esa ishlashi kerak edi. Shuning uchun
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

Mock faqat dev rejimida va `VITE_USE_MOCK=true` bo'lganda yoqiladi; production buildga
tushmaydi:

```bash
VITE_USE_MOCK=true npm run dev
```

Boshqa holatda so'rovlar Vite proxy orqali `http://127.0.0.1:3000` dagi NestJS serveriga
ketadi. Mock **hamma imkoniyatni qamramaydi**: superadmin paneli faqat real backend bilan
ishlaydi.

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

# Arxitektura — BINOKOR POS

Qurilish mollari do'konlari uchun ko'p-do'konli POS/ERP. Tarix: `docs/ishlar/HOLAT.md`, qarorlar: [DECISIONS.md](DECISIONS.md).

## Tuzilma
| Papka | Mazmun |
|---|---|
| `03-backend/` | NestJS 12, TypeORM, PostgreSQL 18. Prefiks `/api/v1` |
| `02-frontend/` | React 19, Vite 8, TanStack Query, Zustand, React Router 7, Tailwind 4 |
| `04-database/` | SQL sxema va migratsiyalar, integratsiya testi, `reset-test-db.sh` |
| `01-figma-dizayn/` | Dizayn freymlari va tokenlar |
| `tekshiruvlar.sh` | Tekshiruv darvozasi (lint, testlar, build, invariantlar) |

## Backend
- `src/modules/<domen>/` — controller, service, `dto/`. Umumiy kod: `src/common/`.
- Global guardlar tartibi: throttler (audit bilan) → JWT → `@Roles` → `@RequirePermission`. Do'kon endpointlari `@RequirePermission`, superadmin kontrollerlari ikkalasi bilan (ADR-9).
- Global interceptorlar tartibi: tenancy → javob shakli → audit. Xatolar `HttpExceptionFilter` orqali.
- Javob: obyekt `{ data }`, ro'yxat `{ data, meta: { page, limit, total, totalPages } }`.
- Sahifalanadigan har bir so'rov `addStableOrder` bilan tugaydi.
- Obuna (ADR-15/16): `SubscriptionGuard` (`@RequirePermission` dan keyin) cheklangan do'kon foydalanuvchisini 402 bilan to'xtatadi, `@AllowWhenRestricted` yo'llar ochiq. `modules/payme` — `POST /payme` JSON-RPC (ochiq, Basic auth, `@RawResponse`) va Subscribe API klienti; `modules/subscription` — do'kon tomoni; tariflar va obunalar boshqaruvi `modules/superadmin`. Muddat tugashini fon-job (`subscription:expire`) yuritadi.
- Hisobotlar (`modules/reports`): dashboard, sotuv, ombor, top-mahsulotlar, `sales-chart`, `abc` (ADR-17).

## Ko'p-do'konlilik (tenant izolyatsiyasi)
Ikki qatlam: servisdagi `store_id` filtri va PostgreSQL RLS.
1. `JwtStrategy` har so'rovda do'kon va ruxsatlarni bazadan aniqlaydi (`storeId` mijozdan olinmaydi).
2. `TenancyInterceptor` kontekstni `AsyncLocalStorage` ga qo'yadi.
3. `pg-rls.patch.ts` ulanish so'ralgan paytdagi kontekstni shu ulanishga `set_config` bilan yozadi.
4. `DB_APP_USER` berilganda ilova cheklangan `binokor_app` roli bilan ulanadi. Berilmasa `DB_USER` ga (odatda superuser) qaytadi va RLS jimgina chetlab o'tiladi — buni `prod:check` hali tekshirmaydi.
- Bypass faqat aniq chaqiriladi: `withSuperadminContext` / `runWithTenantContext({ bypass: true })`.
- Boshqa do'kon resursi `404` qaytaradi. `store_id` ustunli yangi jadvalga RLS majburiy (`audit_logs` — hujjatlangan istisno).

## Rollar
`ADMIN`, `MENEJER`, `OMBORCHI`, `SOTUVCHI` (do'kon ichida) va `SUPERADMIN` (do'konlardan tashqarida: do'kon, xodim, ruxsat, audit).

Rol standart ruxsatlarni beradi (`role_permissions`), superadmin bitta xodimga qo'shadi yoki olib qo'yadi (`user_permissions`). Effektiv ro'yxat har so'rovda hisoblanadi. Xarita: `common/permissions/route-permission-map.ts`, standart matritsa: `default-role-matrix.ts`.

`OMBORCHI` faqat o'zi boshqaradigan omborlarni (`warehouses.manager_id`) ko'radi, pul ko'rmaydi va mijozlar bo'limi yo'q (ADR-12). Qoida: `common/warehouse-scope.util.ts`, `canSeeMoney`.

## Frontend
- `src/features/<domen>/` sahifalar; `src/shared/{ui,lib,hooks,types}` umumiy qism; `src/app/` router, layout, guardlar.
- Server holati — TanStack Query (`shared/lib/queryKeys.ts`), sessiya — Zustand (`auth.store.ts`).
- Superadmin paneli alohida `SuperadminLayout` da.
- MSW mock faqat dev rejimida.

## Ma'lumotlar bazasi
- Toza o'rnatish: `01-schema.sql` → `02-indexes.sql` → `03-views.sql`.
- `04..34` fayllar faqat mavjud o'rnatishni yangilash uchun. TypeORM `synchronize` o'chirilgan.
- Yangi o'zgarish: raqamli migratsiya **va** `01/02/03` ga ham.
- `binokor_db` — haqiqiy ma'lumot; testlar `binokor_test` da (darvoza uni har yurishda qayta yaratadi).

## Deploy
Repoda Dockerfile (backend, frontend+nginx), `docker-compose.yml` (PostgreSQL 18 + backend + frontend) va GitHub Actions CI (`.github/workflows/ci.yml`) bor; CI GitHub da hali yuritilmagan. Chiqarish ro'yxati: [ISHGA-TUSHIRISH.md](ISHGA-TUSHIRISH.md).

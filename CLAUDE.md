# BINOKOR POS — loyiha ma'lumoti

Global ish qoidalari `~/.claude/CLAUDE.md` da. Bu faylda faqat loyihaga xos narsalar.

## Stek
- Backend: NestJS, TypeORM, PostgreSQL 18 (RLS bilan ko'p-do'konlilik) — `03-backend/`
- Frontend: React, TypeScript, Vite, TanStack Query, Zustand — `02-frontend/`
- Baza: `04-database/sql/` (toza o'rnatish: `01-schema`, `02-indexes`, `03-views`)
- Arxitektura: `docs/ARCHITECTURE.md`; qarorlar: `docs/DECISIONS.md`; skill'lar: `skills/`
- Dizayn: `01-figma-dizayn/`

## Buyruqlar
| Maqsad | Buyruq |
|---|---|
| To'liq tekshiruv darvozasi | `./tekshiruvlar.sh` |
| Backend lint / unit | `npm run lint` / `npm test` (`03-backend/`) |
| Backend e2e | `DB_NAME=binokor_test npm run test:e2e` (`03-backend/`) |
| Frontend tip / test / build | `npx tsc -b` / `npm test` / `npm run build` (`02-frontend/`) |

## Loyihaga xos cheklovlar
- `binokor_db` — haqiqiy ma'lumot. Testlar faqat `binokor_test` da.
- Yangi jadval raqamli migratsiyaga va `01..03` ga ham yoziladi; `store_id` bo'lsa RLS majburiy.
- `./tekshiruvlar.sh` va e2e bir vaqtda ikki nusxada yuritilmaydi (umumiy test bazasi).
- Batafsil tarix: `docs/ishlar/HOLAT.md` (katta fayl — faqat kerakli bo'limi o'qiladi).

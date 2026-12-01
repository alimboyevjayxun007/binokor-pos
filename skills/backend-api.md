# Skill: backend API va migratsiya

Yuklash sharti: `03-backend/` yoki `04-database/` o'zgarishi.

## Qoidalar
- Controller yupqa; mantiq servisda; kirish `dto/` + `class-validator`.
- `storeId` faqat `currentUser` dan. Topilmagan yoki boshqa do'kon resursi → `404`.
- Ro'yxat: `paginated()` va `addStableOrder()`; saralash ustuni oq ro'yxatdan.
- Poyga ehtimoli bo'lgan yozuv: tranzaksiya + qulf yoki `UNIQUE` cheklov, parallel test bilan.
- RLS jadvaliga HTTP'siz murojaat: `runWithTenantContext`.
- Parol hash va tannarx javobga chiqmaydi (rolga qarab).

## Yangi jadval/ustun
1. Raqamli migratsiya `04-database/sql/NN-*.sql` (idempotent).
2. `01-schema.sql` (indeks → `02`, view → `03`) ga ham.
3. `store_id` bo'lsa: `ENABLE` + `FORCE ROW LEVEL SECURITY` + `store_isolation`.
4. Entity → `ALL_ENTITIES`; yangi `@Roles` endpoint → `route-permission-map.ts` va `role_permissions`.
5. `binokor_db` ga qo'llash — faqat tasdiq va zaxira bilan.

## Tekshiruv
`npx tsc --noEmit`, `npm run lint`, `npm test`, `DB_NAME=binokor_test npm run test:e2e`; yakunda `./tekshiruvlar.sh --integratsiya 1`.

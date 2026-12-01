# Muhim qarorlar (ADR)

## ADR-1. Tenant izolyatsiyasi ikki qatlamda
- **Kontekst:** faqat ilova filtriga tayanish bir necha marta teshik bergan.
- **Qaror:** servis filtri + PostgreSQL RLS, ilova cheklangan `binokor_app` roli bilan.
- **Oqibat:** HTTP'siz kod (skript, test) kontekstni aniq berishi shart.

## ADR-2. RLS konteksti ulanish olinayotganda beriladi
- **Kontekst:** so'rovni tranzaksiyaga o'rash ichki tranzaksiyalar bilan to'qnashgan (eskirgan o'qish).
- **Qaror:** `AsyncLocalStorage` + `pg.Pool.connect` patchi.
- **Oqibat:** kontekst `connect()` chaqirilgan paytda o'qilishi shart. Callback ichida o'qish navbatdagi so'rovga boshqa do'kon kontekstini bergan (2026-12-01 da tuzatildi, `pg-rls.patch.spec.ts`).

## ADR-3. Ruxsatlar: `@Roles` saqlanadi, `@RequirePermission` yangi kod uchun
- **Kontekst:** barcha endpointlarni birdan ko'chirish regressiya xavfi.
- **Qaror:** eski endpointlar `@Roles` da qoladi; ikkalasi birga bo'lsa AND.
- **Oqibat:** foydalanuvchiga qo'lda berilgan ruxsat eski endpointlarga ta'sir qilmaydi.

## ADR-4. `SUPERADMIN` do'kon ADMINi tomonidan tayinlanmaydi
- **Qaror:** do'kon darajasidagi DTO va UI faqat 4 rolni qabul qiladi.
- **Oqibat:** `USER_ROLES` massiviga `SUPERADMIN` qo'shilmaydi.

## ADR-5. Test bazasi har yurishda qayta yaratiladi
- **Kontekst:** e2e qoldiqlari bazani shishirib, testlarni sekinlashtirgan; eski baza sxemadagi kamchilikni yashirgan.
- **Qaror:** `reset-test-db.sh` (nom qattiq yozilgan: `binokor_test`); tezlik testi oldidan `ANALYZE`.
- **Oqibat:** testlar mavjud ma'lumotga tayanmaydi.

## ADR-6. Demo seed himoyalangan
- **Qaror:** `NODE_ENV=production` da rad etiladi; baza egasi roli bilan ulanadi.
- **Oqibat:** bazada foydalanuvchi, mahsulot yoki sotuv bo'lsa `--force` yetmaydi, `--wipe=<baza>` ham kerak.

## ADR-7. Parollar repoda saqlanmaydi
- **Qaror:** rol paroli `psql -v app_password=...` orqali; skriptlar muhitdan oladi.
- **Oqibat:** eski parol git tarixida — almashtirilishi kerak. Demo hisob paroli (seed) ochiq demo ma'lumot bo'lib qoladi.

## ADR-8. Sahifalashda barqaror tartib
- **Qaror:** serverda `addStableOrder`, frontendda `usePageClamp`.
- **Oqibat:** yangi ro'yxatlar ikkalasini ishlatadi.

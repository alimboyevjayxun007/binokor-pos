# BINOKOR — umumiy brif (barcha agentlar uchun)

Repo: /home/jayxun/Desktop/main_file/TATU/4-kurs/7-semestr/dasturiy taminot qurilmasi va evolyutsiyasi/amaliyotlar/amaliyotlar
(yo'lda bo'sh joy bor — har doim qo'shtirnoq ichida yozing)

Loyiha: qurilish mollari savdosi ERP. 02-frontend (React 19 + Vite + TanStack Query, MSW mocklari `src/mocks/`),
03-backend (NestJS 12, TypeORM, vitest unit + `npm run test:e2e`), 04-database (PostgreSQL sxema `sql/01-schema.sql`,
`02-indexes.sql`, `03-views.sql`, integratsiya testi `testlar/integratsiya-test.py`).

Talablar manbai: `PROBLEM_FIX_27_10_2026.md` (SEC-01..05, DAT-01..05, RET-01..08, POS-01..05, SYS-01..02),
`docs/LOYIHA-BRIEF.md`, `docs/tahlil/*.md`. Qabul mezonlari: `docs/ishlar/ACCEPTANCE.md` (domen mutaxassisi yozgan — SHU FAYL majburiy o'qiladi).
Ish holati va navbat: `docs/ishlar/HOLAT.md`. Boshlang'ich o'lchov: `docs/ishlar/BASELINE.md`.

## Qat'iy qoidalar
1. Mavjud kod uslubiga moslang: izohlar o'zbekcha, nomlash, idiomlar shu repodagi kabi.
2. Har bir o'zgarish backend + DB sxema (01-schema.sql va kerak bo'lsa yangi migratsiya SQL fayli `04-database/sql/04-...sql`) + entity + frontend + MSW mock handler (agar shu endpoint mockda bo'lsa) bo'ylab izchil bo'lsin.
3. DB: asosiy `binokor_db` ma'lumotlarini O'CHIRMANG/DROP QILMANG. Testlar uchun alohida `binokor_test` bazasidan foydalaning (kerak bo'lsa yarating). Sxemaga o'zgarish qo'shsangiz — idempotent ALTER/CREATE IF NOT EXISTS migratsiya fayli yozing va uni binokor_db ga ham qo'llang.
4. Har bir funksiya uchun test yozing (backend unit/e2e, frontend vitest). Ishni tugatishdan oldin quyidagilar yashil bo'lishi SHART:
   - `cd 03-backend && npx tsc --noEmit -p tsconfig.json && npm test && npm run test:e2e && npm run build`
   - `cd 02-frontend && npx tsc -b && npx vitest run && npm run build`
   Yiqilgan testni yashirmang, o'chirmang, `skip` qilmang — tuzating. Tuzata olmasangiz, hisobotda aniq yozing.
5. Git commit QILMANG, push qilmang. Faqat ishchi daraxtda o'zgartiring. Boshqa bo'limlarning fayllarini keraksiz o'zgartirmang.
6. "Real rejim": yangi kod faqat haqiqiy API/DB bilan ishlashi kerak; soxta/qattiq kodlangan ma'lumot qo'ymang. Tashqi xizmat (masalan, soliq OFD API) uchun haqiqiy kalit yo'q bo'lsa — konfiguratsiya orqali yoqiladigan adapter yozing va kalit yo'qligida aniq xato/holat qaytaring, "muvaffaqiyatli" deb soxta javob bermang.
7. Yakuniy hisobot (javobingiz): bajarilgan ID'lar, o'zgargan fayllar, test natijalari (raqamlar bilan), qolgan muammolar. Qisqa va faktik.

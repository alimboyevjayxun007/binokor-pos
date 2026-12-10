## Joriy holat
- Branch: main | Oxirgi to'liq yashil kod commit: 48adad5 (unit 386, e2e 532 ×3, frontend 564, integratsiya 174/174)
- Faol vazifa: yo'q; (claude da main dan oldinda: users `manageable`, Docker, CI). Ruxsatlar o'rta bandlari (ADR-11) main da (2026-12-03); `claude` da: superadmin:promote skripti, guard testi darvozada

## Oxirgi o'zgarishlar
- 2026-12-10 | arxitektor | SOTUVCHI (va ADMIN/MENEJER bo'lmagan har kim) `GET /cash-shifts/current` da faqat o'zi ochgan smenani ko'radi, hamkasbinikiga 404; mock ham shu qoidada; ADR-9 izohi; naqd sotuv tekshiruvi ombor bo'yicha qoladi (hamkasb smenasi ostida sotish mumkin, e2e regressiya testi); SOTUVCHI bo'sh holatda "Sizning ochiq smenangiz yo'q" ko'radi | fayllar: cash-shifts.service.ts, cash-shifts.controller.ts, cash-shifts.service.spec.ts, test/cash-shifts.e2e-spec.ts, 02-frontend (mocks/handlers.ts, CashShiftPage{,.test}.tsx), docs/DECISIONS.md | reviewer: bloklovchi yo'q; should-fix (e2e formatlash shovqini, regressiya testi, bo'sh holat matni) tuzatildi | testlar: ✅ unit 21 (avval 2 ta qizil), e2e cash-shifts 13, frontend 588, backend e2e to'liq 570 ×3 alohida; ⚠ `./tekshiruvlar.sh` 2 marta FAIL faqat 2-progonda eski flaky testlar sabab (`fiscal-retry.e2e-spec.ts` 2 ta, `ProductsPage` sahifalash 1 ta), qolgan hammasi va integratsiya 174/174 yashil
- 2026-12-09 | arxitektor + coder-backend + coder-frontend | OMBORCHI: faqat o'z omborlari (`warehouses.manager_id`), pul maydonlari JSONdan olib tashlanadi, `customers.read` olindi (migratsiya 30, ADR-12); dashboard 'Kritik qoldiq' ombor qatori bo'yicha; yetkazish istisnosi (tayinlangan OMBORCHI telefon/manzilni ko'radi) `customers.read` dan mustaqil; frontend pul ustunlari/bo'limlari maydon bo'lmasa yashiriladi, MXIK ⚠ faqat `products.update` bilan | fayllar: 03-backend (common/warehouse-scope.util.ts, services, testlar), 04-database/sql/30-*.sql, 02-frontend (sahifalar, mocks) | reviewer: bloklovchi yo'q; should-fix (ADR matni, NewMovementForm narxi, /warehouses e2e) tuzatildi; tayinlangan omborchi o'z yetkazmasini har qanday ombordan ko'radi/yakunlaydi | testlar: ✅ `./tekshiruvlar.sh --integratsiya 1` (yakuniy yurgizish PASS)
- 2026-12-09 | arxitektor | har rol bo'yicha 5 rol × barcha sahifa skrinshotlari (binokor_test, real backend) solishtirildi; topilmalar tuzatildi: (1) qidiruv lupasi placeholder'ni yopardi (`pl-9` Tailwind klassi `.input` ga yutqazardi → `.input--icon-left`, 7 sahifa); (2) dashboard grafigi Y o'qi `width=56` sabab raqam boshini kesardi (380 → 80 mln) → 76; (3) OMBORCHI dashboardida aylanma grafiklari (`sales_chart`, `category_share`) javobdan olib tashlandi, SOTUVCHI uchun faqat o'z sotuvlari bo'yicha | fayllar: reports.service.ts, report.types.ts, DashboardPage.tsx, shell.css, 7 sahifa | testlar: unit reports 21, frontend dashboard 6 | testlar: ✅ `./tekshiruvlar.sh --integratsiya 1` PASS (integratsiya 174/174)
- 2026-12-09 | arxitektor | `GET /users` har qatorga `manageable` qo'shadi (ADMIN/ruxsat qoidasi bilan bir xil), UI o'zgartirib bo'lmaydigan qatorda tugmani yashiradi; mock buyurtma mutatsiya javoblari ham niqoblanadi; Dockerfile (backend, frontend+nginx), docker-compose.yml (db sinaldi: 28 jadval, binokor_app, promote-superadmin cheklangan rol bilan), GitHub Actions CI; ikki worktree zaxiralanib (`~/binokor-worktree-backup/`) olib tashlandi | fayllar: users.service.ts, user.entity.ts, UsersPage.tsx, mocks/handlers.ts, Dockerfile'lar, docker-compose.yml, .github/workflows/ci.yml, README.md | reviewer: bloklovchi yo'q; should-fix (healthcheck, N+1, README, CI trigger, ADR-11) tuzatildi | testlar: ✅ `./tekshiruvlar.sh --integratsiya 1` PASS (e2e, frontend, integratsiya 174/174)
- 2026-12-09 | arxitektor | `npm run superadmin:promote -- <email>` (hisobni SUPERADMIN qiladi va do'konlardan ajratadi, bitta tranzaksiya); `test_db_guard.py` darvozaning 7-bosqichiga ulandi; toza `friendly-wilbur` worktree va merge qilingan `fix/integration-test-db-guard` branchi olib tashlandi | fayllar: 03-backend/src/database/promote-superadmin{,.spec}.ts, package.json, README.md, tekshiruvlar.sh | testlar: ✅ spec 4/4; darvoza: unit, e2e 3 marta, integratsiya 174/174, buildlar, invariantlar OK; frontend 2-progonda 1 ta flake (`ProductsPage` sahifalash testi), alohida 6/6 va to'liq to'plam 564 ×2 o'tdi
- 2026-12-02 | arxitektor | qarorlar qayta ko'rildi: boshlang'ich to'lov va mijoz ismi ataylab o'zgarishsiz (ADR-11) | testlar: kod o'zgarmadi
- 2026-12-02 | arxitektor | reviewer F1: ADMIN boshqa do'konga ham biriktirilgan hisobni o'zgartira/o'chira olmaydi (faqat SUPERADMIN) | testlar: unit 386, e2e 532
- 2026-12-02 | coder-backend + coder-frontend + arxitektor | ADMIN o'zidan kengroq huquq bera olmaydi; olingan `orders.read`/`customers.read`/`orders.payments.create` ma'lumot va to'lovni ham yopadi (ADR-11) | testlar: unit 385, e2e 532, frontend 564
- 2026-12-02 | arxitektor | ER diagramma 28 jadval / 62 FK ga yangilandi, sxemadan generator qo'shildi | fayllar: 04-database/erd/*, 04-database/README.md | testlar: kod o'zgarmadi
- 2026-12-02 | arxitektor | `GET /health/database` (ochiq, production da 404) va skriptda server bazasini solishtirish | fayllar: 03-backend/src/modules/health, app.module.ts, role-permissions-consistency.spec.ts, test/health.e2e-spec.ts, 04-database/testlar, README | testlar: ✅ `./tekshiruvlar.sh --integratsiya 1` PASS (e2e 522, integratsiya 174/174, server bazasi tekshiruvi bilan), `test_db_guard.py` 6/6
- 2026-12-01 | arxitektor | `integratsiya-test.py`: standart baza `binokor_test`, nomida `test` yo'q yoki oddiy nom bo'lmagan `PG_DB` so'rovlardan oldin rad etiladi | fayllar: 04-database/testlar, 04-database/README.md | testlar: ✅ `test_db_guard.py` 3/3; to'liq integratsiya yuritilmagan (worktree da env fayli va `node_modules` yo'q)
- 2026-12-01 | arxitektor | 02, 03, 04 README lari kod bilan moslandi | fayllar: */README.md | testlar: kod o'zgarmadi
- 2026-12-01 | arxitektor | ildiz README qayta yozildi, evolyutsiya hisobotiga 6–8-bosqichlar qo'shildi; birinchi superadmin qadamlari vaqtinchalik e2e bilan test bazasida sinaldi | fayllar: README.md, docs/EVOLYUTSIYA-HISOBOTI.md | testlar: kod o'zgarmadi
- 2026-12-01 | arxitektor | ADR-9, ADR-10 (qabul qilingan xavf), ADR-3 bekor; ARCHITECTURE, skills, ACCEPTANCE-2, PRM-RUXSATLAR moslandi | testlar: kod mantig'i o'zgarmadi
- 2026-12-01 | arxitektor | KRITIK: users.manage egasi boshqa do'konga biriktirilgan yoki qo'shimcha ruxsatli hamkasbni egallay olmaydi (`1260d24`) | testlar: ✅ unit 363, e2e 520, frontend 527, integratsiya 174/174
- 2026-12-01 | arxitektor | code-review topilmalari: staff cheklovi, mijoz qidiruvi niqobi, `/` yo'naltirishi, focus yangilanishi, kassa tugmasi, muzlatilgan bog'lanish, inglizcha izohlar (`a7e1123`) | testlar: ✅
- 2026-12-01 | coder-frontend | menyu, marshrut va tugmalar effektiv ruxsatga ergashadi (`4ebb533`) | fayllar: 02-frontend/src
- 2026-12-01 | coder-backend + arxitektor | 68 endpoint `@RequirePermission` ga o'tdi, ruxsat berishda ochiladigan teshiklar yopildi (`d7c3911`, `c8d5dd7`) | fayllar: 03-backend/src, test, 01-schema.sql (izoh)
- 2026-12-01 | arxitektor | seed himoyasi, tenant konteksti, port tekshiruvi (3b005c9) — main da
- 2026-11-30 … 12-01 | arxitektor | qoidalar bo'yicha qayta ko'rik A–E: test bazasi, seed va parollar, sahifalash, lint, hujjatlar; KRITIK RLS pool konteksti tuzatildi — main da
- 2026-11-27 | arxitektor | 2-bosqich (ko'p do'konlilik) yopildi (b5af70d); PRM-02 o'shanda amalda bajarilmagan edi

## Keyingi qadamlar
- [x] Merge dan oldingi baza tekshiruvi (foydalanuvchi yuritdi): `user_permissions` 0 qator, `role_permissions` 126
- [x] `claude` → `main` merge va push (foydalanuvchi tasdig'i bilan)
- [ ] `binokor_app` lokalda eski parolda; serverga chiqarishdan oldin almashtirish
- [ ] Migratsiya 30 (`04-database/sql/30-omborchi-no-customers-read.sql`) haqiqiy `binokor_db` ga hali qo'llanmagan — foydalanuvchi ruxsati kerak
- [ ] `.env.example` dagi commit qilinmagan o'zgarishni foydalanuvchi ko'rib chiqadi
- [x] `.claude/worktrees/` dagi ikki worktree o'chirildi; ularning o'zgarishlari `~/binokor-worktree-backup/` da (patch + untracked fayllar), kerak bo'lmasa o'chirsa bo'ladi
- [ ] CI (`.github/workflows/ci.yml`) GitHub da hali yuritilmagan — birinchi push dan keyin natijasini ko'rish kerak
- [ ] Fiskal operator: tashkiliy masala (shartnoma, API kalit), kod bilan hal qilinmaydi (docs/ISHGA-TUSHIRISH.md, 5-band)

## Ma'lum muammolar / bloklar
- Flaky (yuklama ostida, darvozaning 2-progonida): `03-backend/test/fiscal-retry.e2e-spec.ts` (`checked`/`exhausted` 0 — fon fiskallashtirish 2 s ichida tugamay qator qulfda qolishi taxmin qilinadi, tekshirilmagan) va `ProductsPage` sahifalash testi. Alohida vazifa taklif qilingan.
- Rollar bo'yicha ko'rik (2026-12-09), mahsulot qarori kerak: OMBORCHI va SOTUVCHI sotuvlar ro'yxatida butun do'konning barcha sotuvini summalari bilan ko'radi (SOTUVCHI faqat o'zinikini emas); OMBORCHI "Mijozlar" bo'limini ko'radi; "Kritik qoldiq" KPI umumiy qoldiq bo'yicha (0), ro'yxat esa ombor kesimida (5 ta) — dashboardda ziddiyatli ko'rinadi; mahsulotlar jadvalida har qatorda ⚠ belgisi (ma'nosi tekshirilmagan); Eksport tugmasi OMBORCHI/SOTUVCHI uchun ham bor.
- Reviewer (2026-12-02), past: `/health/database` faqat aniq `NODE_ENV=production` da yopiq; skript va server faqat baza nomi bo'yicha solishtiriladi (host emas); `generate-erd.py` HTML dagi raqam chiplarini qattiq yozadi.
- `integratsiya-test.py` endi serverning bazasini `GET /health/database` orqali tekshiradi (production da 404). Darvoza serveri `NODE_ENV=production` bilan ko'tarilsa `--integratsiya` rad etiladi; hozirgi sozlamada ishlaydi.
- Qabul qilingan xavf: `users.manage` rollar orasidagi chegarani kafolatlamaydi (ADR-10).
- Ruxsatlar, qaror kerak:
  - past: ADMIN parol o'rnatgan xodim keyin superadmin tomonidan boshqa do'konga biriktirilsa, ADMIN parolni bilib qoladi (biriktirishda parolni majburiy almashtirish — mahsulot qarori)
  - past: users update da tekshiruv va saqlash orasida tor poyga (ADMIN uchun ham)
  - past: `customers.read` siz, lekin mijoz yozish yoki qarz to'lash ruxsati bor foydalanuvchi o'sha javoblarda mijoz kontaktini ko'radi (faqat rol bo'yicha niqoblanadi)
  - mock rejim per-user override'ni ko'rsatmaydi (ataylab: override'ni faqat real backenddagi superadmin paneli yaratadi)
  - past: `orders.delivery.assign` olgan omborchi o'ziga tayinlab mijoz telefonini ko'radi; override rol o'zgarganda saqlanadi
  - berilgan hisobot, ta'minotchi, audit ruxsatlari moliyaviy ma'lumotni niqobsiz ochadi (ataylab)
- Ruxsatlar, past:
  - focus yangilanishidan keyingi 10 soniyada kelgan 403 qayta yuklamaydi
  - boshqa tabda boshqa hisobga kirilsa eski tabda foydalanuvchi eskicha qolishi mumkin (taxminiy)
  - users update: tekshiruv va saqlash orasida tor poyga (taxminiy)
- Reviewer (oldingi), past: port tekshiruvi faqat 127.0.0.1; seed himoyasi faqat users/products/orders ni sanaydi va chaqiruvi testsiz; `04-database/README.md` `--wipe` ni aytmaydi; seed yiqilsa integratsiya davom etadi; kontekst o'rnatilayotganda `error` listener yo'q; `prod:check` `DB_APP_USER` ni tekshirmaydi; `--integratsiya` `--bazani-saqla` bilan ham bazani tozalaydi
- E2E specs o'zidan keyin to'liq tozalamaydi; darvoza bazani qayta yaratadi.
- Eskirgan hujjatlar: `ACCEPTANCE-2.md` holat belgilari (PRM-08 dan tashqari), `PROBLEM_FIX_27_10_2026.md` dagi NestJS 11; `04-database/hisobotlar/` 4-bosqich natijasi.
- Darvozaning `binokor_db` qator soni muallif bazasiga mos; boshqa o'rnatishda `--db-kutilgan` kerak.
- Bir marta kuzatilgan 12 talik e2e yiqilishi — sababi noma'lum. 2026-12-03 dagi 7 talik `401` yiqilishi tizim uyqusi (tokenlar eskirgan) sababli edi — darvozani uzoq yuritishda kompyuter uyg'oq tursin.
- `ProductsPage.test.tsx` «ro'yxat qisqarsa…» testi yuk ostida bir marta yiqildi (2026-12-09), qayta yuritilganda o'tdi — vaqtga bog'liq flake.
- Eski kod izohlari o'zbekcha, qoida inglizchani talab qiladi (tegilgan izohlar tarjima qilinadi).
- `.claude/settings.json` dagi `./.env` naqshlari ichki env fayllarni qamramasligi mumkin (tekshirilmagan).

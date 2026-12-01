## Joriy holat
- Branch: main | Oxirgi to'liq yashil kod commit: 3b005c9 (undan keyin faqat hujjat)
- Faol vazifa: yo'q. Rejalashtirilgan ishlar main da (2026-12-01); faqat past darajali bandlar qoldi

## Oxirgi o'zgarishlar
- 2026-12-01 | arxitektor | seed ma'lumotli bazada --wipe=<baza> talab qiladi; kontekst xatosida ulanish bo'shatiladi; 3000-port band bo'lsa integratsiya boshlanmaydi | fayllar: seed*.ts, pg-rls.patch.ts(+spec), tekshiruvlar.sh, README.md, DECISIONS.md | testlar: ✅ unit 283, e2e 453, frontend 256, integratsiya 174/174
- 2026-12-01 | arxitektor | E: docs/ARCHITECTURE.md, docs/DECISIONS.md, skills/, .claude/agents/; loyiha CLAUDE.md to'g'rilandi | testlar: kod o'zgarmadi
- 2026-12-01 | arxitektor | D: lint 27 -> 0; ruxsat yozuvini yangilashda entity prototipi saqlanadi; CSV ustunlari products.csv.ts ga | testlar: ✅ unit 276, e2e 453, frontend 256, integratsiya 174/174
- 2026-12-01 | arxitektor | C: sahifa chegarasi (usePageClamp) va barqaror ORDER BY (addStableOrder), superadmin ro'yxatlari ham | testlar: ✅ unit 276, e2e 453, frontend 256, integratsiya 174/174
- 2026-12-01 | arxitektor | KRITIK tuzatish: RLS konteksti pool navbatida boshqa so'rovga o'tardi (cross-tenant o'qish/yozish xavfi); integratsiyadagi eskirgan sxema sonlari yangilandi | fayllar: pg-rls.patch.ts(+spec), integratsiya-test.py | testlar: ✅ unit 267, e2e 453, frontend 253, integratsiya 174/174
- 2026-12-01 | arxitektor | B: seed production himoyasi va egasi roli bilan ulanish (seed ishlamayotgan edi), repodan DB parollari olib tashlandi, o'rnatish hujjati tuzatildi | testlar: unit 264, e2e 453, frontend 253 ✅; integratsiya ❌ 170/174 (B dan tashqari sabab, pastga qarang)
- 2026-11-30 | arxitektor | A: darvoza `binokor_test` ni har yurishda qayta yaratadi; tezlik testi sababi (planner statistikasi yo'q) tuzatildi, 60s timeout yamog'i olib tashlandi | fayllar: reset-test-db.sh, tekshiruvlar.sh, stock.service.spec.ts, README.md | testlar: ✅ unit 258, e2e 453, frontend 253
- 2026-11-30 | arxitektor | global CLAUDE.md, .claude/settings.json, loyiha CLAUDE.md, STATE.md qo'shildi; audit o'tkazildi (kod o'zgarmadi) | testlar: tsc ✅, lint ⚠️ (backend 24, frontend 3 ogohlantirish)
- 2026-11-27 | arxitektor | 2-bosqich 33/33 yopildi (b5af70d) | testlar: ✅ unit 258, e2e 453, frontend 253

## Keyingi qadamlar
- [x] Uchta o'rta topilma — reviewer tasdiqladi, main ga qo'shildi
- [ ] `binokor_app` lokalda eski parolda qoldirildi (foydalanuvchi qarori); serverga chiqarishdan oldin almashtirish
- [ ] `.claude/worktrees/` dagi ikki eski worktree'ni o'chirish (ixtiyoriy)
- [ ] `.env.example` dagi commit qilinmagan o'zgarishni foydalanuvchi ko'rib chiqadi
- [x] A: test bazasi va timeout yamog'i
- [x] KRITIK: RLS tenant konteksti — main da
- [x] B: seed himoyasi va parollar (foydalanuvchi `binokor_app` parolini almashtirishi kerak — git tarixida qolgan)
- [x] D: lint toza
- [x] C: worktree'lardagi ikki tuzatish ko'chirildi (worktree'larni o'chirish foydalanuvchi ixtiyorida)
- [x] E: hujjatlar, sub-agentlar, skill'lar

## Ma'lum muammolar / bloklar
- Reviewer (2-tekshiruv), past: port tekshiruvi faqat 127.0.0.1 ni ko'radi va server ishga tushishidan oldinroq bajariladi; seed himoyasi faqat users/products/orders ni sanaydi va seed.ts dagi chaqiruv testsiz; seed.ts izohi va 04-database/README.md `--wipe` ni aytmaydi; seed yiqilsa integratsiya davom etadi; kontekst o'rnatilayotganda klientda `error` listener yo'q (sinalmagan)
- Reviewer (2026-12-01), tuzatilmagan:
  - past: `prod:check` `DB_APP_USER` ni tekshirmaydi; `--integratsiya` `--bazani-saqla` bilan ham test bazasini tozalaydi
- E2E specs hali ham o'zidan keyin to'liq tozalamaydi; to'planishni darvozadagi qayta yaratish hal qiladi.
- `docs/EVOLYUTSIYA-HISOBOTI.md` va boshqa eski hujjatlar yangilanmagan.
- Bir marta kuzatilgan 12 talik e2e yiqilishi — sababi noma'lum.
- Qoida izohlarni inglizcha talab qiladi, mavjud kod izohlari o'zbekcha — qaror kerak.
- `.claude/settings.json` dagi `./.env` naqshlari ichki papkalardagi env fayllarni qamramasligi mumkin (tekshirilmagan).

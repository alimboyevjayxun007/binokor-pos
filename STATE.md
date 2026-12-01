## Joriy holat
- Branch: fix/test-db-reset (chore/claude-rules ustida) | main: b5af70d (push qilingan)
- Faol vazifa: tasdiqlangan A→E tuzatish rejasi (A tugadi)

## Oxirgi o'zgarishlar
- 2026-12-01 | arxitektor | B: seed production himoyasi va egasi roli bilan ulanish (seed ishlamayotgan edi), repodan DB parollari olib tashlandi, o'rnatish hujjati tuzatildi | testlar: unit 264, e2e 453, frontend 253 ✅; integratsiya ❌ 170/174 (B dan tashqari sabab, pastga qarang)
- 2026-11-30 | arxitektor | A: darvoza `binokor_test` ni har yurishda qayta yaratadi; tezlik testi sababi (planner statistikasi yo'q) tuzatildi, 60s timeout yamog'i olib tashlandi | fayllar: reset-test-db.sh, tekshiruvlar.sh, stock.service.spec.ts, README.md | testlar: ✅ unit 258, e2e 453, frontend 253
- 2026-11-30 | arxitektor | global CLAUDE.md, .claude/settings.json, loyiha CLAUDE.md, STATE.md qo'shildi; audit o'tkazildi (kod o'zgarmadi) | testlar: tsc ✅, lint ⚠️ (backend 24, frontend 3 ogohlantirish)
- 2026-11-27 | arxitektor | 2-bosqich 33/33 yopildi (b5af70d) | testlar: ✅ unit 258, e2e 453, frontend 253

## Keyingi qadamlar (tasdiq kutilmoqda)
- [x] A: test bazasi va timeout yamog'i
- [ ] KRITIK: RLS tenant konteksti pool navbatida adashadi (parallel so'rovda 404/401)
- [x] B: seed himoyasi va parollar (foydalanuvchi `binokor_app` parolini almashtirishi kerak — git tarixida qolgan)
- [ ] 27 ta lint ogohlantirishi
- [ ] Worktree'lardagi merge qilinmagan ikki tuzatish
- [ ] docs/ARCHITECTURE.md, docs/DECISIONS.md, .claude/agents/, skills/

## Ma'lum muammolar / bloklar
- E2E specs hali ham o'zidan keyin to'liq tozalamaydi; to'planishni darvozadagi qayta yaratish hal qiladi.
- README "Noldan o'rnatish" 04-25 migratsiyalarini ham qo'llashni aytadi — eskirgan bo'lishi mumkin (E da tekshiriladi).
- Bir marta kuzatilgan 12 talik e2e yiqilishi — sababi noma'lum.
- Qoida izohlarni inglizcha talab qiladi, mavjud kod izohlari o'zbekcha — qaror kerak.
- `.claude/settings.json` dagi `./.env` naqshlari ichki papkalardagi env fayllarni qamramasligi mumkin (tekshirilmagan).

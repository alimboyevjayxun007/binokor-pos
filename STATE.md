## Joriy holat
- Branch: chore/claude-rules | Oxirgi barqaror commit: b5af70d (main, push qilingan)
- Faol vazifa: yangi ish qoidalarini qo'shish va dasturni shu qoidalar bo'yicha tekshirish

## Oxirgi o'zgarishlar
- 2026-11-30 | arxitektor | global CLAUDE.md, .claude/settings.json, loyiha CLAUDE.md, STATE.md qo'shildi; audit o'tkazildi (kod o'zgarmadi) | testlar: tsc ✅, lint ⚠️ (backend 24, frontend 3 ogohlantirish)
- 2026-11-27 | arxitektor | 2-bosqich 33/33 yopildi (b5af70d) | testlar: ✅ unit 258, e2e 453, frontend 253

## Keyingi qadamlar (tasdiq kutilmoqda)
- [ ] Test bazasi to'planishini tuzatish (darvoza oldidan `binokor_test` ni qayta yaratish) va `stock.service.spec.ts` dagi 60s yamoqni qayta ko'rish
- [ ] `seed.ts` ga production himoyasi
- [ ] Repodagi qattiq yozilgan maxfiy qiymatlar (BASELINE.md, `binokor_app` paroli SQL fayllarda)
- [ ] 27 ta lint ogohlantirishi
- [ ] Worktree'lardagi merge qilinmagan ikki tuzatish
- [ ] docs/ARCHITECTURE.md, docs/DECISIONS.md, .claude/agents/, skills/

## Ma'lum muammolar / bloklar
- `binokor_test` tozalanmaydi: stock 48 999, warehouses 1 268, audit_logs 64 004 qator.
- Bir marta kuzatilgan 12 talik e2e yiqilishi — sababi noma'lum.
- Qoida izohlarni inglizcha talab qiladi, mavjud kod izohlari o'zbekcha — qaror kerak.
- `.claude/settings.json` dagi `./.env` naqshlari ichki papkalardagi env fayllarni qamramasligi mumkin (tekshirilmagan).

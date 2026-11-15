-- =============================================================================
-- BINOKOR — 06-audit-old-new.sql
-- SYS-02 (ACCEPTANCE.md + PROBLEM_FIX_27_10_2026.md): audit_logs.old_value/new_value
-- =============================================================================
--
-- `04-audit-log.sql` faqat `summary TEXT` bilan yaratilgan edi — bu yozuvda
-- "narx Y ga o'zgartirildi" deydi, lekin "narx X dan Y ga o'zgartirildi"
-- deya olmaydi (ichki firibgarlikni aniqlash SYS-02 ning asosiy maqsadi).
-- Shu sababli ikki yangi ustun qo'shiladi: `old_value`/`new_value` (JSONB,
-- faqat o'zgargan maydonlar). `summary` ustuni O'ZGARTIRILMAYDI — orqaga
-- moslik va qisqa inson o'qiydigan izoh uchun saqlanadi.
--
-- Idempotent — `ADD COLUMN IF NOT EXISTS` tufayli bazada ustun mavjud bo'lsa
-- ham xavfsiz qayta ishga tushiriladi.
--
-- Ishlatish:
--   psql -h 127.0.0.1 -U postgres -d binokor_db   -f 06-audit-old-new.sql
--   psql -h 127.0.0.1 -U postgres -d binokor_test -f 06-audit-old-new.sql
-- =============================================================================

ALTER TABLE audit_logs
    ADD COLUMN IF NOT EXISTS old_value jsonb,
    ADD COLUMN IF NOT EXISTS new_value jsonb;

COMMENT ON COLUMN audit_logs.old_value IS 'SYS-02 — o''zgarishdan OLDINGI holat (faqat o''zgargan maydonlar, maxfiy maydonlarsiz).';
COMMENT ON COLUMN audit_logs.new_value IS 'SYS-02 — o''zgarishdan KEYINGI holat (faqat o''zgargan maydonlar, maxfiy maydonlarsiz).';

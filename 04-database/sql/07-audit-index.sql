-- =============================================================================
-- BINOKOR — 07-audit-index.sql
-- SYS-02 (ACCEPTANCE.md, soha mutaxassisi auditi — A++ 1-band): audit_logs
-- uchun birlashtirilgan (entity, entity_id, created_at) indeks.
-- =============================================================================
--
-- `04-audit-log.sql` ikki alohida indeks yaratgan edi:
--   idx_audit_logs_entity     (entity, entity_id)
--   idx_audit_logs_created_at (created_at DESC)
-- ACCEPTANCE.md ("Chekka holatlar", SYS-02) esa "(entity_type, entity_id,
-- created_at) bo'yicha indeks MAJBURIY" deb yozgan — "aynan shu mahsulot
-- (ID=42) tarixini sana bo'yicha" so'rovi (`entity_id` filtri bilan,
-- `created_at` bo'yicha saralangan) bitta indeks orqali bajarilishi uchun.
--
-- Eski 2-ustunli `idx_audit_logs_entity` endi ORTIQCHA — yangi 3-ustunli
-- indeksning chap prefiksi (`entity, entity_id`) uni to'liq qoplaydi, shuning
-- uchun olib tashlanadi (ikki marta saqlashga arzimaydi).
-- `idx_audit_logs_created_at` (faqat `created_at`) saqlanib qoladi — filtrsiz
-- "oxirgi N yozuv" so'rovi uchun kerak.
--
-- Idempotent — `DROP INDEX IF EXISTS` / `CREATE INDEX IF NOT EXISTS` tufayli
-- bazada hozirgi holat qanday bo'lishidan qat'iy nazar xavfsiz qayta
-- ishga tushiriladi.
--
-- Ishlatish:
--   psql -h 127.0.0.1 -U postgres -d binokor_db   -f 07-audit-index.sql
--   psql -h 127.0.0.1 -U postgres -d binokor_test -f 07-audit-index.sql
-- =============================================================================

DROP INDEX IF EXISTS idx_audit_logs_entity;

CREATE INDEX IF NOT EXISTS idx_audit_logs_entity_created
    ON public.audit_logs (entity, entity_id, created_at DESC);

COMMENT ON INDEX idx_audit_logs_entity_created IS
    'SYS-02 — (entity, entity_id, created_at) birlashtirilgan indeks: "shu mahsulot (yoki boshqa yozuv) tarixi sana bo''yicha" so''rovlari uchun (ACCEPTANCE.md).';

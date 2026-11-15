-- =============================================================================
-- BINOKOR — 04-audit-log.sql
-- SYS-02: Audit jurnali (PROBLEM_FIX_27_10_2026.md, BOSQICH 4)
-- =============================================================================
--
-- Kim, qachon, qaysi amalni (CREATE/UPDATE/DELETE/LOGIN_*) bajargani haqida
-- o'zgarmas tarix. Backend tomoni: `03-backend/src/modules/audit-logs/`
-- (servis + ADMIN uchun `GET /audit-logs`) va global `AuditInterceptor`
-- (`src/modules/audit-logs/audit.interceptor.ts`) — barcha POST/PATCH/
-- PUT/DELETE so'rovlarini va login muvaffaqiyat/xatosini avtomatik yozadi.
--
-- Idempotent — `IF NOT EXISTS` tufayli bazada jadval mavjud bo'lsa ham
-- xavfsiz qayta ishga tushiriladi. 01-schema.sql dagi (pg_dump) formatdan
-- farqli ravishda bu fayl TO'G'RIDAN-TO'G'RI `psql -f` bilan ishlaydi (01/02/03
-- fayllaridagi `set_config('search_path', '', false)` muammosi bu yerda yo'q —
-- BASELINE.md, 3-bo'lim).
--
-- Ishlatish:
--   psql -h 127.0.0.1 -U postgres -d binokor_db   -f 04-audit-log.sql
--   psql -h 127.0.0.1 -U postgres -d binokor_test -f 04-audit-log.sql
-- =============================================================================

CREATE TABLE IF NOT EXISTS audit_logs (
    id integer GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    user_id integer,
    user_role character varying(20),
    action character varying(30) NOT NULL,
    entity character varying(50) NOT NULL,
    entity_id character varying(50),
    method character varying(10) NOT NULL,
    path character varying(255) NOT NULL,
    status_code integer NOT NULL,
    ip_address character varying(64),
    user_agent character varying(500),
    summary text,
    created_at timestamp with time zone DEFAULT now() NOT NULL,
    CONSTRAINT "FK_audit_logs_user_id" FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE SET NULL
);

CREATE INDEX IF NOT EXISTS idx_audit_logs_user_id ON audit_logs USING btree (user_id);
CREATE INDEX IF NOT EXISTS idx_audit_logs_entity ON audit_logs USING btree (entity, entity_id);
CREATE INDEX IF NOT EXISTS idx_audit_logs_created_at ON audit_logs USING btree (created_at DESC);

COMMENT ON TABLE audit_logs IS 'SYS-02 — o''zgartiruvchi so''rovlar va login urinishlarining o''zgarmas tarixi.';

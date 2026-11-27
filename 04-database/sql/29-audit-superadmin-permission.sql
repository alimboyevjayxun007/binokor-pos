-- =============================================================================
-- BINOKOR — 29-audit-superadmin-permission.sql
-- AUD-02 (ACCEPTANCE-2.md, A.7) — SUPERADMIN uchun `GET /audit-logs` ruxsati.
-- =============================================================================
--
-- `audit-logs.controller.ts`dagi `@Roles(ADMIN)` endi `@Roles(ADMIN,
-- SUPERADMIN)`ga kengaytiriladi — AUD-02 qabul mezoni ("SUPERADMIN to'liq
-- auditni ko'ra olsin", A.7). Bu `role-permissions-consistency.spec.ts`ni
-- (PRM-01) BUZARDI, chunki u HAR bir `@Roles(...)` ni `role_permissions`
-- jadvali bilan AYNAN solishtiradi — shuning uchun shu yerda MUVOZANAT
-- qatori qo'shiladi.
--
-- Diqqat: SUPERADMIN uchun BUTUNLAY YANGI kod (`platform.audit.read`)
-- EMAS — `audit_logs.read`ning O'ZIGA SUPERADMIN qatori qo'shiladi. Sabab:
-- `PermissionsGuard` (`permissions.guard.ts`) ko'p kodni AND mantig'i bilan
-- tekshiradi (OR emas) — agar ikki xil kod (`audit_logs.read` ADMIN uchun,
-- `platform.audit.read` SUPERADMIN uchun) ishlatilsa, `AuditLogsController`
-- UMUMAN `@RequirePermission` ISHLATMAYDI (faqat `@Roles`), shuning uchun
-- bu muammo amalda yo'q — LEKIN PRM-01 konsistentlik testi `@Roles`
-- dekoratoridan KUTILGAN rollarni (`ADMIN`, `SUPERADMIN`) `role_permissions`
-- jadvalidagi `audit_logs.read` qatorlari bilan AYNAN (sort qilib)
-- solishtiradi — demak ikkisi ham SHU BIR kodga yozilishi SHART.
-- `platform.audit.read` kodi (28-permissions-model.sql'da ALLAQACHON
-- band qilingan, SA bosqichida "hali yozilmagan" izohi bilan) BO'SH
-- QOLDIRILADI — PRM-01ning "platform.* FAQAT SUPERADMIN qatoriga yozilgan"
-- testi (`role-permissions-consistency.spec.ts:123-132`) ALLAQACHON uni
-- tasdiqlagan, bu yerda TEGILMAYDI.
--
-- Idempotent — `ON CONFLICT (role, permission_code) DO NOTHING`.
-- Ma'lumotga tegilmaydi, faqat BITTA qator qo'shiladi.
--
-- Ishlatish:
--   psql -h 127.0.0.1 -U postgres -d binokor_db   -f 29-audit-superadmin-permission.sql
--   psql -h 127.0.0.1 -U postgres -d binokor_test -f 29-audit-superadmin-permission.sql
-- =============================================================================

BEGIN;

INSERT INTO role_permissions (role, permission_code)
VALUES ('SUPERADMIN', 'audit_logs.read')
ON CONFLICT (role, permission_code) DO NOTHING;

COMMIT;

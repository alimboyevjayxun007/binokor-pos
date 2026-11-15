-- =============================================================================
-- BINOKOR — 25-missing-fk-indexes.sql
-- Yakuniy jonli sinov (2026-11-14/15), 4-band: indekssiz tashqi kalitlar
-- =============================================================================
--
-- Muammo: loyihada avvaldan belgilangan invariant — "indekssiz tashqi kalit
-- bo'lmasligi kerak" (har bir FK ustunida indeks bo'lishi SHART, aks holda
-- JOIN/CASCADE operatsiyalari butun jadvalni skanerlaydi). Tester quyidagi
-- so'rov bilan tekshirdi (ikkala bazada ham, `04-database/testlar/
-- integratsiya-test.py`dagi "Indekssiz tashqi kalit yo'q" bandi bilan BIR
-- XIL mantiq):
--
--   SELECT conrelid::regclass, a.attname FROM pg_constraint c
--   JOIN pg_attribute a ON a.attrelid=c.conrelid AND a.attnum=ANY(c.conkey)
--   WHERE c.contype='f' AND c.connamespace='public'::regnamespace
--     AND NOT EXISTS (SELECT 1 FROM pg_index i
--                      WHERE i.indrelid=c.conrelid AND a.attnum=i.indkey[0]);
--
-- 7 ta FK indekssiz topildi — D/E-bo'lim (RET-05/06, POS-03) jadvallari
-- qo'shilganda ba'zi FK ustunlariga indeks qo'yilgan (masalan
-- `idx_supplies_supplier`), lekin QUYIDAGI 7 tasi QOLDIRILGAN:
--   unit_conversions.unit_id, supplies.created_by,
--   supplier_payments.user_id, warehouse_transfers.sent_by,
--   warehouse_transfers.received_by, cash_shifts.opened_by,
--   cash_shifts.closed_by.
-- (`binokor_db` va `binokor_test` ikkisida ham AYNAN SHU 7 ta — sxema
-- drift yo'q.)
--
-- Idempotent — `CREATE INDEX IF NOT EXISTS`. Ma'lumotga tegilmaydi.
--
-- Ishlatish:
--   psql -h 127.0.0.1 -U postgres -d binokor_db   -f 25-missing-fk-indexes.sql
--   psql -h 127.0.0.1 -U postgres -d binokor_test -f 25-missing-fk-indexes.sql
-- =============================================================================

CREATE INDEX IF NOT EXISTS idx_unit_conversions_unit     ON unit_conversions (unit_id);
CREATE INDEX IF NOT EXISTS idx_supplies_created_by       ON supplies (created_by);
CREATE INDEX IF NOT EXISTS idx_supplier_payments_user    ON supplier_payments (user_id);
CREATE INDEX IF NOT EXISTS idx_transfers_sent_by         ON warehouse_transfers (sent_by);
CREATE INDEX IF NOT EXISTS idx_transfers_received_by     ON warehouse_transfers (received_by);
CREATE INDEX IF NOT EXISTS idx_cash_shifts_opened_by     ON cash_shifts (opened_by);
CREATE INDEX IF NOT EXISTS idx_cash_shifts_closed_by     ON cash_shifts (closed_by);

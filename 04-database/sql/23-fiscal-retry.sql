-- =============================================================================
-- BINOKOR — 23-fiscal-retry.sql
-- E1 (ACCEPTANCE.md POS-05 "fon-job qayta urinishi" + 48 soatlik offlayn
-- oyna, 943-son Qaror): E2 qoldirgan ochiq band — fon-job orqali qayta
-- urinish va qayta urinish chegarasidan oshganini kuzatish uchun ustunlar
-- =============================================================================
--
-- Muammo: `orders.fiscal_status` faqat (a) sotuv yaratilgandagi ichki
-- (sinxron) 3 martagacha urinish va (b) qo'lda `POST /fiscal/orders/:id/retry`
-- orqali yangilanardi — muntazam FON-JOB orqali qayta urinish (va qancha
-- marta urinilgani) hech qayerda kuzatilmasdi.
--
-- Yechim:
--   * `orders.fiscal_retry_count` — `fiscal:retry` skripti (fon-job, tashqi
--     cron orqali chaqiriladi, `npm run fiscal:retry`) har safar bu sotuvni
--     qayta urinishda oshiradi. `FiscalStatus` ga `URINISH_TUGADI` qiymati
--     qo'shildi (`enums.ts`) — chegaradan (`FISCAL_MAX_BACKGROUND_RETRIES`)
--     oshgan sotuv shu ALOHIDA holatga o'tadi (operator ANIQ rad etgan
--     `XATOLIK` bilan aralashtirilmaydi).
--   * `orders.fiscal_last_retry_at` — oxirgi fon-job urinishi vaqti (audit/
--     diagnostika uchun, "necha soatdan beri urinilmayapti" savoliga javob).
--   * `chk_orders_fiscal_status` CHECK constraint `URINISH_TUGADI`ni ham
--     qabul qiladi (eski constraint o'chirilib qayta yaratiladi).
--
-- Idempotent. `binokor_db`dagi mavjud 109 sotuv `fiscal_retry_count=0`,
-- `fiscal_last_retry_at=NULL` bilan qoladi.
--
-- Ishlatish:
--   psql -h 127.0.0.1 -U postgres -d binokor_db   -f 23-fiscal-retry.sql
--   psql -h 127.0.0.1 -U postgres -d binokor_test -f 23-fiscal-retry.sql
-- =============================================================================

ALTER TABLE orders ADD COLUMN IF NOT EXISTS fiscal_retry_count integer NOT NULL DEFAULT 0;
ALTER TABLE orders ADD COLUMN IF NOT EXISTS fiscal_last_retry_at timestamptz;

DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'chk_orders_fiscal_status') THEN
    ALTER TABLE orders DROP CONSTRAINT chk_orders_fiscal_status;
  END IF;
  ALTER TABLE orders ADD CONSTRAINT chk_orders_fiscal_status
    CHECK (fiscal_status IN ('SOZLANMAGAN', 'KUTILMOQDA', 'MUVAFFAQIYATLI', 'XATOLIK', 'URINISH_TUGADI'));
END $$;

COMMENT ON COLUMN orders.fiscal_retry_count IS
  'E1 — fiscal:retry fon-job skripti necha marta qayta uringanini sanaydi (ichki avtomatik 3 urinish bilan aralashtirilmaydi).';
COMMENT ON COLUMN orders.fiscal_last_retry_at IS
  'E1 — fiscal:retry fon-job skriptining oxirgi urinish vaqti.';
COMMENT ON COLUMN orders.fiscal_status IS
  'POS-05 — fiskal holati. SOZLANMAGAN (standart) | KUTILMOQDA | MUVAFFAQIYATLI | XATOLIK | '
  'URINISH_TUGADI (fon-job chegaradan oshib urinishni to''xtatdi). NullFiscalAdapter hech qachon MUVAFFAQIYATLI qaytarmaydi.';

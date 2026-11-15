-- =============================================================================
-- BINOKOR — 09-order-number-counters.sql
-- DAT-03 (ACCEPTANCE.md + PROBLEM_FIX_27_10_2026.md, domen eksperti
-- tuzatishi 2026-10-27): buyurtma raqami poyga holati (yillik hisoblagich)
-- =============================================================================
--
-- Muammo: `orders.service.ts` keyingi sotuv raqamini "shu yildagi eng katta
-- order_number"ni `pessimistic_write` qulfi bilan izlab topardi. Bo'sh
-- jadvalga (yangi yil boshida yoki demo bazada) FOR UPDATE qulf qo'yib
-- bo'lmaydi — ikki parallel sotuv bir xil `SOT-2026-000001` raqamini olib,
-- ikkinchisi `UQ_order_number` bilan qulardi.
--
-- Yechim (global SEQUENCE EMAS — u yillik qayta boshlash qoidasini buzardi):
-- har YIL uchun alohida qator (`year` PRIMARY KEY). Raqam atomik
--   INSERT ... ON CONFLICT (year) DO UPDATE SET last_seq = last_seq + 1
--   RETURNING last_seq
-- orqali olinadi — Postgres bu amalni bitta satr darajasida ATOMIK
-- bajaradi, bo'sh jadvalda ham (INSERT qismi ishga tushadi, `last_seq=1`).
--
-- Idempotent — `CREATE TABLE IF NOT EXISTS`. `binokor_db`dagi mavjud
-- `orders` yozuvlari O'CHIRILMAYDI — faqat BACKFILL qilinadi: har bir yil
-- uchun mavjud eng katta ketma-ket raqam hisoblagichga yoziladi, shunda
-- keyingi sotuv eski raqamlar bilan TO'QNASHMAYDI.
--
-- Ishlatish:
--   psql -h 127.0.0.1 -U postgres -d binokor_db   -f 09-order-number-counters.sql
--   psql -h 127.0.0.1 -U postgres -d binokor_test -f 09-order-number-counters.sql
-- =============================================================================

CREATE TABLE IF NOT EXISTS order_number_counters (
    year integer PRIMARY KEY,
    last_seq integer NOT NULL DEFAULT 0
);

COMMENT ON TABLE order_number_counters IS
    'DAT-03 — yillik sotuv raqami hisoblagichi. Har bir yil uchun bitta qator; '
    'keyingi raqam ATOMIK UPSERT (INSERT ... ON CONFLICT DO UPDATE ... RETURNING) '
    'orqali olinadi, shuning uchun bo''sh jadval/yangi yil poyga holatiga olib kelmaydi.';

-- Backfill: mavjud `orders.order_number`lar asosida har bir yil uchun
-- hisoblagichni sinxronlashtirish. `ON CONFLICT ... DO UPDATE` bilan FAQAT
-- KATTAROQ qiymatga yangilanadi — shuning uchun bu bloqni bir necha marta
-- (yoki hisoblagich allaqachon oldinda bo'lsa ham) xavfsiz qayta ishga
-- tushirish mumkin.
INSERT INTO order_number_counters (year, last_seq)
SELECT
    substring(order_number FROM 'SOT-(\d{4})-\d{6}')::int AS year,
    MAX(substring(order_number FROM 'SOT-\d{4}-(\d{6})')::int) AS last_seq
FROM orders
WHERE order_number ~ '^SOT-\d{4}-\d{6}$'
GROUP BY substring(order_number FROM 'SOT-(\d{4})-\d{6}')::int
ON CONFLICT (year) DO UPDATE
    SET last_seq = GREATEST(order_number_counters.last_seq, EXCLUDED.last_seq);

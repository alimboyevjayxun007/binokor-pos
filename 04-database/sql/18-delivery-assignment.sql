-- =============================================================================
-- BINOKOR — 18-delivery-assignment.sql
-- D3 (ACCEPTANCE.md, D-bo'lim izohi — "B bo'limi soha mutaxassisi qabul
-- auditi"dagi "omborchidan mijoz telefoni/manzili to'g'ri yashirildi, lekin
-- real do'konda tovarni aynan omborchi/haydovchi yetkazadi" topilmasi):
-- yetkazishga tayinlash
-- =============================================================================
--
-- Muammo: SEC-03/PII qoidasi bo'yicha OMBORCHI dan mijozning telefoni va
-- manzili to'g'ri yashirilgan edi, lekin real do'konda tovarni aynan
-- omborchi/haydovchi yetkazadi va unga manzil bilan telefon kerak. Tizimda
-- "yetkazishga tayinlash" tushunchasi umuman yo'q edi — yetkazish jarayoni
-- tizimdan tashqarida, qog'ozda qolardi.
--
-- Yechim: `orders`ga yetkazish tayinlovi — kim yetkazadi
-- (`delivery_user_id`, FK `users`), tayinlangan/yakunlangan vaqt va
-- yetkazish holati (`delivery_status`). Mavjud `status` (YANGI/
-- TASDIQLANGAN/...) bilan ARALASHTIRILMAYDI — mustaqil, alohida maydonlar.
--
-- PII ochilishi (`OrdersService.canSeeCustomerContactForDelivery`): OMBORCHI
-- mijoz `phone`/`address`ni FAQAT shu buyurtma unga tayinlangan
-- (`delivery_user_id = joriy xodim`) VA yetkazish hali yakunlanmagan
-- (`delivery_status != 'YETKAZILDI'`) bo'lsa ko'radi — faqat bitta buyurtma
-- tafsilotida (`GET /orders/:id`), ro'yxatda (`GET /orders`) hamon yashirin.
--
-- Idempotent — `ADD COLUMN IF NOT EXISTS` / `DO $$ ... EXCEPTION WHEN
-- duplicate_object`. Mavjud qatorlar o'zgarmaydi (`delivery_status`
-- standart `TAYINLANMAGAN`, `delivery_user_id` `NULL`).
--
-- Ishlatish:
--   psql -h 127.0.0.1 -U postgres -d binokor_db   -f 18-delivery-assignment.sql
--   psql -h 127.0.0.1 -U postgres -d binokor_test -f 18-delivery-assignment.sql
-- =============================================================================

DO $$ BEGIN
    CREATE TYPE orders_delivery_status_enum AS ENUM ('TAYINLANMAGAN', 'TAYINLANDI', 'YETKAZILDI');
EXCEPTION
    WHEN duplicate_object THEN NULL;
END $$;

ALTER TABLE orders
    ADD COLUMN IF NOT EXISTS delivery_user_id integer REFERENCES users(id) ON DELETE RESTRICT;

ALTER TABLE orders
    ADD COLUMN IF NOT EXISTS delivery_status orders_delivery_status_enum NOT NULL DEFAULT 'TAYINLANMAGAN';

ALTER TABLE orders
    ADD COLUMN IF NOT EXISTS delivery_assigned_at timestamp with time zone;

ALTER TABLE orders
    ADD COLUMN IF NOT EXISTS delivery_completed_at timestamp with time zone;

CREATE INDEX IF NOT EXISTS idx_orders_delivery_user ON orders(delivery_user_id);
CREATE INDEX IF NOT EXISTS idx_orders_delivery_status ON orders(delivery_status);

COMMENT ON COLUMN orders.delivery_user_id IS
    'D3 — RET-06: buyurtmani yetkazishga tayinlangan xodim (OMBORCHI yoki ADMIN/MENEJER). '
    'NULL = hali tayinlanmagan.';
COMMENT ON COLUMN orders.delivery_status IS
    'D3 — orders.status (YANGI/TASDIQLANGAN/...) bilan ARALASHTIRILMAYDI: '
    'TAYINLANMAGAN -> TAYINLANDI -> YETKAZILDI. Faqat TAYINLANDI bosqichida '
    'tayinlangan OMBORCHI mijoz manzili/telefonini ko''radi (kontekstli PII istisnosi).';

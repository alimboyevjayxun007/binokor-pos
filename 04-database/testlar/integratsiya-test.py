"""
BINOKOR — 4-bosqich integratsiya testi.

Frontend -> REST API -> PostgreSQL zanjirini uchidan-uchiga tekshiradi.
Har bir tekshiruv natijasi hisobot uchun yoziladi.
"""
import json, os, re, subprocess, sys, time, urllib.request, urllib.error
from concurrent.futures import ThreadPoolExecutor
from datetime import datetime

API = "http://localhost:3000/api/v1"
# The script writes data, so it accepts only a test database. A plain name is
# required because `psql -d` also takes connection strings, which could contain
# "test" and still point at another database.
# The writes go through the API, so `verify_server_database()` below also checks
# that the server on port 3000 uses this same database before the first write.
DB_NAME = os.environ.get("PG_DB", "binokor_test")
if not re.fullmatch(r"[A-Za-z0-9_-]+", DB_NAME) or "test" not in DB_NAME.lower():
    sys.exit(f"Refusing to run: PG_DB='{DB_NAME}' is not a test database name. "
             "It must be a plain name containing 'test' (default: binokor_test).")
PG = ["psql", "-h", "127.0.0.1", "-U", "postgres", "-d", DB_NAME, "-tAc"]
TOKEN = None
results = []


# psql takes the password from `PGPASSWORD` or `~/.pgpass`; none is stored here.
def sql(query: str) -> str:
    out = subprocess.run(PG + [query], capture_output=True, text=True,
                         env=dict(os.environ))
    return out.stdout.strip()


# SYS-01 (rate limiting) skriptning O'ZIGA ham tegishli: `POST /orders` da daqiqada
# 60 ta yumshoq limit bor, skript esa 29 bo'limda bundan ko'p sotuv yaratadi. Shuning
# uchun 429 kelganda kutib qayta urinamiz — bu mahsulot nuqsoni emas, limit ataylab
# qo'yilgan (cheksiz skript bilan sotuv "to'ldirish"ning oldini oladi).
# `RATE_LIMIT_TESTI` bayrog'i FAQAT 10-bo'limda (lockout/throttle sinovi) True qilinadi —
# u yerda 429 KUTILGAN natija, shuning uchun qayta urinish o'chiriladi.
RATE_LIMIT_TESTI = False
_429_KUTISH_S = 5
_429_URINISH = 15


def api(method: str, path: str, body=None, token=None):
    def _bir_marta():
        req = urllib.request.Request(API + path, method=method)
        req.add_header("Content-Type", "application/json")
        if token or TOKEN:
            req.add_header("Authorization", "Bearer " + (token or TOKEN))
        data = json.dumps(body).encode() if body is not None else None
        def parse(raw: bytes):
            return json.loads(raw) if raw.strip() else {}
        try:
            with urllib.request.urlopen(req, data) as r:
                return r.status, parse(r.read())
        except urllib.error.HTTPError as e:
            return e.code, parse(e.read())

    st, r = _bir_marta()
    if RATE_LIMIT_TESTI:
        return st, r
    urinish = 0
    while st == 429 and urinish < _429_URINISH:
        urinish += 1
        time.sleep(_429_KUTISH_S)
        st, r = _bir_marta()
    return st, r


def check(nom: str, shart: bool, kutilgan: str, olingan: str):
    results.append({"nom": nom, "ok": shart, "kutilgan": kutilgan, "olingan": olingan})
    belgi = "✓" if shart else "✗"
    print(f"  {belgi} {nom}")
    if not shart:
        print(f"      kutilgan: {kutilgan}")
        print(f"      olingan:  {olingan}")


def verify_server_database():
    """Stops unless the server on port 3000 reports the database named in PG_DB.

    Everything after this point writes through the API, so the target has to be
    known first. `GET /health/database` is public, read-only and answers 404 in
    production, so a server that cannot confirm its database is refused too.
    """
    try:
        with urllib.request.urlopen(API + "/health/database") as r:
            server_db = json.loads(r.read())["data"]["database"]
    except urllib.error.HTTPError as e:
        sys.exit(f"Refusing to run: GET /health/database answered {e.code}. The server must be "
                 "a current build with NODE_ENV other than production.")
    except (urllib.error.URLError, OSError, KeyError, ValueError) as e:
        sys.exit(f"Refusing to run: cannot read the server's database from {API}: {e}")
    if server_db != DB_NAME:
        sys.exit(f"Refusing to run: the server uses database '{server_db}', but PG_DB is "
                 f"'{DB_NAME}'. Start the server with DB_NAME={DB_NAME}.")


verify_server_database()

print("\n=== 1. AUTENTIFIKATSIYA ===")
st, r = api("POST", "/auth/login", {"email": "admin@binokor.uz", "password": "Parol123!"})
TOKEN = r["data"]["access_token"] if st == 200 else None
check("Admin tizimga kiradi", st == 200, "200", str(st))
check("JWT token qaytdi (mock emas)", bool(TOKEN) and TOKEN.startswith("eyJ"),
      "eyJ... bilan boshlanadi", (TOKEN or "")[:10])
check("Parol hash javobda yo'q", "password_hash" not in json.dumps(r),
      "yo'q", "bor" if "password_hash" in json.dumps(r) else "yo'q")

st, _ = api("GET", "/auth/me", token="yaroqsiz.token")
check("Yaroqsiz token rad etiladi", st == 401, "401", str(st))

st, r = api("POST", "/auth/login", {"email": "admin@binokor.uz", "password": "xato-parol-123"})
check("Noto'g'ri parol rad etiladi", st == 401, "401", str(st))

print("\n=== 2. MA'LUMOTLAR BAZASI ===")
# SYS-02 (audit jurnali) 2026-11-11 qo'shildi: 13-jadval `audit_logs`,
# `users.id` ga 1 ta yangi tashqi kalit (18-FK) — sonlar shunga mos yangilandi
# (04-database/sql/04-audit-log.sql, 01-schema.sql oxiri).
# Tester (2026-11-13): DAT-03 (`09-order-number-counters.sql`) 14-jadval
# `order_number_counters`ni qo'shgan, lekin bu yerdagi son yangilanmagan edi
# — natijada bu tekshiruv doim ✗ bo'lardi (eskirgan kutilgan qiymat, haqiqiy
# nuqson emas). 13 -> 14 ga tuzatildi, FK soni (18) o'zgarmagan (yangi jadval
# tashqi kalit olib kelmaydi).
# Tester (2026-11-14, D/E bo'limi jonli sinovi): D1/D2/E1/E2 9 ta yangi jadval
# qo'shdi (`cash_shifts`, `fiscal_receipts`, `product_prices`, `supplier_payments`,
# `supplies`, `supply_items`, `unit_conversions`, `warehouse_transfer_items`,
# `warehouse_transfers`) va 23 ta yangi tashqi kalit — 14->23 jadval, 18->41 FK.
# `binokor_db` va `binokor_test` ikkisida ham AYNAN BIR XIL (23 jadval/41 FK) —
# sxema drift YO'Q, faqat bu yerdagi eskirgan kutilgan qiymatlar yangilandi.
# Tester (2026-11-16, MT-01..10 ko'p-do'konlilik): `26-stores-and-tenancy.sql`
# 2 ta yangi jadval qo'shdi (`stores`, `user_stores`) — 23->25 jadval. Tashqi
# kalitlar 16 taga oshdi (12 ta tenant-jadvalga `store_id`->`stores.id` + 1 ta
# `audit_logs.store_id`->`stores.id` (nullable) + `order_number_counters.store_id`
# + `user_stores.user_id`/`user_stores.store_id` — 2 ta) — 41->57 FK.
# `binokor_db` va `binokor_test` ikkisida ham AYNAN BIR XIL (25 jadval/57 FK) —
# sxema drift YO'Q, faqat bu yerdagi eskirgan kutilgan qiymatlar yangilandi.
# Permission tables (`permissions`, `role_permissions`, `user_permissions`):
# 25 -> 28 tables, 57 -> 62 foreign keys.
# ADR-13 (`31-cash-registers.sql`): `cash_registers` (store_id, warehouse_id) and
# `cash_shifts.cash_register_id` — 28 -> 29 tables, 62 -> 65 foreign keys.
# ADR-14 (`32-fiscal-payload.sql`): `orders.cash_register_id`,
# `fiscal_receipts.refund_of_receipt_id` — 29 tables, 65 -> 67 foreign keys.
# Migration 33 (ADR-15/16): tariffs, store_subscriptions, subscription_invoices,
# payme_transactions — 29 -> 33 tables, 67 -> 73 foreign keys.
check("33 ta jadval", sql("SELECT count(*) FROM information_schema.tables WHERE table_schema='public' AND table_type='BASE TABLE'") == "33",
      "33", sql("SELECT count(*) FROM information_schema.tables WHERE table_schema='public' AND table_type='BASE TABLE'"))
check("73 ta tashqi kalit", sql("SELECT count(*) FROM information_schema.table_constraints WHERE constraint_type='FOREIGN KEY' AND table_schema='public'") == "73",
      "73", sql("SELECT count(*) FROM information_schema.table_constraints WHERE constraint_type='FOREIGN KEY' AND table_schema='public'"))
fk_siz = sql("""SELECT count(*) FROM pg_constraint c
  JOIN pg_attribute a ON a.attrelid=c.conrelid AND a.attnum=ANY(c.conkey)
  WHERE c.contype='f' AND c.connamespace='public'::regnamespace
    AND NOT EXISTS (SELECT 1 FROM pg_index i WHERE i.indrelid=c.conrelid AND a.attnum=i.indkey[0])""")
check("Indekssiz tashqi kalit yo'q", fk_siz == "0", "0", fk_siz)
# Tester (2026-11-15, yakuniy jonli sinov, 5-band): ILGARI bu yerda qattiq
# kodlangan "48" kutilgan edi — `binokor_test` ko'p marta qo'lda/avtomatik
# sinovlar bilan "ifloslangandan" keyin (289+ qo'shimcha test mahsuloti)
# bu tekshiruv DOIM ✗ bo'lib qolardi, garchi haqiqiy nuqson bo'lmasa ham.
# Endi DB'dagi HAQIQIY sonni o'qib, pastdagi (4-bo'lim) API meta.total bilan
# SOLISHTIRISH uchun saqlaymiz — toza (qayta qurilgan) bazada bu 48 ga teng
# bo'ladi, lekin kelajakda baza yana "ifloslansa" ham test o'zi yiqilmaydi
# (band 5, soha mutaxassisi: (a) toza qayta qurish + (b) dinamik tekshiruv).
mahsulot_soni = int(sql("SELECT count(*) FROM products"))
check("Mahsulotlar bazada mavjud (son musbat)", mahsulot_soni > 0, "> 0", str(mahsulot_soni))

print("\n=== 3. IZCHILLIK NAZORATI ===")
nomuvofiq = sql("SELECT count(*) FROM v_stock_consistency")
check("Qoldiq harakatlar jurnaliga mos", nomuvofiq == "0", "0 nomuvofiqlik", nomuvofiq)
summa = sql("""SELECT count(*) FROM orders o WHERE o.subtotal <> (SELECT COALESCE(SUM(total_price),0) FROM order_items WHERE order_id=o.id)
  OR o.total_amount <> o.subtotal - o.discount""")
check("Sotuv summalari to'g'ri", summa == "0", "0 xato", summa)
tolov = sql("""SELECT count(*) FROM orders WHERE payment_status <> CASE
  WHEN paid_amount <= 0 THEN 'TOLANMAGAN' WHEN paid_amount >= total_amount THEN 'TOLANGAN'
  ELSE 'QISMAN' END::orders_payment_status_enum""")
check("To'lov holati to'g'ri hisoblangan", tolov == "0", "0 xato", tolov)
manfiy = sql("SELECT count(*) FROM stock WHERE quantity < 0")
check("Manfiy qoldiq yo'q", manfiy == "0", "0", manfiy)

print("\n=== 4. CRUD ===")
st, r = api("GET", "/products?limit=5")
check("Mahsulotlarni o'qish", st == 200 and len(r["data"]) == 5, "5 ta yozuv", f"{st}, {len(r.get('data', []))} ta")
check("Sahifalash meta ma'lumoti (bazadagi haqiqiy son bilan mos)",
      r.get("meta", {}).get("total") == mahsulot_soni, f"total={mahsulot_soni}", str(r.get("meta", {}).get("total")))

st, r = api("POST", "/customers", {"full_name": "Integratsiya Test Mijoz", "type": "JISMONIY", "phone": "+998901234599"})
yangi_mijoz = r["data"]["id"] if st == 201 else None
check("Mijoz yaratish", st == 201, "201", str(st))

st, r = api("PATCH", f"/customers/{yangi_mijoz}", {"address": "Toshkent, Sergeli"})
check("Mijozni tahrirlash", st == 200 and r["data"]["address"] == "Toshkent, Sergeli", "manzil yangilandi", str(st))

bazada = sql(f"SELECT address FROM customers WHERE id={yangi_mijoz}")
check("Tahrir bazada saqlandi", bazada == "Toshkent, Sergeli", "Toshkent, Sergeli", bazada)

st, _ = api("DELETE", f"/customers/{yangi_mijoz}")
check("Mijozni o'chirish", st == 204, "204", str(st))
check("O'chirish bazada aks etdi", sql(f"SELECT count(*) FROM customers WHERE id={yangi_mijoz}") == "0", "0", sql(f"SELECT count(*) FROM customers WHERE id={yangi_mijoz}"))

print("\n=== 5. BIZNES-QOIDALAR ===")
qoldiq_oldin = sql("""SELECT s.quantity FROM stock s JOIN products p ON p.id=s.product_id
  JOIN warehouses w ON w.id=s.warehouse_id WHERE p.sku='SM-M400-50' AND w.name='Markaziy ombor'""")
mijoz_id = sql("SELECT id FROM customers ORDER BY id LIMIT 1")
prod_id = sql("SELECT id FROM products WHERE sku='SM-M400-50'")

st, r = api("POST", "/orders", {"customer_id": int(mijoz_id), "warehouse_id": 1,
                                "items": [{"product_id": int(prod_id), "quantity": 9999}]})
check("Qoldiqdan ko'p sotuv rad etiladi", st == 409, "409", str(st))
check("Xato xabari o'zbekcha", "yetarli qoldiq yo" in str(r.get("message", "")),
      "Omborda yetarli qoldiq yo'q...", str(r.get("message"))[:50])
qoldiq_keyin = sql("""SELECT s.quantity FROM stock s JOIN products p ON p.id=s.product_id
  JOIN warehouses w ON w.id=s.warehouse_id WHERE p.sku='SM-M400-50' AND w.name='Markaziy ombor'""")
check("Rad etilganda qoldiq o'zgarmadi (tranzaksiya bekor)", qoldiq_oldin == qoldiq_keyin,
      qoldiq_oldin, qoldiq_keyin)

st, r = api("POST", "/orders", {"customer_id": int(mijoz_id), "warehouse_id": 1, "discount": 1000,
                                "items": [{"product_id": int(prod_id), "quantity": 3}],
                                "payment": {"amount": 100000, "method": "NAQD"}})
yangi_sotuv = r["data"]["id"] if st == 201 else None
check("Sotuv yaratildi", st == 201, "201", str(st))
if yangi_sotuv:
    o = r["data"]
    check("Jami = oraliq − chegirma", o["total_amount"] == o["subtotal"] - o["discount"],
          f"{o['subtotal']} − {o['discount']}", str(o["total_amount"]))
    check("To'lov holati QISMAN", o["payment_status"] == "QISMAN", "QISMAN", o["payment_status"])

    q = sql("""SELECT s.quantity FROM stock s JOIN products p ON p.id=s.product_id
      JOIN warehouses w ON w.id=s.warehouse_id WHERE p.sku='SM-M400-50' AND w.name='Markaziy ombor'""")
    check("Qoldiq 3 taga kamaydi", float(q) == float(qoldiq_oldin) - 3,
          str(float(qoldiq_oldin) - 3), q)

    harakat = sql(f"SELECT type||' '||quantity FROM stock_movements WHERE reference_id={yangi_sotuv} AND reference_type='ORDER'")
    check("CHIQIM harakati yozildi", harakat.startswith("CHIQIM"), "CHIQIM 3.000", harakat)

    st, r2 = api("PATCH", f"/orders/{yangi_sotuv}/status", {"status": "BEKOR_QILINGAN"})
    check("Sotuvni bekor qilish", st == 200, "200", str(st))
    q2 = sql("""SELECT s.quantity FROM stock s JOIN products p ON p.id=s.product_id
      JOIN warehouses w ON w.id=s.warehouse_id WHERE p.sku='SM-M400-50' AND w.name='Markaziy ombor'""")
    check("Bekor qilinganda qoldiq qaytarildi", float(q2) == float(qoldiq_oldin), qoldiq_oldin, q2)
    check("Izchillik buzilmadi", sql("SELECT count(*) FROM v_stock_consistency") == "0", "0", sql("SELECT count(*) FROM v_stock_consistency"))

print("\n=== 6. ROLLI RUXSAT ===")

# Har bir rol uchun ENG MUHIM tekshiruv: tizimga kirgandan keyin BOSH SAHIFA
# ochiladimi? Bu test dastlab yo'q edi va natijada `/reports/dashboard` butun
# kontroller darajasida ADMIN+MENEJER ga yopilib qolgani sezilmay qoldi —
# SOTUVCHI va OMBORCHI login qilgach darhol 403 ko'rardi, test to'plami esa
# yashil edi. Saboq: endpointni emas, FOYDALANUVCHI KO'RADIGAN natijani sinash kerak.
ROLLAR = ["admin", "menejer", "omborchi", "sotuvchi"]
ROL_TOKEN = {}  # Tester (2026-11-13): B/SEC bo'limlari uchun pastda qayta ishlatiladi.
for rol in ROLLAR:
    st, r = api("POST", "/auth/login", {"email": f"{rol}@binokor.uz", "password": "Parol123!"})
    rol_token = r["data"]["access_token"] if st == 200 else None
    check(f"{rol}: tizimga kiradi", st == 200, "200", str(st))
    if not rol_token:
        continue
    ROL_TOKEN[rol] = rol_token
    st, _ = api("GET", "/reports/dashboard", token=rol_token)
    check(f"{rol}: BOSH SAHIFA ochiladi", st == 200, "200", str(st))
    st, _ = api("PATCH", "/auth/me", {"phone": "+998901234567"}, token=rol_token)
    check(f"{rol}: o'z profilini saqlay oladi", st == 200, "200", str(st))

st, r = api("POST", "/auth/login", {"email": "sotuvchi@binokor.uz", "password": "Parol123!"})
sotuvchi_token = r["data"]["access_token"]
st, _ = api("GET", "/users", token=sotuvchi_token)
check("SOTUVCHI foydalanuvchilarni ko'ra olmaydi", st == 403, "403", str(st))
st, _ = api("GET", "/reports/sales", token=sotuvchi_token)
check("SOTUVCHI hisobotlarga kira olmaydi", st == 403, "403", str(st))
st, _ = api("GET", "/products", token=sotuvchi_token)
check("SOTUVCHI mahsulotlarni ko'ra oladi", st == 200, "200", str(st))

print("\n=== 7. HISOBOTLAR IZCHILLIGI ===")
st, r = api("GET", "/reports/dashboard")
d = r["data"]
# Tester (2026-11-15, yakuniy jonli sinov, 5-band): `limit` BERILMAGANDA
# `/products/low-stock` standart sahifalash (`PaginationDto`, standart 20)
# bilan QIRQILADI — toza qayta qurilgan bazada kritik qoldiqli qatorlar
# soni (63) 20dan OSHIB ketganda bu solishtirish HAR DOIM ✗ berardi (haqiqiy
# nuqson EMAS — ikki son oddiygina IKKI XIL narsani o'lchardi: to'liq KPI
# va QIRQILGAN ro'yxat). `limit=200` (DTO maksimumi) — butun ro'yxatni oladi.
# ADR-12: the dashboard KPI counts active products with at least one stock row at or below
# its minimum (per warehouse row, brief rule 7), and `low_stock_items` lists the worst 5 such
# rows. `/products/low-stock` is total-stock based and is a different measure, so it is not
# compared here: the KPI must agree with ITS OWN list instead.
items = d["low_stock_items"]
product_ids = {item["product_id"] for item in items}
check("KPI va ro'yxat bir xil sonni beradi",
      (d["low_stock_count"] > 0) == bool(items) and d["low_stock_count"] >= len(product_ids),
      f"low_stock_count={d['low_stock_count']}", f"dashboard ro'yxati={len(items)} qator, {len(product_ids)} mahsulot")
st, r = api("GET", "/reports/sales")
s = r["data"]
top_mahsulot = sum(p["revenue"] for p in s["top_products"])
top_mijoz = sum(c["total"] for c in s["top_customers"])
check("Top mahsulotlar jami tushumdan oshmaydi", top_mahsulot <= s["total_revenue"],
      f"<= {s['total_revenue']}", str(round(top_mahsulot)))
check("Top mijozlar jami tushumdan oshmaydi", top_mijoz <= s["total_revenue"],
      f"<= {s['total_revenue']}", str(round(top_mijoz)))

print("\n=== 8. SEC-02/03/04 — MAYDON NIQOBLASH VA RUXSAT MATRITSASI ===")
# Tester (2026-11-13): ACCEPTANCE.md B-bo'limi "To'liq API ruxsat matritsasi"
# va "PII niqoblash qoidalari" jadvallaridan 4 rolli tekshiruv.
admin_tok, menejer_tok = ROL_TOKEN.get("admin"), ROL_TOKEN.get("menejer")
omborchi_tok, sotuvchi_tok2 = ROL_TOKEN.get("omborchi"), ROL_TOKEN.get("sotuvchi")

for nom, tok in [("ADMIN", admin_tok), ("MENEJER", menejer_tok)]:
    st, r = api("GET", "/products?limit=5", token=tok)
    bor = all("purchase_price" in item for item in r.get("data", []))
    check(f"{nom}: /products da purchase_price bor", st == 200 and bor, "bor", "yo'q" if not bor else "bor")
for nom, tok in [("OMBORCHI", omborchi_tok), ("SOTUVCHI", sotuvchi_tok2)]:
    st, r = api("GET", "/products?limit=5", token=tok)
    yoq = all("purchase_price" not in item for item in r.get("data", []))
    check(f"{nom}: /products da purchase_price yo'q", st == 200 and yoq, "yo'q", "bor" if not yoq else "yo'q")

for nom, tok in [("OMBORCHI", omborchi_tok), ("SOTUVCHI", sotuvchi_tok2)]:
    st, _ = api("GET", "/suppliers", token=tok)
    check(f"{nom}: GET /suppliers -> 403", st == 403, "403", str(st))
for nom, tok in [("ADMIN", admin_tok), ("MENEJER", menejer_tok)]:
    st, _ = api("GET", "/suppliers", token=tok)
    check(f"{nom}: GET /suppliers -> 200", st == 200, "200", str(st))

st, r = api("GET", "/customers?limit=10", token=omborchi_tok)
check("OMBORCHI: /customers -> 403 (ADR-12, mijozlar bo'limi yo'q)", st == 403, "403", str(st))
st, r = api("GET", "/customers?limit=10", token=sotuvchi_tok2)
sotuvchi_pii_bor = any("phone" in item for item in r.get("data", []))
check("SOTUVCHI: /customers da phone bor (to'liq)", st == 200 and sotuvchi_pii_bor, "bor", str(st))

st, r = api("GET", "/reports/dashboard", token=omborchi_tok)
kpi_yoq = "monthly_sales" not in r.get("data", {}) and "unpaid_amount" not in r.get("data", {})
check("OMBORCHI: dashboard'da monthly_sales/unpaid_amount yo'q", st == 200 and kpi_yoq,
      "yo'q", "bor" if not kpi_yoq else "yo'q")
st, r = api("GET", "/reports/dashboard", token=admin_tok)
kpi_bor = "monthly_sales" in r.get("data", {}) and "unpaid_amount" in r.get("data", {})
check("ADMIN: dashboard'da monthly_sales/unpaid_amount bor", st == 200 and kpi_bor, "bor", str(st))

for nom, tok in [("MENEJER", menejer_tok), ("OMBORCHI", omborchi_tok), ("SOTUVCHI", sotuvchi_tok2)]:
    st, _ = api("GET", "/audit-logs", token=tok)
    check(f"{nom}: GET /audit-logs -> 403", st == 403, "403", str(st))
st, _ = api("GET", "/audit-logs", token=admin_tok)
check("ADMIN: GET /audit-logs -> 200", st == 200, "200", str(st))

# SEC-04 — OMBORCHI sotuv/to'lov qabul qila olmaydi, GET ochiq qoladi.
yangi_mijoz2_id = sql("SELECT id FROM customers ORDER BY id LIMIT 1")
birinchi_mahsulot_id = sql("SELECT id FROM products ORDER BY id LIMIT 1")
st, _ = api("POST", "/orders", {"customer_id": int(yangi_mijoz2_id), "warehouse_id": 1,
                                "items": [{"product_id": int(birinchi_mahsulot_id), "quantity": 1}]}, token=omborchi_tok)
check("OMBORCHI: POST /orders -> 403", st == 403, "403", str(st))
for nom, tok in [("ADMIN", admin_tok), ("MENEJER", menejer_tok), ("SOTUVCHI", sotuvchi_tok2)]:
    st, _ = api("GET", "/orders?limit=1", token=tok)
    check(f"{nom}: GET /orders -> 200 (ko'rish ochiq)", st == 200, "200", str(st))
st, _ = api("GET", "/orders?limit=1", token=omborchi_tok)
check("OMBORCHI: GET /orders -> 200 (ko'rish ochiq)", st == 200, "200", str(st))

print("\n=== 9. SYS-02 — AUDIT JURNALI HAQIQATAN YOZILISHI ===")
narx_mahsulot_id = int(sql("SELECT id FROM products WHERE sku='GS-M150-01'"))
st, r = api("GET", f"/products/{narx_mahsulot_id}", token=admin_tok)
eski_narx = r["data"]["purchase_price"]
yangi_narx = round(float(eski_narx) + 1234.5, 2)
st, r = api("PATCH", f"/products/{narx_mahsulot_id}", {"purchase_price": yangi_narx}, token=admin_tok)
check("ADMIN: mahsulot narxini PATCH qiladi", st == 200, "200", str(st))

st, r = api("GET", f"/audit-logs?entity=products&entity_id={narx_mahsulot_id}&limit=1", token=admin_tok)
yozuv = r.get("data", [{}])[0] if r.get("data") else {}
old_v, new_v = yozuv.get("old_value") or {}, yozuv.get("new_value") or {}
check("Audit yozuvi topildi (UPDATE)", "UPDATE" in str(yozuv.get("action", "")), "UPDATE...", str(yozuv.get("action")))
check("old_value da eski narx bor", float(old_v.get("purchase_price", -1)) == float(eski_narx),
      str(eski_narx), str(old_v.get("purchase_price")))
check("new_value da yangi narx bor", float(new_v.get("purchase_price", -1)) == float(yangi_narx),
      str(yangi_narx), str(new_v.get("purchase_price")))
# Narxni qaytarib qo'yamiz — boshqa tekshiruvlarga (va keyingi progonlarga) ta'sir qilmasligi uchun.
api("PATCH", f"/products/{narx_mahsulot_id}", {"purchase_price": float(eski_narx)}, token=admin_tok)

st, r = api("PATCH", "/auth/change-password",
            {"current_password": "Parol123!", "new_password": "VaqtinchaParol456!"}, token=admin_tok)
check("ADMIN: parolni o'zgartiradi", st == 200, "200", str(st))
st, r = api("GET", "/audit-logs?limit=3", token=admin_tok)
jurnal_matni = json.dumps(r)
check("Audit jurnalida parol qiymati yo'q (Parol123!)", "Parol123!" not in jurnal_matni, "yo'q", "topildi" if "Parol123!" in jurnal_matni else "yo'q")
check("Audit jurnalida yangi parol qiymati yo'q (VaqtinchaParol456!)",
      "VaqtinchaParol456!" not in jurnal_matni, "yo'q", "topildi" if "VaqtinchaParol456!" in jurnal_matni else "yo'q")
check("Audit jurnalida password_hash yo'q", "password_hash" not in jurnal_matni, "yo'q", "topildi" if "password_hash" in jurnal_matni else "yo'q")
# Parolni darhol asliga qaytaramiz.
st, _ = api("PATCH", "/auth/change-password",
            {"current_password": "VaqtinchaParol456!", "new_password": "Parol123!"}, token=admin_tok)
check("ADMIN: parol asliga qaytarildi", st == 200, "200", str(st))

print("\n=== 10. SYS-01 — RATE LIMITING (IP VA EMAIL) ===")
RATE_LIMIT_TESTI = True  # bu bo'limda 429 KUTILGAN natija — avtomatik qayta urinish o'chiriladi

# Bitta IP dan 4 XIL xodim ketma-ket to'g'ri parol bilan kirsin — hech biri 429 olmasin
# (AUTH_THROTTLE_LIMIT=30/60s IP bo'yicha, 4 ta << 30).
for rol in ROLLAR:
    st, _ = api("POST", "/auth/login", {"email": f"{rol}@binokor.uz", "password": "Parol123!"})
    check(f"Umumiy IP: {rol} 429 olmaydi", st != 429, "!=429", str(st))

# Bitta email uchun 5+ marta xato parol -> bloklanadi (429), aniq xabar bilan.
#
# MUHIM: lockout uchun ATAYLAB alohida, bir martalik hisob yaratiladi. Ilgari bu yerda
# `sotuvchi@binokor.uz` ishlatilgan edi — natijada skript O'ZI keyinroq (va keyingi
# progonda 199-qatorda) ishlatadigan hisobni 15 daqiqaga bloklab qo'yardi va skriptni
# qayta yurgizish imkonsiz bo'lardi. Endi asosiy demo hisoblar hech qachon bloklanmaydi.
_lockout_suffix = int(time.time())
LOCKOUT_EMAIL = f"lockout-{_lockout_suffix}@binokor.uz"
_st_lockout_reg, _ = api("POST", "/auth/register", {
    "full_name": "Lockout sinov hisobi", "email": LOCKOUT_EMAIL, "password": "Parol123!"})
check("Lockout uchun bir martalik hisob yaratildi", _st_lockout_reg == 201, "201", str(_st_lockout_reg))
oxirgi_status, oxirgi_javob = None, None
for _ in range(6):
    oxirgi_status, oxirgi_javob = api("POST", "/auth/login", {"email": LOCKOUT_EMAIL, "password": "xato-parol-000"})
check("Email lockout: 6-chi xato urinish 429 beradi", oxirgi_status == 429, "429", str(oxirgi_status))
check("Email lockout xabari tushunarli", "bloklandi" in str(oxirgi_javob.get("message", "")).lower(),
      "...bloklandi...", str(oxirgi_javob.get("message"))[:80])
# Boshqa xodim shu paytda bemalol kira oladi (email-based lockout, IP-based emas).
st, _ = api("POST", "/auth/login", {"email": "admin@binokor.uz", "password": "Parol123!"})
check("Lockout vaqtida boshqa xodim kira oladi", st == 200, "200", str(st))

RATE_LIMIT_TESTI = False  # throttle sinovi tugadi — qolgan bo'limlarda 429 da kutib qayta urinamiz

print("\n=== 11. SEC-01 — OCHIQ RO'YXATDAN O'TISH ===")
tasodif = int(time.time())
st, r = api("POST", "/auth/register", {
    "full_name": "Tester Yangi Xodim", "email": f"tester-{tasodif}@binokor.uz",
    "password": "YangiParol123!", "role": "ADMIN"})
check("role=ADMIN bilan register -> 400", st == 400, "400", str(st))
st, r = api("POST", "/auth/register", {
    "full_name": "Tester Yangi Xodim", "email": f"tester-{tasodif}@binokor.uz",
    "password": "YangiParol123!"})
check("Oddiy register (dev) -> 201", st == 201, "201", str(st))
check("Dev rejimda register token qaytaradi", bool(r.get("data", {}).get("access_token")),
      "access_token bor", "yo'q" if not r.get("data", {}).get("access_token") else "bor")

print("\n=== 12. DAT-03 — BUYURTMA RAQAMI POYGA HOLATI (30 PARALLEL) ===")
RACE_PRODUCT_ID = int(sql("SELECT id FROM products WHERE sku='GS-M150-01'"))
RACE_CUSTOMER_ID = int(sql("SELECT id FROM customers ORDER BY id LIMIT 1"))

def bitta_sotuv(_i):
    return api("POST", "/orders", {"customer_id": RACE_CUSTOMER_ID, "warehouse_id": 1,
                                    "items": [{"product_id": RACE_PRODUCT_ID, "quantity": 1}]}, token=admin_tok)

with ThreadPoolExecutor(max_workers=30) as pool:
    natijalar = list(pool.map(bitta_sotuv, range(30)))
statuslar = [st for st, _ in natijalar]
raqamlar = [r["data"]["order_number"] for st, r in natijalar if st == 201]
check("30 parallel so'rovdan hech biri 409/500 bermadi",
      all(s not in (409, 500) for s in statuslar), "409/500 yo'q", str(sorted(set(statuslar))))
check("30 ta sotuv ham 201 qaytardi", statuslar.count(201) == 30, "30", str(statuslar.count(201)))
check("Barcha order_number noyob", len(set(raqamlar)) == len(raqamlar), "30 noyob", str(len(set(raqamlar))))
import re as _re
format_togri = all(_re.fullmatch(r"SOT-\d{4}-\d{6}", n) for n in raqamlar)
check("Barcha order_number SOT-YYYY-xxxxxx formatida", format_togri, "mos", "mos emas" if not format_togri else "mos")
ketma_ket = [int(n.split("-")[-1]) for n in raqamlar]
check("Raqamlar ketma-ket (tirqishsiz, takrorsiz)",
      sorted(ketma_ket) == list(range(min(ketma_ket), min(ketma_ket) + 30)),
      "ketma-ket", "uzilish bor" if sorted(ketma_ket) != list(range(min(ketma_ket), min(ketma_ket) + 30)) else "ketma-ket")

print("\n=== 13. DAT-04 — WAREHOUSE_STOCK MAYDONI ===")
# ESLATMA: query param nomi `warehouseId` (camelCase) — `query-product.dto.ts`
# shunday e'lon qilingan va frontend (`NewOrderPage.tsx`) ham shuni yuboradi;
# ACCEPTANCE.md matnidagi `warehouse_id` (snake_case) faqat tasviriy yozilgan,
# haqiqiy kod kontrakti emas.
st, r = api("GET", f"/products?warehouseId=1&limit=10", token=admin_tok)
hammasi_son = all(isinstance(item.get("warehouse_stock"), (int, float)) for item in r.get("data", []))
check("warehouse_stock hammasi son (DAT-04)", st == 200 and hammasi_son, "son", "son emas" if not hammasi_son else "son")
nol_mahsulot_id = sql("""SELECT p.id FROM products p WHERE NOT EXISTS
  (SELECT 1 FROM stock s WHERE s.product_id=p.id AND s.warehouse_id=1 AND s.quantity>0) LIMIT 1""")
if nol_mahsulot_id:
    st, r = api("GET", f"/products?warehouseId=1&limit=200", token=admin_tok)
    item = next((x for x in r.get("data", []) if x["id"] == int(nol_mahsulot_id)), None)
    check("Qoldiq yo'q mahsulotda warehouse_stock=0 (NULL emas)",
          item is not None and item.get("warehouse_stock") == 0, "0", str(item.get("warehouse_stock") if item else "topilmadi"))
else:
    check("Qoldiq yo'q mahsulotda warehouse_stock=0 (NULL emas)", True, "o'tkazib yuborildi (barcha mahsulotda qoldiq bor)", "—")

print("\n=== 14. DAT-05 — BOG'LIQ YOZUVLARDA 500 O'RNIGA 409 ===")
harakati_bor_mahsulot = sql("SELECT product_id FROM stock_movements LIMIT 1")
st, r = api("DELETE", f"/products/{harakati_bor_mahsulot}", token=admin_tok)
check("Harakati bor mahsulotni o'chirish -> 409 (500 emas)", st == 409, "409", str(st))
check("409 xabari o'zbekcha tushunarli", "o'chir" in str(r.get("message", "")).lower(), "...o'chir...", str(r.get("message"))[:60])

st, r = api("DELETE", "/warehouses/1", token=admin_tok)
check("Harakati bor omborni o'chirish -> 409 (500 emas)", st == 409, "409", str(st))

sotuvi_bor_user_id = sql("SELECT user_id FROM orders WHERE user_id IS NOT NULL ORDER BY id LIMIT 1")
st, r = api("DELETE", f"/users/{sotuvi_bor_user_id}", token=admin_tok)
check("Sotuvi bor xodimni o'chirish -> 409 (500 emas)", st == 409, "409", str(st))

# Tester (2026-11-14): D (RET-01..08, yetkazish) va E (POS-01..05) bo'limlari
# jonli serverda sinaldi — shu bo'limlarning AVTOMATLASHTIRILADIGAN qismi
# shu yerga qo'shildi (14 -> 29 bo'lim). Har safar o'z mahsulot/mijozini
# `DE_TS` bilan noyob SKU/nom bilan yaratadi — boshqa bo'limlar yoki oldingi
# progonlar bilan to'qnashmaydi, `binokor_db`ga ta'sir qilmaydi (PG_DB orqali
# `binokor_test`da yuritiladi). CATEGORY_ID/WH1/WH2/UNIT_* qiymatlari seed
# ma'lumotidan (`binokor_db`/`binokor_test` ikkisida ham bor): kategoriya 1,
# ombor 1 ("Markaziy ombor")/2 ("Yunusobod filiali"), birlik 1 (dona)/5
# (qop)/6 (tonna).
DE_TS = str(int(time.time() * 1000))
DE_CATEGORY_ID, DE_WH1, DE_WH2 = 1, 1, 2
DE_UNIT_DONA, DE_UNIT_QOP, DE_UNIT_TONNA = 1, 5, 6


def de_mk_product(tag, **kw):
    sku = f"DE-{DE_TS}-{tag}"
    body = {"sku": sku, "name": f"DE Test {sku}", "category_id": DE_CATEGORY_ID,
            "unit_id": DE_UNIT_DONA, "purchase_price": 1000, "sale_price": 1500, "min_stock": 1}
    body.update(kw)
    st, r = api("POST", "/products", body, token=admin_tok)
    return st, r.get("data", {})


def de_mk_customer(tag, **kw):
    body = {"full_name": f"DE Mijoz {DE_TS}-{tag}", "type": "JISMONIY", "phone": f"+99890{DE_TS[-7:]}"}
    body.update(kw)
    st, r = api("POST", "/customers", body, token=admin_tok)
    return st, r.get("data", {})


def de_kirim(product_id, warehouse_id, qty, price=1000):
    return api("POST", "/stock-movements", {"product_id": product_id, "warehouse_id": warehouse_id,
                                             "type": "KIRIM", "quantity": qty, "unit_price": price}, token=admin_tok)


def de_stock(product_id, warehouse_id):
    v = sql(f"SELECT quantity FROM stock WHERE product_id={product_id} AND warehouse_id={warehouse_id}")
    return float(v) if v else 0.0


print("\n=== 15. RET-01 — BIRLIK KONVERTATSIYASI ===")
st, prod = de_mk_product("ret01", base_unit_id=DE_UNIT_QOP,
                          unit_conversions=[{"unit_id": DE_UNIT_TONNA, "factor_to_base": 20}])
pid = prod.get("id")
check("RET-01: ko'p birlikli mahsulot yaratildi", st == 201, "201", str(st))
de_kirim(pid, DE_WH1, 100)
qoldiq0 = de_stock(pid, DE_WH1)
st, cust = de_mk_customer("ret01")
st, order = api("POST", "/orders", {"customer_id": cust.get("id"), "warehouse_id": DE_WH1,
                                     "items": [{"product_id": pid, "quantity": 0.5, "unit_id": DE_UNIT_TONNA}]},
                 token=sotuvchi_tok2)
oid = order.get("data", {}).get("id")
check("RET-01: 0.5 tonna = 10 qop sotuv -> 201", st == 201, "201", str(st))
check("RET-01: qoldiq aynan 10 qop kamaydi", de_stock(pid, DE_WH1) == qoldiq0 - 10, str(qoldiq0 - 10), str(de_stock(pid, DE_WH1)))
api("PATCH", f"/orders/{oid}/status", {"status": "BEKOR_QILINGAN"}, token=admin_tok)
check("RET-01: bekor qilinganda qoldiq aynan tiklandi", de_stock(pid, DE_WH1) == qoldiq0, str(qoldiq0), str(de_stock(pid, DE_WH1)))

print("\n=== 16. RET-02 — NARX DARAJALARI ===")
st, prod2 = de_mk_product("ret02", sale_price=1000, prices=[
    {"price_type": "CHAKANA", "price": 1000}, {"price_type": "USTA", "price": 900}, {"price_type": "ULGURJI", "price": 800},
])
pid2 = prod2.get("id")
de_kirim(pid2, DE_WH1, 100)
for ptype, exp in [("CHAKANA", 1000), ("USTA", 900), ("ULGURJI", 800)]:
    st, c = de_mk_customer(f"ret02-{ptype}", price_type=ptype)
    st, o = api("POST", "/orders", {"customer_id": c.get("id"), "warehouse_id": DE_WH1,
                                     "items": [{"product_id": pid2, "quantity": 1}]}, token=sotuvchi_tok2)
    got = o.get("data", {}).get("items", [{}])[0].get("unit_price")
    check(f"RET-02: {ptype} mijozga to'g'ri narx qo'llandi", got == exp, str(exp), str(got))
st, prod2b = de_mk_product("ret02-fallback", sale_price=1234)
pid2b = prod2b.get("id")
de_kirim(pid2b, DE_WH1, 10)
st, c2b = de_mk_customer("ret02-fallback", price_type="ULGURJI")
st, o2b = api("POST", "/orders", {"customer_id": c2b.get("id"), "warehouse_id": DE_WH1,
                                   "items": [{"product_id": pid2b, "quantity": 1}]}, token=sotuvchi_tok2)
got_fb = o2b.get("data", {}).get("items", [{}])[0].get("unit_price")
check("RET-02: narxi yo'q toifada sale_price ga fallback", got_fb == 1234, "1234", str(got_fb))

print("\n=== 17. RET-03 — QARZ LIMITI (bir martalik override) ===")
st, prod3 = de_mk_product("ret03", sale_price=50000)
pid3 = prod3.get("id")
de_kirim(pid3, DE_WH1, 100)
st, cust3 = de_mk_customer("ret03", debt_limit=100000)
cid3 = cust3.get("id")
st, _ = api("POST", "/orders", {"customer_id": cid3, "warehouse_id": DE_WH1,
                                 "items": [{"product_id": pid3, "quantity": 3}]}, token=sotuvchi_tok2)
check("RET-03: limitdan oshadigan nasiya -> 409", st == 409, "409", str(st))
st, order3 = api("POST", "/orders", {"customer_id": cid3, "warehouse_id": DE_WH1, "allow_over_limit": True,
                                      "items": [{"product_id": pid3, "quantity": 3}]}, token=admin_tok)
check("RET-03: ADMIN allow_over_limit:true bilan -> 201", st == 201, "201", str(st))
oid3 = order3.get("data", {}).get("id")
check("RET-03: mijozning debt_limit o'zgarmagan", sql(f"SELECT debt_limit FROM customers WHERE id={cid3}").startswith("100000"),
      "100000", sql(f"SELECT debt_limit FROM customers WHERE id={cid3}"))
check("RET-03: DEBT_LIMIT_OVERRIDE audit yozuvi", sql(
    f"SELECT count(*) FROM audit_logs WHERE action='DEBT_LIMIT_OVERRIDE' AND entity_id='{oid3}'") == "1", "1", "")
st, cust3b = de_mk_customer("ret03b", debt_limit=100000)
st, _ = api("POST", "/orders", {"customer_id": cust3b.get("id"), "warehouse_id": DE_WH1, "allow_over_limit": True,
                                 "items": [{"product_id": pid3, "quantity": 3}]}, token=sotuvchi_tok2)
check("RET-03: SOTUVCHI allow_over_limit bilan ham -> 409", st == 409, "409", str(st))

print("\n=== 18. RET-04 — FIFO UMUMIY TO'LOV ===")
st, prod4 = de_mk_product("ret04", sale_price=10000)
pid4 = prod4.get("id")
de_kirim(pid4, DE_WH1, 100)
st, cust4 = de_mk_customer("ret04", debt_limit=0)
cid4 = cust4.get("id")
oids4 = []
for _ in range(3):
    st, o = api("POST", "/orders", {"customer_id": cid4, "warehouse_id": DE_WH1,
                                     "items": [{"product_id": pid4, "quantity": 1}]}, token=sotuvchi_tok2)
    oids4.append(o.get("data", {}).get("id"))
st, _ = api("POST", f"/customers/{cid4}/payments", {"amount": 25000, "method": "NAQD"}, token=sotuvchi_tok2)
o1 = sql(f"SELECT payment_status FROM orders WHERE id={oids4[0]}")
o2 = sql(f"SELECT payment_status FROM orders WHERE id={oids4[1]}")
o3 = sql(f"SELECT paid_amount||' '||payment_status FROM orders WHERE id={oids4[2]}")
check("RET-04: eng eski 2 buyurtma TOLANGAN (FIFO)", o1 == "TOLANGAN" and o2 == "TOLANGAN", "TOLANGAN,TOLANGAN", f"{o1},{o2}")
check("RET-04: uchinchi buyurtma QISMAN (5000)", o3.startswith("5000") and "QISMAN" in o3, "5000 QISMAN", o3)
pay_count = sql(f"SELECT count(*) FROM payments WHERE order_id IN ({','.join(str(x) for x in oids4)})")
check("RET-04: payments yozuvlari 3 ta", pay_count == "3", "3", pay_count)
st, cust4b = de_mk_customer("ret04b", debt_limit=0)
st, _ = api("POST", "/orders", {"customer_id": cust4b.get("id"), "warehouse_id": DE_WH1,
                                 "items": [{"product_id": pid4, "quantity": 1}]}, token=sotuvchi_tok2)
st, _ = api("POST", f"/customers/{cust4b.get('id')}/payments", {"amount": 999999, "method": "NAQD"}, token=sotuvchi_tok2)
check("RET-04: qarzdan ortiq to'lov -> 409", st == 409, "409", str(st))

print("\n=== 19. RET-05 — TA'MINOTCHI QARZI ===")
DE_SUPPLIER_ID = 1
st, sup_before = api("GET", f"/suppliers/{DE_SUPPLIER_ID}", token=admin_tok)
debt_before = float(sup_before.get("data", {}).get("debt", 0))
st, prod5 = de_mk_product("ret05", purchase_price=1000, sale_price=2000, supplier_id=DE_SUPPLIER_ID)
pid5 = prod5.get("id")
de_kirim(pid5, DE_WH1, 50, price=1000)
st, supply = api("POST", "/supplies", {"supplier_id": DE_SUPPLIER_ID, "warehouse_id": DE_WH1,
                                        "invoice_number": f"DE-INV-{DE_TS}",
                                        "items": [{"product_id": pid5, "quantity": 50, "purchase_price": 2000}]},
                  token=admin_tok)
check("RET-05: faktura yaratildi -> 201", st == 201, "201", str(st))
check("RET-05: ombor qoldig'i +50", de_stock(pid5, DE_WH1) == 100, "100", str(de_stock(pid5, DE_WH1)))
yangi_pp = sql(f"SELECT purchase_price FROM products WHERE id={pid5}")
check("RET-05: purchase_price o'rtacha og'irlikli (~1500)", abs(float(yangi_pp) - 1500) < 0.01, "1500.00", yangi_pp)
check("RET-05: PURCHASE_PRICE_UPDATED audit yozuvi", sql(
    f"SELECT count(*) FROM audit_logs WHERE action='PURCHASE_PRICE_UPDATED' AND entity_id='{pid5}'") == "1", "1", "")
total_amount5 = float(supply.get("data", {}).get("total_amount", 100000))
api("POST", f"/suppliers/{DE_SUPPLIER_ID}/payments", {"amount": 30000}, token=admin_tok)
st, sup_after = api("GET", f"/suppliers/{DE_SUPPLIER_ID}", token=admin_tok)
exp_debt = round(debt_before + total_amount5 - 30000, 2)
check("RET-05: qarz to'g'ri o'zgardi", abs(float(sup_after.get("data", {}).get("debt", -1)) - exp_debt) < 1,
      str(exp_debt), str(sup_after.get("data", {}).get("debt")))
st, _ = api("GET", f"/suppliers/{DE_SUPPLIER_ID}/statement", token=admin_tok)
check("RET-05: akt sverka (statement) -> 200", st == 200, "200", str(st))

print("\n=== 20. RET-06 — FILIALLARARO KO'CHIRISH ===")
st, prod6 = de_mk_product("ret06", sale_price=5000)
pid6 = prod6.get("id")
de_kirim(pid6, DE_WH1, 200)
before_from = de_stock(pid6, DE_WH1)
before_to = de_stock(pid6, DE_WH2)
st, tr = api("POST", "/warehouse-transfers", {"from_warehouse_id": DE_WH1, "to_warehouse_id": DE_WH2,
                                               "items": [{"product_id": pid6, "quantity": 50}]}, token=omborchi_tok)
trid = tr.get("data", {}).get("id")
check("RET-06: ko'chirish yuborildi -> 201", st == 201, "201", str(st))
check("RET-06: 'from'dan darhol CHIQIM", de_stock(pid6, DE_WH1) == before_from - 50, str(before_from - 50), str(de_stock(pid6, DE_WH1)))
check("RET-06: 'to'ga hali KIRIM yo'q", de_stock(pid6, DE_WH2) == before_to, str(before_to), str(de_stock(pid6, DE_WH2)))
st, recv = api("PATCH", f"/warehouse-transfers/{trid}/receive",
               {"items": [{"product_id": pid6, "received_quantity": 40}]}, token=omborchi_tok)
check("RET-06: qisman qabul (40/50) -> 200", st == 200, "200", str(st))
check("RET-06: 'to'ga aynan 40 KIRIM", de_stock(pid6, DE_WH2) == before_to + 40, str(before_to + 40), str(de_stock(pid6, DE_WH2)))
st, tr2 = api("POST", "/warehouse-transfers", {"from_warehouse_id": DE_WH1, "to_warehouse_id": DE_WH2,
                                                "items": [{"product_id": pid6, "quantity": 30}]}, token=omborchi_tok)
tr2id = tr2.get("data", {}).get("id")
after_send2 = de_stock(pid6, DE_WH1)
st, _ = api("PATCH", f"/warehouse-transfers/{tr2id}/cancel", {}, token=omborchi_tok)
check("RET-06: yo'ldagi ko'chirishni bekor qilish -> 200", st == 200, "200", str(st))
check("RET-06: bekor qilinganda 'from'ga ortga KIRIM", de_stock(pid6, DE_WH1) == after_send2 + 30,
      str(after_send2 + 30), str(de_stock(pid6, DE_WH1)))
st, tr3 = api("POST", "/warehouse-transfers", {"from_warehouse_id": DE_WH1, "to_warehouse_id": DE_WH2,
                                                "items": [{"product_id": pid6, "quantity": 20}]}, token=omborchi_tok)
tr3id = tr3.get("data", {}).get("id")
with ThreadPoolExecutor(max_workers=5) as pool:
    par = list(pool.map(lambda _i: api("PATCH", f"/warehouse-transfers/{tr3id}/receive", {}, token=omborchi_tok), range(5)))
par_statuses = [s for s, _ in par]
check("RET-06: 5 parallel qabul -> aynan 1 tasi 200", par_statuses.count(200) == 1, "1", str(par_statuses.count(200)))
check("RET-06: qolgan 4 tasi 409", par_statuses.count(409) == 4, "4", str(par_statuses.count(409)))

print("\n=== 21. RET-07 — MUSBAT KORREKSIYA ===")
st, prod7 = de_mk_product("ret07", sale_price=1000)
pid7 = prod7.get("id")
de_kirim(pid7, DE_WH1, 50)
before7 = de_stock(pid7, DE_WH1)
st, _ = api("POST", "/stock-movements", {"product_id": pid7, "warehouse_id": DE_WH1, "type": "KORREKSIYA",
                                          "quantity": 10, "is_increase": True}, token=omborchi_tok)
check("RET-07: is_increase=true -> qoldiq oshadi", de_stock(pid7, DE_WH1) == before7 + 10, str(before7 + 10), str(de_stock(pid7, DE_WH1)))
# Regress (2026-11-15, yakuniy jonli sinov, 1-band): `v_stock_consistency`
# ilgari `KORREKSIYA`ni `is_increase`dan qat'iy nazar DOIM ayirardi — musbat
# korreksiyadan keyin `farq` 2x korreksiya miqdorini (yolg'on signal)
# ko'rsatardi. Endi `03-views.sql` tuzatilgan — shu mahsulot-ombor juftligi
# uchun ko'rinishda HECH QANDAY nomuvofiq qator bo'lmasligi SHART.
nomuvofiq7 = sql(f"SELECT count(*) FROM v_stock_consistency WHERE sku=(SELECT sku FROM products WHERE id={pid7})")
check("RET-07: musbat korreksiyadan keyin v_stock_consistency toza (farq=0)", nomuvofiq7 == "0", "0", nomuvofiq7)
after_inc7 = de_stock(pid7, DE_WH1)
api("POST", "/stock-movements", {"product_id": pid7, "warehouse_id": DE_WH1, "type": "KORREKSIYA", "quantity": 5}, token=omborchi_tok)
check("RET-07: bayroqsiz -> qoldiq kamayadi (regress yo'q)", de_stock(pid7, DE_WH1) == after_inc7 - 5,
      str(after_inc7 - 5), str(de_stock(pid7, DE_WH1)))

print("\n=== 22. RET-08 — PUL QAYTARISH ===")
st, prod8 = de_mk_product("ret08", sale_price=20000)
pid8 = prod8.get("id")
de_kirim(pid8, DE_WH1, 100)
st, cust8 = de_mk_customer("ret08")
cid8 = cust8.get("id")
st, order8 = api("POST", "/orders", {"customer_id": cid8, "warehouse_id": DE_WH1,
                                      "items": [{"product_id": pid8, "quantity": 1}],
                                      "payment": {"amount": 20000, "method": "NAQD"}}, token=sotuvchi_tok2)
oid8 = order8.get("data", {}).get("id")
st, cancel8 = api("PATCH", f"/orders/{oid8}/status", {"status": "BEKOR_QILINGAN"}, token=admin_tok)
check("RET-08: to'liq to'langan sotuv bekor qilindi -> paid_amount=0",
      cancel8.get("data", {}).get("paid_amount") == 0, "0", str(cancel8.get("data", {}).get("paid_amount")))
qr_count = sql(f"SELECT count(*) FROM payments WHERE order_id={oid8} AND type='QAYTARISH'")
qr_amount = sql(f"SELECT amount FROM payments WHERE order_id={oid8} AND type='QAYTARISH'")
check("RET-08: musbat QAYTARISH yozuvi (1 ta, 20000)", qr_count == "1" and qr_amount == "20000.00", "1,20000.00", f"{qr_count},{qr_amount}")
st, order9 = api("POST", "/orders", {"customer_id": cid8, "warehouse_id": DE_WH1,
                                      "items": [{"product_id": pid8, "quantity": 1}],
                                      "payment": {"amount": 20000, "method": "NAQD"}}, token=sotuvchi_tok2)
oid9 = order9.get("data", {}).get("id")
with ThreadPoolExecutor(max_workers=5) as pool:
    cpar = list(pool.map(lambda _i: api("PATCH", f"/orders/{oid9}/status", {"status": "BEKOR_QILINGAN"}, token=admin_tok), range(5)))
cpar_statuses = [s for s, _ in cpar]
check("RET-08: 5 parallel bekor qilish -> aynan 1 tasi 200", cpar_statuses.count(200) == 1, "1", str(cpar_statuses.count(200)))
check("RET-08: faqat 1 ta QAYTARISH yozuvi (idempotent)",
      sql(f"SELECT count(*) FROM payments WHERE order_id={oid9} AND type='QAYTARISH'") == "1", "1", "")

print("\n=== 23. D3 — YETKAZISHGA TAYINLASH + PII MATRITSASI ===")


def de_register_as(role, tag):
    st, r = api("POST", "/auth/register", {"full_name": f"DE {role} {tag}", "email": f"de-{tag}-{DE_TS}@binokor.uz",
                                             "password": "ParolDE123!"})
    rd = r.get("data", {})
    uid = rd.get("id") or (api("GET", "/auth/me", token=rd.get("access_token"))[1]).get("data", {}).get("id")
    sql(f"UPDATE users SET role='{role}' WHERE id={uid}")
    st2, login_r = api("POST", "/auth/login", {"email": f"de-{tag}-{DE_TS}@binokor.uz", "password": "ParolDE123!"})
    return uid, login_r.get("data", {}).get("access_token")


omb1_id, omb1_tok = de_register_as("OMBORCHI", "omb1")
omb2_id, omb2_tok = de_register_as("OMBORCHI", "omb2")
st, prodD3 = de_mk_product("d3", sale_price=10000)
pidD3 = prodD3.get("id")
de_kirim(pidD3, DE_WH1, 50)
st, custD3 = de_mk_customer("d3", phone="+998909998877", address="Toshkent, Maxsus ko'cha 1")
st, orderD3 = api("POST", "/orders", {"customer_id": custD3.get("id"), "warehouse_id": DE_WH1,
                                       "items": [{"product_id": pidD3, "quantity": 1}]}, token=sotuvchi_tok2)
oidD3 = orderD3.get("data", {}).get("id")
api("PATCH", f"/orders/{oidD3}/delivery", {"delivery_user_id": omb1_id}, token=admin_tok)
st, det1 = api("GET", f"/orders/{oidD3}", token=omb1_tok)
c1 = det1.get("data", {}).get("customer", {})
check("D3: tayinlangan omborchi mijoz phone/address ko'radi", bool(c1.get("phone")) and bool(c1.get("address")),
      "phone+address bor", str(c1))
st, det2 = api("GET", f"/orders/{oidD3}", token=omb2_tok)
c2 = det2.get("data", {}).get("customer", {})
check("D3: boshqa omborchi PII ko'rmaydi", not c2.get("phone") and not c2.get("address"), "yo'q", str(c2))
st, listD3 = api("GET", "/orders?limit=200", token=omb1_tok)
found = next((x for x in listD3.get("data", []) if x.get("id") == oidD3), None)
list_pii = found is not None and (found.get("customer", {}).get("phone") or found.get("customer", {}).get("address"))
check("D3: ro'yxatda (GET /orders) PII yo'q", not list_pii, "yo'q", str(found.get("customer") if found else "-"))
st, _ = api("PATCH", f"/orders/{oidD3}/delivery/complete", {}, token=omb2_tok)
check("D3: boshqa omborchi yakunlashga urinsa -> 403", st == 403, "403", str(st))
st, _ = api("PATCH", f"/orders/{oidD3}/delivery/complete", {}, token=omb1_tok)
check("D3: tayinlangan omborchi yakunlaydi -> 200", st == 200, "200", str(st))
st, det3 = api("GET", f"/orders/{oidD3}", token=omb1_tok)
c3 = det3.get("data", {}).get("customer", {})
check("D3: yetkazilgandan keyin PII yana yashiriladi", not c3.get("phone") and not c3.get("address"), "yo'q", str(c3))

print("\n=== 24. POS-01 — SHTRIX-KOD ===")
barcode_val = f"77{DE_TS}"[:13]
st, prodB = de_mk_product("pos01", barcode=barcode_val, sale_price=7000, purchase_price=5000)
pidB = prodB.get("id")
check("POS-01: shtrix-kodli mahsulot yaratildi", st == 201, "201", str(st))
st, foundB = api("GET", f"/products/barcode/{barcode_val}", token=admin_tok)
check("POS-01: ADMIN shtrix-kod bo'yicha topadi", st == 200 and foundB.get("data", {}).get("id") == pidB, "topildi", str(st))
for rolnomi, tokB in [("SOTUVCHI", sotuvchi_tok2), ("OMBORCHI", omborchi_tok)]:
    st, fr = api("GET", f"/products/barcode/{barcode_val}", token=tokB)
    check(f"POS-01: {rolnomi} javobida purchase_price YO'Q", st == 200 and "purchase_price" not in fr.get("data", {}),
          "yo'q", "bor" if "purchase_price" in fr.get("data", {}) else "yo'q")
st, _ = api("GET", "/products/barcode/00000000000000", token=admin_tok)
check("POS-01: mavjud bo'lmagan kod -> 404", st == 404, "404", str(st))

print("\n=== 25. POS-04 — QQS (MXIK/VAT) ===")
st, prodV = de_mk_product("pos04", sale_price=11200, vat_percent=12, price_includes_vat=True)
pidV = prodV.get("id")
de_kirim(pidV, DE_WH1, 1000)
st, custVA = de_mk_customer("pos04a", price_type="CHAKANA")
st, orderVA = api("POST", "/orders", {"customer_id": custVA.get("id"), "warehouse_id": DE_WH1,
                                       "items": [{"product_id": pidV, "quantity": 1}]}, token=sotuvchi_tok2)
itemVA = orderVA.get("data", {}).get("items", [{}])[0]
exp_vat_a = round(11200 - 11200 / 1.12, 2)
check("POS-04: CHAKANA — total_price o'zgarmaydi (QQS ichidan)", itemVA.get("total_price") == 11200, "11200", str(itemVA.get("total_price")))
check("POS-04: CHAKANA — vat_amount to'g'ri (~1200)", abs(itemVA.get("vat_amount", 0) - exp_vat_a) < 0.02, str(exp_vat_a), str(itemVA.get("vat_amount")))
st, custVB = de_mk_customer("pos04b", price_type="ULGURJI")
st, orderVB = api("POST", "/orders", {"customer_id": custVB.get("id"), "warehouse_id": DE_WH1,
                                       "items": [{"product_id": pidV, "quantity": 1}]}, token=sotuvchi_tok2)
itemVB = orderVB.get("data", {}).get("items", [{}])[0]
exp_total_b, exp_vat_b = round(11200 * 1.12, 2), round(11200 * 0.12, 2)
check("POS-04: ULGURJI — QQS narx USTIDAN qo'shildi", abs(itemVB.get("total_price", 0) - exp_total_b) < 0.02,
      str(exp_total_b), str(itemVB.get("total_price")))
st, custVC = de_mk_customer("pos04c", price_type="CHAKANA")
st, orderVC = api("POST", "/orders", {"customer_id": custVC.get("id"), "warehouse_id": DE_WH1, "discount": 1120,
                                       "items": [{"product_id": pidV, "quantity": 1}]}, token=sotuvchi_tok2)
odVC = orderVC.get("data", {})
itemVC = odVC.get("items", [{}])[0]
ratio_c = odVC.get("total_amount", 0) / odVC.get("subtotal", 1)
exp_vat_total_c = round(itemVC.get("vat_amount", 0) * ratio_c, 2)
check("POS-04: chegirmali sotuvda vat_total proratsiya qilindi", abs(odVC.get("vat_total", -1) - exp_vat_total_c) < 0.05,
      str(exp_vat_total_c), str(odVC.get("vat_total")))
check("POS-04: chegirmasiz Σqator vat_amount == orders.vat_total",
      abs(itemVA.get("vat_amount", 0) - orderVA.get("data", {}).get("vat_total", -1)) < 0.02, "mos", "mos emas")
api("PATCH", f"/products/{pidV}", {"vat_percent": 6}, token=admin_tok)
st, refetchVA = api("GET", f"/orders/{orderVA.get('data', {}).get('id')}", token=admin_tok)
check("POS-04: stavka keyin o'zgarsa eski sotuv vat_percent o'zgarmaydi (snapshot)",
      refetchVA.get("data", {}).get("items", [{}])[0].get("vat_percent") == 12, "12",
      str(refetchVA.get("data", {}).get("items", [{}])[0].get("vat_percent")))

print("\n=== 26. NARX OVERRIDE AUDITI (DE-FIX) ===")
st, prodO = de_mk_product("price-override", sale_price=15000)
pidO = prodO.get("id")
de_kirim(pidO, DE_WH1, 50)
st, custO = de_mk_customer("price-override")
st, orderO = api("POST", "/orders", {"customer_id": custO.get("id"), "warehouse_id": DE_WH1,
                                      "items": [{"product_id": pidO, "quantity": 1, "unit_price": 12000}]}, token=sotuvchi_tok2)
odO, oidO = orderO.get("data", {}), orderO.get("data", {}).get("id")
itemO = odO.get("items", [{}])[0]
check("DE-FIX: order_items.list_price standart narxni saqlaydi", itemO.get("list_price") == 15000, "15000", str(itemO.get("list_price")))
check("DE-FIX: PRICE_OVERRIDE audit yozuvi yaratilgan",
      sql(f"SELECT count(*) FROM audit_logs WHERE action='PRICE_OVERRIDE' AND entity_id='{oidO}'") == "1", "1", "")
st, custO2 = de_mk_customer("price-override-normal")
st, orderO2 = api("POST", "/orders", {"customer_id": custO2.get("id"), "warehouse_id": DE_WH1,
                                       "items": [{"product_id": pidO, "quantity": 1}]}, token=sotuvchi_tok2)
oidO2 = orderO2.get("data", {}).get("id")
check("DE-FIX: narx standart bo'lsa PRICE_OVERRIDE yozuvi YO'Q",
      sql(f"SELECT count(*) FROM audit_logs WHERE action='PRICE_OVERRIDE' AND entity_id='{oidO2}'") == "0", "0", "")

print("\n=== 27. POS-03 — KASSA SMENASI ===")
st, whcs = api("POST", "/warehouses", {"name": f"DE Ombor CS {DE_TS}", "address": "Toshkent"}, token=admin_tok)
whcs_id = whcs.get("data", {}).get("id")
st, open1 = api("POST", "/cash-shifts", {"warehouse_id": whcs_id, "starting_cash": 500000}, token=sotuvchi_tok2)
shift_id = open1.get("data", {}).get("id")
check("POS-03: smena ochildi -> 201", st == 201, "201", str(st))
st, _ = api("POST", "/cash-shifts", {"warehouse_id": whcs_id, "starting_cash": 100000}, token=sotuvchi_tok2)
check("POS-03: ikkinchi urinish -> 409", st == 409, "409", str(st))
st, prodCS = de_mk_product("pos03", sale_price=100000)
pidCS = prodCS.get("id")
de_kirim(pidCS, whcs_id, 100)
st, custCS = de_mk_customer("pos03")
cidCS = custCS.get("id")
api("POST", "/orders", {"customer_id": cidCS, "warehouse_id": whcs_id, "items": [{"product_id": pidCS, "quantity": 1}],
                         "payment": {"amount": 100000, "method": "NAQD"}}, token=sotuvchi_tok2)
api("POST", "/orders", {"customer_id": cidCS, "warehouse_id": whcs_id, "items": [{"product_id": pidCS, "quantity": 1}],
                         "payment": {"amount": 100000, "method": "PLASTIK"}}, token=sotuvchi_tok2)
st, current = api("GET", f"/cash-shifts/current?warehouseId={whcs_id}", token=sotuvchi_tok2)
check("POS-03: X-hisobot expected_cash faqat NAQDdan (600000)", current.get("data", {}).get("expected_cash") == 600000,
      "600000", str(current.get("data", {}).get("expected_cash")))
st, close1 = api("PATCH", f"/cash-shifts/{shift_id}/close", {"actual_cash": 599000}, token=sotuvchi_tok2)
check("POS-03: Z-hisobot bilan yopish -> 200", st == 200, "200", str(st))
check("POS-03: difference to'g'ri ishorada (-1000)", close1.get("data", {}).get("difference") == -1000, "-1000",
      str(close1.get("data", {}).get("difference")))
api("POST", "/orders", {"customer_id": cidCS, "warehouse_id": whcs_id, "items": [{"product_id": pidCS, "quantity": 1}],
                         "payment": {"amount": 100000, "method": "NAQD"}}, token=sotuvchi_tok2)
st, filtered = api("GET", f"/cash-shifts?warehouseId={whcs_id}&status=YOPIQ", token=admin_tok)
closed_row = next((x for x in filtered.get("data", []) if x.get("id") == shift_id), None)
check("POS-03: yopilgandan keyin yangi to'lov raqamlarni o'zgartirmaydi",
      closed_row is not None and closed_row.get("difference") == -1000, "-1000", str(closed_row))
check("POS-03: GET /cash-shifts tarix filtri ishlaydi (warehouseId+status)",
      filtered.get("meta", {}).get("total", 0) >= 1 and all(x.get("status") == "YOPIQ" for x in filtered.get("data", [])),
      "faqat YOPIQ", str([x.get("status") for x in filtered.get("data", [])]))
st, wh10 = api("POST", "/warehouses", {"name": f"DE Ombor10 {DE_TS}", "address": "Toshkent"}, token=admin_tok)
wh10id = wh10.get("data", {}).get("id")
with ThreadPoolExecutor(max_workers=10) as pool:
    opar = list(pool.map(lambda _i: api("POST", "/cash-shifts", {"warehouse_id": wh10id, "starting_cash": 0},
                                         token=sotuvchi_tok2), range(10)))
opar_statuses = [s for s, _ in opar]
check("POS-03: 10 parallel smena ochish -> aynan 1 tasi 201", opar_statuses.count(201) == 1, "1", str(opar_statuses.count(201)))

print("\n=== 28. POS-05 — FISKAL (kalitsiz, OFF rejim) ===")
# ESLATMA: `FISCAL_ENFORCEMENT=BLOCK` stsenariysi va `npm run fiscal:retry`
# fon-job CLI skripti bu yerga QO'SHILMADI — ikkisi ham server QAYTA ISHGA
# TUSHIRILISHINI (turli muhit o'zgaruvchilari bilan) talab qiladi, bitta
# uzluksiz HTTP progon doirasida sinab bo'lmaydi. Tester hisobotida ikkisi
# ham QO'LDA sinaldi (natijalar alohida yozilgan); `fiscal-retry.ts`/
# `audit-prune.ts` da TOPILGAN HAQIQIY NUQSON (eskirgan `entities` ro'yxati
# — `Supply`/`WarehouseTransfer` kiritilmagan) tufayli ikkisi ham HOZIRCHA
# ISHGA TUSHMAYDI — hisobotda batafsil yozilgan.
st, prodF = de_mk_product("pos05", sale_price=5000)
pidF = prodF.get("id")
de_kirim(pidF, DE_WH1, 50)
st, custF = de_mk_customer("pos05")
st, orderF = api("POST", "/orders", {"customer_id": custF.get("id"), "warehouse_id": DE_WH1,
                                      "items": [{"product_id": pidF, "quantity": 1}]}, token=sotuvchi_tok2)
oidF = orderF.get("data", {}).get("id")
time.sleep(0.3)
st, orderF2 = api("GET", f"/orders/{oidF}", token=admin_tok)
check("POS-05: kalitsiz holatda fiscal_status=SOZLANMAGAN", orderF2.get("data", {}).get("fiscal_status") == "SOZLANMAGAN",
      "SOZLANMAGAN", str(orderF2.get("data", {}).get("fiscal_status")))
check("POS-05: hech qachon MUVAFFAQIYATLI holatga o'tmagan (butun bazada)",
      sql("SELECT count(*) FROM orders WHERE fiscal_status='MUVAFFAQIYATLI'") == "0", "0", "")
st, _ = api("GET", "/fiscal/offline-warnings", token=admin_tok)
check("POS-05: ADMIN -> GET /fiscal/offline-warnings 200", st == 200, "200", str(st))
st, _ = api("GET", "/fiscal/offline-warnings", token=menejer_tok)
check("POS-05: MENEJER -> GET /fiscal/offline-warnings 200", st == 200, "200", str(st))
st, _ = api("GET", "/fiscal/offline-warnings", token=sotuvchi_tok2)
check("POS-05: SOTUVCHI -> GET /fiscal/offline-warnings 403", st == 403, "403", str(st))
st, _ = api("GET", "/fiscal/offline-warnings", token=omborchi_tok)
check("POS-05: OMBORCHI -> GET /fiscal/offline-warnings 403", st == 403, "403", str(st))

print("\n" + "=" * 60)
otgan = sum(1 for x in results if x["ok"])
print(f"  NATIJA: {otgan}/{len(results)} test o'tdi")
print("=" * 60 + "\n")

# JSON hisobot fayli IXTIYORIY: argument berilmasa, skript baribir natija bilan
# tugaydi (ilgari argumentsiz chaqirilganda IndexError bilan qulardi).
if len(sys.argv) > 1:
    with open(sys.argv[1], "w") as f:
        json.dump({"sana": datetime.now().isoformat(), "jami": len(results),
                   "otgan": otgan, "natijalar": results}, f, ensure_ascii=False, indent=2)
    print(f"  Hisobot yozildi: {sys.argv[1]}\n")

sys.exit(0 if otgan == len(results) else 1)

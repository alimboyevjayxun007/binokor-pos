"""
BINOKOR — 4-bosqich integratsiya testi.

Frontend -> REST API -> PostgreSQL zanjirini uchidan-uchiga tekshiradi.
Har bir tekshiruv natijasi hisobot uchun yoziladi.
"""
import json, subprocess, sys, urllib.request, urllib.error
from datetime import datetime

API = "http://localhost:3000/api/v1"
PG = ["psql", "-h", "127.0.0.1", "-U", "postgres", "-d", "binokor_db", "-tAc"]
TOKEN = None
results = []


def sql(query: str) -> str:
    out = subprocess.run(PG + [query], capture_output=True, text=True,
                         env={"PGPASSWORD": "1234", "PATH": "/usr/bin:/bin"})
    return out.stdout.strip()


def api(method: str, path: str, body=None, token=None):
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


def check(nom: str, shart: bool, kutilgan: str, olingan: str):
    results.append({"nom": nom, "ok": shart, "kutilgan": kutilgan, "olingan": olingan})
    belgi = "✓" if shart else "✗"
    print(f"  {belgi} {nom}")
    if not shart:
        print(f"      kutilgan: {kutilgan}")
        print(f"      olingan:  {olingan}")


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
check("12 ta jadval", sql("SELECT count(*) FROM information_schema.tables WHERE table_schema='public' AND table_type='BASE TABLE'") == "12",
      "12", sql("SELECT count(*) FROM information_schema.tables WHERE table_schema='public' AND table_type='BASE TABLE'"))
check("17 ta tashqi kalit", sql("SELECT count(*) FROM information_schema.table_constraints WHERE constraint_type='FOREIGN KEY' AND table_schema='public'") == "17",
      "17", sql("SELECT count(*) FROM information_schema.table_constraints WHERE constraint_type='FOREIGN KEY' AND table_schema='public'"))
fk_siz = sql("""SELECT count(*) FROM pg_constraint c
  JOIN pg_attribute a ON a.attrelid=c.conrelid AND a.attnum=ANY(c.conkey)
  WHERE c.contype='f' AND c.connamespace='public'::regnamespace
    AND NOT EXISTS (SELECT 1 FROM pg_index i WHERE i.indrelid=c.conrelid AND a.attnum=i.indkey[0])""")
check("Indekssiz tashqi kalit yo'q", fk_siz == "0", "0", fk_siz)
check("48 ta mahsulot", sql("SELECT count(*) FROM products") == "48", "48", sql("SELECT count(*) FROM products"))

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
check("Sahifalash meta ma'lumoti", r.get("meta", {}).get("total") == 48, "total=48", str(r.get("meta", {}).get("total")))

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
for rol in ROLLAR:
    st, r = api("POST", "/auth/login", {"email": f"{rol}@binokor.uz", "password": "Parol123!"})
    rol_token = r["data"]["access_token"] if st == 200 else None
    check(f"{rol}: tizimga kiradi", st == 200, "200", str(st))
    if not rol_token:
        continue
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
st2, r2 = api("GET", "/products/low-stock")
check("KPI va ro'yxat bir xil sonni beradi", d["low_stock_count"] == len(r2["data"]),
      f"low_stock_count={d['low_stock_count']}", f"ro'yxat={len(r2['data'])}")
st, r = api("GET", "/reports/sales")
s = r["data"]
top_mahsulot = sum(p["revenue"] for p in s["top_products"])
top_mijoz = sum(c["total"] for c in s["top_customers"])
check("Top mahsulotlar jami tushumdan oshmaydi", top_mahsulot <= s["total_revenue"],
      f"<= {s['total_revenue']}", str(round(top_mahsulot)))
check("Top mijozlar jami tushumdan oshmaydi", top_mijoz <= s["total_revenue"],
      f"<= {s['total_revenue']}", str(round(top_mijoz)))

print("\n" + "=" * 60)
otgan = sum(1 for x in results if x["ok"])
print(f"  NATIJA: {otgan}/{len(results)} test o'tdi")
print("=" * 60 + "\n")

with open(sys.argv[1], "w") as f:
    json.dump({"sana": datetime.now().isoformat(), "jami": len(results),
               "otgan": otgan, "natijalar": results}, f, ensure_ascii=False, indent=2)

sys.exit(0 if otgan == len(results) else 1)

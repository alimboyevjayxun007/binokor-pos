"""Regenerates erd.mmd and the diagram source inside erd.html from 01-schema.sql.

Run from the repository root:  python3 04-database/erd/generate-erd.py
It fails when the parsed table or foreign key count differs from the expected
one, so update EXPECTED after a schema change. erd.png is rendered separately
(see 04-database/README.md).
"""
import re, json

EXPECTED = (33, 73)  # tables, foreign keys
s = open('04-database/sql/01-schema.sql', encoding='utf-8').read()
TYPE = re.compile(r'(\w+)\s+((?:character varying|timestamp with(?:out)? time zone|double precision|[\w\[\]]+)(?:\(\d+(?:,\s*\d+)?\))?)(.*)', re.I)

def norm_type(t):
    t = t.lower()
    if t.startswith('character varying') or t.startswith('varchar'): return 'varchar'
    if t.startswith('timestamp with time zone') or t == 'timestamptz': return 'timestamptz'
    if t.startswith('timestamp'): return 'timestamp'
    if t.startswith('numeric') or t.startswith('decimal'): return 'numeric'
    if t in ('integer', 'int', 'int4'): return 'int'
    if t in ('smallint', 'bigint', 'serial', 'bigserial', 'text', 'boolean', 'date', 'jsonb', 'json', 'uuid', 'inet'): return t
    return 'enum'

tables = {}
def table(n): return tables.setdefault(n, dict(cols={}, order=[], fks=[], pk=[], uniq=set()))
def add_col(t, c, typ, notnull):
    if c not in t['cols']: t['order'].append(c)
    t['cols'][c] = dict(type=norm_type(typ), notnull=notnull)

for m in re.finditer(r'CREATE TABLE (?:IF NOT EXISTS )?(\w+)\s*\((.*?)\n\);', s, re.S):
    t = table(m.group(1))
    for line in m.group(2).split('\n'):
        l = line.strip().rstrip(',')
        if not l or l.startswith('--'): continue
        up = l.upper()
        if up.startswith(('CONSTRAINT', 'PRIMARY KEY', 'UNIQUE', 'CHECK', 'FOREIGN KEY', 'EXCLUDE')):
            f = re.search(r'FOREIGN KEY \((\w+)\) REFERENCES (\w+)', l)
            if f: t['fks'].append((f.group(1), f.group(2)))
            u = re.search(r'UNIQUE \(([\w, ]+)\)', l)
            if u and ',' not in u.group(1): t['uniq'].add(u.group(1).strip())
            p = re.search(r'PRIMARY KEY \(([\w, ]+)\)', l)
            if p: t['pk'] = [c.strip() for c in p.group(1).split(',')]
            continue
        mm = TYPE.match(l)
        if not mm: continue
        c, typ, rest = mm.groups(); ru = rest.upper()
        add_col(t, c, typ, 'NOT NULL' in ru or 'PRIMARY KEY' in ru)
        if 'PRIMARY KEY' in ru: t['pk'] = [c]
        if re.search(r'\bUNIQUE\b', ru): t['uniq'].add(c)
        r = re.search(r'REFERENCES (\w+)', rest)
        if r: t['fks'].append((c, r.group(1)))
for m in re.finditer(r'ALTER TABLE (?:ONLY )?(\w+)\s+ADD CONSTRAINT\s+"?\w+"?\s+FOREIGN KEY \((\w+)\) REFERENCES (\w+)', s):
    table(m.group(1))['fks'].append((m.group(2), m.group(3)))
for m in re.finditer(r'ALTER TABLE (?:ONLY )?(\w+)\s+ADD CONSTRAINT\s+"?\w+"?\s+PRIMARY KEY \(([\w, ]+)\)', s):
    table(m.group(1))['pk'] = [c.strip() for c in m.group(2).split(',')]
for m in re.finditer(r'ALTER TABLE (\w+)\s+ADD COLUMN IF NOT EXISTS (\w+) ((?:character varying|timestamp with time zone|[\w\[\]]+)(?:\(\d+(?:,\s*\d+)?\))?)([^;]*);', s):
    t = table(m.group(1)); rest = m.group(4)
    add_col(t, m.group(2), m.group(3), 'NOT NULL' in rest.upper())
    r = re.search(r'REFERENCES (\w+)', rest)
    if r: t['fks'].append((m.group(2), r.group(1)))
for m in re.finditer(r'ALTER TABLE (\w+) ALTER COLUMN (\w+) SET NOT NULL', s):
    if m.group(1) in tables and m.group(2) in tables[m.group(1)]['cols']: tables[m.group(1)]['cols'][m.group(2)]['notnull'] = True
# The tenant loop in 01-schema.sql adds store_id: ADD COLUMN, SET NOT NULL, FK -> stores
block = re.search(r'tenant_tables text\[\] := ARRAY\[(.*?)\]', s, re.S).group(1)
for n in re.findall(r"'(\w+)'", block):
    t = table(n); add_col(t, 'store_id', 'integer', True); t['fks'].append(('store_id', 'stores'))
# dedupe fks
for t in tables.values():
    seen = []; [seen.append(f) for f in t['fks'] if f not in seen]; t['fks'] = seen
    for c, _ in t['fks']: assert c in t['cols'], (c, t)
nfk = sum(len(t['fks']) for t in tables.values())
print(len(tables), 'tables', nfk, 'fks')
assert (len(tables), nfk) == EXPECTED, (len(tables), nfk)

GROUPS = [
 ("Foydalanuvchi, do'kon va ruxsatlar", ['users', 'stores', 'user_stores', 'permissions', 'role_permissions', 'user_permissions']),
 ("Ma'lumotnoma va mahsulot", ['categories', 'units', 'products', 'unit_conversions', 'product_prices']),
 ("Ta'minot", ['suppliers', 'supplies', 'supply_items', 'supplier_payments']),
 ("Ombor", ['warehouses', 'stock', 'stock_movements', 'warehouse_transfers', 'warehouse_transfer_items']),
 ("Savdo va kassa", ['customers', 'orders', 'order_items', 'order_number_counters', 'payments', 'cash_registers', 'cash_shifts', 'fiscal_receipts']),
 ("Tarif va obuna", ['tariffs', 'store_subscriptions', 'subscription_invoices', 'payme_transactions']),
 ("Nazorat", ['audit_logs']),
]
listed = [n for _, ns in GROUPS for n in ns]
assert sorted(listed) == sorted(tables), set(tables) ^ set(listed)

out = ["%% BINOKOR — ma'lumotlar bazasi ER diagrammasi",
       "%% Qurilish materiallarini sotish va ombor hisobini yuritish tizimi",
       f"%% PostgreSQL 18 · {len(tables)} jadval · {nfk} tashqi kalit",
       "%% Manba: 04-database/sql/01-schema.sql. Qayta yaratish: python3 04-database/erd/generate-erd.py",
       "%% Bog'lanish yozuvi — tashqi kalit ustuni. ||--o{ : majburiy, |o--o{ : ixtiyoriy.",
       "%%",
       "%% Ko'rish: https://mermaid.live  yoki  04-database/erd/erd.html",
       "", "erDiagram"]
for title, names in GROUPS:
    out.append(f"    %% --- {title}")
    for n in names:
        for c, ref in tables[n]['fks']:
            card = '||--o{' if tables[n]['cols'][c]['notnull'] else '|o--o{'
            out.append(f'    {ref} {card} {n} : "{c}"')
out.append("")
for title, names in GROUPS:
    out.append(f"    %% --- {title}")
    for n in names:
        t = tables[n]; fkcols = {c for c, _ in t['fks']}
        out.append(f"    {n} {{")
        for c in t['order']:
            keys = [k for k, on in (('PK', c in t['pk']), ('FK', c in fkcols), ('UK', c in t['uniq'] and c not in t['pk'])) if on]
            out.append(f"        {t['cols'][c]['type']} {c}" + (f" {', '.join(keys)}" if keys else ''))
        out.append("    }")
    out.append("")
mmd = '\n'.join(out).rstrip() + '\n'
open('04-database/erd/erd.mmd', 'w', encoding='utf-8').write(mmd)

src = mmd.split('erDiagram', 1)[1]
src = 'erDiagram' + src
h = open('04-database/erd/erd.html', encoding='utf-8').read()
h = re.sub(r'const src = ".*?";\n', lambda _: 'const src = ' + json.dumps(src, ensure_ascii=False) + ';\n', h, flags=re.S)
h = h.replace('<span class="chip"><b>12</b> jadval</span>', f'<span class="chip"><b>{len(tables)}</b> jadval</span>')
h = h.replace('<span class="chip"><b>17</b> tashqi kalit</span>', f'<span class="chip"><b>{nfk}</b> tashqi kalit</span>')
h = h.replace('<span class="chip"><b>53</b> indeks</span>', '<span class="chip"><b>15</b> RLS jadval</span>')
open('04-database/erd/erd.html', 'w', encoding='utf-8').write(h)
print(len(mmd.splitlines()), 'lines')

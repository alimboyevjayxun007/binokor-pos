# BINOKOR — Ruxsatlar (permission) modeli uchun ruxsat katalogi (PRM-RUXSATLAR.md)

**Muallif:** Soha mutaxassisi va arxitektor agent (PRM-01..PRM-08 spetsifikatsiyasi).
**Sana:** 2026-11-16. **Kod yozilmagan — faqat o'qildi va loyihalandi.**
**Vazifa doirasi:** `docs/ishlar/ACCEPTANCE-2.md` PRM-01..PRM-08 bandlarini amalga
oshiradigan **ishchi agent** uchun to'g'ridan-to'g'ri bajariladigan ruxsat katalogi.
Bu hujjat kod yozmaydi, `HOLAT.md`/`ACCEPTANCE.md`/`ACCEPTANCE-2.md`/`BRIEF.md`ga
tegilmagan.

> **MUHIM OGOHLANTIRISH:** quyidagi `03-backend/src/modules/**` fayllarining bir
> qanchasi hujjat yozilayotgan payt `git status`da **"modified" (uncommitted)**
> holatda edi — demak boshqa agent (**MT**, ko'p-do'konlilik/tenancy) ayni paytda
> ularni tahrirlamoqda: `categories.controller.ts`, `customers.controller.ts`,
> `products.controller.ts`, `stock.controller.ts`, `stock-movements.controller.ts`,
> `suppliers.controller.ts`, `users.controller.ts`, va tegishli `*.service.ts`/
> `*.entity.ts` fayllari (to'liq ro'yxat — 49 ta fayl, asosan `store_id`/tenancy
> bilan bog'liq). Pastdagi inventarizatsiya **shu fayllarning o'qilgan paytdagi
> holatini** aks ettiradi (bu — "haqiqat manbasi", vazifa talabi bo'yicha) —
> MT agenti ishini tugatgach, `@Roles` qatorlarining o'zi o'zgarishi DARAJASI
> KICHIK kutiladi (MT faqat `storeId` scoping qo'shadi, rol matritsasini
> o'zgartirmaydi — ACCEPTANCE-2.md A.5 "parallel tizim" qarori), lekin
> **ishchi agent PRM-01 seedini yozishdan OLDIN `git diff` bilan qayta
> tekshirishi SHART**.

---

## 0. Qanday o'qiladi

- **A bo'lim** — barcha HTTP endpointlarning to'liq inventarizatsiyasi, kod
  qatorlari bilan.
- **B bo'lim** — har bir endpoint/resurs uchun taklif qilingan ruxsat kodi va
  standart rol-ruxsat jadvali (`role_permissions` boshlang'ich to'plami).
- **C bo'lim** — orqaga moslik, migratsiya strategiyasi va avtomatik
  konsistentlik testi.
- **D bo'lim** — frontend (`auth.store.ts`, `router.tsx`) o'tish rejasi.
- **E bo'lim** — xavflar va ular qanday ushlanadi.

---

# A BO'LIM — ENDPOINT INVENTARIZATSIYASI

**Jami: 18 controller, 78 HTTP endpoint.** Har biri haqiqiy koddan,
`fayl:qator` ko'rsatilgan. Legenda: `@Roles` ustunida ro'yxat — bevosita shu
metodga (yoki metodda yo'q bo'lsa klass darajasiga) qo'yilgan dekorator;
`—` — hech qanday `@Roles` yo'q (barcha autentifikatsiyadan o'tgan 4 rolga
ochiq, `roles.guard.ts:21` qoidasi bo'yicha); `Public` — `@Public()`,
autentifikatsiya shart emas.

## 1. `auth` — `modules/auth/auth.controller.ts`

| # | Metod + yo'l | Qator | `@Roles` | Nima qiladi |
|---|---|---|---|---|
| 1 | `POST /auth/register` | 41 | Public | Ro'yxatdan o'tish |
| 2 | `POST /auth/login` | 57 | Public | Kirish |
| 3 | `POST /auth/refresh` | 69 | Public | Tokenni yangilash |
| 4 | `POST /auth/logout` | 76 | — (auth shart) | Chiqish (stateless, no-op) |
| 5 | `GET /auth/me` | 87 | — (auth shart) | O'z profili |
| 6 | `GET /auth/me/export` | 94 | — (auth shart) | O'RQ-547 — o'z ma'lumotini eksport |
| 7 | `PATCH /auth/me` | 102 | — (auth shart) | Profilni tahrirlash |
| 8 | `PATCH /auth/change-password` | 109 | — (auth shart) | Parolni o'zgartirish |

*Izoh:* 4–8 — **o'z-o'ziga xizmat** (self-service): resurs — chaqiruvchining
o'zi, rol tekshiruvi kerak emas, shuning uchun B bo'limda alohida ruxsat kodi
**tayinlanmaydi** (har doim ✅, har 4 rolga).

## 2. `users` — `modules/users/users.controller.ts`

Klass darajasida `@Roles(UserRole.ADMIN)` (qator 13) — **barcha** 5 metodga tegishli.

| # | Metod + yo'l | Qator | `@Roles` (effektiv) | Nima qiladi |
|---|---|---|---|---|
| 9 | `GET /users` | 18 | ADMIN (klass) | Ro'yxat |
| 10 | `GET /users/:id` | 24 | ADMIN (klass) | Bitta foydalanuvchi |
| 11 | `POST /users` | 31 | ADMIN (klass) | Yaratish |
| 12 | `PATCH /users/:id` | 38 | ADMIN (klass) | Tahrirlash (shu jumladan rol tayinlash) |
| 13 | `DELETE /users/:id` | 46 | ADMIN (klass) | O'chirish |

## 3. `categories` — `modules/categories/categories.controller.ts`

| # | Metod + yo'l | Qator | `@Roles` | Nima qiladi |
|---|---|---|---|---|
| 14 | `GET /categories` | 18 | — | Ro'yxat |
| 15 | `POST /categories` | 24–25 | ADMIN, MENEJER | Yaratish |
| 16 | `PATCH /categories/:id` | 32–33 | ADMIN, MENEJER | Tahrirlash |
| 17 | `DELETE /categories/:id` | 43–44 | ADMIN, MENEJER | O'chirish |

## 4. `units` — `modules/units/units.controller.ts`

| # | Metod + yo'l | Qator | `@Roles` | Nima qiladi |
|---|---|---|---|---|
| 18 | `GET /units` | 12 | — | Ro'yxat |

## 5. `warehouses` — `modules/warehouses/warehouses.controller.ts`

| # | Metod + yo'l | Qator | `@Roles` | Nima qiladi |
|---|---|---|---|---|
| 19 | `GET /warehouses` | 16 | — | Ro'yxat |
| 20 | `GET /warehouses/:id` | 22 | — | Bitta ombor |
| 21 | `POST /warehouses` | 29–30 | ADMIN | Yaratish |
| 22 | `PATCH /warehouses/:id` | 36–37 | ADMIN | Tahrirlash |
| 23 | `DELETE /warehouses/:id` | 44–45 | ADMIN | O'chirish |

## 6. `suppliers` — `modules/suppliers/suppliers.controller.ts`

| # | Metod + yo'l | Qator | `@Roles` | Nima qiladi |
|---|---|---|---|---|
| 24 | `GET /suppliers` | 22–23 | ADMIN, MENEJER | Ro'yxat (SEC-03 — PII) |
| 25 | `GET /suppliers/:id` | 29–30 | ADMIN, MENEJER | Bitta ta'minotchi |
| 26 | `POST /suppliers` | 37–38 | ADMIN, MENEJER | Yaratish |
| 27 | `PATCH /suppliers/:id` | 44–45 | ADMIN, MENEJER | Tahrirlash |
| 28 | `DELETE /suppliers/:id` | 51–52 | ADMIN, MENEJER | O'chirish |
| 29 | `POST /suppliers/:id/payments` | 62–63 | ADMIN, MENEJER | **To'lov qilish** (moliyaviy, FIFO) |
| 30 | `GET /suppliers/:id/statement` | 74–75 | ADMIN, MENEJER | Akt sverka (moliyaviy hisobot) |

## 7. `supplies` — `modules/supplies/supplies.controller.ts`

Klass darajasida `@Roles(ADMIN, MENEJER)` (qator 16) — barcha 3 metodga.

| # | Metod + yo'l | Qator | `@Roles` (effektiv) | Nima qiladi |
|---|---|---|---|---|
| 31 | `GET /supplies` | 21 | ADMIN, MENEJER (klass) | Fakturalar ro'yxati |
| 32 | `GET /supplies/:id` | 27 | ADMIN, MENEJER (klass) | Bitta faktura |
| 33 | `POST /supplies` | 34 | ADMIN, MENEJER (klass) | Yangi faktura (kirim) |

## 8. `products` — `modules/products/products.controller.ts`

| # | Metod + yo'l | Qator | `@Roles` | Nima qiladi |
|---|---|---|---|---|
| 34 | `GET /products/low-stock` | 20 | — | Kritik qoldiq |
| 35 | `GET /products/barcode/:code` | 29 | — | Shtrix-kod qidiruv |
| 36 | `GET /products` | 41 | — | Ro'yxat (`purchase_price` maydon darajasida niqoblanadi — SEC-02) |
| 37 | `GET /products/:id` | 47 | — | Tafsilot (xuddi shu niqoblash) |
| 38 | `POST /products` | 54–55 | ADMIN, MENEJER | Yaratish |
| 39 | `PATCH /products/:id` | 62–63 | ADMIN, MENEJER | Tahrirlash |
| 40 | `DELETE /products/:id` | 69–70 | ADMIN, MENEJER | O'chirish |

## 9. `stock` — `modules/stock/stock.controller.ts`

| # | Metod + yo'l | Qator | `@Roles` | Nima qiladi |
|---|---|---|---|---|
| 41 | `GET /stock/summary` | 13 | — | Xulosa (`value` maydoni niqoblanadi — SEC-02) |
| 42 | `GET /stock` | 19 | — | Ro'yxat (xuddi shu niqoblash) |

## 10. `stock-movements` — `modules/stock/stock-movements.controller.ts`

| # | Metod + yo'l | Qator | `@Roles` | Nima qiladi |
|---|---|---|---|---|
| 43 | `GET /stock-movements` | 16 | — | Jurnal |
| 44 | `POST /stock-movements` | 24–25 | ADMIN, MENEJER, OMBORCHI | Kirim/chiqim/korreksiya |

## 11. `warehouse-transfers` — `modules/warehouse-transfers/warehouse-transfers.controller.ts`

Klass darajasida `@Roles(ADMIN, MENEJER, OMBORCHI)` (qator 19) — barcha 5 metodga
(SOTUVCHI uchun butun modul yopiq).

| # | Metod + yo'l | Qator | `@Roles` (effektiv) | Nima qiladi |
|---|---|---|---|---|
| 45 | `GET /warehouse-transfers` | 24 | ADMIN, MENEJER, OMBORCHI (klass) | Ro'yxat |
| 46 | `GET /warehouse-transfers/:id` | 30 | ADMIN, MENEJER, OMBORCHI (klass) | Tafsilot |
| 47 | `POST /warehouse-transfers` | 37 | ADMIN, MENEJER, OMBORCHI (klass) | Yaratish (chiqim) |
| 48 | `PATCH /warehouse-transfers/:id/receive` | 46 | ADMIN, MENEJER, OMBORCHI (klass) | Qabul (kirim) |
| 49 | `PATCH /warehouse-transfers/:id/cancel` | 58 | ADMIN, MENEJER, OMBORCHI (klass) | Bekor qilish |

## 12. `customers` — `modules/customers/customers.controller.ts`

| # | Metod + yo'l | Qator | `@Roles` | Nima qiladi |
|---|---|---|---|---|
| 50 | `GET /customers` | 19 | — | Ro'yxat (PII maydon darajasida niqoblanadi) |
| 51 | `GET /customers/:id` | 25 | — | Tafsilot (xuddi shu niqoblash) |
| 52 | `POST /customers` | 35–36 | ADMIN, MENEJER, SOTUVCHI | Yaratish |
| 53 | `PATCH /customers/:id` | 42–43 | ADMIN, MENEJER, SOTUVCHI | Tahrirlash |
| 54 | `DELETE /customers/:id` | 50–51 | ADMIN, MENEJER | O'chirish |
| 55 | `PATCH /customers/:id/anonymize` | 62–63 | ADMIN, MENEJER | **Anonimlashtirish** (O'RQ-547, maxfiy) |
| 56 | `POST /customers/:id/payments` | 74–75 | ADMIN, MENEJER, SOTUVCHI | **Qarz to'lovi** (moliyaviy, FIFO) |

## 13. `orders` — `modules/orders/orders.controller.ts`

| # | Metod + yo'l | Qator | `@Roles` | Nima qiladi |
|---|---|---|---|---|
| 57 | `GET /orders/delivery-candidates` | 23–24 | ADMIN, MENEJER | Yetkazuvchi nomzodlari ro'yxati |
| 58 | `GET /orders` | 30 | — | Ro'yxat |
| 59 | `GET /orders/:id` | 36 | — | Tafsilot (mijoz PII `canSeeCustomerContact`/`...ForDelivery` bilan niqoblanadi) |
| 60 | `POST /orders` | 48 | ADMIN, MENEJER, SOTUVCHI | Yangi sotuv (SEC-04) |
| 61 | `PATCH /orders/:id/status` | 58–59 | ADMIN, MENEJER | Holatni o'zgartirish |
| 62 | `POST /orders/:id/payments` | 73 | ADMIN, MENEJER, SOTUVCHI | **To'lov qo'shish** (moliyaviy, SEC-04) |
| 63 | `PATCH /orders/:id/delivery` | 89–90 | ADMIN, MENEJER | Yetkazishga tayinlash |
| 64 | `PATCH /orders/:id/delivery/complete` | 105–106 | ADMIN, MENEJER, OMBORCHI | Yetkazishni yakunlash |

## 14. `reports` — `modules/reports/reports.controller.ts`

| # | Metod + yo'l | Qator | `@Roles` | Nima qiladi |
|---|---|---|---|---|
| 65 | `GET /reports/dashboard` | 20 | — | Boshqaruv paneli (moliyaviy KPI `canSeeFinancialKpi` bilan maydon darajasida niqoblanadi) |
| 66 | `GET /reports/sales` | 30–31 | ADMIN, MENEJER | **Sotuv hisoboti** (moliyaviy) |
| 67 | `GET /reports/stock` | 41–42 | ADMIN, MENEJER | **Ombor hisoboti** (tannarx tahlili, moliyaviy) |
| 68 | `GET /reports/top-products` | 53–54 | ADMIN, MENEJER | **Eng ko'p sotilganlar** (tushum, moliyaviy) |

## 15. `audit-logs` — `modules/audit-logs/audit-logs.controller.ts`

Klass darajasida `@Roles(UserRole.ADMIN)` (qator 12).

| # | Metod + yo'l | Qator | `@Roles` (effektiv) | Nima qiladi |
|---|---|---|---|---|
| 69 | `GET /audit-logs` | 16 | ADMIN (klass) | **Audit jurnali** (maxfiy, SYS-02) |

## 16. `cash-shifts` — `modules/cash-shifts/cash-shifts.controller.ts`

| # | Metod + yo'l | Qator | `@Roles` | Nima qiladi |
|---|---|---|---|---|
| 70 | `GET /cash-shifts` | 23–24 | ADMIN, MENEJER | To'liq tarix |
| 71 | `GET /cash-shifts/current` | 30–31 | ADMIN, MENEJER, SOTUVCHI | Joriy smena (X-hisobot) |
| 72 | `POST /cash-shifts` | 39–40 | ADMIN, MENEJER, SOTUVCHI | Smenani ochish |
| 73 | `PATCH /cash-shifts/:id/close` | 48–49 | ADMIN, MENEJER, SOTUVCHI | Smenani yopish (Z-hisobot) |
| 74 | `POST /cash-shifts/:id/force-close` | 62–63 | ADMIN | **Majburan yopish** (nazorat, faqat ADMIN) |

## 17. `fiscal` — `modules/fiscal/fiscal.controller.ts`

| # | Metod + yo'l | Qator | `@Roles` | Nima qiladi |
|---|---|---|---|---|
| 75 | `GET /fiscal/offline-warnings` | 29–30 | ADMIN, MENEJER | Muddati o'tgan fiskallanmagan sotuvlar |
| 76 | `GET /fiscal/orders/:id` | 38–39 | ADMIN, MENEJER, SOTUVCHI | Fiskal holat |
| 77 | `POST /fiscal/orders/:id/retry` | 46,48 | ADMIN, MENEJER, SOTUVCHI | Qayta urinish |

## 18. `shop-config` — `modules/shop-config/shop-config.controller.ts`

| # | Metod + yo'l | Qator | `@Roles` | Nima qiladi |
|---|---|---|---|---|
| 78 | `GET /config/receipt` | 43 | — (ataylab, izoh qator 25–36) | Chek rekvizitlari |

**Guard zanjiri tartibi** (`app.module.ts:136–138`):
`AuditedThrottlerGuard → JwtAuthGuard → RolesGuard` — `@Public()` JWT bosqichida
chetlanadi (`auth.controller.ts:39,55,67`), `@Roles` esa oxirgi bosqichda
tekshiriladi, dekorator yo'q bo'lsa `roles.guard.ts:21` `true` qaytaradi (hamma
autentifikatsiyadan o'tgan rolga ochiq).

**Maydon darajasidagi niqoblash (endpoint ruxsatidan MUSTAQIL, A bo'limda `**`
belgisiz, lekin izohda qayd etilgan):**
- `common/pricing.util.ts:12` — `canSeePurchasePrice(role)` → `products`/`stock` javoblarida `purchase_price`/`value`.
- `common/customer-pii.util.ts:14,35` — `canSeeCustomerContact(role)` / `canSeeCustomerContactForDelivery(role, isAssigned)` → `customers`/`orders`/`reports.dashboard` javoblarida telefon/manzil/email/INN.
- `common/financial-kpi.util.ts:17` — `canSeeFinancialKpi(role)` → `reports.dashboard` javobida aylanma/qarz KPI.

---

# B BO'LIM — RUXSAT KODLARI KATALOGI

**Jami: 50 ruxsat kodi** — 46 tasi yuqoridagi 78 endpointning haqiqiy `@Roles`
matritsasidan **aynan** chiqarilgan (PRM-01 talabi: "qo'lda yozilgan ikki ro'yxat
chetlashib qolmasligi" — shuning uchun C bo'limdagi konsistentlik testi shart),
4 tasi — hali yozilmagan SUPERADMIN-only platforma endpointlari uchun (SA/AUD
bo'limlari, ACCEPTANCE-2.md A.5 oxiridagi ro'yxat bilan bir xil, backlog, bu
hujjat ularni **yaratmaydi**, faqat kod maydonini band qiladi).
<!-- TUZATISH (2026-11-25, nachalnik ko'rigi): ASL matnda "49"/"45" yozilgan
edi — B.1 jadvalining o'zi 46 mavjud kodni sanab o'tgan, demak 46+4=50, 49
EMAS (oddiy hisob xatosi). Haqiqat manbasi — kod: `28-permissions-model.sql`
va `04-database/sql/01-schema.sql` ikkisi ham 50 kod bilan seedlanadi,
`role-permissions-consistency.spec.ts` buni tasdiqlaydi. -->


**Nomlash sxemasi:** `<resurs>.<amal>` — o'qish/yozish/o'chirish odatda alohida
(masalan `products.create`/`.update`/`.delete`), **BIROQ** bir xil rol to'plamiga
ega va bitta yaxlit CRUD guruhini tashkil etuvchi, moliyaviy/maxfiy bo'lmagan kichik
resurslar (`categories`, `warehouses`, `supplies`, `warehouse_transfers`, `users`)
uchun yagona `.manage` kodi qoldirilgan — bu A.5dagi mavjud namunaga ("categories.manage",
"warehouses.manage", "supplies.manage", "warehouse_transfers.manage", "users.manage")
**aynan mos**. Moliyaviy (to'lov/qaytarish/hisobot) va maxfiy (anonimlashtirish/audit/
majburan yopish) amallar — rol to'plami boshqalarnikiga teng bo'lsa HAM — **har doim**
alohida kod, chunki PRM-02 user-level override aynan shu nazorat nuqtalarida
ishlatilishi kutiladi (masalan "bitta SOTUVCHIga `reports.financial`ni qo'shish").

## B.1 — Jadval: kod → standart rollar → manba endpoint(lar)

| Kod | ADMIN | MENEJER | OMBORCHI | SOTUVCHI | Manba (A bo'lim #) |
|---|---|---|---|---|---|
| `categories.read` | ✅ | ✅ | ✅ | ✅ | #14 |
| `categories.manage` | ✅ | ✅ | ❌ | ❌ | #15–17 |
| `units.read` | ✅ | ✅ | ✅ | ✅ | #18 |
| `warehouses.read` | ✅ | ✅ | ✅ | ✅ | #19–20 |
| `warehouses.manage` | ✅ | ❌ | ❌ | ❌ | #21–23 |
| `suppliers.read` | ✅ | ✅ | ❌ | ❌ | #24–25 |
| `suppliers.manage` | ✅ | ✅ | ❌ | ❌ | #26–28 |
| `suppliers.payments.create` **(moliyaviy)** | ✅ | ✅ | ❌ | ❌ | #29 |
| `suppliers.statement.read` **(moliyaviy hisobot)** | ✅ | ✅ | ❌ | ❌ | #30 |
| `supplies.manage` | ✅ | ✅ | ❌ | ❌ | #31–33 |
| `products.read` | ✅ | ✅ | ✅ | ✅ | #34–37 |
| `products.create` | ✅ | ✅ | ❌ | ❌ | #38 |
| `products.update` | ✅ | ✅ | ❌ | ❌ | #39 |
| `products.delete` | ✅ | ✅ | ❌ | ❌ | #40 |
| `stock.read` | ✅ | ✅ | ✅ | ✅ | #41–42 |
| `stock_movements.read` | ✅ | ✅ | ✅ | ✅ | #43 |
| `stock_movements.create` | ✅ | ✅ | ✅ | ❌ | #44 |
| `warehouse_transfers.manage` | ✅ | ✅ | ✅ | ❌ | #45–49 |
| `customers.read` | ✅ | ✅ | ✅ | ✅ | #50–51 |
| `customers.create` | ✅ | ✅ | ❌ | ✅ | #52 |
| `customers.update` | ✅ | ✅ | ❌ | ✅ | #53 |
| `customers.delete` | ✅ | ✅ | ❌ | ❌ | #54 |
| `customers.anonymize` **(maxfiy/O'RQ-547)** | ✅ | ✅ | ❌ | ❌ | #55 |
| `customers.payments.create` **(moliyaviy)** | ✅ | ✅ | ❌ | ✅ | #56 |
| `orders.delivery_candidates.read` | ✅ | ✅ | ❌ | ❌ | #57 |
| `orders.read` | ✅ | ✅ | ✅ | ✅ | #58–59 |
| `orders.create` | ✅ | ✅ | ❌ | ✅ | #60 |
| `orders.update_status` | ✅ | ✅ | ❌ | ❌ | #61 |
| `orders.payments.create` **(moliyaviy)** | ✅ | ✅ | ❌ | ✅ | #62 |
| `orders.delivery.assign` | ✅ | ✅ | ❌ | ❌ | #63 |
| `orders.delivery.complete` | ✅ | ✅ | ✅ | ❌ | #64 |
| `reports.dashboard` | ✅ | ✅ | ✅ | ✅ | #65 |
| `reports.sales` **(moliyaviy)** | ✅ | ✅ | ❌ | ❌ | #66 |
| `reports.stock` **(moliyaviy)** | ✅ | ✅ | ❌ | ❌ | #67 |
| `reports.top_products` **(moliyaviy)** | ✅ | ✅ | ❌ | ❌ | #68 |
| `audit_logs.read` **(maxfiy)** | ✅ | ❌ | ❌ | ❌ | #69 |
| `cash_shifts.read` | ✅ | ✅ | ❌ | ❌ | #70 |
| `cash_shifts.current.read` | ✅ | ✅ | ❌ | ✅ | #71 |
| `cash_shifts.open` | ✅ | ✅ | ❌ | ✅ | #72 |
| `cash_shifts.close` | ✅ | ✅ | ❌ | ✅ | #73 |
| `cash_shifts.force_close` **(moliyaviy nazorat)** | ✅ | ❌ | ❌ | ❌ | #74 |
| `fiscal.offline_warnings.read` | ✅ | ✅ | ❌ | ❌ | #75 |
| `fiscal.status.read` | ✅ | ✅ | ❌ | ✅ | #76 |
| `fiscal.retry` | ✅ | ✅ | ❌ | ✅ | #77 |
| `shop_config.read` | ✅ | ✅ | ✅ | ✅ | #78 |
| `users.manage` | ✅ | ❌ | ❌ | ❌ | #9–13 |
| **Yangi, SUPERADMIN-only (hali kodda yo'q, SA/AUD backlog):** | | | | | |
| `platform.stores.manage` | — | — | — | — | SA-01..SA-0x (🔴 yozilmagan) |
| `platform.users.manage` | — | — | — | — | SA-0x (🔴 yozilmagan) |
| `platform.permissions.manage` | — | — | — | — | PRM-02/06 (`PATCH /superadmin/users/:id/permissions`, faqat SUPERADMIN) |
| `platform.audit.read` | — | — | — | — | AUD-0x (🔴 yozilmagan) |

Jami qator: 46 (mavjud) + 4 (yangi, SUPERADMIN) = **50**.

## B.2 — Maydon darajasidagi niqoblash: alohida mexanizm sifatida QOLDIRISH qarori

**Qaror:** `purchase_price`/`value` (`pricing.util.ts`), mijoz PII
(`customer-pii.util.ts`) va moliyaviy KPI (`financial-kpi.util.ts`) niqoblash
qoidalari **ruxsat kodi EMAS**, alohida rol-asosli funksiya sifatida qoladi.

**Asos:**
1. `@Roles`/kelajakdagi `@RequirePermission` — **handler darajasida, hammasi-yoki-
   hech narsa** 403 qaytaradi. Lekin bu uchta qoida bitta javob **ICHIDA**
   ba'zi maydonlarni olib tashlaydi, endpointning o'zi barcha 4 rolga OCHIQ
   qoladi (masalan `GET /products` — OMBORCHI ham ko'radi, faqat `purchase_price`
   siz). Guard arxitekturasi bunga mos emas — guard yo HTTP so'rovni butunlay
   rad etadi, yoki o'tkazadi; javob TANASINI servis darajasida shakllantirish
   kerak (hozir ham shunday ishlaydi).
2. Agar bu "ruxsat kodi" deb e'lon qilinsa, u PermissionsGuardda TEKSHIRILMAYDI
   (chunki 403 emas, niqoblash kerak) — demak u baribir servis qatlamida alohida
   `can('products.view_purchase_price')` chaqiruvi bo'lib qoladi, faqat NOM
   o'zgaradi, arxitektura emas.
3. **LEKIN** — "to'liq ruxsatlarni boshqarish" nuqtai nazaridan (PRM-02), hozirgi
   `canSeePurchasePrice(role)` kabi funksiyalar FAQAT rolga qaraydi, user-level
   override'ga KO'R. Shuning uchun **tavsiya (PRM-09, bu hujjat doirasidan
   TASHQARI, aniq backlog):** servis qatlamidagi chaqiruvni
   `canSeePurchasePrice(role)` dan `can(effectivePermissions, 'products.view_purchase_price')`ga
   o'tkazish — bu uchun B.1 jadvaliga YANA 3 kod qo'shilishi kerak bo'ladi
   (`products.view_purchase_price`, `customers.view_contact`,
   `reports.view_financial_kpi`), effektiv ruxsat FORMULASI (A.5) orqali
   hisoblanadi, lekin ularni GUARD emas, SERVIS chaqiradi (403 emas, filtr).
   Bu — PRM-01..08 bajarilgandan KEYIN, alohida band sifatida qilinadi (bu
   hujjat ularni SONGA QO'SHMAYDI — 50 raqami ularni o'z ichiga OLMAYDI;
   TUZATISH 2026-11-25: asl matnda "49" edi, haqiqiy son 50 — yuqoridagi
   B bo'lim boshidagi izohga qarang).

---

# C BO'LIM — ORQAGA MOSLIK VA MIGRATSIYA STRATEGIYASI

## C.1 — `@Roles` va `@RequirePermission` parallel yashashi

> **2026-12-01:** bu bo'lim eskirgan. Do'kon endpointlari `@RequirePermission` ga o'tdi (`docs/DECISIONS.md` ADR-9).

- Mavjud 18 controllerning **birortasi o'zgartirilmaydi** (PRM-03 talabi) — barcha
  78 endpoint `@Roles(...)`da **AYNAN hozirgidek** qoladi.
- `role_permissions` jadvali B.1 jadvalini **data sifatida** ko'chiradi (seed
  migratsiya, bitta tranzaksiya, idempotent — `26-stores...` uslubida).
- `@RequirePermission('kod')` + `PermissionsGuard` — FAQAT yangi SA/MT
  endpointlari uchun (`platform.*` kodlari, `PATCH /superadmin/users/:id/permissions`
  kabi). `PermissionsGuard` `RolesGuard`dan KEYIN, bir xil `APP_GUARD` zanjirida
  (`app.module.ts` providers ro'yxatiga qo'shiladi, mavjud tartibga tegilmaydi).
- Agar bitta endpointda IKKALASI bo'lsa — AND mantiqi (xavfsiz standart, PRM-03
  chekka holati) — amalda bu PRM-01..08 doirasida hech qachon sodir bo'lmaydi
  (mavjud 78 endpoint faqat `@Roles`da qoladi, yangi `platform.*` endpointlar
  esa faqat `@RequirePermission`da).
- **Migratsiya tartibi tavsiyasi (PRM-08 backlogi uchun, bu hujjat ATAYLAB
  bajarmaydi):** birinchi navbatda moliyaviy/maxfiy kodlar (`cash_shifts.force_close`,
  `audit_logs.read`, `customers.anonymize`, `*.payments.create`) — chunki ular
  PRM-02 user-level override'dan eng ko'p foyda ko'radigan nazorat nuqtalari;
  oxirida ochiq `.read` endpointlar (ular uchun override ehtiyoji kam). Har
  safar BITTA controller, regressiya to'plami yashil qolgandan keyin keyingisi.

## C.2 — `role-permissions-consistency.spec.ts` — qanday ishlaydi

**Maqsad:** kod + ma'lumotlar bazasi orasidagi ikki mustaqil ro'yxat (dekorator
va `role_permissions` jadvali) hech qachon **jim** chetlashmasligi.

**Mexanizm (AST shart emas — Nest'ning o'z `Reflector` mexanizmi orqali):**
1. Repoda `common/permissions/route-permission-map.ts` — yangi, STATIK fayl —
   har bir controller metodini (klass + handler nomi) B.1 jadvalidagi kodga
   bog'laydi, masalan:
   ```ts
   export const ROUTE_PERMISSION_MAP = [
     { controller: ProductsController, handler: 'create', code: 'products.create' },
     { controller: ProductsController, handler: 'findAll', code: 'products.read' },
     // ... barcha 78 qator (self-service `auth.*` bundan mustasno)
   ];
   ```
2. Test har bir qator uchun:
   - `Reflect.getMetadata(ROLES_KEY, controller.prototype[handler])` — metod
     darajasidagi `@Roles` (yo'q bo'lsa `undefined`).
   - `Reflect.getMetadata(ROLES_KEY, controller)` — klass darajasidagi `@Roles`.
   - **Nest `RolesGuard`ning o'z ustunlik qoidasi bilan BIR XIL**: metod
     mavjud bo'lsa klassni "override" qiladi (`getAllAndOverride` xuddi shu
     mantiq) — demak test `roles.guard.ts:17` bilan TENG hisoblaydi, ikkinchi
     mustaqil mantiq YOZILMAYDI (farqlanish xavfi yo'q).
   - Natijada olingan "kutilgan rollar to'plami" (yoki `@Roles` umuman yo'q
     bo'lsa — barcha 4 rol) bilan DB'dagi
     `SELECT role FROM role_permissions WHERE permission_code = :code`
     natijasini **to'plam sifatida** solishtiradi (`toEqual(expect.arrayContaining(...))`
     + uzunlik tengligi — ortiqcha ham, kam ham ushlanadi).
   - Farq bo'lsa — test xabarida ANIQ qaysi controller/metod/kod va qaysi
     rol(lar) qo'shimcha/yetishmayotganini chiqaradi (diagnostika uchun,
     "xatoni qidirish" vaqtini qisqartiradi).
3. **Ikki tomonlama to'liqlik tekshiruvi:**
   - Har bir controllerning Nest `MetadataScanner` orqali topilgan HAR bir HTTP
     handleri `ROUTE_PERMISSION_MAP`da BOR ekanligi tasdiqlanadi (yangi endpoint
     "unutilib" xaritaga qo'shilmay qolishining oldini oladi).
   - `ROUTE_PERMISSION_MAP`dagi har bir yozuv haqiqiy mavjud controller/metodga
     ISHORA qilishi tasdiqlanadi (controller metodi o'chirilgan/nomi
     o'zgargan bo'lsa, xaritada "osilib qolgan" yozuv bo'lmasin).
4. Test `*.e2e-spec.ts` emas, `*.spec.ts` — DB'ga ulanishi SHART (seed qilingan
   `role_permissions`ni o'qish uchun), lekin HTTP so'rov yubormaydi — shuning
   uchun tezkor, CI'da alohida bosqich sifatida HAR commitda yuguradi.

## C.3 — `user_permissions` override ustunlik tartibi

```
effective(user, code) =
  if user_permissions[user, store, code].granted === false → DENY  (eng kuchli)
  else if user_permissions[user, store, code].granted === true → GRANT
  else → role_permissions[user.role] da code bor-yo'qligi
```

**Chekka holatlar:**
- Bir xil `(user_id, store_id, permission_code)` uchun ikkinchi PATCH — UPSERT
  (PRM-02 asosiy qabul mezoni), yangi qator qo'shilmaydi.
- `DELETE /superadmin/users/:id/permissions/:code` — qator butunlay o'chadi,
  rol standart holatiga **avtomatik** qaytadi (override yo'qolgani uchun, DENY
  ham, GRANT ham emas — formula uchinchi shoxga tushadi).
- Agar SUPERADMIN bir xil foydalanuvchiga BIR vaqtning o'zida ham GRANT, ham
  DENY yozmoqchi bo'lsa (nazariy, UI bunga yo'l qo'ymasligi kerak) — DB
  `UNIQUE(user_id, store_id, permission_code)` buni FIZIK IMKONSIZ qiladi (bir
  qator, bitta `granted` qiymati — ikkilanish yo'q, shuning uchun "DENY >
  GRANT" qoidasi aslida **qatorlar orasida EMAS**, balki "override > rol
  standarti" ma'nosida, override ICHIDA faqat bitta holat bor).
- Rolning o'zi o'zgarganda (masalan OMBORCHI → MENEJER): eski rol uchun
  yozilgan `user_permissions` qatorlari **saqlanib qoladi** (ular `user_id`ga,
  rolga emas, bog'langan) — bu ANIQ chekka holat, PRM-02 e2e testiga
  qo'shilishi tavsiya etiladi ("rol o'zgarganda eski override hamon
  qo'llanadimi" savoli ochiq qoladi va **aniq** javob talab qiladi: HA,
  qo'llanadi, chunki kalit `user_id`, administrator buni bilishi kerak —
  rolni o'zgartirganda eski maxsus ruxsatlarni ham ko'rib chiqish UI
  eslatmasi sifatida tavsiya etiladi, bu hujjat doirasidan tashqari UX
  tafsiloti).

---

# D BO'LIM — FRONTEND TOMONI

## D.1 — `auth.store.ts` yordamchilarining o'tishi

Hozirgi (`02-frontend/src/features/auth/auth.store.ts:107–113`):
```ts
export const isManager = (user) => hasRole(user, 'ADMIN', 'MENEJER');
export const isAdmin = (user) => hasRole(user, 'ADMIN');
export const canManageStock = (user) => hasRole(user, 'ADMIN', 'MENEJER', 'OMBORCHI');
export const canSell = (user) => hasRole(user, 'ADMIN', 'MENEJER', 'SOTUVCHI');
```

**Qaror: bu funksiyalar SAQLANADI, LEKIN endi ICHKARIDA rol-ro'yxatini QATTIQ
KODLASH o'rniga `user.permissions` (B.1dan kelgan effektiv kodlar ro'yxati,
`/auth/me` javobiga qo'shiladi) bilan solishtiradi:**

```ts
// Yangi, umumiy yordamchi — backend effektiv ruxsatlar ro'yxatidan:
export const can = (user: User | null, code: string) =>
  !!user && (user.permissions ?? []).includes(code);

// Mavjud nomlar SAQLANADI (639+ frontend testi, mavjud sahifalar ularni
// chaqiradi) — lekin ENDI ruxsat kodiga asoslanadi:
export const isAdmin = (user) => can(user, 'users.manage');
export const isManager = (user) =>
  can(user, 'products.update') || can(user, 'users.manage'); // vaqtinchalik ko'prik — pastga qarang
export const canManageStock = (user) => can(user, 'stock_movements.create');
export const canSell = (user) => can(user, 'orders.create');
```

**MUHIM ZIDDIYAT (chekka holat, ANIQ hal qilinishi kerak):** `isManager`ning
hozirgi ma'nosi — "ADMIN YOKI MENEJER", ya'ni **ikki rolni bildiradi**, bitta
ruxsat kodini EMAS. Bitta ruxsat kodiga (`can(user, code)`) asoslangan tekshiruv
BUNI to'g'ridan-to'g'ri ifodalay olmaydi, chunki `role_permissions`da ADMIN va
MENEJER UCHUN BIR XIL kodlar to'plami bo'lishi **tasodifiy moslik**, kafolat
emas (masalan kelajakda SUPERADMIN bitta ADMINdan `categories.manage`ni olib
tashlasa, `isManager(adminUser)` kutilmaganda `false` qaytaradi, garchi u hamon
ADMIN bo'lsa ham). **Tavsiya:** `isAdmin`/`isManager` kabi ROLGA bog'liq
yordamchilar **ATAYLAB o'zgarishsiz** (`hasRole`ga asoslangan) qoladi — faqat
**AMALGA** bog'liq yordamchilar (`canSell`, `canManageStock`, va YANGI
`can(user, 'aniq.kod')` chaqiruvlari sahifalarda to'g'ridan-to'g'ri) ruxsat
koduga o'tadi. Ya'ni D.1dagi `isAdmin`/`isManager` konversiyasi **BEKOR
QILINADI** — ular `hasRole`da qoladi (rol — bu hamon haqiqiy, DB'dagi
`users.role` ustuni, PRM buni o'zgartirmaydi, A.5/A.6ga qarang); faqat
`canSell`/`canManageStock` VA ulardan tashqari SEC-05 jadvalidagi har bir
alohida tugma/blok uchun `can(user, '<aniq_kod>')` ishlatiladi.

## D.2 — SEC-05 jadvali → ruxsat kodi moslashtirish

| SEC-05 qatori (ACCEPTANCE.md) | Yangi tekshiruv |
|---|---|
| `/products` "Yangi mahsulot"/"Tahrirlash"/"O'chirish" | `can(user,'products.create')` / `.update` / `.delete` |
| `/products/:id` "Narxlar" bloki | `can(user,'products.view_purchase_price')` *(B.2 — PRM-09 backlog bo'lsa qadar, vaqtincha `isManager(user)`)* |
| `/warehouse/movements` "Yangi harakat" | `can(user,'stock_movements.create')` |
| `/orders` "Yangi sotuv" | `can(user,'orders.create')` |
| `/orders/:id` status/"Bekor qilish" | `can(user,'orders.update_status')` |
| `/orders/:id` "To'lov qo'shish"/"Chop etish" | `can(user,'orders.payments.create')` |
| `/` moliyaviy KPI | `can(user,'reports.view_financial_kpi')` *(B.2 bilan bir xil vaqtincha ko'prik)* |
| Sidebar: Yetkazib beruvchilar/Kategoriyalar/Hisobotlar/Foydalanuvchilar | `can(user,'suppliers.read')`/`'categories.read'`/`'reports.sales'`/`'users.manage'` |

**`RequireRole` marshrut himoyasi (`router.tsx`):** `roles={[...]}` prop
**o'zgarmaydi** — marshrut darajasida sahifa butunlay ochiq/yopiq bo'lishi
HAMON rolga bog'liq qaror (D3 yetkazish-PII istisnosi kabi KONTEKSTLI emas,
butun sahifa). Faqat sahifa ICHIDAGI alohida tugma/blok (SEC-05 jadvali)
`can()`ga o'tadi — bu ikki qatlamli himoya: marshrut (keng, rol) + komponent
(aniq, ruxsat kodi).

## D.3 — "Hech qanday tugma jim ko'rinib qolmasligi" uchun test talabi

- Har bir SEC-05 qatori uchun RTL testi **4 EMAS, balki har kod uchun kamida
  2 stsenariy**: (a) `permissions` ro'yxatida kod BOR → render qilinadi,
  (b) yo'q → render qilinMAYDI (hozirgi "4 rol × render" testlari B.2dagi
  vaqtincha ko'prikka qadar saqlanadi, keyin "ruxsat kodi × render"ga
  ko'chadi).
- **Yangi regressiya qoidasi (PRM-02 natijasi uchun MAJBURIY):** bitta
  integratsiya testi — SOTUVCHIga `reports.view_financial_kpi` GRANT qilinadi
  (backend orqali) → shu foydalanuvchi frontendda KPI blokini **ko'radi**
  (avval ko'rmagan) — bu "backend ruxsat o'zgardi, frontend buni DARHOL
  aks ettiradi" zanjirini (PRM-05) UI darajasida ham tasdiqlaydi, faqat
  backend 403/200 darajasida emas.
- Statik tekshiruv (ESLint custom rule yoki grep-test, MT-02dagi
  `storeId` grep-testi bilan BIR XIL uslub): SEC-05 jadvalidagi HAR bir
  elementning JSX kodida mos `can(...)`/`isAdmin`/`isManager`/`canSell`/
  `canManageStock` chaqiruvi BOR ekanligini tasdiqlaydi — "shartsiz render"
  (1.4/1.6-nuqsonlar kabi) kelajakda QAYTA paydo bo'lishining oldini oladi.

---

# E BO'LIM — XAVFLAR

## E.1 — Ruxsat matritsasining jim o'zgarishi (ENG YUQORI DARAJA)

**Tavsif:** `role_permissions` seedi qo'lda yozilgan, `@Roles` dekoratorlari ham
qo'lda yozilgan — ikkisi mustaqil ravishda "chetlashib qolishi" mumkin (biri
tuzatiladi, ikkinchisi unutiladi), natijada DB bitta narsani "deydi",
dekorator boshqasini "qiladi" — amaliy ta'sir YO'Q (chunki `RolesGuard` hamon
faqat dekoratordan o'qiydi), LEKIN SUPERADMIN panelida ko'rsatiladigan "rol X
qaysi ruxsatlarga ega" ro'yxati **YOLG'ON** bo'lib qoladi — administrator
noto'g'ri taxmin asosida qaror qabul qiladi (masalan "OMBORCHIga allaqachon
`customers.anonymize` bor" deb o'ylab, qayta bermaydi, aslida yo'q).

**Qanday ushlanadi:** C.2dagi `role-permissions-consistency.spec.ts` — HAR
commitda yuguradi, CI qizil bo'ladi, merge BLOKLANADI. Bu — yagona va YETARLI
himoya (qo'lda ko'rik emas, avtomatik darvoza).

## E.2 — `deny` override tufayli xodim ishlay olmay qolishi

**Tavsif:** SUPERADMIN (yoki xato bosilgan tugma) bir SOTUVCHIdan
`orders.create`ni REVOKE qiladi — shu SOTUVCHI endi sotuv QILA OLMAYDI, lekin
UI unga hamon "Yangi sotuv" tugmasini ko'rsatishi mumkin (agar frontend eski
keshlangan `/auth/me` javobini ishlatsa) — xodim tugmani bosadi, 403 oladi,
"tizim buzilgan" deb o'ylaydi (aynan SEC-05ning oldini olmoqchi bo'lgan
muammo, endi YANGI sababdan qaytadi).

**Qanday ushlanadi:**
- Backend: `PATCH .../permissions` DARHOL audit yozadi (PRM-04) — kim, qachon,
  nima REVOKE qilgani IZLANADI, tasodifiy xato tezda topiladi.
- Frontend: PRM-02/05 natijasida `/auth/me` har marta YANGI effektiv
  ruxsatlarni qaytaradi (keshlanmaydi, D.3dagi integratsiya testi buni
  tasdiqlaydi) — lekin SPA sessiyasi orasida (foydalanuvchi sahifani
  qayta yuklamaguncha) eski `user.permissions` localda qolishi mumkin.
  **Tavsiya:** 403 javobini qaytaruvchi HAR so'rovda frontend `useAuth`
  avtomatik `/auth/me`ni qayta so'raydi (ruxsatlarni yangilaydi) VA foydali
  xabar ko'rsatadi ("Sizning ruxsatingiz o'zgargan, sahifa yangilandi") — bu
  "stack-trace emas, tushunarli xabar" talabining (SEC-05 chekka holati)
  DAVOMI, endi ruxsat-o'zgarish kontekstida.

## E.3 — Superadmin bo'lmagan ADMIN o'ziga ruxsat qo'shib olishi

**Tavsif:** agar `PATCH /superadmin/users/:id/permissions` xato bilan ADMINga
HAM ochiq qoldirilsa (masalan kelajakda kod ko'chirilayotganda `@Roles` qator
ADMINni ham qo'shib yuborsa) — do'kon ADMINi o'ziga `platform.*` yoki boshqa
xodimning ruxsatini CHEKSIZ kengaytirib olishi mumkin (privilege escalation,
PRM-06ning aynan oldini olmoqchi bo'lgan stsenariy).

**Qanday ushlanadi:**
- `@Roles(UserRole.SUPERADMIN)` **QATTIQ**, `RolesGuard` darajasida — ADMIN
  tokeni bilan so'rov 403 (PRM-06 qabul mezoni, `permissions.e2e-spec.ts`).
- `role_permissions` seedida `platform.permissions.manage` kodi **FAQAT**
  `SUPERADMIN` qatoriga yoziladi (ADMIN qatoriga HECH QACHON) — C.2 testi
  buni ham tekshiradi (B.1 jadvalidagi "—" ustunlar DB bilan bir xil bo'lishi
  shart, platform.* kodlar uchun ham xuddi shu konsistentlik qoidasi
  qo'llanadi, ular yozilgandan KEYIN).
- Himoya QATLAMLI: guard (birinchi chegara) + seed-darajasidagi kafolat
  (ikkinchi chegara, "default deny" — yangi kod yaratilganda avtomatik
  HECH KIMGA berilmaydi, faqat ANIQ migratsiya qatori orqali).

## E.4 — Ruxsat keshi tufayli o'zgarish kuchga kirmasligi

**Tavsif:** agar `effective()` formulasi (A.5) ishlash tezligi uchun
keshlansa (masalan Redis/in-memory, TTL bilan) — REVOKE qilingan ruxsat
TTL tugagunga qadar hamon ISHLAYDI, xavfsizlik o'zgarishi KECHIKADI (PRM-05
aynan buning oldini olish uchun yozilgan).

**Qanday ushlanadi:** PRM-05 qabul mezoni — **KESH UMUMAN YO'Q**,
`JwtStrategy.validate()` HAR so'rovda DB'dan effektiv ruxsatni qayta
hisoblaydi (`jwt.strategy.ts:33–43`ga qo'shimcha JOIN, `is_active` tekshiruvi
bilan BIR XIL so'rovda — qo'shimcha tarmoq safari YO'Q). Performance xavfi
DAT-01 uslubidagi yuklama testi bilan o'lchanadi (500+ foydalanuvchi
fixture); agar natija yomon chiqsa, **keshlash O'RNIGA** qisqa-TTL (masalan
5 soniya) emas, balki DB darajasida INDEX optimallashtirish (`role_permissions`/
`user_permissions` ustida compound index `(role)`/`(user_id, store_id)`)
tavsiya etiladi — kesh qo'shish ALOHIDA, ANIQ xavfsizlik ko'rigi bilan
tasdiqlanmasdan QILINMAYDI (xavfsizlik-tezlik savdo-sotig'i qarori, bu
hujjat doirasidan tashqari, lekin ogohlantirish sifatida qayd etilgan).

---

# XULOSA

- **78** HTTP endpoint, **18** controller — to'liq inventarizatsiya qilindi,
  har biri haqiqiy kod qatori bilan (A bo'lim).
- **50** ruxsat kodi taklif qilindi (TUZATISH 2026-11-25: asl matnda "49"
  yozilgan edi — oddiy hisob xatosi, B.1 jadvalining o'zi 46 kodni sanab
  o'tgan) — **46**tasi mavjud `@Roles` matritsasidan aynan ko'chirilgan
  (B.1), **4**tasi SUPERADMIN-only yangi platforma endpointlari uchun
  zahira (hali kod yo'q).
- Maydon darajasidagi niqoblash (`pricing`/`customer-pii`/`financial-kpi`
  util'lari) **ruxsat kodi emas**, alohida mexanizm sifatida qoldirildi —
  asos B.2da (guard "hammasi-yoki-hech narsa", niqoblash — qisman javob);
  PRM-09 backlog sifatida kelajakda `effective()` formulasiga ulash tavsiya
  etildi.
- `role-permissions-consistency.spec.ts` — Nest'ning o'z `Reflector`
  mantiqidan foydalanib (ikkinchi mustaqil mantiq yozmasdan) kod va DB'ni
  avtomatik solishtiradi, ikki tomonlama to'liqlik (orphan endpoint HAM,
  osilib qolgan xarita yozuvi HAM) tekshiriladi (C.2).
- Eng yuqori 3 xavf: (1) matritsaning jim chetlashishi — avtomatik test bilan
  yopiladi; (2) `deny` overridedan keyin xodimning tushunarsiz 403 olishi —
  audit + keshlanmagan `/auth/me` + foydali xabar bilan yumshatiladi;
  (3) ADMINning o'ziga ruxsat qo'shib olishi — qattiq `@Roles(SUPERADMIN)` +
  seed darajasidagi "default deny" bilan ikki qatlamli yopiladi.

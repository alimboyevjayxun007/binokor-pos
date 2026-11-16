# BINOKOR — Superadmin paneli UI spetsifikatsiyasi (SA-PANEL-SPEC.md)

**Muallif:** Frontend arxitektor va UI/UX dizayner agent.
**Sana:** 2026-11-16. **Kod yozilmagan — faqat o'qildi, tahlil qilindi va
spetsifikatsiya yozildi.**
**Vazifa doirasi:** `docs/ishlar/ACCEPTANCE-2.md` dagi **SA-01..SA-10**,
**A.4**, **A.6**, **A.7**, **AUD-01..AUD-04**, **PRM-02/06/07** bandlarini
**frontend UI rejasiga** aylantirish. Bu hujjat — keyingi ishchi agent
to'g'ridan-to'g'ri koddan foydalanadigan **bajarish rejasi**, backend
kodiga, `HOLAT.md`/`ACCEPTANCE*.md`/`BRIEF.md`ga tegilmagan, yangi
dizayn tizimi/rang/komponent o'ylab chiqarilmagan — faqat mavjudlari
qayta ishlatiladi.

**Manbalar:** `docs/ishlar/ACCEPTANCE-2.md` (SA/AUD/PRM/A.4/A.6/A.7
bandlari), `docs/NUQSONLAR-REGISTRI.md` (1.4, 1.6 — "phantom UI" va
"rolga qaramay yuborilgan so'rov"), `02-frontend/src/styles/shell.css`,
`02-frontend/src/shared/ui/**`, `02-frontend/src/app/{router.tsx,
guards.tsx,layouts/AppLayout.tsx}`, `02-frontend/src/features/auth/
auth.store.ts`, `02-frontend/src/features/users/UsersPage.tsx`,
`02-frontend/src/features/audit-logs/AuditLogsPage.tsx`,
`02-frontend/src/features/suppliers/SupplierDetailPage.tsx`,
`02-frontend/src/shared/types/domain.ts`, `02-frontend/src/shared/lib/
queryKeys.ts`.

---

## 0. Oldindan shart (prerequisite — bu hujjat doirasidan tashqari, lekin UI ishlamasligi uchun kerak)

Bu band **kod emas**, faqat qayd: `02-frontend/src/shared/types/domain.ts:11-12`
dagi `USER_ROLES`/`UserRole` ittifoqida `SUPERADMIN` **yo'q** (C.1 xavf
jadvali, 6-band — "frontenddagi `hasRole` turlari... TO'LIQ grep qilinib
tekshiriladi"). SA panelini amalga oshiruvchi agent **birinchi qadamda**
`USER_ROLES`ga `'SUPERADMIN'` qo'shishi va `USER_ROLE_LABEL`ga mos yozuv
("Superadmin") qo'shishi SHART — bu BOSHQA barcha quyidagi bandlarning
ishlashi uchun zaruriy shart, lekin MT/PRM agentlari ishlagan paytda
`domain.ts`ga tegish nizo keltirib chiqarishi mumkin — shuning uchun bu
o'zgarish **alohida, kichik commit** sifatida, PRM/MT agentlari bilan
muvofiqlashtirilgan holda bajarilishi tavsiya etiladi.

---

## A. Navigatsiya va kirish

### A.1 — Layout qarori: ALOHIDA `SuperadminLayout`, mavjud `AppLayout` EMAS

**Taqqoslash:**

| Variant | Afzallik | Kamchilik |
|---|---|---|
| (a) Mavjud `AppLayout` qayta ishlatiladi, faqat sidebar guruhlari almashtiriladi | Kod kam, bitta layout | **Ishlamaydi**: `AppLayout.tsx:138` (`useLowStockProducts(5)`) va `AppLayout.tsx` ichidagi `useGlobalSearch` (`getList('/products'...)`, `/customers`, `/orders`) **shartsiz**, komponent mount bo'lganda ishga tushadi (`useGlobalSearch` faqat `searchHasQuery`ga `enabled` bog'langan, lekin `useLowStockProducts(5)` — **umuman shartsiz**). SUPERADMIN uchun bular SA-09 bo'yicha **har doim 403** qaytaradi — demak SUPERADMIN panelga kirgan ZAHOTI, hali birorta tugmani bosmasdan, konsolda va (agar xato qayta ishlanmasa) ehtimol top-bar’da xato ko'rinadi. Buni "shart bilan o'chirish" (`enabled: !isSuperadmin(user)`) mumkin, lekin bu AppLayout ichiga SUPERADMIN-maxsus `if` tarmoqlarini kiritadi — aynan NUQSONLAR-REGISTRI 1.4/1.6dagi "bitta funksiya ichida ikki rol uchun shartli mantiq" naqshi, bu loyihada ALLAQACHON ikki marta xatoga sabab bo'lgan. |
| **(b) Alohida `SuperadminLayout` (TANLANGAN)** | Toza: superadmin sahifalari do'kon-skopli `/products`, `/customers`, `/orders`, kam qoldiq kabi SO'ROVLARNI UMUMAN BILMAYDI — chaqirish joyi yo'q, demak 403 xavfi STRUKTURAVIY ravishda yo'qoladi (SA-09ning frontend tomonidagi tabiiy ta'minoti, xuddi A.4dagi "SUPERADMIN `user_stores`da nolta qator" naqshi kabi — "imkonsiz holat" kod yozishni talab qilmaydi). Topbar qidiruvi, "kam qoldiq" bildirishnomasi SUPERADMIN uchun MA'NOSIZ (bular do'kon ichidagi narsalar) — shuning uchun yo'qligi REGRESSIYA emas, TO'G'RI dizayn. | Sidebar/topbar markup bir marta TAKRORLANADI (lekin CSS klasslari — `.sidebar`, `.topbar`, `.nav-item`, `.main`, `.content` — AYNAN bir xil, faqat JSX fayli yangi). |

**Qaror asosi:** (b). Sabab yuqorida — SA-09/O'RQ-547 xavfini **kod darajasida yo'q qilish** (hech qaysi so'rov yozilmagan, demak hech qaysi so'rov SUPERADMIN tokeni bilan noto'g'ri yuborilmaydi) muhimroq, chunki bu aynan loyihada ikki marta takrorlangan "bitta komponent ichida shartli ruxsat mantiqi" xatosining OLDINI OLADI.

**Amalga oshirish:**
- Yangi fayl: `02-frontend/src/app/layouts/SuperadminLayout.tsx`.
- Markup **aynan** `AppLayout.tsx`dagi `.app-shell` / `.sidebar` / `.sidebar__logo` / `.sidebar__nav` / `.sidebar__user` / `.main` / `.topbar` / `.content` skeletini qayta ishlatadi (CSS klasslari, `shell.css`dan, o'zgarishsiz) — FAQAT: (1) topbar qidiruvi va "kam qoldiq" bildirishnomasi **olib tashlanadi** (ularning o'rniga oddiy topbar: logotip hudud, "Superadmin paneli" yorlig'i, `Avatar` + "Chiqish" tugmasi, xuddi `AppLayout.tsx` dagi `icon-btn`/`Avatar` naqshi); (2) sidebar nav guruhi — bitta guruh, "Superadmin":
  - `/superadmin` — "Boshqaruv paneli" (`LayoutGrid` ikonka, `lucide-react`, mavjud import naqshi)
  - `/superadmin/stores` — "Do'konlar" (`Building2`)
  - `/superadmin/users` — "Foydalanuvchilar" (`Users`)
  - `/superadmin/audit` — "Audit (barcha do'konlar)" (`ScrollText`)
  - `/privacy` — "Maxfiylik siyosati" (`CircleHelp` yoki mavjud) — SUPERADMINga HAM ochiq, chunki u `RequireAuth`/`RequireGuest`dan TASHQARI (`router.tsx:46`, allaqachon shartsiz ochiq).
- `visibleGroups()` kabi rol filtri KERAK EMAS — bu layout FAQAT SUPERADMIN marshrutlari ostida render bo'ladi (B bo'limidagi `RequireRole roles={['SUPERADMIN']}`), demak sidebar ichida yana rol tekshirish — ortiqcha ikkinchi qavat emas, ADAShtiruvchi (chalkash) bo'lardi; yagona tekshiruv — marshrut guardi.

### A.2 — Oddiy rol `/superadmin/*`ga kirsa

- Mavjud `RequireRole` (`02-frontend/src/app/guards.tsx:25-36`) **aynan shu holat uchun yozilgan** — qayta ishlatiladi, yangi guard YOZILMAYDI:
  ```
  { element: <RequireRole roles={['SUPERADMIN']} />, children: [{ element: <SuperadminLayout />, children: [...] }] }
  ```
- `RequireRole` mos kelmasa `EmptyState` (`ShieldAlert` ikonka, "Ruxsat yo'q") qaytaradi — bu DO'KON ADMINi (yoki boshqa rol) to'g'ridan-to'g'ri URL yozsa ko'radigan ekran, SA-08 "chekka holat"i.
- Backend HAM mustaqil 403 beradi (SA-09/A.4) — ikki qavatli himoya SEC-05/B2 standartiga mos, bu hujjat FAQAT frontend qavatini belgilaydi.
- SUPERADMIN, aksincha, ODDIY marshrutlarga (`/products`, `/orders`, ...) kirsa: bu holat **B bo'limida batafsil emas**, chunki bu holat SA-09ning teskarisi — amaliy ehtiyoj yo'q (SUPERADMIN uchun sidebar'da bu havolalar UMUMAN ko'rinmaydi, chunki u `AppLayout`ga kirmaydi). Agar u to'g'ridan-to'g'ri URL yozsa — `RequireAuth` o'tadi (u autentifikatsiyalangan), lekin `AppLayout` ichidagi sahifalar (masalan `ProductsPage`) so'rov yuborganda backend 403 qaytaradi (SA-09), sahifa `ErrorBlock`/403 holatini ko'rsatadi (mavjud xato ishlov berish naqshi, qo'shimcha ish YO'Q — bu REGRESSIYA emas, mavjud `ErrorBlock` allaqachon har qanday API xatosini ushlaydi).

### A.3 — Marshrutlar ro'yxati (`router.tsx`ga qo'shiladi)

```
/superadmin                          → SuperadminDashboardPage (ixtiyoriy, pastga qarang)
/superadmin/stores                   → SuperadminStoresPage
/superadmin/stores/:id               → SuperadminStoreDetailPage
/superadmin/users                    → SuperadminUsersPage
/superadmin/users/:id                → SuperadminUserDetailPage (do'konlar + ruxsatlar)
/superadmin/audit                    → SuperadminAuditPage
```

**Asoslash:** vazifa matnidagi `/superadmin/users/:id/permissions` alohida
sahifa EMAS, balki `/superadmin/users/:id` ICHIDAGI **tab** (B.4dagi
`Tabs` komponenti, `Tabs.tsx` — mavjud) sifatida amalga oshiriladi: do'kon
biriktirish va ruxsat boshqarish MANTIQAN bir xil sahifaning ikki
ko'rinishi (bitta foydalanuvchi haqida), alohida marshrut faqat URL
ni uzunroq qiladi, UX foyda bermaydi (`SupplierDetailPage.tsx` dagi
"bitta sahifa, bir nechta Card" naqshi bilan BIR XIL fikr).

`SuperadminDashboardPage` (`/superadmin` index) — ixtiyoriy, past
ustuvorlik: 4 `KpiCard` (`Card.tsx:48`) — "Jami do'konlar", "Faol
do'konlar", "Jami foydalanuvchilar", "Biriktirilmagan foydalanuvchilar"
(SA-05 ogohlantirishi, `UsersPage.tsx:230-249` dagi "kutayotgan hisoblar"
banner naqshi bilan BIR XIL — sariq banner, "Ko'rish" tugmasi
`/superadmin/users?unassigned=true`ga olib boradi). Agar vaqt
tanqisligi bo'lsa, bu sahifa TASHLAB QO'YILISHI MUMKIN (`/superadmin`
to'g'ridan-to'g'ri `/superadmin/stores`ga `<Navigate>` qilsin) — B
bo'limidagi 1-4-sahifalar MAJBURIY, bu ixtiyoriy.

### A.4 — `auth.store.ts`ga qo'shimchalar

- `isSuperadmin = (user: User | null) => hasRole(user, 'SUPERADMIN')` —
  mavjud `isAdmin`/`isManager` naqshi bilan **aynan bir xil**
  (`auth.store.ts:108-113` yoniga qo'shiladi).
- `SUPERADMIN` qiymati `domain.ts`ga qo'shilgandan keyin (0-band) bu
  funksiya TypeScript xatosiz ishlaydi.

### A.5 — Do'kon tanlash UI si (SA-06)

**Qaror: `LoginPage.tsx` ICHIDA modal/ikkinchi qadam, ALOHIDA sahifa
EMAS.** Sabab: `POST /auth/login` javobi `{pending_store_selection: true,
stores: [...]}` bo'lganda foydalanuvchi ALLAQACHON `LoginPage` da, yangi
marshrutga o'tish shart emas — bu qo'shimcha sahifa yuklanishi va
`RequireGuest`/`RequireAuth` holatini vaqtincha noaniq qilardi (token
hali yo'q, lekin `/login`dan "chiqib" ketish kerak bo'lardi).

**Oqim (`LoginPage.tsx:38-60` atrofidagi `performLogin` funksiyasi
kengaytiriladi):**
1. Foydalanuvchi email/parol kiritadi, "Kirish" bosadi (mavjud forma,
   `loginSchema`, o'zgarishsiz).
2. `auth.store.ts`dagi `login()` funksiyasi (`auth.store.ts:52-56`)
   javobni tekshiradi: agar `'pending_store_selection' in res &&
   res.pending_store_selection` — token **saqlanmaydi**, `set({user:
   null})` holatida qoladi, funksiya `{pendingStoreSelection: true,
   stores, preAuthToken}` qaytaradi (xuddi `register()`dagi
   `PendingRegistrationResponse` naqshi, `auth.store.ts:36-48` bilan
   BIR XIL uslub — yangi tur ixtiyot qilinmaydi, MAVJUD naqsh
   ko'chiriladi).
3. `LoginPage` bu holatni ko'rganda **modal** ochadi (`Modal`,
   `size="md"`, sarlavha: "Do'konni tanlang") — login formasi ORTIDA
   qoladi (foydalanuvchi "Bekor qilish" bosib formaga qaytishi mumkin,
   `onClose` — modalni yopadi, lekin pre-auth token eslab qolinadi,
   chunki foydalanuvchi qaytib shu modalni ochishi mumkin, qayta parol
   kiritmasdan — 2 daqiqa muddat ichida).
4. Modal ichida: do'konlar ro'yxati **radio-tanlov kartalar** ko'rinishida
   (oddiy `<button>` ro'yxati, HAR biri `Building2` ikonka + do'kon nomi,
   `nav-item`/`chip` klassi bilan BIR XIL vizual til — `shell.css:1220`
   dagi `.chip` yoki `.nav-item` stilidan foydalanish mumkin, YANGI CSS
   YOZILMAYDI). Bosilganda `POST /auth/select-store {store_id}`
   darhol yuboriladi (qo'shimcha "Tasdiqlash" tugmasi SHART EMAS — bu
   DESTRUKTIV amal emas, oddiy navigatsiya, ADDITIONAL click URL kiritish
   xavfini oshirmaydi; `ConfirmModal` bu yerda ORTIQCHA).
5. Muvaffaqiyatli bo'lsa — yakuniy token saqlanadi, `set({user,
   initialized:true})`, `navigate('/')` (oddiy login bilan BIR XIL
   yakun).
6. Xato (403 — noto'g'ri `store_id`, chekka holat SA-06) — modal ICHIDA
   `toast.error` ("Bu do'konga kirish huquqingiz yo'q"), modal OCHIQ
   qoladi (foydalanuvchi boshqa do'konni tanlashi mumkin emas — bu xato
   amalda BO'LMASLIGI kerak, chunki ro'yxat serverdan kelgan, shuning
   uchun shunchaki xabar yetarli, qayta urinish tugmasi shart emas).

**1 do'konli foydalanuvchi uchun hech narsa o'zgarmaydi** — `login()`
funksiyasi `'access_token' in res` bo'lsa ESKI yo'l bilan davom etadi
(REGRESS yo'q, SA-06 qabul mezoni).

**Audit (AUD-04):** `select-store` chaqirilgandan keyin backend
`STORE_SELECTED` yozadi — frontendda QO'SHIMCHA ish YO'Q (bu backend
tomonidagi avtomatik `AuditInterceptor`, frontend faqat chaqiradi).

**Ko'p-do'konli foydalanuvchi uchun do'kon ALMASHTIRISH (sessiya
davomida):** A.6dagi qaror — "do'kon almashtirish = YANGI token
(mini-relogin)" — demak bu funksiya LOGINDAN TASHQARI joyda (masalan
profil sahifasida "Do'konni almashtirish" tugmasi) SHART EMAS BU
BOSQICHDA (vazifa matni faqat LOGIN-vaqtidagi tanlovni so'ragan,
A.6 ham faqat shuni tasdiqlaydi) — agar kelajakda kerak bo'lsa, u
FAQAT "Chiqish + qayta Login + select-store" oqimini takrorlaydi,
yangi backend endpoint YO'Q, demak yangi UI HAM shart emas — bu ANIQ
backlog, spekulyativ YIG'MA qilinmaydi.

---

## B. Har bir sahifa uchun spetsifikatsiya

Umumiy naqsh (hamma sahifada bir xil): `Breadcrumb` → `PageHeader` →
`TableToolbar` (filtrlar) → `TableWrap > Table` (yuklanishda
`TableSkeleton`, xatoda `ErrorBlock`, bo'shda `EmptyState`) → `Pagination`
— bu **aynan** `UsersPage.tsx`/`AuditLogsPage.tsx` tuzilishi, qayta
yaratilmaydi.

### B.1 — `SuperadminStoresPage` (`/superadmin/stores`)

**Maqsad:** SA-01/SA-02 — do'konlar ro'yxati, yaratish, bloklash/faollashtirish.

**Ustunlar:** Nom (`CellMain`, `title=name`, `subtitle=legal_name ?? '—'`)
· STIR/INN · Xodimlar soni (`user_stores` COUNT, backenddan tayyor
keladi — N+1 yo'q, SA-02 qabul mezoni) · Holat (`Badge` — faol:
`badge--yetkazilgan`, bloklangan: `badge--bekor`) · Yaratilgan sana
(`formatDate`) · Amallar.

**Filtrlar (`TableToolbar`):** qidiruv (`Input` + `Search` ikonka,
`name` bo'yicha, `UsersPage.tsx:277-290` bilan BIR XIL 350ms debounce
naqshi) · Holat (`Select`: Hammasi/Faol/Bloklangan — `STATUS_FILTERS`
naqshi, `UsersPage.tsx:34-39`).

**Amallar (jadval qatorida, `RowActions`):**
| Tugma | Ruxsat shart | Amal |
|---|---|---|
| Tahrirlash (`Pencil`) | har doim (sahifa o'zi SUPERADMIN-only) | `Modal` — nom/legal_name/inn/address/phone tahrirlash formasi |
| Bloklash (`Lock` ikonka, agar `is_active=true`) | har doim | `ConfirmModal` → `PATCH /superadmin/stores/:id {is_active:false}` — tavsif: "Bu do'konning BARCHA xodimlari endi tizimga kira olmaydi." |
| Faollashtirish (`Unlock`/`CheckCircle2`, agar `is_active=false`) | har doim | to'g'ridan-to'g'ri (bir bosish, `ConfirmModal` shart EMAS — `UsersPage.tsx:356-367` dagi `activateMutation` bilan BIR XIL "past xavf, qaytariladigan" mantiq) |
| O'chirish (`Trash2`) | har doim ko'rinadi, LEKIN natijaga qarab ikki xil xabar | pastga qarang |

**"Qaysi ruxsat bilan ko'rinadi" jadvali (phantom UI oldini olish,
NUQSONLAR-REGISTRI 1.6):** bu sahifaning BARCHA tugmalari faqat
SUPERADMIN tokeni bilan render bo'ladi, chunki butun sahifa
`RequireRole roles={['SUPERADMIN']}` ostida — demak sahifa ICHIDA
qo'shimcha rol-shartli render YO'Q (boshqa 4 rol bu sahifani UMUMAN
ko'rmaydi, A.2). Bu — 1.6dagi xatoning aksi: u yerda sahifa HAMMAGA
ochiq edi va tugmalar shartsiz edi; bu yerda sahifaning o'zi bir rolga
yopiq, shuning uchun ICHKARIDA yana `isSuperadmin(user) && <button>`
yozish — ORTIQCHA ikkinchi tekshiruv (zarar emas, lekin shart emas,
chunki marshrut darajasida allaqachon hal qilingan).

**O'chirish oqimi (MT-07/SA-01 chekka holati):** `Trash2` bosilganda
`ConfirmModal` ochiladi ("Bu do'konni butunlay o'chirishni
tasdiqlaysizmi? Agar unda ma'lumot bo'lsa, o'chirish amalga oshmaydi.").
`DELETE /superadmin/stores/:id` chaqiriladi:
- **200** (bo'sh do'kon) → `toast.success("Do'kon o'chirildi")`, ro'yxat
  `invalidate`.
- **409** (bog'liq ma'lumot bor) → `ConfirmModal` **yopilmaydi**,
  o'rniga ICHKARIDA xabar almashadi: `apiErrorMessage(err)` dan kelgan
  matn ko'rsatiladi, PASTIDA qo'shimcha maslahat qatori: "O'chirish
  o'rniga bloklashni tavsiya qilamiz." + "Bloklash" tugmasi (modalni
  yopib, bloklash `ConfirmModal`ini ochadi) — bu `apiErrorMessage`
  natijasini **ko'r-ko'rona** `toast.error` qilib qo'yib qo'yishdan
  farqli, foydalanuvchiga KEYINGI QADAMNI ko'rsatadi (UX talabi, vazifa
  matnidagi "UI buni qanday tushuntiradi" savoliga aniq javob).

**Yaratish:** `PageHeader actions` da "Yangi do'kon" (`Plus` ikonka,
`Button variant="primary"`, `UsersPage.tsx:224-226` bilan BIR XIL joy) —
`Modal` forma: nom (majburiy), legal_name/inn/address/phone (`optional`
Field). Submit → `POST /superadmin/stores` → muvaffaqiyatli bo'lsa
`toast.success` + modal yopiladi + ro'yxat yangilanadi + **ixtiyoriy**:
yangi do'kon ID siga `navigate('/superadmin/stores/:id')` (tezkor
keyingi qadam — foydalanuvchi biriktirish uchun).

**Bo'sh holat:** `EmptyState` — "Do'konlar yo'q" + "Yangi do'kon"
tugmasi (`UsersPage.tsx:311-320` bilan BIR XIL naqsh).

**Testlar:** `SuperadminStoresPage.test.tsx` — (1) ro'yxat render,
ustunlar to'g'ri; (2) qidiruv/filtr so'rov parametrlariga ta'sir
qiladi; (3) yaratish formasi validatsiya + muvaffaqiyatli submit; (4)
bloklash/faollashtirish mutatsiyasi; (5) o'chirish 200 va 409 ikki
alohida stsenariy (409da "Bloklashni tavsiya qilamiz" matni ko'rinishi
TEKSHIRILADI); (6) 4 oddiy rol (ADMIN/MENEJER/OMBORCHI/SOTUVCHI)
tokeni bilan `/superadmin/stores`ga kirish urinishi → `EmptyState`
"Ruxsat yo'q" (marshrut darajasidagi `RequireRole` testi, lekin BU
sahifa komponenti emas — `router.test.tsx` yoki alohida
`superadmin-guard.test.tsx`da).

### B.2 — `SuperadminStoreDetailPage` (`/superadmin/stores/:id`)

**Maqsad:** SA-02 — to'liq tafsilot + biriktirilgan xodimlar.

**Tuzilma:** `SupplierDetailPage.tsx`dagi 2-ustunli (`grid-cols-[1fr_320px]`)
joylashuv naqshi:
- **Chap ustun — "Xodimlar" `Card`:** jadval (F.I.Sh., Rol, Biriktirilgan
  sana, Amallar). Amal: "Olib tashlash" (`Trash2`/`X` ikonka) →
  `ConfirmModal` → `DELETE /superadmin/users/:id/stores/:storeId`
  (tavsif: "Bu foydalanuvchi endi bu do'konga kira olmaydi. Agar bu
  uning YAGONA do'koni bo'lsa, u umuman tizimga kira olmay qoladi.").
  Yuqorida "Xodim biriktirish" tugmasi (`Plus`, `Button
  variant="secondary"`) — `Modal`: foydalanuvchi qidiruv/tanlov
  (`Select` yoki async qidiruv input, platformadagi BIRIKTIRILMAGAN
  yoki boshqa do'konli foydalanuvchilar ro'yxatidan) → `POST
  /superadmin/users/:id/stores {store_id}`. **Chekka holat ko'rinishi:**
  agar tanlangan foydalanuvchi `role === 'SUPERADMIN'` bo'lsa, u
  ro'yxatda UMUMAN **ko'rsatilmaydi** (backend 400 beradi, SA-04 — lekin
  frontend buni OLDINDAN filtrlab, foydalanuvchiga tushunarsiz xatoni
  umuman ko'rsatmaydi — "xato chiqarish" o'rniga "imkonsiz holatni
  tanlov ro'yxatidan olib tashlash", `warehouses.service.ts`dagi
  "yangi do'kon" mantig'i kabi — oldindan OLDINI OLISH, keyin
  TUSHUNTIRISH emas).
- **O'ng ustun — "Do'kon ma'lumotlari" `Card`:** nom, STIR, manzil,
  telefon, holat (`Badge`), yaratilgan sana. Pastida **ko'rsatkichlar**
  (`StatBox`, `Card.tsx:85`): "Omborlar" soni, "Mahsulotlar" soni,
  "Sotuvlar" soni (jami, PUL SUMMASI emas — faqat SON, chunki bu
  SUPERADMIN uchun "do'kon qancha faol" signalidir, moliyaviy tafsilot
  EMAS) — **MUHIM CHEKLOV (SA-09/O'RQ-547/A.4):** bu yerda **hech qanday
  mijoz ismi, telefon, email, order_number yoki pul summasi KO'RSATILMAYDI**
  — faqat butun sonlar (COUNT). Agar backend `GET
  /superadmin/stores/:id` javobida qo'shimcha PII maydon qaytarsa
  (kelajakda xato bilan qo'shilgan bo'lsa) — frontend buni **render
  qilmasligi** kerak (faqat aniq belgilangan maydonlarni o'qish, javobni
  "spread" qilib butunlay ko'rsatib yubormaslik — `customer-pii.util.ts`
  falsafasi bilan BIR XIL: niqoblash backendda bo'lsa ham, frontend HAM
  faqat kutilgan maydonlarni chiqaradi, "qo'shimcha maydon tasodifan
  ko'rinib qolishi" dizayn darajasida oldini olinadi).

**Bo'sh/yuklanish/xato:** `SupplierDetailPage.tsx:72-97` bilan AYNAN BIR
XIL naqsh (`LoadingBlock`, 404 → `EmptyState` + "Ro'yxatga qaytish",
boshqa xato → `ErrorBlock` + retry).

**Testlar:** `SuperadminStoreDetailPage.test.tsx` — render, xodim
biriktirish/olib tashlash mutatsiyalari, SUPERADMIN foydalanuvchi
tanlov ro'yxatida YO'Qligi, ko'rsatkichlarda PII maydon YO'Qligi
(snapshot/DOM tekshiruvi — matnda telefon-shaklidagi (`+998...`) yoki
email-shaklidagi qator qidirilmaydi, salbiy tasdiq).

### B.3 — `SuperadminUsersPage` (`/superadmin/users`)

**Maqsad:** SA-03/SA-05 — platforma darajasida foydalanuvchilar.

**Ustunlar:** F.I.Sh. (`CellMain` + `Avatar`) · Email · Rol (`Badge`,
`ROLE_BADGE` xaritasiga `SUPERADMIN: 'badge--bekor'` qo'shiladi,
`UsersPage.tsx:21-26` kengaytiriladi) · Do'kon(lar) (chip ro'yxati —
`Chip` komponenti, `Form.tsx:140`, har bir do'kon nomi uchun bitta chip;
agar 0 ta — **qizil** `Badge className="badge--bekor"` "Biriktirilmagan"
— SA-05ning ko'rinadigan ogohlantirishi) · Holat (`Badge`, faol/kutmoqda
— `UsersPage.tsx:346-352` bilan BIR XIL) · Amallar.

**Filtrlar:** qidiruv (F.I.Sh./email) · Rol (`Select`, `SUPERADMIN`ni
HAM o'z ichiga oladi — bu YAGONA joy, platformada, qayerda SUPERADMIN
rolini filtrlash MA'NOLI) · Do'kon (`Select`, do'konlar ro'yxatidan +
"Barcha do'konlar" + maxsus qiymat **"Biriktirilmagan"** — SA-05
qabul mezoni, "biriktirilmagan foydalanuvchi" filtri ANIQ talab
qilingan).

**Yaratish (`Modal`, `UsersPage.tsx:396-435` formasi KENGAYTIRILADI,
QAYTA YOZILMAYDI):**
- Maydonlar: F.I.Sh., Email, Telefon (optional), **Rol** (`Select`,
  BARCHA 5 qiymat — `SUPERADMIN` HAM shu formada tanlanishi mumkin, bu
  YAGONA joy tizimda — SA-03 qabul mezoni), Parol.
- **`store_id`/`store_ids[]` MAJBURIY EMAS** — forma pastida ixtiyoriy
  ko'p-tanlov (`Checkbox` ro'yxati yoki `Select multiple`) "Boshlang'ich
  do'kon(lar)" — agar rol `SUPERADMIN` bo'lsa, bu BUTUN BLOK **render
  qilinmaydi** (disable emas — YO'Q, chunki SA-04 qabul mezoni bo'yicha
  SUPERADMINni do'konga biriktirish SO'ROVI HAR DOIM 400 — demak bu
  maydonni ko'rsatib keyin xato qaytarishdan ko'ra, maydonni UMUMAN
  olib tashlash to'g'ri, xuddi B.2dagi "imkonsiz tanlovni oldindan olib
  tashlash" falsafasi).
- **Parol UI da hech qachon qayta ko'rsatilmaydi**: yaratishdan keyin
  muvaffaqiyat xabarida parol **takrorlanmaydi** ("Foydalanuvchi
  yaratildi" — xolos, parolni ADMIN alohida, xavfsiz kanal orqali
  (og'zaki/boshqa) yetkazishi kutiladi — bu loyihaning umumiy qoidasi,
  `UsersPage.tsx`da ham parol yaratishdan keyin qayta ko'rsatilmaydi).

**Tahrirlash:** mavjud maydonlar + rol o'zgartirish — **agar YANGI rol
`SUPERADMIN`ga o'zgartirilsa**, `ConfirmModal` bilan qo'shimcha
ogohlantirish: "Bu foydalanuvchi endi BARCHA do'konlardan OLIB
TASHLANADI (SUPERADMIN do'konga biriktirilmaydi) va platforma darajasiga
ko'tariladi. Davom etasizmi?" (SA-07/A.4 natijasining KO'RINADIGAN
oqibati — "sukut xato emas, ANIQ ogohlantirish" standarti).

**Amallar jadvalda:**
| Tugma | Shart | Amal |
|---|---|---|
| Faollashtirish | `!user.is_active` | bir bosish (`UsersPage.tsx:356-367`) |
| Tahrirlash | har doim | Modal forma |
| O'chirish | har doim ko'rinadi | `ConfirmModal`, bog'liq ma'lumot bo'lsa backend xatosi `toast.error` bilan ko'rsatiladi (`UsersPage.tsx:184-195` naqshi, qo'shimcha ish YO'Q, chunki foydalanuvchi o'chirishda "bloklash" muqobili yo'q — `is_active:false` ALLAQACHON tahrirlash formasida mavjud) |
| "Do'konlar va ruxsatlar" (`ArrowRight`/qator bosilganda) | har doim | `navigate('/superadmin/users/:id')` |

**Testlar:** `SuperadminUsersPage.test.tsx` — ro'yxat/filtrlar (jumladan
"Biriktirilmagan" filtri so'rovga to'g'ri parametr qo'shishi), yaratish
(SUPERADMIN roli tanlanganda do'kon blokining YO'Qolishi), rolni
SUPERADMINga o'zgartirishda ogohlantirish modali, 4 oddiy rol kirish
urinishi.

### B.4 — `SuperadminUserDetailPage` (`/superadmin/users/:id`)

**Maqsad:** SA-04/PRM-02/PRM-06/PRM-07 — do'kon biriktirish + granular
ruxsat boshqaruvi, BITTA sahifada, `Tabs` (`Tabs.tsx:10`) bilan ikki
bo'limga ajratilgan: **"Do'konlar"** va **"Ruxsatlar"**.

**Sarlavha qismi (tab'lardan tashqari, doim ko'rinadi):** `Avatar` +
F.I.Sh. + email + rol `Badge`. Agar rol `SUPERADMIN` bo'lsa — ikkala tab
o'rniga **faqat matn** ko'rsatiladi: "SUPERADMIN roli do'konlarga
biriktirilmaydi va granular ruxsatlarga muhtoj emas (u barcha SA
amallariga standart kiradi)." — bu A.4dagi invariantning UI
ko'rinishi, **tab'larni bo'sh holatda ko'rsatish o'rniga, ularni
UMUMAN ko'rsatmaslik** (yana — "imkonsiz holatni oldindan yo'q qilish").

#### B.4.1 — "Do'konlar" tab

Jadval: Do'kon nomi · Biriktirilgan sana · Amal ("Olib tashlash").
Tepada "Do'konga biriktirish" (`Button variant="secondary"`, `Plus`) →
`Modal` — do'kon tanlov (`Select`, foydalanuvchi HALI biriktirilmagan
do'konlar ro'yxati — oldindan filtrlangan, 409 xatosi oldindan OLDINI
OLINADI) → `POST /superadmin/users/:id/stores {store_id}`.
"Olib tashlash" → `ConfirmModal` (B.2dagi matn bilan BIR XIL) →
`DELETE /superadmin/users/:id/stores/:storeId` — muvaffaqiyatli bo'lsa,
**"Ruxsatlar" tab invalidate qilinadi** (chunki bu do'kon doirasidagi
`user_permissions` override'lar HAM o'chadi, PRM invarianti — ruxsatlar
ro'yxati yangilanmasa, ESKI (endi noto'g'ri) ma'lumot ko'rsatilib
qoladi).

**Bo'sh holat:** `EmptyState` — "Hech qanday do'konga biriktirilmagan"
+ SA-05 matni: "Bu foydalanuvchi hozir login qila olmaydi — kamida
bitta do'konga biriktirish kerak." (ogohlantiruvchi rang,
`empty-state`ning standart ko'rinishi + qo'shimcha `Badge
className="badge--qisman"` qatori).

#### B.4.2 — "Ruxsatlar" tab (PRM-02)

**Bu — vazifa matnidagi "to'liq ruxsatlarni boshqarish" UI sining
markazi, eng ko'p e'tibor talab qiladigan qism.**

Birinchi navbatda **do'kon tanlov** (`Select`, foydalanuvchining
biriktirilgan do'konlari — B.4.1dagi ro'yxat bilan BIR XIL manba) —
chunki PRM-02/PRM-07 bo'yicha ruxsat **har doim bitta do'kon doirasida**.
Agar foydalanuvchi 0 ta do'konga biriktirilgan bo'lsa — bu tab **butunlay
bo'sh holat** ko'rsatadi ("Avval do'konga biriktiring" + B.4.1ga
o'tish tugmasi) — ruxsat jadvalini UMUMAN render qilmaydi (PRM-07ning
400 xatosini frontend OLDINDAN oldini oladi).

Do'kon tanlangandan keyin: **ruxsatlar jadvali**, A.5dagi 40+ ruxsat
kodi guruhlangan holda (Mahsulotlar, Ombor, Mijozlar, Sotuvlar,
Ta'minotchilar, Hisobotlar, Kassa, Fiskal, Foydalanuvchilar, Audit —
`A.5` jadvalidagi modul nomlariga mos guruhlar). Har bir qator:

| Ustun | Mazmun |
|---|---|
| Ruxsat nomi | inson-o'qiydigan nom (masalan "Mahsulot narxini ko'rish", kod `products.view_purchase_price` — texnik kod `t-caption muted` sifatida kichik qatorda) |
| **Holat (UCH holat — PRM-02 qabul mezoni "aniq ko'rsatish")** | quyidagi jadvalga qarang |
| Amal | `Switch` (`Form.tsx:125`, mavjud toggle komponenti) |

**Uch holatning ANIQ vizual farqi (bu band — vazifa matnida bevosita
so'ralgan "rol beradi / qo'lda berilgan / qo'lda taqiqlangan" farqi):**

| Holat | Qanday hisoblanadi | Vizual belgi | `Switch` holati |
|---|---|---|---|
| **Rol standarti bilan beriladi** | `role_permissions[rol]`da bor, `user_permissions`da yozuv YO'Q | `Badge className="badge--yetkazilgan"` yozuvi **"Roldan"**, qator fon rangi ODDIY | ON, lekin **kulrang/ikkinchi darajali** ko'rinish (`.btn--ghost` uslubidagi passiv ton) — bosilsa `grant=false` YOZUVI yaratiladi (aniq REVOKE) |
| **Qo'lda berilgan (grant override)** | `user_permissions`da `granted=true` yozuv BOR | `Badge className="badge--tasdiqlangan"` yozuvi **"Qo'lda berilgan"** | ON, **to'liq rangli** (`.btn--primary` toni) — bosilsa `DELETE .../permissions/:code` (standart holatga qaytaradi, PRM-02 chekka holati) |
| **Qo'lda taqiqlangan (deny override)** | `user_permissions`da `granted=false` yozuv BOR | `Badge className="badge--bekor"` yozuvi **"Qo'lda taqiqlangan"** | OFF, qator fon rangi **ochiq qizil** (`var(--danger-50)`, `shell.css`da mavjud token) — bosilsa HAM `DELETE` (standart holatga qaytaradi) |

Bu uch holatni ALOHIDA `Badge` + izoh qatori ko'rinishida ko'rsatish —
shunchaki `Switch`ning ON/OFF holati YETARLI EMAS (vazifa matni ANIQ
"farqni ko'rinadigan qilish" deb talab qiladi, PRM-02 — "GET
.../permissions — STANDART va OVERRIDE qilingan ruxsatlarni ALOHIDA
ko'rsatadi").

**Xavfli ruxsatlar — alohida ajratilgan bo'lim:** jadval yuqorisida,
boshqalardan OLDIN, **"Xavfli ruxsatlar"** nomli kichik bo'lim (sarlavha
qizil ikonka `AlertTriangle` bilan), faqat quyidagi kodlar:
`products.view_purchase_price`, `reports.financial`,
`orders.payments.create` (pul qaytarish/kiritish), `audit_logs.read`,
`customers.view_contact`. Bu qatorlar vizual jihatdan BOSHQALARDAN
ajratiladi (`Card` ichida alohida, chegara rangi `var(--danger-500)`
yengil border) — **ularni ON qilishdan oldin** `ConfirmModal`
so'raladi ("Bu — nozik ruxsat. `{foydalanuvchi}`ga `{ruxsat nomi}`ni
berishni tasdiqlaysizmi?") — BOSHQA (xavfsiz) ruxsatlar uchun
`ConfirmModal` SHART EMAS (toggle darhol ishlaydi — ortiqcha ishqalanish
qo'shmaslik, faqat yuqori-xavf qatorlarida qo'shimcha qadam).

**Har bir toggle `PATCH /superadmin/users/:id/permissions
{permission_code, granted, store_id}` chaqiradi** (PRM-02), muvaffaqiyat
— `toast.success`, xato — `toast.error(apiErrorMessage(err))` + toggle
VIZUAL holati ESKI holatga qaytadi (optimistic update ishlatilsa,
`onError` da `queryClient.invalidateQueries` bilan serverdan haqiqiy
holatni qayta o'qish — "noto'g'ri holat osilib qolishi" xatosining
oldini olish).

**Testlar:** `SuperadminUserDetailPage.test.tsx` —
- do'kon tanlanmaganda ruxsatlar jadvali render BO'LMAYDI;
- uch holatning HAR biri uchun to'g'ri `Badge` matni va `Switch`
  holati (fixture: bitta ruxsat har uch holatda);
- xavfli ruxsat ON qilishda `ConfirmModal` ochilishi, oddiy ruxsatda
  ochilMAYdi;
- GRANT → keyin REVOKE (`DELETE`) oqimi, standart holatga qaytishi;
- SUPERADMIN foydalanuvchi uchun bu sahifa ochilganda tab'lar
  o'rniga faqat tushuntirish matni ko'rinishi;
- do'kon olib tashlanganda ruxsatlar ro'yxati invalidate bo'lishi
  (mock orqali `queryClient` chaqiruvi tekshiriladi).

### B.5 — `SuperadminAuditPage` (`/superadmin/audit`)

**Maqsad:** AUD-02 — barcha do'konlar auditi, bitta ro'yxatda.

**Mavjud `AuditLogsPage.tsx`dan farqi (aynan ko'chirish EMAS, lekin
80% bir xil kod — umumiy qism ALOHIDA komponentga chiqarilishi
TAVSIYA ETILADI, pastga qarang):**

| Jihat | `AuditLogsPage` (ADMIN) | `SuperadminAuditPage` (SUPERADMIN) |
|---|---|---|
| Do'kon ustuni | yo'q (doim bitta do'kon) | **BOR** — "Do'kon" ustuni, qiymati `store_name`, agar `store_id IS NULL` bo'lsa **"Platforma"** matni (AUD-02 chekka holati, "—"/`null` emas) |
| Do'kon filtri | yo'q | **BOR** — `Select`, "Barcha do'konlar" + har bir do'kon nomi, `?storeId=` parametriga mos |
| Superadmin amal belgisi | yo'q | `STORE_CREATED`/`STORE_DEACTIVATED`/`STORE_REACTIVATED`/`USER_ASSIGNED_TO_STORE`/`USER_REMOVED_FROM_STORE`/`PERMISSION_GRANTED`/`PERMISSION_REVOKED`/`STORE_SELECTED` kabi AUD-03/PRM-04/AUD-04 kodlari uchun `actionBadgeClass` (`AuditLogsPage.tsx:63-68`) kengaytiriladi — bu kodlar **oltin/binafsha** (`badge--tasdiqlangan` yoki yangi, lekin MAVJUD klass, yangisi O'YLAB CHIQARILMAYDI — `badge--tasdiqlangan` qayta ishlatiladi) bilan "superadmin harakati" sifatida vizual ajratiladi |
| Qolgan hammasi (filtrlar: modul, yozuv ID, harakat, sana oralig'i; `AuditChange` diff ko'rinishi; `Pagination`) | BIR XIL | **AYNAN BIR XIL** — qayta yozilmaydi |

**Amalga oshirish tavsiyasi (kod yozuvchi agent uchun, MAJBURIY EMAS,
lekin tavsiya):** `AuditLogsPage.tsx`dagi jadval+filtr+diff mantiqini
`features/audit-logs/AuditLogTable.tsx` umumiy komponentiga chiqarish,
`showStoreColumn`/`storeOptions` propsi bilan — ikkala sahifa (ADMIN va
SUPERADMIN) shu komponentni chaqiradi. Bu DRY talabi, lekin agar vaqt
tanqis bo'lsa, ikki alohida fayl ham QABUL QILINADI (funksional talab —
"kod bir xil joyda" emas, "ikki rol to'g'ri ko'rinishni ko'radi").

**Testlar:** `SuperadminAuditPage.test.tsx` — ikki do'konli fixture:
ro'yxatda IKKI do'konning HAM yozuvlari bor (ADMIN sahifasi FAQAT
bittasini ko'rsatganidan FARQLI tasdiqlanadi); do'kon filtri bilan
toraytirish; `store_id=null` yozuv "Platforma" deb ko'rsatilishi;
superadmin-maxsus harakat kodlari to'g'ri `Badge` bilan.

---

## C. Xatolardan saqlanish — nazorat jadvali

Loyihada ALLAQACHON ikki marta takrorlangan ikki xato sinfi (NUQSONLAR-REGISTRI
1.4, 1.6) bu panelda **oldindan** quyidagi aniq qoidalar bilan yopiladi:

1. **Phantom UI (1.6 — ruxsatsiz tugmalar shartsiz render bo'lgani):**
   Bu loyihada SUPERADMIN paneli sahifalari ICHIDA rolga qarab shartli
   render qilinadigan tugma **BO'LMAYDI** — chunki har bir sahifa
   butunligicha `RequireRole roles={['SUPERADMIN']}` ostida (A.1-A.2).
   Demak "qaysi tugma qaysi ruxsat bilan ko'rinadi" jadvali HAR sahifa
   uchun B bo'limida YOZILGAN, lekin javob har doim "SUPERADMIN uchun —
   ha, boshqalar uchun — sahifa umuman ochilmaydi" — bu ATAYLAB
   soddalashtirilgan, chunki ICHKI granular UI-ruxsat (masalan "xavfli
   ruxsat" tugmasi faqat qo'shimcha `ConfirmModal` qadami bilan, B.4.2)
   HAMMA SUPERADMIN uchun BIR XIL — ikkinchi darajali SUPERADMIN tushunchasi
   YO'Q.
2. **Behuda so'rov (1.4 — ruxsati yo'q rolga so'rov yuborilgani):**
   Har bir `useQuery`da `enabled` sharti — masalan B.4.2dagi ruxsatlar
   so'rovi FAQAT do'kon tanlangandan keyin (`enabled:
   !!selectedStoreId`), B.4 sarlavhasidagi SUPERADMIN-maxsus matn esa
   `enabled` shartisiz hech qaysi `/superadmin/users/:id/permissions`
   so'rovini chaqirmaydi (chunki komponent shart bilan RENDER
   bo'lmaydi, so'rov esa komponent ichida — demak so'rov HAM
   yuborilmaydi, A.1dagi "alohida layout" asosiy g'oyasi bilan BIR
   XIL mantiq: imkonsiz so'rovni STRUKTURAVIY yo'q qilish, shart bilan
   yashirish emas).
3. **`undefined`/`NaN` ko'rinmasligi:** B.2dagi ko'rsatkichlar
   (`StatBox`) — backend maydon qaytarmasa (`undefined`), `?? 0`
   standart qiymat ishlatiladi (`UsersPage.tsx:103,116` dagi `??`
   naqshi bilan BIR XIL); B.3dagi "Do'kon(lar)" ustuni — 0 ta bo'lsa
   `Chip` ro'yxati RENDER qilinmaydi, o'rniga BITTA `Badge` ("Biriktirilmagan").
4. **Jadval overflow:** B.1-B.5 — BARCHA jadvallar `TableWrap` ichida
   (`shell.css:660` — `.table-wrap` gorizontal skroll qoidasi), 768px
   kengligida qo'shimcha CSS YOZILMAYDI, mavjud qoida AVTOMATIK ishlaydi
   (`UsersPage.tsx`/`AuditLogsPage.tsx` HAM shu klassni ishlatadi,
   maxsus moslash shart emas).
5. **Parol/maxfiy ma'lumot:** B.3dagi yaratish formasida parol maydoni
   `type="password"` (`UsersPage.tsx:430` bilan BIR XIL), muvaffaqiyat
   xabarida TAKRORLANMAYDI (yuqorida aytilgan); hech qaysi sahifa
   `password_hash` yoki boshqa maxfiy maydonni javobdan o'qib
   KO'RSATMAYDI (ular backend javobida umuman yo'q, lekin frontend HAM
   bunday maydonni "umumiy obyekt" sifatida render qilmasligi — faqat
   aniq belgilangan maydonlarni chiqarish, B.2dagi qoida bilan BIR XIL).

---

## D. Testlar — umumiy ro'yxat (fayl nomlari)

| Fayl | Nima tekshiradi |
|---|---|
| `02-frontend/src/app/layouts/SuperadminLayout.test.tsx` | Sidebar 4 havola render bo'ladi; do'kon-skopli so'rov (`/products` va h.k.) HECH QACHON chaqirilmaydi (mock `getList`/`getItem` chaqiruvlari ro'yxati bo'sh ekanligi tekshiriladi — SA-09 frontend tomoni) |
| `02-frontend/src/features/superadmin/SuperadminStoresPage.test.tsx` | B.1 to'liq (yuqorida) |
| `02-frontend/src/features/superadmin/SuperadminStoreDetailPage.test.tsx` | B.2 to'liq |
| `02-frontend/src/features/superadmin/SuperadminUsersPage.test.tsx` | B.3 to'liq |
| `02-frontend/src/features/superadmin/SuperadminUserDetailPage.test.tsx` | B.4 to'liq (uch-holat matritsasi ASOSIY) |
| `02-frontend/src/features/superadmin/SuperadminAuditPage.test.tsx` | B.5 to'liq |
| `02-frontend/src/features/auth/LoginPage.test.tsx` (KENGAYTIRILADI, qayta yozilmaydi) | SA-06 — `pending_store_selection` javobida modal ochilishi, do'kon tanlanganda `select-store` chaqirilishi, 1-do'konli foydalanuvchi uchun REGRESS yo'qligi |
| `02-frontend/src/app/router.test.tsx` yoki `superadmin-guard.test.tsx` (yangi) | 4 oddiy rol × har bir `/superadmin/*` marshrutga kirish urinishi → "Ruxsat yo'q" (`RequireRole`, A.2) |

**Rol matritsasi talabi (barcha sahifa testlarida takrorlanadi):**
ADMIN/MENEJER/OMBORCHI/SOTUVCHI tokeni bilan sahifaga "to'g'ridan-to'g'ri"
kirish (test darajasida — komponentni `RequireRole`siz emas, ALBATTA
guard BILAN render qilib) → `EmptyState` "Ruxsat yo'q", SUPERADMIN
tokeni bilan → to'liq render. Bu — SA-08 qabul mezonidagi aniq talab,
har sahifa testida QOLDIRILMAYDI.

---

## E. Qisqa xulosa — keyingi agent uchun bajarish tartibi tavsiyasi

1. `domain.ts`ga `SUPERADMIN` qo'shish (0-band, muvofiqlashtirilgan holda).
2. `auth.store.ts` — `isSuperadmin`, `login()` ning `pending_store_selection`
   shoxlanishi (A.4, A.5).
3. `SuperadminLayout.tsx` + `router.tsx`ga marshrutlar (A.1-A.3).
4. `LoginPage.tsx` — do'kon tanlash modali (A.5).
5. B.1 → B.2 → B.3 → B.4 → B.5 tartibida sahifalar (har biri mustaqil
   test bilan yopiladi, keyingisiga o'tiladi — loyihaning o'z
   metodologiyasi, bosqichma-bosqich ko'rik).
6. `PrivacyPage.tsx`ga SA-10 bandi — bu UI spetsifikatsiyasi doirasida
   EMAS (matn o'zgarishi, backend/hujjat ishi), lekin shu agent
   bajarishi mumkin bo'lsa — alohida, kichik qadam.

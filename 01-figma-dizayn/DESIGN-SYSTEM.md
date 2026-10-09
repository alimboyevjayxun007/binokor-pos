# BINOKOR — Dizayn tizimi

> Qurilish materiallarini sotish va ombor hisobini yuritish web ERP tizimi uchun yagona dizayn tizimi hujjati.
> Manba: `docs/LOYIHA-BRIEF.md` (8-bo'lim). Tokenlar: `tokens/tokens.css`, `tokens/design-tokens.json`.
> Uslublar kutubxonasi: `frames/_shell.css`. Komponentlar namunasi: `frames/00-komponentlar.html`.

---

## 1. Dizayn falsafasi va prinsiplari

**1. Ma'lumot zichligi, lekin nafas bilan.**
ERP tizimida bir ekranda ko'p sonli raqam, status va qator bo'ladi — jadvallar, KPI kartalari, filtrlar bir vaqtda ko'rinishi kerak. Shu bilan birga har bir blok atrofida yetarli bo'shliq (`--sp-4`...`--sp-6`) qoldiriladi, aks holda foydalanuvchi uzoq ish kunida charchaydi. Zichlik — tartibsizlik emas, tartiblangan ko'plik.

**2. Funksiya avval, bezak keyin.**
Har bir rang, soya va animatsiya ma'lum bir ma'noni tashiydi (status, xato, muvaffaqiyat), shunchaki "chiroyli ko'rinish" uchun qo'llanmaydi. Masalan, qizil faqat xato/chiqim/to'lanmagan holatlarda, yashil — faqat muvaffaqiyat/kirim/to'langan holatlarda ishlatiladi.

**3. Izchillik — ishonch manbai.**
Bitta tugma, bitta input, bitta badge butun tizim bo'ylab bir xil ko'rinishi va xulq-atvorga ega bo'ladi. Omborchi "Qo'shish" tugmasini Mahsulotlar sahifasida qanday o'rgansa, Mijozlar sahifasida ham xuddi shunday topadi — qayta o'rganishga hojat yo'q.

**4. Tezkor skanerlanish.**
Sotuvchi va omborchi kuniga yuzlab qatorni ko'zdan kechiradi. Tipografik ierarxiya (`display` → `overline`), tabular-nums raqamlar va rang-kodlangan status-badge'lar ma'lumotni matnni o'qimasdan ham "rangidan" tanib olishga yordam beradi.

**5. Xatodan himoyalash, ayblamaslik.**
Forma xatolari aniq, tushunarli o'zbek tilidagi xabar bilan ko'rsatiladi (masalan: "Omborda yetarli qoldiq yo'q: Sement M400"), qizil chegara va pastki matn bilan birga — foydalanuvchi nima xato qilganini va qanday tuzatishni darhol tushunadi.

---

## 2. Rang tizimi

### 2.1 Asosiy palitralar

| Guruh | Tokenlar soni | Vazifasi |
|---|---|---|
| Brand (ko'k) | 50–950 (11 ta) | Asosiy interaktiv rang: tugmalar, linklar, aktiv holatlar, fokus halqasi |
| Accent (amber) | 50,100,400–700 (6 ta) | Ikkinchi darajali urg'u, ogohlantirish aksenti |
| Neutral (kul rang) | 0–950 (12 ta) | Matn, fon, chegara, sidebar |
| Success / Warning / Danger / Info | har birida 50 va 500 | Holat ranglari — badge, toast, delta, validatsiya |

### 2.2 Semantik qatlam

| Token | Qiymat | Qo'llanish joyi |
|---|---|---|
| `--bg-page` | `neutral-50` | Sahifa umumiy foni |
| `--bg-surface` | `neutral-0` (oq) | Karta, modal, jadval, input foni |
| `--bg-sidebar` | `neutral-900` | Chap navigatsiya paneli |
| `--text-primary` | `neutral-900` | Asosiy matn, sarlavhalar |
| `--text-secondary` | `neutral-500` | Izoh, yordamchi matn |
| `--text-muted` | `neutral-400` | Placeholder, eng past urg'u |
| `--border` | `neutral-200` | Standart chegara |
| `--border-strong` | `neutral-300` | Hover/fokusga yaqin chegaralar |
| `--primary` / `--primary-hover` | `brand-600` / `brand-700` | Asosiy tugma va interaktiv elementlar |

### 2.3 Status rang xaritasi (badge, toast, stock_movements)

| Status (DB enum) | UI nomi | Rang |
|---|---|---|
| `YANGI` | Yangi | info |
| `TASDIQLANGAN` | Tasdiqlangan | brand |
| `YETKAZILGAN` | Yetkazilgan | success |
| `BEKOR_QILINGAN` | Bekor qilingan | danger |
| `TOLANGAN` | To'langan | success |
| `QISMAN` | Qisman to'langan | warning |
| `TOLANMAGAN` | To'lanmagan | danger |
| `KIRIM` | Kirim | success |
| `CHIQIM` | Chiqim | danger |
| `KORREKSIYA` | Korreksiya | warning |

### 2.4 Kontrast nisbatlari (WCAG 2.1)

Quyidagi nisbatlar nisbiy yorqinlik (relative luminance) formulasi asosida hisoblangan. AA andoza: oddiy matn uchun ≥ 4.5:1, interfeys komponentlari/grafik elementlar uchun ≥ 3:1.

| Juftlik | Nisbat | Natija |
|---|---|---|
| `--text-primary` (#0F172A) / `--bg-surface` (#FFFFFF) | **17.85 : 1** | AAA o'tdi |
| `--text-primary` (#0F172A) / `--bg-page` (#F8FAFC) | **17.07 : 1** | AAA o'tdi |
| `--text-secondary` (#64748B) / `--bg-surface` | **4.76 : 1** | AA o'tdi (oddiy matn) |
| `--text-muted` (#94A3B8) / `--bg-surface` | **2.56 : 1** | Faqat placeholder/dekorativ matn uchun — asosiy kontentda ishlatilmaydi |
| Primary tugma matni (oq) / `--primary` (#1D4ED8) | **6.70 : 1** | AA o'tdi, AAA'ga yaqin |
| Danger tugma matni (oq) / `--danger-500` (#DC2626) | **4.83 : 1** | AA o'tdi |
| Badge matni (`--success-500`) / badge foni (`--success-50`) | **3.15 : 1** | UI komponent qoidasiga (3:1) mos; shuning uchun badge matni doim `600` qalinlikda va unga hamroh ikonka/label bilan ishlatiladi, rang yagona ma'no tashuvchisi emas |

---

## 3. Tipografika

Shrift oilasi: **Inter** (400 / 500 / 600 / 700), fallback `system-ui, -apple-system, "Segoe UI", sans-serif`. Jadvallardagi barcha raqamlar `font-variant-numeric: tabular-nums` bilan ko'rsatiladi.

| Token | O'lcham | Qalinlik | Qator oralig'i | Qachon ishlatiladi |
|---|---|---|---|---|
| `display` | 32px | 700 | 40px | KPI qiymatlar, dashboard asosiy raqamlari |
| `h1` | 24px | 700 | 32px | Sahifa sarlavhasi (`.page-title`) |
| `h2` | 20px | 600 | 28px | Katalog bo'lim sarlavhalari, katta blok nomi |
| `h3` | 16px | 600 | 24px | Karta sarlavhasi, modal sarlavhasi |
| `body` | 14px | 400 | 20px | Standart interfeys matni, jadval qatorlari |
| `body-strong` | 14px | 600 | 20px | Jadvaldagi asosiy ustun (mahsulot nomi), karta qiymatlari |
| `small` | 13px | 400 | 18px | Pagination, breadcrumb, ikkinchi darajali matn |
| `caption` | 12px | 500 | 16px | Badge, KPI label, forma hint/error |
| `overline` | 11px | 600 | 16px, 0.06em, UPPERCASE | Jadval sarlavhasi (`th`), guruh yorlig'i |

**Qoidalar:** bitta sahifada `display` tokeni faqat KPI/asosiy raqamlarda ishlatiladi (3–4 martadan oshmasin); `overline` har doim UPPERCASE va `letter-spacing: 0.06em` bilan; uzun matnlar `body`/`small` darajasida, hech qachon `caption`dan kichik shrift ishlatilmaydi (o'qilishi pasayadi).

---

## 4. Spacing va grid tizimi

4px bazisli shkala, nom raqami piksel qiymatining 4ga nisbati (Tailwind uslubi):

| Token | Qiymat | Odatiy qo'llanish |
|---|---|---|
| `--sp-1` | 4px | Ikonka va matn orasidagi mikro bo'shliq |
| `--sp-2` | 8px | Kichik elementlar orasidagi bo'shliq (badge ichidagi gap) |
| `--sp-3` | 12px | Input ichki padding, tugma ichidagi gap |
| `--sp-4` | 16px | Karta ichidagi standart bo'shliq, jadval katak padding |
| `--sp-5` | 20px | Karta/modal padding |
| `--sp-6` | 24px | Sahifa kontent padding, bo'limlar orasidagi bo'shliq |
| `--sp-8` | 32px | Katta bloklar orasidagi bo'shliq |
| `--sp-10` | 40px | Modal/empty-state padding |
| `--sp-12` | 48px | Katalog sahifasi yuqori bo'shlig'i |
| `--sp-16` | 64px | Bo'limlar orasidagi eng katta bo'shliq, empty-state |

**Grid/layout:** sidebar `260px` (yopiq holatda `72px`), topbar `64px`, kontent maksimal kengligi `1440px`, kontent padding `24px`. Figma freym o'lchami — barcha `frames/*.html` uchun `1440×1024px`.

---

## 5. Komponentlar katalogi

| Komponent | Variantlar | Holatlari | O'lchamlari | Qachon ishlatiladi |
|---|---|---|---|---|
| **Button** | `primary`, `secondary`, `ghost`, `danger` | normal, hover, focus-visible, disabled | `sm` 32px, `md` 40px, `lg` 48px | Primary — asosiy harakat (Saqlash, Qo'shish); Secondary — ikkinchi darajali (Bekor qilish, Filtr); Ghost — minimal urg'u (Batafsil); Danger — qaytarib bo'lmas harakat (O'chirish) |
| **Input / Select / Textarea** | matn, raqam, sana, tanlov | bo'sh, to'ldirilgan, hover, focus, xato, disabled | balandligi 40px (textarea — moslashuvchan) | Barcha forma maydonlari, modal va sahifa ichidagi filtrlar |
| **Checkbox / Radio / Switch** | — | belgilangan/belgilanmagan, disabled | 18px (checkbox/radio), 40×22px (switch) | Checkbox — ko'p tanlov; Radio — yagona tanlov; Switch — darhol kuchga kiruvchi sozlama (bildirishnoma yoqish/o'chirish) |
| **Table** | standart, `table__num` (raqamli ustun) | hover (qator), bo'sh holat | qator balandligi 52px | Ro'yxat sahifalari: mahsulotlar, mijozlar, sotuvlar, harakatlar |
| **Badge** | 10 status varianti (2-bo'limga qarang) | — | `r-full`, 12px/500 | Status ko'rsatish: sotuv, to'lov, ombor harakati |
| **Card** | oddiy | — | padding 20px, `r-lg` | Ma'lumot blokini guruhlash (mijoz ma'lumoti, sozlamalar) |
| **KPI karta** | 5 rang varianti (brand/success/warning/danger/info) | delta up/down | padding 20px | Dashboard va hisobotlardagi asosiy ko'rsatkichlar |
| **Sidebar** | ochiq (260px), yopiq (72px) | nav-item hover/active | — | Asosiy navigatsiya, barcha sahifalarda doimiy |
| **Topbar** | — | — | balandligi 64px | Qidiruv, bildirishnoma, profil — barcha sahifada doimiy |
| **Modal** | `md` (560px), `lg` (720px) | ochish/yopish | `r-xl`, `sh-lg` | CRUD formalar, tasdiqlash so'rovlari |
| **Toast** | success, warning, danger, info | ko'rinish/yo'qolish | kengligi 360px | Operatsiya natijasi haqida qisqa bildirishnoma |
| **Tabs** | — | active, hover | — | Mahsulot tafsilotida bo'limlar orasida almashish |
| **Pagination** | — | active, hover, disabled | tugma 32×32px | Barcha jadval ostida |
| **Empty state** | — | — | — | Natija topilmaganda yoki ro'yxat bo'sh bo'lganda |
| **Skeleton** | — | loading | — | Ma'lumot yuklanayotganda jadval/karta o'rnida |

---

## 6. Ikonka tizimi

Barcha ikonkalar **Lucide** uslubida, inline SVG sifatida qo'yiladi (tashqi font-icon kutubxonasi ishlatilmaydi):

```html
<svg viewBox="0 0 24 24" fill="none" stroke="currentColor"
     stroke-width="1.75" stroke-linecap="round" stroke-linejoin="round">
  ...
</svg>
```

- **O'lcham:** navigatsiya va tugmalarda `20px`, mustaqil/katta kontekstda (empty-state, KPI) `24px`.
- **Stroke:** doim `1.75`, rang `currentColor` orqali ota elementdan meros olinadi (shu sabab ikonka alohida rang sozlamasiga muhtoj emas).
- **Fill:** har doim `none` — Lucide faqat chiziqli (outline) uslubda.

**Ishlatilgan ikonkalar ro'yxati** (nomlar Lucide kutubxonasidagi nomlariga mos): `search`, `bell`, `settings`, `user`, `users`, `chevron-down`, `plus`, `edit-2` (pencil), `trash-2`, `check`, `check-circle`, `x`, `x-circle`, `alert-triangle`, `alert-circle`, `info`, `package`, `shopping-cart`, `trending-up`, `trending-down`, `home`, `layers`, `truck`, `wallet`, `file-text`, `log-out`.

---

## 7. Holatlar (states)

| Holat | Qoida |
|---|---|
| **hover** | Fon yoki chegara bir daraja to'qroq neutral/brand tonga o'tadi (`background-color`/`border-color` transition `.15s ease`). Rang o'zgarishi hech qachon matn o'qilishini yomonlashtirmaydi. |
| **focus-visible** | Barcha interaktiv elementlarda `2px` yoki `3px` qalinlikdagi `--brand-500` asosidagi halqa (`outline` yoki `box-shadow`) ko'rinadi. Faqat klaviatura orqali fokuslanganda chiqadi (`:focus-visible`), sichqoncha bosganda emas. |
| **active (bosilgan)** | Vizual og'irlik biroz kamayadi (`filter: brightness(0.95–0.9)` yoki fon bir daraja to'qroq) — foydalanuvchiga bosilgani haqida darhol signal beriladi. |
| **disabled** | Fon `--neutral-200`, matn `--neutral-400`, `cursor: not-allowed`. Hech qachon faqat opacity bilan ko'rsatilmaydi — kontrast saqlanadi. |
| **loading** | `.skeleton` komponenti — gradient animatsiyali placeholder, haqiqiy kontent o'lchamini taxminan takrorlaydi (layout "sakramasligi" uchun). |
| **empty** | `.empty-state` — markazlashtirilgan ikonka + sarlavha + qisqa tushuntirish + (ixtiyoriy) harakat tugmasi. Hech qachon bo'sh oq ekran qoldirilmaydi. |
| **error** | Forma maydonida qizil chegara + pastda 13px qizil matn (`field__error`); sahifa darajasida — `toast--danger` yoki inline xabar. Xato matni har doim nima xato ekanini va (iloji bo'lsa) qanday tuzatishni aytadi. |

---

## 8. Responsive qoidalar

| Breakpoint | Qiymat | Sidebar | Jadval |
|---|---|---|---|
| `xl` | ≥ 1280px | To'liq ochiq (260px), matnli nav | To'liq ustunlar, barcha filtrlar bir qatorda |
| `lg` | 1024–1279px | Yig'ilgan (72px), faqat ikonkalar | Ustunlar saqlanadi, filtrlar ikki qatorga tushishi mumkin |
| `md` | 768–1023px | Yashirin, "hamburger" orqali ochiladi (overlay) | Eng muhim ustunlar qoladi (nomi, narxi, status), qolganlari qatorni kengaytirganda ko'rinadi |
| `sm` | < 768px | To'liq yashirin, pastki navigatsiya yoki overlay menyu | Jadval kartalar ro'yxatiga aylanadi (har mahsulot — alohida karta) |

Bu qoidalar 2-bosqich (frontend) uchun amal qiladi; 1-bosqich freymlari Figma andozasida qat'iy `1440×1024px` o'lchamda qoladi.

---

## 9. Erishimlilik (Accessibility)

- **Fokus halqasi:** har bir interaktiv element (`a`, `button`, `input`, `select`, `textarea`, nav-item, tab) uchun `:focus-visible` holatida kamida `2px` kontrastli halqa majburiy — hech qachon `outline: none` qo'yib, o'rnini bosuvchi indikatorsiz qoldirilmaydi.
- **Kontrast:** barcha asosiy matn juftliklari WCAG AA (≥ 4.5:1) talabiga javob beradi (2.4-bo'limga qarang); faqat dekorativ/placeholder matnlarda past kontrast ongli ravishda qo'llaniladi.
- **Klaviatura navigatsiyasi:** barcha forma va amallar faqat `Tab`/`Shift+Tab`/`Enter`/`Space`/`Esc` orqali ham bajarilishi mumkin bo'lishi kerak; modal ochilganda fokus modal ichiga o'tadi va `Esc` uni yopadi (focus trap).
- **ARIA atributlari:**
  - Modal: `role="dialog"`, `aria-modal="true"`, `aria-labelledby="<sarlavha-id>"`.
  - Toast: `role="status"` (success/info) yoki `role="alert"` (warning/danger) — ekran o'qigichlar darhol e'lon qiladi.
  - Ikonka-tugmalar (faqat ikonkali, matnsiz): `aria-label` majburiy (masalan `aria-label="Tahrirlash"`).
  - Status badge: matn har doim ko'rinadi (rang yagona bildiruvchi emas) — ekran o'qigich uchun qo'shimcha `aria-label` shart emas, chunki matn o'zi tushunarli.
  - Forma xatosi: `aria-invalid="true"` va `aria-describedby="<xato-id>"` xato xabari bilan bog'lanadi.
- **Rang yagona bildiruvchi emas:** statuslar har doim matn + rang birgalikda ko'rsatiladi (faqat rang orqali emas) — rang ko'rligi bo'lgan foydalanuvchilar uchun ham tushunarli.

---

## Fayllar xaritasi

```
01-figma-dizayn/
├── DESIGN-SYSTEM.md          ← shu fayl
├── tokens/
│   ├── tokens.css             CSS custom property'lar (frontend ham ishlatadi)
│   └── design-tokens.json     W3C Design Tokens format (Figma Tokens Studio uchun)
└── frames/
    ├── _shell.css              umumiy komponent uslublari kutubxonasi
    └── 00-komponentlar.html    komponentlar katalogi (vizual namuna)
```

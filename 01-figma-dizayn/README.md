# 1-bosqich — Figma dizayni

> **Mavzu:** Qurilish materiallarini sotish va ombor hisobini yuritish web ilovasi (BINOKOR)
> **Maqsad:** Dastur ishlab chiqilishidan oldin barcha asosiy sahifalarning UI/UX dizaynini
> va qayta ishlatiladigan dizayn tizimini (design system) yaratish.

---

## Nima qilindi

| Deliverable | Fayl | Izoh |
|---|---|---|
| Dizayn tizimi hujjati | [`DESIGN-SYSTEM.md`](DESIGN-SYSTEM.md) | Prinsiplar, rang, tipografika, komponentlar katalogi, erishimlilik |
| Dizayn tokenlari (CSS) | [`tokens/tokens.css`](tokens/tokens.css) | 106 ta CSS o'zgaruvchi — 2-bosqichda frontend ham shu faylni ishlatadi |
| Dizayn tokenlari (JSON) | [`tokens/design-tokens.json`](tokens/design-tokens.json) | W3C Design Tokens formati — Figma "Tokens Studio" plugini import qiladi |
| Komponentlar kutubxonasi | [`frames/00-komponentlar.html`](frames/00-komponentlar.html) | Barcha komponentlar, variantlar va holatlar bitta sahifada |
| Sahifa maketlari | [`frames/01..12-*.html`](frames/) | 13 ta sahifa, har biri aynan 1440×1024 px |
| PNG eksportlar | [`export/`](export/) | 2× (Retina) sifatda, hisobot va taqdimot uchun |
| Umumiy uslublar | [`frames/_shell.css`](frames/_shell.css) | 166 ta komponent klassi, hammasi tokenlar ustiga qurilgan |
| Kanonik skelet | [`frames/_partials.html`](frames/_partials.html) | Sidebar/topbar namunasi — barcha freymlarda bir xil |

**Minimal talab 5 ta sahifa edi — 13 ta sahifa + komponentlar kutubxonasi tayyorlandi (jami 14 freym).**

---

## Sahifalar ro'yxati

| № | Fayl | Sahifa |
|---|---|---|
| 00 | `00-komponentlar.html` | Komponentlar kutubxonasi (design system) |
| 01 | `01-kirish.html` | Tizimga kirish |
| 02 | `02-royxatdan-otish.html` | Ro'yxatdan o'tish |
| 03 | `03-boshqaruv-paneli.html` | Boshqaruv paneli (dashboard) |
| 04 | `04-mahsulotlar.html` | Mahsulotlar ro'yxati |
| 04b | `04b-mahsulot-modal.html` | Mahsulot qo'shish modali |
| 05 | `05-mahsulot-tafsiloti.html` | Mahsulot tafsiloti |
| 06 | `06-ombor-qoldiqlari.html` | Ombor qoldiqlari |
| 07 | `07-kirim-chiqim.html` | Kirim / Chiqim harakatlari |
| 08 | `08-sotuvlar.html` | Sotuvlar ro'yxati |
| 09 | `09-yangi-sotuv.html` | Yangi sotuv (POS uslubi) |
| 10 | `10-mijozlar.html` | Mijozlar |
| 11 | `11-hisobotlar.html` | Hisobotlar va tahlil |
| 12 | `12-profil.html` | Profil va sozlamalar |

---

## Maketlarni brauzerda ko'rish

```bash
cd 01-figma-dizayn && python3 -m http.server 8899
```

So'ng brauzerda oching: <http://127.0.0.1:8899/frames/00-komponentlar.html>

> `file://` orqali ochmang — nisbiy `@import` va shrift yuklanmaydi.

---

## PNG eksport qilish

```bash
cd 01-figma-dizayn && node tools/export-png.mjs
```

Barcha freymlar 1440 px kenglikda, 2× piksel zichligida render qilinib `export/` ga saqlanadi.
Bitta freymni eksport qilish uchun raqamini bering: `node tools/export-png.mjs 09`

---

## Figma'ga import qilish (3 ta usul)

### Usul 1 — `html.to.design` plugini (tavsiya etiladi)

Bu usul maketni **tahrirlanadigan Figma qatlamlari** (layer) sifatida import qiladi: freymlar, auto-layout,
matn qatlamlari, ranglar — hammasi Figma obyektlariga aylanadi.

1. Terminalda lokal serverni ishga tushiring:
   ```bash
   cd 01-figma-dizayn && python3 -m http.server 8899
   ```
2. Figma'da yangi fayl yarating: **BINOKOR — Qurilish materiallari ERP**
3. Menyu: **Plugins → Browse plugins in Community** → `html.to.design` → **Run**
4. Plugin oynasida **"Import from URL"** tabini tanlang
5. Ketma-ket quyidagi manzillarni import qiling (har biri alohida freym bo'ladi):
   ```
   http://127.0.0.1:8899/frames/01-kirish.html
   http://127.0.0.1:8899/frames/02-royxatdan-otish.html
   http://127.0.0.1:8899/frames/03-boshqaruv-paneli.html
   http://127.0.0.1:8899/frames/04-mahsulotlar.html
   http://127.0.0.1:8899/frames/04b-mahsulot-modal.html
   http://127.0.0.1:8899/frames/05-mahsulot-tafsiloti.html
   http://127.0.0.1:8899/frames/06-ombor-qoldiqlari.html
   http://127.0.0.1:8899/frames/07-kirim-chiqim.html
   http://127.0.0.1:8899/frames/08-sotuvlar.html
   http://127.0.0.1:8899/frames/09-yangi-sotuv.html
   http://127.0.0.1:8899/frames/10-mijozlar.html
   http://127.0.0.1:8899/frames/11-hisobotlar.html
   http://127.0.0.1:8899/frames/12-profil.html
   http://127.0.0.1:8899/frames/00-komponentlar.html
   ```
   Import sozlamalari: **Viewport width = 1440**, **Load fonts = on**.
6. Plugin lokal manzilga ula olmasa — `--allow-local` varianti o'rniga maketni
   [surge.sh](https://surge.sh) yoki [Netlify Drop](https://app.netlify.com/drop) ga
   bepul yuklab, o'sha URL ni bering.

### Usul 2 — Dizayn tokenlarini Figma o'zgaruvchilariga aylantirish

1. Figma'da **Plugins → Tokens Studio for Figma** ni ishga tushiring
2. **Settings → File storage → Local document** ni tanlang
3. **Tools → Load from file/folder** → `tokens/design-tokens.json` faylini yuklang
4. **Apply to document** — barcha ranglar, shriftlar va spacing Figma Variables sifatida paydo bo'ladi

Shundan keyin Figma'dagi har bir element haqiqiy o'zgaruvchiga bog'langan bo'ladi — bu
dizayn tizimining "to'g'ri" qurilganini ko'rsatadi.

### Usul 3 — PNG sifatida (eng tez, lekin tahrirlab bo'lmaydi)

`export/` papkasidagi PNG fayllarni Figma kanvasiga sudrab tashlang. Hisobot va
taqdimot slaydlari uchun yetarli, lekin qatlamlar bo'lmaydi.

---

## Dizayn qarorlari

**Nega ko'k + sariq?** Ko'k (`--brand-500 #2563EB`) — ishonch va barqarorlik, moliyaviy/hisob
tizimlarida standart. Sariq-amber (`--accent-500 #F59E0B`) — qurilish sohasining vizual kodi
(ogohlantirish belgilari, texnika rangi). Ikkalasi yuqori kontrast beradi va ranglar
ko'rligida ham ajralib turadi.

**Nega to'q sidebar?** ERP tizimida foydalanuvchi kun bo'yi ishlaydi. To'q navigatsiya paneli
ko'z markazini kontent maydoniga yo'naltiradi va sahifalar almashganda "doimiy nuqta" bo'lib
qoladi.

**Nega zebra-chiziqsiz jadval?** Qurilish materiallari jadvallarida ko'p sonli ustunlar bor.
Zebra fon raqamlarni o'qishni qiyinlashtiradi; o'rniga nozik ajratgich chiziq va hover holati
ishlatilgan. Barcha son ustunlari `tabular-nums` bilan o'ngga tekislangan — bu raqamlarni
ustun bo'ylab taqqoslashni osonlashtiradi.

**Nega 1440×1024?** Ombor va sotuv xodimlari odatda ish stoli kompyuterida ishlaydi.
1440 px — eng keng tarqalgan ish stoli kengligi; 1024 px balandlik esa noutbuk ekraniga
scroll qilmasdan sig'adigan minimal maydon. Barcha 12 freym aynan shu o'lchamda — hech
qaysi asosiy element "burma ostida" qolmaydi.

---

## Keyingi bosqich

2-bosqichda `tokens/tokens.css` to'g'ridan-to'g'ri React loyihasiga ko'chiriladi va
TailwindCSS tema sifatida ulanadi. Shu sababli dizayn va kod orasida rang/o'lcham
farqi bo'lmaydi — bu dizayn tizimining asosiy maqsadi.

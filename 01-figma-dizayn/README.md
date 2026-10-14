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

## Figma fayli

**Tayyor Figma fayli:** <https://www.figma.com/design/RDLUP8qD7nnQtGKgOEptET>

Barcha 13 ta maket shu faylga **tahrirlanadigan Figma qatlamlari** sifatida
import qilingan — rasm emas, haqiqiy freymlar, matn qatlamlari va ranglar.

| Figma node | Freym |
|---|---|
| `1:2` | Tizimga kirish |
| `2:2` | Ro'yxatdan o'tish |
| `3:2` | Boshqaruv paneli |
| `4:2` | Mahsulotlar |
| `5:2` | Mahsulot qo'shish modali |
| `6:2` | Mahsulot tafsiloti |
| `7:2` | Ombor qoldiqlari |
| `8:2` | Kirim / Chiqim |
| `9:2` | Sotuvlar |
| `10:2` | Yangi sotuv (POS) |
| `11:2` | Mijozlar |
| `12:2` | Hisobotlar |
| `13:2` | Profil va sozlamalar |

### Qanday import qilingan

Figma MCP connector'ining `html_to_figma` vositasi orqali. 13 ta freym bitta
o'zini-o'zi ta'minlovchi HTML hujjatga birlashtirildi (barcha CSS ichkariga
ko'chirildi, chunki tashqi resurslar yuklanmaydi) va `.frame` selektori bilan
yuborildi — har bir moslik alohida Figma freymiga aylandi.

Qayta import qilish kerak bo'lsa, birlashtirilgan hujjatni shu buyruq bilan
hosil qilish mumkin: `node tools/export-png.mjs` bilan bir xil mantiq, lekin
CSS inline qilinadi.

### Eslatma: konvertatsiyadagi kichik farqlar

- **Donut diagramma** soddalashgan ko'rinishda chiqadi — u `stroke-dasharray`
  texnikasida chizilgan, Figma esa buni to'liq o'girmaydi.
- **Shriftlar** — Inter Figma hisobida mavjud bo'lmasa, yaqin shriftga
  almashtiriladi. [Figma'ga shrift qo'shish](https://help.figma.com/hc/en-us/articles/360039956894).

Qolgan barcha element — tugma, jadval, badge, karta, sidebar — maketdagidek.

### Dizayn tokenlarini Figma o'zgaruvchilariga aylantirish

1. Figma'da **Plugins → Tokens Studio for Figma** ni ishga tushiring
2. **Settings → File storage → Local document**
3. **Tools → Load from file/folder** → `tokens/design-tokens.json`
4. **Apply to document** — ranglar, shriftlar va spacing Figma Variables bo'ladi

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

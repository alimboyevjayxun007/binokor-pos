# Loyiha evolyutsiyasi — hisobot

> **Loyiha:** BINOKOR — qurilish materiallarini sotish va ombor hisobini yuritish web ilovasi
> **Fan:** Dasturiy ta'minot qurilmasi va evolyutsiyasi
> **Maqsad:** loyihaning dastlabki prototipdan yakuniy ishlaydigan versiyagacha bo'lgan yo'lini,
> qabul qilingan qarorlarni va ular o'zgarishiga sabab bo'lgan omillarni qayd etish.

---

## 1-bosqich — Figma dizayni

**Teg:** `v0.1-figma`

### Nima qilindi

| Deliverable | Hajm |
|---|---|
| Dizayn tokenlari (CSS + W3C JSON) | 106 ta o'zgaruvchi |
| Umumiy uslublar kutubxonasi (`_shell.css`) | 166 ta komponent klassi |
| Komponentlar kutubxonasi freymi | 10 bo'lim |
| Sahifa maketlari | 13 ta freym, har biri 1440×1024 px |
| PNG eksportlar | 2× (Retina) |
| Hujjatlar | `DESIGN-SYSTEM.md`, Figma import qo'llanmasi |

Minimal talab — 5 ta sahifa dizayni. Bajarildi — **13 ta freym**.

### Ish usuli

Dizayn to'g'ridan-to'g'ri Figma'da emas, **HTML/CSS maket** sifatida ishlab chiqildi va
`html.to.design` plugini orqali Figma'ga tahrirlanadigan qatlamlar bo'lib import qilinadi.

Bu yondashuv quyidagi sabablarga ko'ra tanlandi:

1. **Dizayn va kod orasida uzilish bo'lmaydi.** `tokens/tokens.css` fayli 2-bosqichda
   React loyihasiga o'zgarishsiz ko'chiriladi. Ya'ni maketdagi rang va o'lcham bilan
   dasturdagi rang va o'lcham **jismonan bir xil fayldan** keladi — qo'lda ko'chirishdan
   kelib chiqadigan farq imkonsiz.
2. **Tokenlar ikki tomonga ham ishlaydi.** `design-tokens.json` — W3C Design Tokens
   formatida, Figma "Tokens Studio" plugini uni Figma Variables sifatida yuklaydi.
3. **Versiyalash.** Maket matn fayl bo'lgani uchun Git tarixida har bir o'zgarish
   ko'rinadi — bu fanning asosiy mavzusi (dasturiy ta'minot evolyutsiyasi) uchun muhim.

### Jarayondagi o'zgarishlar va ularning sabablari

| № | Nima o'zgardi | Nima uchun |
|---|---|---|
| 1 | `--brand-800` va `--brand-900` tokenlari bir xil HEX qiymatga ega edi (`#1E3A8A`) | Texnik topshiriqdagi terish xatosi. `--brand-900` → `#1C3375` ga o'zgartirildi, shkala uzluksiz bo'ldi |
| 2 | Barcha freymlar uchun yagona `_partials.html` skeleti joriy etildi | Dastlab har bir sahifa sidebar/topbar'ni mustaqil yozishi mumkin edi — bu nomuvofiqlikka olib kelardi. Kanonik skelet buni oldini oldi |
| 3 | `.table td { height: 52px }` ko'p freymda qatorlarni cho'zib yubordi | CSS'da `height` jadval katakchasi uchun **minimal** balandlik sifatida ishlaydi. Ikki qatorli katakchalarda qator 61px ga chiqib, pagination freymdan tashqariga chiqdi. Freymlarda padding orqali tuzatildi |
| 4 | Jadvallarga `white-space: nowrap` va `table-layout: fixed` qo'shildi | `SOT-2026-000184` va `09.10.2026 14:35` kabi qiymatlar tor ustunlarda bo'linib ketardi |
| 5 | Hisobotlar sahifasidagi raqamlar qayta hisoblandi | "Jami tushum 232 450 000 so'm" deyilgan, lekin eng ko'p sotilgan 6 ta mahsulot yig'indisi 1.29 mlrd chiqqan edi — mantiqiy nomuvofiqlik. Barcha qiymatlar jami tushumga mos qilib qayta hisoblandi |
| 6 | Mahsulotlar sahifasi ikkita freymga ajratildi (`04` va `04b`) | Ochiq modal jadvalni to'liq to'sib qo'yardi, natijada asosiy CRUD ekranining dizayni ko'rinmay qolgandi |

### Olingan xulosa

Eng ko'p vaqt **dizaynni o'ylab topishga emas, uni belgilangan ramkaga sig'dirishga** ketdi.
1440×1024 px qat'iy chegara qo'yilgani foydali bo'ldi: u har bir freymda ortiqcha elementni
kesib tashlashga majbur qildi va natijada sahifalar zich, lekin o'qiladigan bo'lib chiqdi.
Agar chegara qo'yilmaganda maketlar cheksiz uzun bo'lib ketardi va haqiqiy ekranga mos
kelmasdi.

---

## 2-bosqich — Frontend

**Teg:** `v0.2-frontend` · *(bajarilmoqda)*

---

## 3-bosqich — Backend

**Teg:** `v0.3-backend` · *(kutilmoqda)*

---

## 4-bosqich — Ma'lumotlar bazasi va integratsiya

**Teg:** `v1.0-integratsiya` · *(kutilmoqda)*

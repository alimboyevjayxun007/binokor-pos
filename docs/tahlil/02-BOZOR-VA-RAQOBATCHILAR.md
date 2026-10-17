# Bozor va raqobatchilar tahlili — BINOKOR

> **Kontekst:** BINOKOR — qurilish materiallarini sotish va ombor hisobini yuritish uchun web ERP (React + NestJS + PostgreSQL). Hozircha universitet loyihasi.
> **Savol:** O'zbekistonda qurilish materiallari savdosi uchun ERP/POS bozorida o'rin bormi va BINOKOR kim bilan raqobatlashadi?
> **Metodologiya eslatmasi:** Quyidagi barcha raqam va da'volar ochiq internet manbalaridan (veb-qidiruv orqali) olingan. Har bir raqam yonida manba ko'rsatilgan. Ishonchli ochiq manba topilmagan joylarda bu ochiq yozilgan — taxminiy raqam o'ylab topilmagan.

---

## 1. Bozor hajmi va tuzilishi

### 1.1. Umumiy chakana savdo va qurilish sektori (O'zbekiston)

| Ko'rsatkich | Qiymat | Davr | Manba |
|---|---|---|---|
| Umumiy chakana savdo aylanmasi | 482 443,1 mlrd so'm (+11,2% YoY) | 2025, yanvar–dekabr | [stat.uz press-reliz](https://stat.uz/img/news/ichki-savdo-rus-_p27345.pdf) |
| — shu jumladan yirik korxonalar | 81 939,9 mlrd so'm (o'sish 119,8%) | 2025 | stat.uz (yuqoridagi) |
| — kichik biznes va xususiy tadbirkorlik | 400 503,2 mlrd so'm (o'sish 109,6%) | 2025 | stat.uz (yuqoridagi) |
| Qurilish materiallari sanoati hajmi | ~53 trln so'm (so'nggi 8 yilda 4 martaga o'sgan) | 2025 | [gazeta.uz](https://www.gazeta.uz/oz/2026/06/26/construction/) |
| Qurilish ishlari hajmi o'sishi | +11,8% | 2026, yanvar–avgust (8 oy) | [anhor.uz](https://anhor.uz/uzl/iqtisodiyot/uzbekiston-iqtisodiyoti-8-oylik-korsatkichlari) |
| Qurilish bozori yillik o'sishi | +13,8% | yil kesimida | [upl.uz](https://upl.uz/economy/65218-news.html) |
| Qurilish materiallari sektoriga investitsiya | so'nggi 7 yilda $9 mlrd, ~5000 yangi korxona, 94 ming doimiy ish o'rni | 2018–2025 | [gazeta.uz](https://www.gazeta.uz/oz/2026/06/26/construction/) |
| Yillik aylanmasi 100 mlrd so'mdan oshgan qurilish materiallari korxonalari | 150 dan ko'proq (avval kamroq edi) | 2025 | gazeta.uz (yuqoridagi) |
| Qurilish materiallari eksporti rejasi | $1,1–1,2 mlrd | 2025 | [caravan-info.uz](https://caravan-info.uz/uz/ekonomika/583067-uzbekistan-uvelichit-export-stroitelnyh-materialov-do-12-mlrd.html) |
| Qurilish materiallari sohasidagi yangi loyihalar | $2,4 mlrd, 13 500 yangi ish o'rni | 2025 | [spot.uz](https://www.spot.uz/oz/2025/11/20/building-materials) |
| Markaziy Osiyo chakana bozori | 2025 yilda birinchi marta $100 mlrddan oshadi (prognoz) | 2025 | [infoline.spb.ru](https://infoline.spb.ru/news/?news=304988) |

**Xulosa:** Qurilish materiallari sektori O'zbekistonda jadal o'sayotgan, davlat tomonidan strategik yo'nalish deb e'lon qilingan (hajmdan qo'shilgan qiymatga o'tish rejalashtirilayotgani — gazeta.uz) soha. Bu avtomatlashtirish dasturlariga ehtiyoj o'sishini bilvosita tasdiqlaydi, lekin **"IT/ERP dasturlariga qancha pul sarflanadi" degan to'g'ridan-to'g'ri bozor hajmi ko'rsatkichi topilmadi** — bu alohida va kichikroq subbozor bo'lib, O'zbekiston statistika qo'mitasi buni alohida hisoblamaydi.

### 1.2. Do'konlar/bazalar soni va segmentatsiya

- Qurilish materiallari tarmog'ida ishlab chiqarish va savdo bilan shug'ullanuvchi **taxminan 10 ming korxona** borligi haqida umumlashtirilgan ma'lumot uchradi, lekin bu raqamga aniq birlamchi manba (rasmiy stat.uz hisoboti) topilmadi — **shu sababli bu raqamni "tasdiqlanmagan taxmin" deb belgilaymiz**, haqiqiy manbasi aniqlanmagan.
- O'zbekistonda qurilish materiallari korxonalarining **rasmiy reyestri yuritilishi** e'lon qilingan (manba: [spot.uz, 2025-may](https://www.spot.uz/oz/2025/05/19/construction)) — bu reyestr ochilganda aniqroq sonlarni berishi mumkin, hozircha ochiq ma'lumotlar bazasi sifatida topilmadi.
- **Do'konlarning tipik o'lchami bo'yicha segmentatsiya (oilaviy do'kon / bozordagi rastа / yirik baza / tarmoq) haqida alohida tadqiqot yoki statistika topilmadi.** Bu — ushbu tahlilning asosiy "oq dog'i". Faqat bilvosita xulosa chiqarish mumkin: POS-kompaniyalarning narx tariflari (pastda 2-bo'limda) asosan **bitta do'kon / 1–10 xodimli** segmentga mo'ljallangan — demak ular shu segmentni asosiy bozor deb hisoblaydi.
- **Qaysi segment dasturga pul to'lashga tayyor** degan savolga aniq ijtimoiy so'rov natijasi topilmadi. Faqat bilvosita dalil: Billz'ning o'zi "O'zbekistondagi biznesni avtomatlashtirish bo'yicha 18 ta dastur sharhi" degan blog maqolasi yozgan — bu bozorda kichik/o'rta chakana savdo segmentida POS-dasturlar raqobati ancha yuqori ekanini ko'rsatadi ([billz.io blog](https://billz.io/uz/blog/ozbekistondagi-biznesni-avtomatlashtirish-boyicha-18-ta-dastur-sharh)).

### 1.3. Raqamlashtirish darajasi (umumiy kontekst)

| Ko'rsatkich | Qiymat | Manba |
|---|---|---|
| Kichik biznesning raqamli platformalardan foydalanishi | 2015: 18,4% → 2024: 71,5% | ilmiy maqola (ResearchGate/Zenodo, aniq o'lchov metodologiyasi ko'rsatilmagan) |
| Kichik biznes ulushi korxonalar ichida | 85% | ilmiy manba (zenodo) |
| Kichik biznesning YICHdagi ulushi | 56,1% → 64,2% ga o'sgan | ilmiy manba (zenodo) |

*Eslatma:* yuqoridagi "71,5%" raqami aniq ERP/POS dasturlaridan foydalanishni emas, balki umuman "raqamli platformalar" (bank ilovalari, soliq xizmatlari, elektron hukumat va h.k.) dan foydalanishni anglatishi mumkin — **bu ko'rsatkichni ERP/POS qabul qilish darajasi sifatida talqin qilish xato bo'ladi**, shu sababli ehtiyotkorlik bilan faqat umumiy kontekst sifatida keltirilmoqda.

---

## 2. Raqobatchilar — mahalliy

| Dastur | Narxi (oyiga) | Qurilish materiallariga moslanishi | Offline | Mobil ilova | Fiskal kassa integratsiyasi | Manba |
|---|---|---|---|---|---|---|
| **Billz** (billz.io) | Start 299 000 so'm / Advanced 499 000 so'm / Pro 999 000 so'm; qo'shimcha filial +179 000 so'm; yillik to'lovda −20% | Yo'q — umumiy chakana savdo uchun (kiyim, oziq-ovqat va h.k.), qurilish materiallariga xos funksiya (partiya/kesish/yetkazib berish) ko'rinmadi | Ma'lumot topilmadi (bulutli, internetga bog'liq ehtimoli yuqori) | Bor (ilova mavjudligi saytda ko'rsatilgan) | 1C bilan integratsiya bor, Click/Payme/karta to'lovlari bor | [billz.io/uz/prices](https://billz.io/uz/prices), [billz.io/uz/features](https://billz.io/uz/features) |
| **Smartup** (smartup.uz) | Oshkor tarif yo'q — "vazifaning murakkabligiga qarab" individual hisoblanadi; topilgan bir ma'lumotda ishlab chiqish narxi soatiga 400 000 so'm deyilgan (bu implementatsiya/customization narxi, oylik obuna narxi emas) | Ma'lumot topilmadi — yirik va xalqaro brendlar (Nestle, Mars, Pepsi tipidagi tarmoqlar) bilan ishlagani ta'kidlangan, bu ko'proq FMCG/tarmoq retail yo'nalishini ko'rsatadi | Ma'lumot topilmadi | Ma'lumot topilmadi | Ma'lumot topilmadi | [gazeta.uz maqolasi](https://www.gazeta.uz/oz/2026/06/29/smartup/) |
| **МойСклад / Moysklad.uz** | Bepul (1 do'kon/1 xodim) → Start ~69 300–74 250 so'm → Bazoviy ~145 600–196 000 so'm → Professional ~414 400–510 000 so'm → Korporativ ~985 600–1 185 000 so'm (manbalarda narxlar bir-biridan sal farq qiladi) | **Ha — qurilish kompaniyalari uchun alohida yechim bor** ("qurilish kompaniyasini avtomatlashtirish: materiallarni hisobga olish, loyihalarni boshqarish") | Faqat bulutli versiya tilga olingan, offline rejim aniq ko'rsatilmagan | Ma'lumot topilmadi | Ma'lumot topilmadi (rus bozorida fiskal integratsiyasi bor, O'zbekiston uchun aniqlanmadi) | [moysklad.uz/uz/subscription](https://www.moysklad.uz/uz/subscription/), [moysklad.uz qurilish yechimi](https://www.moysklad.uz/uz/reshenija/programma-crm-dlya-stroitelnoy-kompanii/), [zorkin.uz](https://zorkin.uz/catalog/crm_sistemy/moysklad/) |
| **1C:Savdoni boshqarish / Retail для Узбекистана** | Bazaviy litsenziya (bir martalik, 1 ish joyi) ~6 018 000 so'm ($350 atrofida) + implementatsiya/o'qitish xarajati alohida | Umumiy savdo-ombor ERP, sohaga xos emas, lekin juda moslashuvchan (har qanday tovar nomenklaturasiga sozlanadi) | **Ha — desktop/server asosida, offline ishlay oladi** (bu uning asosiy afzalligi) | Yo'q/cheklangan | **Ha — mahalliy fiskal registratorlar bilan ishlaydi**, bu O'zbekiston uchun maxsus lokalizatsiya qilingan | [1c.uz](https://1c.uz/v8/generic_products/uz_trade_management.php), [solutions.1c.ru](https://solutions.1c.ru/catalog/trade-uz/buy), [perfect-solutions.uz](https://perfect-solutions.uz/vnedrenie-soprovozhdenie/1c-konfiguracii-uzbekistan-kakuyu-vybrat/) |
| **YesPOS** | Start 100 000 so'm/oy yoki 1 100 000 so'm/yil; Business 200 000 so'm/oy yoki 2 200 000 so'm/yil | Umumiy do'kon POS | Ma'lumot topilmadi | Ma'lumot topilmadi | Ma'lumot topilmadi | [yespos.uz](https://yespos.uz/) |
| **mDokon** | Standard 199 000 so'm/oy; Business 299 000 so'm/oy (har bir savdo nuqtasi uchun) | Asosan oziq-ovqat do'konlari uchun pozitsiyalangan ("O'zbekistondagi oziq-ovqat do'koni uchun POS-tizim №1") | Ma'lumot topilmadi | Ma'lumot topilmadi | Ma'lumot topilmadi | [mdokon.uz](https://mdokon.uz/) |
| **Optimo** | 280 000 so'mdan (reklamada "oyiga atigi 40 lari" deyilgan, bu AQSH dollari ekvivalentiga ishora bo'lishi mumkin — aniqlanmadi) | Umumiy do'kon dasturi | Ma'lumot topilmadi | Ma'lumot topilmadi | Ma'lumot topilmadi | [optimo.uz](https://optimo.uz/) |
| **Virtual Kassa** | Standard 80 000 so'm/oy; Premium 180 000 so'm/oy | Umumiy kassa/onlayn savdo tizimi | Ma'lumot topilmadi | Ma'lumot topilmadi | Soliq xizmati bilan bog'liq ko'rinadi (vk.soliqservis.uz domeni) | [vk.soliqservis.uz](https://vk.soliqservis.uz/) |
| **Uzum Nasiya** (to'g'ridan-to'g'ri ERP emas, lekin bozor o'yinchisi) | Savdo nuqtasi uchun komissiya asosida (aniq % topilmadi) | Qurilish materiallari do'konlari ularning 5000+ hamkor nuqtasi orasida bor | — | Mobil ilova bor (iOS/Android) | — | [uzumnasiya.uz/business](https://uzumnasiya.uz/uz/business) |

**Diqqatga arzirli nuqta:** topilgan mahalliy raqobatchilarning **hech biri qurilish materiallarini sotishga maxsuslashtirilmagan** — faqat MySklad'da qurilish *kompaniyalari* (pudratchilar) uchun alohida modul bor, lekin bu ko'proq loyiha/smeta hisobiga qaratilgan, chakana/ulgurji qurilish materiallari do'koni/bazasi logikasiga (masalan, sement meshoklarda yoki tonnada, armatura metr/kilogrammda sotiladigan o'lchov birliklari, yetkazib berish, partiya hisobi) mos emasligi aniq emas.

### 2.1. Hamkor/Uzinfocom va boshqa topilgan mahalliy nomlar

"Hamkor" yoki "Uzinfocom" nomli alohida qurilish-savdo ERP mahsuloti **topilmadi** — qidiruv natijalari Hamkorbank kreditlari va umumiy davlat xizmatlariga olib keldi, bu so'rovga mos emas. Shu o'rinda qo'shimcha topilgan kichik o'yinchilar: **Zifra POS** (zifra.uz, kichik do'konlar va onlayn sotuvchilar uchun), **WASYT ERP** (wasyt.uz), **IDO'KON** (100 000 so'mdan). Bularning hech biri haqida qurilish materiallariga moslashuvi yoki batafsil funksional haqida ishonchli ma'lumot topilmadi — **"narx so'rov bo'yicha / ma'lumot topilmadi"** deb belgilanadi.

---

## 3. Raqobatchilar — global/niche (qurilish materiallari uchun maxsus ERP)

Dunyoda "Lumber & Building Materials (LBM)" segmenti uchun maxsus ERP/POS tizimlari mavjud. Bular O'zbekiston bozorida faol sotilayotganiga oid hech qanday dalil (rus/o'zbek tilida reklama, mahalliy distribyutor, narx) topilmadi — ya'ni, bu segment hozircha O'zbekistonda **band qilinmagan niche** bo'lib ko'rinadi.

| Mahsulot | Nima qiladi | BINOKOR'da (hozircha) yo'q bo'lgan funksiyalar | Narx darajasi | Manba |
|---|---|---|---|---|
| **Spruce** (ECI Solutions) | LBM dilerlari, yog'ochxonalar, uy-jihoz markazlari uchun bulutli POS+ombor+xarid+buxgalteriya+ecommerce | Tezkor smeta va pudratchi narxlari, EDI kataloglar va margin control, o'z-xizmat mijoz portali | **$10 000/yildan boshlanadi** (katta, 200 xodimgacha kompaniyalar uchun) | [ecisolutions.com](https://www.ecisolutions.com/products/building-materials-software/), [capterra.com](https://www.capterra.com/p/218534/Spruce/) |
| **Epicor BisTrack / LumberTrack** | Building supply uchun to'liq ERP: counter sales, buyurtma/taklif boshqaruvi, yetkazib berishni rejalashtirish (Journey Planner — Trimble/Google Maps bilan marshrut optimallashtirish), 4 mobil ilova (Count, Picking, Receipt, Stock) | **Yetkazib berish marshrutini avtomatik optimallashtirish**, yog'och/taxta tally hisobi, millwork (kesish) ish buyurtmalari, GPS orqali yetkazib berish tasdiqlash | Oshkor emas, so'rov bo'yicha | [epicor.com](https://www.epicor.com/en-gb/blog/industries/elevate-your-business/), [lbmjournal.com](https://www.lbmjournal.com/products/product/15784444/epicor-bistrack) |
| **DMSi Agility** | Building materials & industrial distribution uchun ERP: inventar, savdo, xarid, ishlab chiqarish, buxgalteriya, EDI, mobil WMS | **BF/MBF/LF kabi yog'och-qurilish o'lchov birliklari**, talab prognozi (demand forecasting), xarid optimallashtirish, o'z-xizmat mijoz portali (hisob-kitob va buyurtma) | Standard $2 000/foydalanuvchi/yil → Advanced $3 500 → Enterprise LBM $5 000/foydalanuvchi/yil | [dmsi.com](https://www.dmsi.com/products/agility-erp/), [saasrat.com](https://saasrat.com/products/agility-erp) |

**Xulosa:** Bu segment narx jihatidan **ancha qimmat** (yiliga minglab dollar, foydalanuvchi boshiga hisoblanadi) va funksional jihatdan **ancha chuqur** (yetkazib berish logistikasi, maxsus o'lchov birliklari, margin/narx darajalari boshqaruvi). BINOKOR hozirgi holatda (universitet loyihasi) bu darajaga yetmaydi, lekin **xuddi shu yo'nalish (qurilish materiallariga xos funksiyalar) — mahalliy bozorda hali hech kim egallamagan bo'sh joy** ekanini ko'rsatadi.

---

## 4. Funksiyalar taqqoslash jadvali — BINOKOR vs raqobatchilar

| Funksiya | BINOKOR (loyiha holati) | Billz | Smartup | MySklad | 1C (UZ) | Spruce/BisTrack/Agility (global LBM) |
|---|---|---|---|---|---|---|
| Umumiy ombor/qoldiq hisobi | Bor | Bor | Bor | Bor | Bor | Bor |
| Qurilish materiallariga xos o'lchov birliklari (tonna, metr, dona, paket) | Loyihada entity darajasida moslashtirilishi mumkin (tekshirish kerak) | Umumiy, maxsus emas | Noma'lum | Qisman (qurilish kompaniyasi moduli) | Moslashuvchan, sozlash kerak | **Ha, maxsus (BF/MBF/LF)** |
| Qarz/nasiya hisobi (mijozga) | Noma'lum (loyihada tekshirilmagan) | **Bor** | Noma'lum | Bor | Bor (sozlash orqali) | Bor |
| Fiskal kassa integratsiyasi | Yo'q (hozircha) | Bor (1C orqali bilvosita) | Noma'lum | Noma'lum (UZ uchun aniqlanmagan) | **Bor (mahalliy lokalizatsiya)** | Yo'q (O'zbekiston uchun emas) |
| Offline rejim | Noma'lum (web-ilova, ehtimol internetga bog'liq) | Noma'lum | Noma'lum | Noma'lum | **Bor (desktop)** | Qisman (cloud/on-prem) |
| Mobil ilova | Yo'q | Bor | Noma'lum | Noma'lum | Yo'q/cheklangan | Bor (WMS ilovalari) |
| Yetkazib berishni rejalashtirish/marshrutlashtirish | Yo'q | Yo'q | Noma'lum | Yo'q | Yo'q | **Bor (Journey Planner va h.k.)** |
| Kesish/arralash xizmati hisobi | Yo'q | Yo'q | Noma'lum | Yo'q | Yo'q | **Bor (millwork)** |
| Mijozga qarab narx darajalari (контрактор narxi) | Noma'lum | Qisman (ko'p darajali chegirma) | Noma'lum | Noma'lum | Bor (sozlash) | **Bor (maxsus)** |
| Partiya/seriya hisobi | Noma'lum | Yo'q ko'rinadi | Noma'lum | Noma'lum | Bor (sozlash) | Bor |
| Veb-asosli zamonaviy interfeys (React) | **Ha** | Ha (zamonaviy) | Noma'lum | Ha | Yo'q (eski desktop interfeys) | Ha (zamonaviy, cloud) |
| Narxi (kichik do'kon uchun, oyiga) | — (hali bozorga chiqmagan) | 299 000 so'mdan | Individual (qimmat ehtimoli) | Bepul–196 000 so'mdan | ~6 mln so'm bir martalik + implementatsiya | $800+/oy (yillik $10 000+) |

*Eslatma: "Noma'lum" — ochiq manbalarda topilmagan, o'ylab topilmagan.*

---

## 5. Mijoz nimaga pul to'laydi

- **Og'riqli nuqtalar (bilvosita dalillar asosida):**
  - Billz o'zining asosiy funksiyasi sifatida **"qarz/nasiya hisobini kuzatish" (debt tracking)**ni alohida ta'kidlagan — bu mahalliy chakana savdoda mijozga qarzga sotish va uni "daftarda unutib qo'yish" keng tarqalgan muammo ekanini bilvosita tasdiqlaydi ([billz.io/uz/features](https://billz.io/uz/features)).
  - Uzum Nasiya statistikasiga ko'ra, muddatli to'lov xizmatini ulagan do'konlarda **o'rtacha chek 70%ga, konversiya 15%ga oshgan** — bu chakana savdoda moliyaviy vositalar (qarz/nasiya) mijoz xatti-harakatiga kuchli ta'sir qilishini ko'rsatadi ([uzumnasiya.uz](https://uzumnasiya.uz/uz/business)).
  - **"Qo'lda hisob/daftardan qanday holatda dasturga o'tiladi" va "o'tishga nima to'sqinlik qiladi (narx, o'rganish, internet, ishonch)" degan savollarga O'zbekiston bozori bo'yicha maxsus so'rov/tadqiqot natijasi topilmadi.** Bu — ochiq qoladigan savol; faqat global tajribadan umumiy xulosa chiqarish mumkin (narx sezgirligi, internet barqarorligi, IT ko'nikma yetishmasligi odatda kichik do'konlar uchun to'siq bo'ladi), lekin bu O'zbekistonga xos tasdiqlangan dalil emas.

- **Qancha to'lashga tayyor (narxlar tarqalishidan xulosa, aniq so'rov emas):**
  - Bozorda aniq ikki segment ko'rinadi:
    1. **Arzon/kichik segment:** 80 000–300 000 so'm/oy (Virtual Kassa, YesPOS, mDokon, Optimo, Billz Start) — bitta kichik do'kon, 1–10 xodim.
    2. **O'rta/yuqori segment:** 400 000–1 200 000+ so'm/oy (MySklad Professional/Korporativ, Billz Pro) yoki bir martalik yirik litsenziya (1C, ~6 mln so'm + implementatsiya) — ko'p filialli tarmoqlar yoki murakkab hisobchilik talab qiladigan bizneslar.
  - Bu ikki segment orasida **qurilish materiallari bazasi/do'koniga maxsus o'rta narxli (masalan, 150 000–400 000 so'm/oy) va sohaga moslashtirilgan takliflar deyarli yo'q** — bu BINOKOR uchun bo'sh joy bo'lishi mumkin, lekin bu xulosa statistik so'rovga emas, narx jadvalini qiyoslashga asoslangan taxmindir.

---

## 6. Pozitsiyalash tavsiyasi

**Diqqat:** quyidagi band tahlilchi xulosasi, ochiq manbalarda to'g'ridan-to'g'ri tasdiqlangan fakt emas — bu yuqoridagi topilmalardan chiqarilgan mantiqiy xulosa.

1. **BINOKOR qaysi segmentga mos kelishi mumkin:** Kichik va o'rta qurilish materiallari do'koni/bazasi (bitta yoki bir nechta savdo nuqtasi, oilaviy yoki kichik tarmoq biznes), ya'ni Billz/MySklad/YesPOS kabi umumiy POS tizimlari bilan 1C'ning murakkabligi orasidagi segment.

2. **Differensiatsiya imkoniyati:**
   - Umumiy mahalliy POS o'yinchilari (Billz, YesPOS, mDokon, Optimo) **qurilish materiallariga xos emas** — ular kiyim-kechak, oziq-ovqat, umumiy chakana savdo uchun universal. BINOKOR qurilish materiallari o'lchov birliklari (tonna, metr kub, dona-paket), ehtimol yetkazib berish hisobi, ulgurji/chakana narx farqlanishi kabi sohaga xos detallarga **chuqurroq moslashtirilishi** mumkin — bu hech kim mahalliy bozorda hali qilmagan ish.
   - Global LBM ERP'lar ($800–5000+/oy) bu funksiyalarga ega, lekin **narxi O'zbekiston kichik/o'rta biznesi uchun real emas** va mahalliy fiskal/soliq talablariga moslashtirilmagan.

3. **Qaysi raqobotchi bilan to'g'ridan-to'g'ri "urushish" mantiqsiz:**
   - **1C bilan** — u davlat/yirik korxona hisobchilik standarti sifatida chuqur ildiz otgan, fiskal integratsiyasi rasmiy va "ishonchli" degan brend afzalligiga ega. Bunga qarshi yangi, tasdiqlanmagan tizim bilan bevosita kurashish qiyin.
   - **Smartup bilan** — u allaqachon yirik xalqaro brendlar (Nestle, Mars, Pepsi) va 2000+ mahalliy biznes bilan ishlaydi, 14 yillik tajriba va Markaziy Osiyoga kengayish rejasi bor — yirik tarmoqlar segmentida ular bilan raqobat universitet loyihasi uchun real emas.
   - **Billz bilan** umumiy chakana POS funksiyalari bo'yicha bevosita raqobat ham mantiqsiz — ular allaqachon yetuq mahsulot, keng mijoz bazasi va marketingga ega. BINOKOR'ning afzalligi faqat **sohaga chuqur moslashish** (qurilish materiallari logikasi) bo'lishi mumkin, umumiy POS funksionalida emas.

---

## Javob topilmagan savollar (ochiq qolgan)

- O'zbekistonda qurilish materiallari do'koni/bazasi aniq soni va ularning o'lcham segmentatsiyasi (oilaviy/bozor/yirik baza/tarmoq) bo'yicha ishonchli statistika topilmadi.
- Qaysi segment ERP/POS dasturiga haqiqatda qancha pul sarflayotgani (real to'lov holati, churn, foydalanish darajasi) bo'yicha so'rov natijasi topilmadi.
- Smartup va MySklad'ning fiskal kassa integratsiyasi O'zbekiston uchun aniq ishlayotgani yoki yo'qligi tasdiqlanmadi.
- Qaysi dastur offline rejimda ishlay olishi (internet uzilganda) — faqat 1C uchun aniq ("desktop" tabiatiga ko'ra), qolganlari uchun ochiq.
- Kichik do'kon egalarining dasturga o'tishiga nima aniq to'sqinlik qilishi (narx, ishonchsizlik, internet sifati, savodxonlik) haqida O'zbekistonga xos ijtimoiy/bozor tadqiqoti topilmadi — bu botinki global umumlashtirishlardan farqli, mahalliy tasdiqlangan dalil emas.
- "Hamkor" yoki "Uzinfocom" nomli maxsus savdo-ERP mahsuloti topilmadi — ehtimol so'rov noto'g'ri nom bilan berilgan yoki bunday mahsulot mavjud emas.

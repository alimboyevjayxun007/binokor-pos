# Integratsiya testi — natijalar

**Sana:** 2026-10-14 20:39:36  
**Natija:** 37/37 test o'tdi

Test to'liq zanjirni tekshiradi: **React frontend → NestJS REST API → PostgreSQL 18**.
Har bir biznes-amaldan keyin natija to'g'ridan-to'g'ri SQL so'rov bilan bazadan
qayta o'qib tasdiqlanadi — ya'ni API javobiga ishonilmaydi, ma'lumot haqiqatan
saqlanganligi tekshiriladi.

Qayta ishga tushirish:

```bash
# backend ishlab turgan bo'lishi kerak
python3 04-database/testlar/integratsiya-test.py natija.json
```

---

## 1. Autentifikatsiya va xavfsizlik  ·  5/5

| Tekshiruv | Natija |
|---|---|
| Admin tizimga kiradi | ✅ |
| JWT token qaytdi (mock emas) | ✅ |
| Parol hash javobda yo'q | ✅ |
| Yaroqsiz token rad etiladi | ✅ |
| Noto'g'ri parol rad etiladi | ✅ |

## 2. Ma'lumotlar bazasi tuzilmasi  ·  4/4

| Tekshiruv | Natija |
|---|---|
| 12 ta jadval | ✅ |
| 17 ta tashqi kalit | ✅ |
| Indekssiz tashqi kalit yo'q | ✅ |
| 48 ta mahsulot | ✅ |

## 3. Ma'lumot izchilligi  ·  4/4

| Tekshiruv | Natija |
|---|---|
| Qoldiq harakatlar jurnaliga mos | ✅ |
| Sotuv summalari to'g'ri | ✅ |
| To'lov holati to'g'ri hisoblangan | ✅ |
| Manfiy qoldiq yo'q | ✅ |

## 4. CRUD operatsiyalari  ·  7/7

| Tekshiruv | Natija |
|---|---|
| Mahsulotlarni o'qish | ✅ |
| Sahifalash meta ma'lumoti | ✅ |
| Mijoz yaratish | ✅ |
| Mijozni tahrirlash | ✅ |
| Tahrir bazada saqlandi | ✅ |
| Mijozni o'chirish | ✅ |
| O'chirish bazada aks etdi | ✅ |

## 5. Biznes-qoidalar  ·  11/11

| Tekshiruv | Natija |
|---|---|
| Qoldiqdan ko'p sotuv rad etiladi | ✅ |
| Xato xabari o'zbekcha | ✅ |
| Rad etilganda qoldiq o'zgarmadi (tranzaksiya bekor) | ✅ |
| Sotuv yaratildi | ✅ |
| Jami = oraliq − chegirma | ✅ |
| To'lov holati QISMAN | ✅ |
| Qoldiq 3 taga kamaydi | ✅ |
| CHIQIM harakati yozildi | ✅ |
| Sotuvni bekor qilish | ✅ |
| Bekor qilinganda qoldiq qaytarildi | ✅ |
| Izchillik buzilmadi | ✅ |

## 6. Rolli ruxsat  ·  3/3

| Tekshiruv | Natija |
|---|---|
| SOTUVCHI foydalanuvchilarni ko'ra olmaydi | ✅ |
| SOTUVCHI hisobotlarga kira olmaydi | ✅ |
| SOTUVCHI mahsulotlarni ko'ra oladi | ✅ |

## 7. Hisobotlar izchilligi  ·  3/3

| Tekshiruv | Natija |
|---|---|
| KPI va ro'yxat bir xil sonni beradi | ✅ |
| Top mahsulotlar jami tushumdan oshmaydi | ✅ |
| Top mijozlar jami tushumdan oshmaydi | ✅ |

---

## Qo'shimcha tekshiruvlar

| Tekshiruv | Usul | Natija |
|---|---|---|
| Backend unit testlar | `npm test` (03-backend) | 43/43 ✅ |
| Backend lint | `npm run lint` | 0 ogohlantirish ✅ |
| Backend e2e testlar | `npm run test:e2e` | 14/14 ✅ |
| Frontend unit testlar | `npm test` (02-frontend) | 29/29 ✅ |
| Frontend build | `npm run build` | xatosiz ✅ |
| Frontend lint | `npm run lint` | 0 ogohlantirish ✅ |
| Brauzerda sotuv yaratish | qo'lda, Chrome | `SOT-2026-000097` bazada ✅ |
| Qoldiq yetmasa | brauzerda 50 ta sotishga urinish | 409 + o'zbekcha xabar, savat saqlanib qoldi ✅ |

**Jami:** 37 integratsiya + 86 avtomatik test = **123 ta tekshiruv**.

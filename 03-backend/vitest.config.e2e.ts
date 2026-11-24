import { defineConfig } from 'vitest/config';

/**
 * NUQSON (2026-11-23 hodisasi) — e2e testlar HAQIQIY bazaga yozib yubordi.
 *
 * `npm run test:e2e` skripti `DB_NAME` ni O'ZI o'rnatmaydi: to'g'ri ishlashi
 * uchun chaqiruvchi `DB_NAME=binokor_test npm run test:e2e` deb yozishi
 * SHART edi (`tekshiruvlar.sh:283` aynan shunday qiladi). Kimdir (yoki
 * biror avtomatik vosita) buni unutib oddiy `npm run test:e2e` yursa,
 * `.env` dagi `DB_NAME=binokor_db` kuchga kiradi va BUTUN e2e to'plami
 * ishlab turgan do'kon bazasiga yozadi. 2026-11-23 da aynan shu sodir
 * bo'ldi: `binokor_db` ga 168 ta "E2E ..." mahsuloti, 63 ta mijoz, 111 ta
 * sotuv va 12 ta soxta do'kon tushdi (seed ma'lumoti o'chmagan, lekin
 * `tekshiruvlar.sh` ning invariant darvozasi shundan beri qizil).
 *
 * Himoya shu yerda — konfiguratsiyaning O'ZIDA, chunki bu yagona joy
 * HAR QANDAY chaqiruv usuli (npm skript, to'g'ridan-to'g'ri `vitest`,
 * IDE, CI) uchun ishlaydi. Hujjatdagi ogohlantirish yetarli emasligini
 * bu hodisaning o'zi isbotladi.
 */
const soralganBaza = process.env.DB_NAME;
if (!soralganBaza) {
  // Eng keng tarqalgan xato — `DB_NAME` umuman berilmagan. Jim `.env` ga
  // tushib ketish o'rniga xavfsiz standartni MAJBURAN o'rnatamiz.
  process.env.DB_NAME = 'binokor_test';
} else if (!/test/i.test(soralganBaza)) {
  // Ataylab test bo'lmagan bazaga ko'rsatilgan — bu deyarli har doim
  // xato, shuning uchun jim tuzatmaymiz, balki ochiq rad etamiz.
  throw new Error(
    `e2e testlar FAQAT test bazasida yuritiladi. DB_NAME='${soralganBaza}' ` +
    "berilgan — nomida 'test' bo'lishi shart (masalan `DB_NAME=binokor_test npm run test:e2e`).",
  );
}

export default defineConfig({
  resolve: { tsconfigPaths: true },
  test: {
    globals: true,
    root: './',
    include: ['**/*.e2e-spec.ts'],
    // Qo'shimcha (7-band, soha mutaxassisi/manager topshirig'i) — barcha
    // *.e2e-spec.ts fayllari BIR XIL `binokor_test` bazasiga ulanadi, har
    // biri O'Z NestJS ilova nusxasini (va DB ulanish poolini) yaratadi.
    // Fayllar PARALLEL yuritilganda (standart Vitest xulq-atvori) bir nechta
    // ilova nusxasi bir vaqtda bir xil jadvallarga (`products`, `users`, ...)
    // yozadi — bu HOLAT.md da qayd etilgan ⚠️ "e2e testlar o'zaro ta'siri"
    // flaky muammosining ASL SABABI (ba'zan "409 Conflict"/"401
    // Unauthorized" kabi tasodifiy xatolar, fixture nomlari noyob bo'lishiga
    // qaramasdan). `fileParallelism: false` — fayllarni KETMA-KET yuritadi
    // (HOLAT.md o'zi taklif qilgan ikkinchi yechim), shu bilan asl sabab
    // (poyga holati) yo'qoladi — retry/skip bilan yashirish EMAS.
    fileParallelism: false,
  },
});

import { defineConfig } from 'vitest/config';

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

/**
 * PostgreSQL ENUM tiplari — brief 4-bo'lim oxiridagi ro'yxatga AYNAN mos.
 *
 * Qiymatlar o'zbekcha, chunki ular foydalanuvchiga ko'rinadigan holatlar va
 * frontend ham aynan shu satrlar bilan ishlaydi (`src/shared/types/domain.ts`).
 */

/**
 * A.4 (ACCEPTANCE-2.md) — `SUPERADMIN` 5-qiymat sifatida MAVJUD enumga
 * qo'shiladi, ALOHIDA jadval/login-realm EMAS. Sabab: `RolesGuard`
 * (`roles.guard.ts`) oddiy `required.includes(user.role)` tekshiruvi —
 * SUPERADMIN shu enumning bir qiymati bo'lgani uchun, `@Roles(ADMIN,
 * MENEJER)` bilan belgilangan 30+ MAVJUD endpoint uni HECH QANDAY qo'shimcha
 * kod o'zgarishisiz AVTOMATIK rad etadi (ro'yxatda yo'q) — aynan talab
 * qilingan "ustun, lekin do'kon ichiga aralashmaydi" xususiyati.
 * `user_stores`da SUPERADMIN uchun NOLTA qator yaratiladi (PRM/A.4) — shu
 * bilan "do'konlardan tashqarida" tabiiy ta'minlanadi.
 */
export enum UserRole {
  ADMIN = 'ADMIN',
  MENEJER = 'MENEJER',
  OMBORCHI = 'OMBORCHI',
  SOTUVCHI = 'SOTUVCHI',
  SUPERADMIN = 'SUPERADMIN',
}

export enum MovementType {
  KIRIM = 'KIRIM',
  CHIQIM = 'CHIQIM',
  KORREKSIYA = 'KORREKSIYA',
}

export enum CustomerType {
  JISMONIY = 'JISMONIY',
  YURIDIK = 'YURIDIK',
}

export enum OrderStatus {
  YANGI = 'YANGI',
  TASDIQLANGAN = 'TASDIQLANGAN',
  YETKAZILGAN = 'YETKAZILGAN',
  BEKOR_QILINGAN = 'BEKOR_QILINGAN',
}

export enum PaymentStatus {
  TOLANMAGAN = 'TOLANMAGAN',
  QISMAN = 'QISMAN',
  TOLANGAN = 'TOLANGAN',
}

export enum PaymentMethod {
  NAQD = 'NAQD',
  PLASTIK = 'PLASTIK',
  OTKAZMA = 'OTKAZMA',
}

/**
 * Ombor harakatining manbasi — qaysi hujjatdan kelib chiqqani.
 *
 * `TRANSFER` — RET-06: filiallararo ko'chirish (`warehouse_transfers`)
 * natijasida yozilgan CHIQIM/KIRIM harakatlari.
 */
export enum MovementReference {
  ORDER = 'ORDER',
  SUPPLY = 'SUPPLY',
  MANUAL = 'MANUAL',
  TRANSFER = 'TRANSFER',
}

/** RET-05 — ta'minotchi fakturasi holati. `YOPILGAN` faqat to'liq to'langanda. */
export enum SupplyStatus {
  OCHIQ = 'OCHIQ',
  YOPILGAN = 'YOPILGAN',
}

/**
 * RET-06 — filiallararo ko'chirish holati.
 *
 * `YUBORILDI` — yuborilgan payt (tovar hali yo'lda); kod darajasida bu
 * holat "yo'lda" bilan sinonim — qabul qilish/bekor qilish shu holatdagi
 * yozuvga qo'llanadi (pastga, `WarehouseTransfersService` izohiga qarang).
 */
export enum TransferStatus {
  YUBORILDI = 'YUBORILDI',
  YOLDA = 'YOLDA',
  QABUL_QILINDI = 'QABUL_QILINDI',
  BEKOR_QILINGAN = 'BEKOR_QILINGAN',
}

/**
 * RET-02 — mijoz narx toifasi (ACCEPTANCE.md, D-bo'lim). `customers.price_type`
 * va `product_prices.price_type` shu qiymatlardan foydalanadi. PG ENUM emas,
 * VARCHAR+CHECK (`customer.entity.ts`/`product-price.entity.ts`dagi izohga qarang) —
 * `SupplyStatus`/`is_anonymized` kabi qo'shimcha maydonlar bilan bir xil uslub.
 */
export enum PriceType {
  CHAKANA = 'CHAKANA',
  USTA = 'USTA',
  ULGURJI = 'ULGURJI',
}

/**
 * RET-08 — to'lov yozuvi turi. `TOLOV` — mijozdan olingan pul (standart,
 * orqaga moslik uchun default); `QAYTARISH` — sotuv bekor qilinganda
 * kassadan qaytarilgan pul (`amount` ikkisida ham MUSBAT — mavjud
 * `CHECK(amount>0)` buzilmaydi, `ReportsService` ayirib hisoblaydi).
 */
export enum PaymentType {
  TOLOV = 'TOLOV',
  QAYTARISH = 'QAYTARISH',
}

/**
 * POS-05 (ACCEPTANCE.md, E-bo'lim) — sotuvning fiskal (onlayn-NKM) holati.
 * Mavjud `orders` jadvaliga ALTER bilan qo'shilgan ustun (`20-fiscal.sql`)
 * — shuning uchun native PG ENUM emas, VARCHAR+CHECK (`PriceType`/
 * `PaymentType` bilan bir xil uslub).
 *
 * `SOZLANMAGAN` — fiskal operator ulanmagan (standart, `NullFiscalAdapter`).
 * `KUTILMOQDA` — operatorga so'rov yuborildi, javob kelmadi/timeout (qayta
 * urinish mumkin). `MUVAFFAQIYATLI` — fiskal chek olingan. `XATOLIK` —
 * operator rad etdi (vaqtinchalik emas). Hech qachon `NullFiscalAdapter`
 * `MUVAFFAQIYATLI` qaytarmaydi (BRIEF.md 6-qoida).
 */
export enum FiscalStatus {
  SOZLANMAGAN = 'SOZLANMAGAN',
  KUTILMOQDA = 'KUTILMOQDA',
  MUVAFFAQIYATLI = 'MUVAFFAQIYATLI',
  XATOLIK = 'XATOLIK',
  /**
   * E1 (ACCEPTANCE.md POS-05 "fon-job qayta urinishi") — `fiscal:retry`
   * fon-job skripti (`src/database/fiscal-retry.ts`) belgilangan chegaradan
   * (`FISCAL_MAX_BACKGROUND_RETRIES`) ko'p marta urinib, hamon
   * `MUVAFFAQIYATLI`ga erisha olmagan sotuvni shu ALOHIDA holatga
   * o'tkazadi — `XATOLIK` (operator ANIQ rad etgan) bilan ARALASHTIRILMAYDI,
   * bu "qancha urinsak ham javob kelmadi, qo'lda tekshirish kerak" degani.
   */
  URINISH_TUGADI = 'URINISH_TUGADI',
}

/** POS-05 — `FISCAL_ENFORCEMENT` konfiguratsiyasining 3 bosqichi (`config/configuration.ts`). */
export enum FiscalEnforcement {
  OFF = 'OFF',
  WARN = 'WARN',
  BLOCK = 'BLOCK',
}

/**
 * D3 — RET-06 bilan bog'liq "yetkazishga tayinlash" holati
 * (ACCEPTANCE.md, D-bo'lim izohi: omborchi-yetkazish ziddiyati).
 * `orders.status` (YANGI/TASDIQLANGAN/...) bilan ARALASHTIRILMAYDI — bu
 * mutlaqo alohida, yetkazuvchi xodimning ish jarayoni uchun maydon.
 *
 * `TAYINLANMAGAN` — hali hech kim tayinlanmagan (standart).
 * `TAYINLANDI` — yetkazuvchi tayinlangan, hali yetkazilmagan (shu holatda
 * tayinlangan OMBORCHI mijoz manzili/telefonini ko'radi).
 * `YETKAZILDI` — yetkazuvchining o'zi yakunlagan (shundan keyin PII
 * istisnosi yopiladi).
 */
export enum DeliveryStatus {
  TAYINLANMAGAN = 'TAYINLANMAGAN',
  TAYINLANDI = 'TAYINLANDI',
  YETKAZILDI = 'YETKAZILDI',
}

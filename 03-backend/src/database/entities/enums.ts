/**
 * PostgreSQL ENUM tiplari — brief 4-bo'lim oxiridagi ro'yxatga AYNAN mos.
 *
 * Qiymatlar o'zbekcha, chunki ular foydalanuvchiga ko'rinadigan holatlar va
 * frontend ham aynan shu satrlar bilan ishlaydi (`src/shared/types/domain.ts`).
 */

export enum UserRole {
  ADMIN = 'ADMIN',
  MENEJER = 'MENEJER',
  OMBORCHI = 'OMBORCHI',
  SOTUVCHI = 'SOTUVCHI',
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

/** Ombor harakatining manbasi — qaysi hujjatdan kelib chiqqani. */
export enum MovementReference {
  ORDER = 'ORDER',
  SUPPLY = 'SUPPLY',
  MANUAL = 'MANUAL',
}

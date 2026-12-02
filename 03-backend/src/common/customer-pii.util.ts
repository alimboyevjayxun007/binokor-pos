import { UserRole } from '../database/entities/enums.js';

/**
 * PII niqoblash qoidalari (ACCEPTANCE.md, B-bo'lim) — mijozning aloqa
 * ma'lumotini (`phone`) kim ko'ra olishi haqidagi YAGONA qoida.
 *
 * `CustomersService` (`/customers*`) ichida bu qoida to'g'ri yozilgan edi,
 * lekin mijoz sotuv ichida ko'ringanda (`OrdersService.pickCustomer`,
 * `ReportsService` dashboard `recent_orders`) alohida, niqoblanmagan nusxada
 * takrorlanib qolgan edi — xuddi `canSeePurchasePrice` uchun bo'lgani kabi,
 * endi UCHTASI ham shu funksiyadan foydalanadi, bitta joyda tuzatish
 * yetarli bo'lsin uchun.
 */
export function canSeeCustomerContact(role: UserRole): boolean {
  return role !== UserRole.OMBORCHI;
}

/**
 * D3 — RET-06 bilan bog'liq KONTEKSTLI istisno (ACCEPTANCE.md, D-bo'lim
 * izohi: "omborchi-yetkazish ziddiyati"). Umumiy qoida
 * (`canSeeCustomerContact`) O'ZGARTIRILMAYDI — bu tor qamrovli, faqat
 * `OrdersService` bitta buyurtma tafsilotini qurayotganda ishlatiladigan
 * qo'shimcha funksiya.
 *
 * OMBORCHI odatda mijoz manzili/telefonini ko'rmaydi, LEKIN aynan shu
 * sotuvni yetkazish uchun unga tayinlangan bo'lsa va yetkazish hali
 * yakunlanmagan bo'lsa — vaqtincha ochiladi (haydovchiga yetkazish uchun
 * zarur). `isAssignedUnfinishedDelivery` chaqiruvchi tomonidan
 * hisoblanadi: `order.delivery_user_id === currentUser.id &&
 * order.delivery_status !== DeliveryStatus.YETKAZILDI`.
 *
 * Ro'yxatda (`GET /orders`) va boshqa barcha holatlarda bu funksiya
 * chaqirilmaydi — PII hamon yashirin qoladi.
 */
export function canSeeCustomerContactForDelivery(
  role: UserRole,
  isAssignedUnfinishedDelivery: boolean,
): boolean {
  return canSeeCustomerContact(role) || isAssignedUnfinishedDelivery;
}

/**
 * Customer data embedded in other responses (orders, dashboard, sales report)
 * follows the caller's `customers.read` permission: once it is revoked, those
 * endpoints must not keep exposing what `/customers` no longer shows. Role
 * masking above still applies on top of this.
 */
export function holdsCustomersRead(permissions: readonly string[] | undefined): boolean {
  return permissions?.includes('customers.read') ?? false;
}

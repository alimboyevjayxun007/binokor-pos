import { UserRole } from '../database/entities/enums.js';

/**
 * Dashboard moliyaviy KPI'larini (oylik aylanma, umumiy to'lanmagan qarz)
 * kim ko'ra olishi haqidagi YAGONA qoida (ACCEPTANCE.md, B-bo'lim — "/
 * moliyaviy KPI (aylanma, foyda)" qatori: OMBORCHI uchun ❌).
 *
 * Ilgari bu qoida FAQAT `DashboardPage.tsx`da (`canSeeRevenueKpi`/
 * `canSeeDebtKpi`) — ya'ni UI darajasida — qo'llanilardi. `GET
 * /reports/dashboard` esa bu maydonlarni BARCHA rolga (shu jumladan
 * OMBORCHI) qaytarardi — tarmoq panelini ochib ko'rgan OMBORCHI do'konning
 * oylik aylanmasi va umumiy qarzini bemalol o'qiy olardi. UI'da yashirish
 * himoya emas — xuddi `canSeePurchasePrice`/`canSeeCustomerContact` kabi,
 * niqoblash JAVOB shakllantirish darajasida (`ReportsService.dashboard`)
 * bo'lishi shart.
 */
export function canSeeFinancialKpi(role: UserRole): boolean {
  return role !== UserRole.OMBORCHI;
}

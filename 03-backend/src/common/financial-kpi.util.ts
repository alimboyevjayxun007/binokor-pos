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

/**
 * ADR-12 — OMBORCHI sees no money anywhere (prices, amounts, sums, payments).
 * Same rule as `canSeeFinancialKpi`, named for the field-level masking so the
 * call sites read as what they hide. Masked fields are OMITTED, not nulled.
 */
export function canSeeMoney(role: UserRole): boolean {
  return canSeeFinancialKpi(role);
}

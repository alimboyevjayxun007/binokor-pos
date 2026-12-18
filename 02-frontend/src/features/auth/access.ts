/**
 * What each section needs. The router and the sidebar read the same rules, so a
 * link is visible exactly when its page opens. Each rule uses the codes of the
 * endpoints the page depends on, picked so that the default role matrix gives
 * the same result as the former role lists.
 */
import type { User } from '@/shared/types/domain';
import type { PermissionCode } from '@/shared/types/permissions';
import { can } from './permissions';

export interface AccessRule {
  /** Every code is required. */
  allOf?: PermissionCode[];
  /** At least one code is required. */
  anyOf?: PermissionCode[];
  /**
   * Role check kept on purpose: SUPERADMIN holds `audit_logs.read` for its own
   * panel, but never had the store-level page.
   */
  excludeSuperadmin?: boolean;
}

export const ACCESS = {
  dashboard: { allOf: ['reports.dashboard'] },
  orders: { allOf: ['orders.read'] },
  newOrder: { allOf: ['orders.create'] },
  cashShifts: { anyOf: ['cash_shifts.current.read', 'cash_shifts.read'] },
  // ADR-13: sellers may read registers (for the shift form), but the settings
  // page is for managers, so it also needs the shift history code.
  cashRegisters: { allOf: ['cash_registers.read', 'cash_shifts.read'] },
  customers: { allOf: ['customers.read'] },
  products: { allOf: ['products.read'] },
  stock: { allOf: ['stock.read'] },
  movements: { allOf: ['stock_movements.read'] },
  transfers: { allOf: ['warehouse_transfers.manage'] },
  reports: { allOf: ['reports.sales'] },
  // ADR-17: ABC analysis has its own code; managers hold it by default.
  abcReport: { allOf: ['reports.abc'] },
  // `categories.read` alone is open to every role; the page was managers only.
  categories: { allOf: ['categories.read', 'categories.manage'] },
  suppliers: { allOf: ['suppliers.read'] },
  users: { allOf: ['users.manage'] },
  auditLogs: { allOf: ['audit_logs.read'], excludeSuperadmin: true },
  // ADR-15/16: store subscription page and the superadmin tariff screens.
  subscription: { allOf: ['subscription.read'] },
  tariffs: { allOf: ['platform.tariffs.manage'] },
  subscriptions: { allOf: ['platform.subscriptions.manage'] },
} satisfies Record<string, AccessRule>;

/** Landing candidates, in sidebar order. */
const SECTIONS: [string, AccessRule][] = [
  ['/', ACCESS.dashboard],
  ['/orders', ACCESS.orders],
  ['/cash-shifts', ACCESS.cashShifts],
  ['/customers', ACCESS.customers],
  ['/products', ACCESS.products],
  ['/warehouse', ACCESS.stock],
  ['/warehouse/movements', ACCESS.movements],
  ['/warehouse/transfers', ACCESS.transfers],
  ['/reports', ACCESS.reports],
  ['/reports/abc', ACCESS.abcReport],
  ['/categories', ACCESS.categories],
  ['/suppliers', ACCESS.suppliers],
  ['/users', ACCESS.users],
  ['/cash-registers', ACCESS.cashRegisters],
  ['/audit-logs', ACCESS.auditLogs],
];

/** The first page the user can open; the profile is open to everyone. */
export function homePath(user: User | null): string {
  if (user?.role === 'SUPERADMIN') return '/superadmin';
  return SECTIONS.find(([, rule]) => hasAccess(user, rule))?.[0] ?? '/profile';
}

export function hasAccess(user: User | null, rule: AccessRule): boolean {
  if (!user) return false;
  if (rule.excludeSuperadmin && user.role === 'SUPERADMIN') return false;
  const has = (code: PermissionCode) => can(user, code);
  return (rule.allOf?.every(has) ?? true) && (rule.anyOf?.some(has) ?? true);
}

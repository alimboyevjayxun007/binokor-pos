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
  customers: { allOf: ['customers.read'] },
  products: { allOf: ['products.read'] },
  stock: { allOf: ['stock.read'] },
  movements: { allOf: ['stock_movements.read'] },
  transfers: { allOf: ['warehouse_transfers.manage'] },
  reports: { allOf: ['reports.sales'] },
  // `categories.read` alone is open to every role; the page was managers only.
  categories: { allOf: ['categories.read', 'categories.manage'] },
  suppliers: { allOf: ['suppliers.read'] },
  users: { allOf: ['users.manage'] },
  auditLogs: { allOf: ['audit_logs.read'], excludeSuperadmin: true },
} satisfies Record<string, AccessRule>;

export function hasAccess(user: User | null, rule: AccessRule): boolean {
  if (!user) return false;
  if (rule.excludeSuperadmin && user.role === 'SUPERADMIN') return false;
  const has = (code: PermissionCode) => can(user, code);
  return (rule.allOf?.every(has) ?? true) && (rule.anyOf?.some(has) ?? true);
}

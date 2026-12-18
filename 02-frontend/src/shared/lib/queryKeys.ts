/**
 * TanStack Query kalitlari — bitta joyda saqlanadi, shunda keshni bekor qilish
 * (invalidate) paytida kalit nomini xato yozib qo'yish ehtimoli yo'qoladi.
 */
import type { ListParams } from './api';

export const qk = {
  auth: { me: () => ['auth', 'me'] as const },

  products: {
    all: () => ['products'] as const,
    list: (params: ListParams) => ['products', 'list', params] as const,
    one: (id: number) => ['products', 'one', id] as const,
    lowStock: () => ['products', 'low-stock'] as const,
    lowStockList: (limit: number) => ['products', 'low-stock', 'list', limit] as const,
  },
  categories: {
    all: () => ['categories'] as const,
    list: (params?: ListParams) => ['categories', 'list', params ?? {}] as const,
  },
  units: { all: () => ['units'] as const },
  suppliers: {
    all: () => ['suppliers'] as const,
    list: (params?: ListParams) => ['suppliers', 'list', params ?? {}] as const,
    one: (id: number) => ['suppliers', 'one', id] as const,
    statement: (id: number, params?: ListParams) => ['suppliers', 'statement', id, params ?? {}] as const,
  },
  warehouses: {
    all: () => ['warehouses'] as const,
    list: (params?: ListParams) => ['warehouses', 'list', params ?? {}] as const,
  },
  supplies: {
    all: () => ['supplies'] as const,
    list: (params?: ListParams) => ['supplies', 'list', params ?? {}] as const,
    one: (id: number) => ['supplies', 'one', id] as const,
  },
  warehouseTransfers: {
    all: () => ['warehouse-transfers'] as const,
    list: (params?: ListParams) => ['warehouse-transfers', 'list', params ?? {}] as const,
    one: (id: number) => ['warehouse-transfers', 'one', id] as const,
  },
  stock: {
    all: () => ['stock'] as const,
    list: (params: ListParams) => ['stock', 'list', params] as const,
  },
  movements: {
    all: () => ['stock-movements'] as const,
    list: (params: ListParams) => ['stock-movements', 'list', params] as const,
  },
  customers: {
    all: () => ['customers'] as const,
    list: (params: ListParams) => ['customers', 'list', params] as const,
    one: (id: number) => ['customers', 'one', id] as const,
  },
  orders: {
    all: () => ['orders'] as const,
    list: (params: ListParams) => ['orders', 'list', params] as const,
    one: (id: number) => ['orders', 'one', id] as const,
    // D3 — yetkazishga tayinlash dropdown'i uchun nomzodlar ro'yxati.
    deliveryCandidates: () => ['orders', 'delivery-candidates'] as const,
  },
  users: {
    all: () => ['users'] as const,
    list: (params: ListParams) => ['users', 'list', params] as const,
  },
  reports: {
    dashboard: () => ['reports', 'dashboard'] as const,
    salesChart: (range: string) => ['reports', 'sales-chart', range] as const,
    abc: (params: Record<string, unknown>) => ['reports', 'abc', params] as const,
    sales: (params?: ListParams) => ['reports', 'sales', params ?? {}] as const,
  },
  auditLogs: {
    all: () => ['audit-logs'] as const,
    list: (params?: ListParams) => ['audit-logs', 'list', params ?? {}] as const,
  },
  // POS-05 (ACCEPTANCE.md, E-bo'lim) — fiskal holat (alohida modul, `orders`
  // kalitidan ATAYLAB mustaqil — D3 `orders` kesimini kengaytirmoqda).
  fiscal: {
    status: (orderId: number) => ['fiscal', 'status', orderId] as const,
    // E1 (ACCEPTANCE.md POS-05, 48 soatlik offlayn-urinish oynasi).
    offlineWarnings: () => ['fiscal', 'offline-warnings'] as const,
  },
  // POS-03 — kassa smenasi.
  cashShifts: {
    all: () => ['cash-shifts'] as const,
    list: (params?: ListParams) => ['cash-shifts', 'list', params ?? {}] as const,
    current: (warehouseId: number, cashRegisterId?: number) =>
      ['cash-shifts', 'current', warehouseId, cashRegisterId ?? null] as const,
  },
  // ADR-13 — cash registers and the store requisites.
  cashRegisters: {
    all: () => ['cash-registers'] as const,
    list: (params?: ListParams) => ['cash-registers', 'list', params ?? {}] as const,
  },
  storeRequisites: () => ['store', 'requisites'] as const,
  // DE-FIX band 1 (POS-02) — chek rekvizitlari (`GET /config/receipt`).
  config: {
    all: () => ['config'] as const,
    receipt: (cashRegisterId?: number) => ['config', 'receipt', cashRegisterId ?? null] as const,
  },
  // SA-01..SA-10 (SA-PANEL-SPEC.md) — superadmin paneli.
  superadminStores: {
    all: () => ['superadmin', 'stores'] as const,
    list: (params?: ListParams) => ['superadmin', 'stores', 'list', params ?? {}] as const,
    one: (id: number) => ['superadmin', 'stores', 'one', id] as const,
  },
  superadminUsers: {
    all: () => ['superadmin', 'users'] as const,
    list: (params?: ListParams) => ['superadmin', 'users', 'list', params ?? {}] as const,
    one: (id: number) => ['superadmin', 'users', 'one', id] as const,
    stores: (id: number) => ['superadmin', 'users', id, 'stores'] as const,
    permissions: (id: number) => ['superadmin', 'users', id, 'permissions'] as const,
  },
  superadminPermissions: {
    catalog: () => ['superadmin', 'permissions'] as const,
  },
  superadminAudit: {
    list: (params?: ListParams) => ['superadmin', 'audit', 'list', params ?? {}] as const,
  },
  // ADR-15/16 — subscription and tariffs.
  subscription: {
    all: () => ['subscription'] as const,
    current: () => ['subscription', 'current'] as const,
    tariffs: () => ['subscription', 'tariffs'] as const,
    invoices: (params?: ListParams) => ['subscription', 'invoices', params ?? {}] as const,
  },
  superadminTariffs: {
    all: () => ['superadmin', 'tariffs'] as const,
    list: (params?: ListParams) => ['superadmin', 'tariffs', 'list', params ?? {}] as const,
  },
  superadminSubscriptions: {
    all: () => ['superadmin', 'subscriptions'] as const,
    list: (params?: ListParams) => ['superadmin', 'subscriptions', 'list', params ?? {}] as const,
    store: (id: number) => ['superadmin', 'subscriptions', 'store', id] as const,
  },
  superadminPayments: {
    list: (params?: ListParams) => ['superadmin', 'payments', 'list', params ?? {}] as const,
  },
} as const;

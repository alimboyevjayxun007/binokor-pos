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
  },
  categories: {
    all: () => ['categories'] as const,
    list: (params?: ListParams) => ['categories', 'list', params ?? {}] as const,
  },
  units: { all: () => ['units'] as const },
  suppliers: {
    all: () => ['suppliers'] as const,
    list: (params?: ListParams) => ['suppliers', 'list', params ?? {}] as const,
  },
  warehouses: {
    all: () => ['warehouses'] as const,
    list: (params?: ListParams) => ['warehouses', 'list', params ?? {}] as const,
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
  },
  users: {
    all: () => ['users'] as const,
    list: (params: ListParams) => ['users', 'list', params] as const,
  },
  reports: {
    dashboard: () => ['reports', 'dashboard'] as const,
    sales: (params?: ListParams) => ['reports', 'sales', params ?? {}] as const,
  },
} as const;

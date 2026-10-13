/**
 * Toast bildirishnomalari uchun holat.
 *
 * Komponentdan ALOHIDA faylda turadi: `toast` — oddiy obyekt, komponent emas,
 * va uni komponent fayliga qo'shib qo'yish Fast Refresh ni buzadi hamda
 * React tooling'i uchun chalkashlik tug'diradi.
 *
 * Ishlatish: `toast.success("Saqlandi")` — istalgan joydan, hook kerak emas.
 */
import { create } from 'zustand';

export type ToastTone = 'success' | 'warning' | 'danger' | 'info';

export interface ToastItem {
  id: number;
  tone: ToastTone;
  title: string;
  description?: string;
}

interface ToastState {
  items: ToastItem[];
  push: (toast: Omit<ToastItem, 'id'>) => void;
  dismiss: (id: number) => void;
}

export const useToastStore = create<ToastState>((set) => ({
  items: [],
  push: (toast) => set((s) => ({ items: [...s.items, { ...toast, id: Date.now() + Math.random() }] })),
  dismiss: (id) => set((s) => ({ items: s.items.filter((t) => t.id !== id) })),
}));

export const toast = {
  success: (title: string, description?: string) => useToastStore.getState().push({ tone: 'success', title, description }),
  warning: (title: string, description?: string) => useToastStore.getState().push({ tone: 'warning', title, description }),
  error: (title: string, description?: string) => useToastStore.getState().push({ tone: 'danger', title, description }),
  info: (title: string, description?: string) => useToastStore.getState().push({ tone: 'info', title, description }),
};

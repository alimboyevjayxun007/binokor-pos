/**
 * Autentifikatsiya holati.
 *
 * Tokenlar `localStorage` da (`tokenStore`), foydalanuvchi obyekti esa shu
 * store'da saqlanadi. Sahifa yangilanganda token bo'lsa `/auth/me` orqali
 * foydalanuvchi qayta yuklanadi.
 */
import { create } from 'zustand';
import { getItem, postItem, tokenStore } from '@/shared/lib/api';
import type { AuthResponse, User, UserRole } from '@/shared/types/domain';

interface AuthState {
  user: User | null;
  /** Boshlang'ich tekshiruv tugaganini bildiradi — undan oldin marshrutni hal qilmaymiz */
  initialized: boolean;
  login: (email: string, password: string) => Promise<void>;
  register: (payload: RegisterPayload) => Promise<void>;
  logout: () => Promise<void>;
  restore: () => Promise<void>;
  setUser: (user: User) => void;
}

export interface RegisterPayload {
  full_name: string;
  email: string;
  phone?: string;
  password: string;
  role: UserRole;
}

export const useAuth = create<AuthState>((set) => ({
  user: null,
  initialized: false,

  async login(email, password) {
    const res = await postItem<AuthResponse>('/auth/login', { email, password });
    tokenStore.set(res.access_token, res.refresh_token);
    set({ user: res.user, initialized: true });
  },

  async register(payload) {
    const res = await postItem<AuthResponse>('/auth/register', payload);
    tokenStore.set(res.access_token, res.refresh_token);
    set({ user: res.user, initialized: true });
  },

  async logout() {
    try {
      await postItem('/auth/logout');
    } catch {
      // Server javob bermasa ham mahalliy sessiyani tozalaymiz
    }
    tokenStore.clear();
    set({ user: null });
  },

  async restore() {
    if (!tokenStore.get()) {
      set({ initialized: true });
      return;
    }
    try {
      const user = await getItem<User>('/auth/me');
      set({ user, initialized: true });
    } catch {
      tokenStore.clear();
      set({ user: null, initialized: true });
    }
  },

  setUser: (user) => set({ user }),
}));

/** Rolga asoslangan ruxsat tekshiruvi. */
export function hasRole(user: User | null, ...roles: UserRole[]): boolean {
  return !!user && roles.includes(user.role);
}

/** ADMIN va MENEJER — boshqaruv huquqiga ega rollar. */
export const isManager = (user: User | null) => hasRole(user, 'ADMIN', 'MENEJER');
export const isAdmin = (user: User | null) => hasRole(user, 'ADMIN');
/** Ombor amallari — ADMIN, MENEJER va OMBORCHI. */
export const canManageStock = (user: User | null) => hasRole(user, 'ADMIN', 'MENEJER', 'OMBORCHI');

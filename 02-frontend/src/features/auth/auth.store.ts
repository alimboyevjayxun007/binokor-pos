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
  register: (payload: RegisterPayload) => Promise<RegisterResult>;
  logout: () => Promise<void>;
  restore: () => Promise<void>;
  setUser: (user: User) => void;
}

/**
 * SEC-01 — `role` MAYDONI YO'Q: ochiq ro'yxatdan o'tishda rol tanlash
 * privilege escalation teshigi edi (`{"role":"ADMIN"}`). Backend `role`ni
 * butunlay rad etadi (`forbidNonWhitelisted`, 400), shuning uchun uni bu
 * yerdan yuborish ham noto'g'ri — forma endi rol so'ramaydi.
 */
export interface RegisterPayload {
  full_name: string;
  email: string;
  phone?: string;
  password: string;
}

/**
 * SEC-01 — production'da `POST /auth/register` token QAYTARMAYDI (hisob
 * `is_active=false` bilan yaratiladi, ADMIN tasdiqlashini kutadi).
 * `pending: true` bo'lsa, `user` holati o'rnatilmaydi — chaqiruvchi (sahifa)
 * foydalanuvchini `/login`ga aniq xabar bilan yo'naltirishi kerak.
 */
export type RegisterResult =
  | { pending: false }
  | { pending: true; message: string };

interface PendingRegistrationResponse {
  pending: true;
  message: string;
  user: User;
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
    const res = await postItem<AuthResponse | PendingRegistrationResponse>('/auth/register', payload);
    if ('pending' in res && res.pending) {
      // Token yo'q — mahalliy sessiya holati o'zgarmaydi, foydalanuvchi
      // hali tizimga kirmagan hisoblanadi.
      return { pending: true, message: res.message };
    }
    const authRes = res as AuthResponse;
    tokenStore.set(authRes.access_token, authRes.refresh_token);
    set({ user: authRes.user, initialized: true });
    return { pending: false };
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
/** SEC-04/SEC-05 — sotuv (kassa) amallari: ADMIN, MENEJER, SOTUVCHI. OMBORCHI chiqarib tashlanadi. */
export const canSell = (user: User | null) => hasRole(user, 'ADMIN', 'MENEJER', 'SOTUVCHI');

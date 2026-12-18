/**
 * Autentifikatsiya holati.
 *
 * Tokenlar `localStorage` da (`tokenStore`), foydalanuvchi obyekti esa shu
 * store'da saqlanadi. Sahifa yangilanganda token bo'lsa `/auth/me` orqali
 * foydalanuvchi qayta yuklanadi.
 *
 * The stored user always comes with effective permissions: login, store
 * selection and registration read `/auth/me` before publishing it.
 */
import { create } from 'zustand';
import { getItem, postItem, tokenStore } from '@/shared/lib/api';
import { queryClient } from '@/app/queryClient';
import { onForbidden } from '@/shared/lib/forbidden';
import { toast } from '@/shared/ui/toast.store';
import type {
  AuthResponse, BlockedLoginResponse, PendingStoreSelectionResponse, User, UserRole,
} from '@/shared/types/domain';

interface AuthState {
  user: User | null;
  /** Boshlang'ich tekshiruv tugaganini bildiradi — undan oldin marshrutni hal qilmaymiz */
  initialized: boolean;
  login: (email: string, password: string) => Promise<LoginResult>;
  /** SA-06 — `login()` dan `pending_store_selection` kelgandan keyin, tanlangan do'kon uchun yakuniy token. */
  selectStore: (preAuthToken: string, storeId: number) => Promise<void>;
  register: (payload: RegisterPayload) => Promise<RegisterResult>;
  logout: () => Promise<void>;
  restore: () => Promise<void>;
  setUser: (user: User) => void;
}

/**
 * SA-05/SA-06 (A.5, SA-PANEL-SPEC.md) — `login()` endi UCH xil natija
 * berishi mumkin, `register()`dagi `PendingRegistrationResponse` BILAN
 * BIR XIL uslub (token yo'q bo'lsa — aniq, diskriminatsiyalangan natija,
 * istisno TASHLANMAYDI — bu haqiqiy xato emas, kutilgan oraliq holat).
 */
export type LoginResult =
  | { status: 'ok' }
  | { status: 'blocked'; message: string }
  | {
      status: 'pending_store_selection';
      stores: Array<{ id: number; name: string; is_active?: boolean }>;
      preAuthToken: string;
    };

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

/** A further 403 or window focus within this window does not reload permissions again. */
const REFRESH_COOLDOWN_MS = 10_000;

let sessionId = 0;
let refreshing = false;
let lastRefreshAt = 0;

/** Discards any in-flight permission reload and clears the throttle. */
function startNewSession(): void {
  sessionId += 1;
  refreshing = false;
  lastRefreshAt = 0;
}

/**
 * Saves the tokens and loads the user with permissions. The store is updated
 * only afterwards, so the UI never flashes a "no access" state.
 */
async function openSession({ access_token, refresh_token }: AuthResponse): Promise<User> {
  tokenStore.set(access_token, refresh_token);
  startNewSession();
  try {
    return await getItem<User>('/auth/me');
  } catch (err) {
    tokenStore.clear();
    throw err;
  }
}

export const useAuth = create<AuthState>((set) => ({
  user: null,
  initialized: false,

  async login(email, password) {
    const res = await postItem<AuthResponse | BlockedLoginResponse | PendingStoreSelectionResponse>(
      '/auth/login',
      { email, password },
    );

    // SA-05 — hisob faol, lekin hech qanday do'konga biriktirilmagan.
    // Token YO'Q — mahalliy sessiya holati o'zgarmaydi (`register()`dagi
    // `pending` shoxlanishi bilan BIR XIL g'oya).
    if ('blocked' in res && res.blocked) {
      return { status: 'blocked', message: res.message };
    }

    // SA-06 — 2+ do'konga biriktirilgan: yakuniy token HALI yo'q, LoginPage
    // do'kon tanlash modalini ko'rsatadi (A.5).
    if ('pending_store_selection' in res && res.pending_store_selection) {
      return { status: 'pending_store_selection', stores: res.stores, preAuthToken: res.preauth_token };
    }

    set({ user: await openSession(res as AuthResponse), initialized: true });
    return { status: 'ok' };
  },

  async selectStore(preAuthToken, storeId) {
    const res = await postItem<AuthResponse>('/auth/select-store', {
      preauth_token: preAuthToken,
      store_id: storeId,
    });
    set({ user: await openSession(res), initialized: true });
  },

  async register(payload) {
    const res = await postItem<AuthResponse | PendingRegistrationResponse>('/auth/register', payload);
    if ('pending' in res && res.pending) {
      // Token yo'q — mahalliy sessiya holati o'zgarmaydi, foydalanuvchi
      // hali tizimga kirmagan hisoblanadi.
      return { pending: true, message: res.message };
    }
    set({ user: await openSession(res as AuthResponse), initialized: true });
    return { pending: false };
  },

  async logout() {
    try {
      await postItem('/auth/logout');
    } catch {
      // Server javob bermasa ham mahalliy sessiyani tozalaymiz
    }
    startNewSession();
    tokenStore.clear();
    // Review finding: cached lists of the previous account/store must not show for the next one.
    queryClient.clear();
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

  // `PATCH /auth/me` answers without `permissions` — keep the ones we have.
  setUser: (user) =>
    set((state) => ({
      user: {
        ...user,
        permissions: user.permissions ?? (state.user?.id === user.id ? state.user.permissions : undefined),
      },
    })),
}));

const accessKey = (user: User) => [user.role, ...[...(user.permissions ?? [])].sort()].join();

/**
 * Runs after a 403 and when the window regains focus (a new grant causes no 403):
 * reads `/auth/me` once so the UI catches up with changed permissions. Parallel
 * and rapid repeated triggers share that single request.
 */
async function refreshPermissions(): Promise<void> {
  if (!useAuth.getState().user || refreshing || Date.now() - lastRefreshAt < REFRESH_COOLDOWN_MS) return;
  const session = sessionId;
  refreshing = true;
  try {
    const fresh = await getItem<User>('/auth/me');
    const current = useAuth.getState().user;
    if (session !== sessionId || !current || accessKey(current) === accessKey(fresh)) return;
    useAuth.setState({ user: fresh });
    toast.info("Ruxsatlaringiz o'zgardi", 'Sahifa yangi ruxsatlarga moslab yangilandi.');
  } catch {
    // The request that got the 403 already reports its error; keep the user as is.
  } finally {
    if (session === sessionId) {
      refreshing = false;
      lastRefreshAt = Date.now();
    }
  }
}

onForbidden(() => void refreshPermissions());
window.addEventListener('focus', () => void refreshPermissions());

/** Reloads `/auth/me` into the store (e.g. after a payment lifts the store restriction). */
export async function refreshUser(): Promise<void> {
  const fresh = await getItem<User>('/auth/me');
  if (useAuth.getState().user) useAuth.setState({ user: fresh });
}

export { can } from './permissions';

/**
 * Role checks are only for rules the backend itself decides by role (field-level
 * masking, ownership limits, the superadmin area). Use `can()` for everything else.
 */
export function hasRole(user: User | null, ...roles: UserRole[]): boolean {
  return !!user && roles.includes(user.role);
}

/** ADMIN va MENEJER — boshqaruv huquqiga ega rollar. */
export const isManager = (user: User | null) => hasRole(user, 'ADMIN', 'MENEJER');
export const isAdmin = (user: User | null) => hasRole(user, 'ADMIN');
/** A.4/SA-08 — platforma darajasidagi administrator (do'konlardan tashqarida). */
export const isSuperadmin = (user: User | null) => hasRole(user, 'SUPERADMIN');

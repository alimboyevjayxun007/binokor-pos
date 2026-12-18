/**
 * HTTP mijoz.
 *
 * Javob formati brief 6-bo'limida qat'iy belgilangan:
 *   ro'yxat → { data: T[], meta: {...} }
 *   obyekt  → { data: T }
 *   xato    → { statusCode, message, error, path, timestamp }
 *
 * 2-bosqichda so'rovlarga MSW (mock) javob beradi, 4-bosqichda esa Vite proxy
 * orqali haqiqiy NestJS serveriga ketadi — kodning o'zi o'zgarmaydi.
 */
import axios, { AxiosError, type AxiosInstance, type InternalAxiosRequestConfig } from 'axios';
import { emitForbidden } from './forbidden';
import { emitSubscriptionRequired, isSubscriptionExempt } from './subscriptionRequired';

/**
 * Backend manzili — standart holatda Vite dev-proksi (`vite.config.ts`)
 * orqali nisbiy `/api/v1` yo'li ishlatiladi. `VITE_API_URL` orqali to'liq
 * URL (masalan `https://api.binokor.uz/api/v1`) berish mumkin — bu
 * production buildda backend boshqa domenda/portda bo'lganda kerak bo'ladi.
 */
export const API_BASE_URL = import.meta.env.VITE_API_URL?.trim() || '/api/v1';

/**
 * Haqiqiy "real rejim" belgisi: mock (MSW) FAQAT dev serverida VA
 * `VITE_USE_MOCK=true` bo'lganda yoqiladi. Production build (`vite build`)
 * paytida `import.meta.env.DEV` statik ravishda `false`ga almashtiriladi —
 * shuning uchun quyidagi shart va unga bog'liq `import('./mocks/browser')`
 * (`main.tsx`) prod bundlega umuman TUSHMAYDI (dead-code elimination).
 */
export const IS_MOCK_MODE = import.meta.env.DEV && import.meta.env.VITE_USE_MOCK === 'true';

export interface ListMeta {
  page: number;
  limit: number;
  total: number;
  totalPages: number;
}

export interface ListResponse<T> {
  data: T[];
  meta: ListMeta;
}

export interface ItemResponse<T> {
  data: T;
}

export interface ApiErrorBody {
  statusCode: number;
  message: string | string[];
  error: string;
  path?: string;
  timestamp?: string;
  /** Machine code, e.g. SUBSCRIPTION_REQUIRED, TARIFF_LIMIT_REACHED, PAYME_ERROR. */
  code?: string;
}

/** Ro'yxat endpointlari uchun umumiy so'rov parametrlari (brief 6-bo'lim oxiri) */
export interface ListParams {
  page?: number;
  limit?: number;
  search?: string;
  sortBy?: string;
  sortOrder?: 'ASC' | 'DESC';
  [key: string]: unknown;
}

const TOKEN_KEY = 'binokor.access_token';
const REFRESH_KEY = 'binokor.refresh_token';

export const tokenStore = {
  get: () => localStorage.getItem(TOKEN_KEY),
  getRefresh: () => localStorage.getItem(REFRESH_KEY),
  set(access: string, refresh: string) {
    localStorage.setItem(TOKEN_KEY, access);
    localStorage.setItem(REFRESH_KEY, refresh);
  },
  clear() {
    localStorage.removeItem(TOKEN_KEY);
    localStorage.removeItem(REFRESH_KEY);
  },
};

export const api: AxiosInstance = axios.create({
  baseURL: API_BASE_URL,
  headers: { 'Content-Type': 'application/json' },
});

api.interceptors.request.use((config) => {
  const token = tokenStore.get();
  if (token) config.headers.Authorization = `Bearer ${token}`;
  return config;
});

/** Serverdan kelgan xatoni foydalanuvchi o'qiydigan o'zbekcha matnga aylantiradi. */
export function apiErrorMessage(error: unknown): string {
  if (axios.isAxiosError(error)) {
    const err = error as AxiosError<ApiErrorBody>;
    const message = err.response?.data?.message;
    if (Array.isArray(message)) return message.join('. ');
    if (typeof message === 'string' && message.trim()) return message;
    if (err.code === 'ERR_NETWORK') return "Serverga ulanib bo'lmadi. Internet aloqasini tekshiring.";
    switch (err.response?.status) {
      case 401:
        return 'Sessiya tugadi. Iltimos, qaytadan tizimga kiring.';
      case 403:
        return 'Bu amalni bajarish uchun huquqingiz yetarli emas.';
      case 402:
        return "Obuna muddati tugagan. Davom etish uchun obunani to'lang.";
      case 404:
        return "So'ralgan ma'lumot topilmadi.";
      case 409:
        if (err.response?.data?.code === 'TARIFF_LIMIT_REACHED') {
          return "Tarif limiti to'ldi. Davom etish uchun tarifni yangilang.";
        }
        return "Amalni bajarib bo'lmadi: ma'lumotlar bir-biriga zid.";
      default:
        return "Kutilmagan xatolik yuz berdi. Qaytadan urinib ko'ring.";
    }
  }
  if (error instanceof Error && error.message) return error.message;
  return 'Kutilmagan xatolik yuz berdi.';
}

interface RetryConfig extends InternalAxiosRequestConfig {
  _retry?: boolean;
}

/**
 * Bir vaqtda bir nechta so'rov 401 xatosi olganda, refresh so'rovi faqat bir marta
 * yuborilishi va qolgan barcha so'rovlar shu bitta Promise natijasini kutishi uchun
 * modul darajasida umumiy promise saqlanadi.
 */
let refreshPromise: Promise<string> | null = null;

/** 401 kelganda tokenni yangilash (refresh) yoki kirish sahifasiga yo'naltirish. */
api.interceptors.response.use(
  (response) => response,
  async (error: AxiosError) => {
    const originalRequest = error.config as RetryConfig | undefined;
    const isAuthCall = originalRequest?.url?.includes("/auth/");
    // Review finding: `GET /auth/me` (page reload) must be able to refresh an expired access
    // token. Only the endpoints that issue or drop tokens are exempt from the 401 handling.
    const isTokenCall = /\/auth\/(login|register|refresh|select-store|logout)\b/.test(originalRequest?.url ?? "");

    // Permissions may have changed since login — let the auth store reload them.
    // `/auth/` calls are excluded so that the reload cannot trigger itself.
    if (error.response?.status === 403 && !isAuthCall) emitForbidden();

    // ADR-15/16: a restricted store gets 402 everywhere except auth and subscription calls.
    // Those stay exempt, so the redirect target can never trigger the redirect itself.
    if (
      error.response?.status === 402 &&
      (error.response.data as ApiErrorBody | undefined)?.code === 'SUBSCRIPTION_REQUIRED' &&
      !isSubscriptionExempt(originalRequest?.url)
    ) {
      emitSubscriptionRequired();
    }

    // 401 xatosi kelsa, bu /auth/ so'rovi bo'lmasa va bu so'rov hali qayta urinilmagan bo'lsa:
    // _retry bayrog'i cheksiz tsikl (infinite loop) yuzaga kelishining oldini oladi —
    // so'rov faqat bir marta qayta yuboriladi.
    if (error.response?.status === 401 && !isTokenCall && originalRequest && !originalRequest._retry) {
      originalRequest._retry = true;
      const refreshToken = tokenStore.getRefresh();

      if (refreshToken) {
        if (!refreshPromise) {
          refreshPromise = (async () => {
            try {
              // Refresh so'rovini api instansiyasi orqali emas, toza axios bilan yuboramiz —
              // aks holda interceptor o'zini o'zi qayta chaqirib yuboradi.
              const response = await axios.post<ItemResponse<{ access_token: string; refresh_token: string }>>(
                `${API_BASE_URL}/auth/refresh`,
                { refresh_token: refreshToken },
                { headers: { "Content-Type": "application/json" } },
              );
              const { access_token, refresh_token: newRefreshToken } = response.data.data;
              tokenStore.set(access_token, newRefreshToken);
              return access_token;
            } finally {
              refreshPromise = null;
            }
          })();
        }

        try {
          const newAccessToken = await refreshPromise;
          originalRequest.headers.Authorization = `Bearer ${newAccessToken}`;
          return api(originalRequest);
        } catch (refreshErr) {
          tokenStore.clear();
          if (!window.location.pathname.startsWith("/login")) {
            window.location.assign("/login");
          }
          return Promise.reject(refreshErr);
        }
      }
    }

    if (error.response?.status === 401 && !isTokenCall) {
      tokenStore.clear();
      if (!window.location.pathname.startsWith("/login")) {
        window.location.assign("/login");
      }
    }
    return Promise.reject(error);
  },
);

/* ===== Qisqartmalar — feature qatlamlari shulardan foydalanadi ===== */

export async function getList<T>(url: string, params?: ListParams): Promise<ListResponse<T>> {
  const { data } = await api.get<ListResponse<T>>(url, { params });
  return data;
}

export async function getItem<T>(url: string, params?: Record<string, unknown>): Promise<T> {
  const { data } = await api.get<ItemResponse<T>>(url, { params });
  return data.data;
}

export async function postItem<T>(url: string, body?: unknown): Promise<T> {
  const { data } = await api.post<ItemResponse<T>>(url, body);
  return data.data;
}

export async function patchItem<T>(url: string, body?: unknown): Promise<T> {
  const { data } = await api.patch<ItemResponse<T>>(url, body);
  return data.data;
}

export async function deleteItem(url: string): Promise<void> {
  await api.delete(url);
}

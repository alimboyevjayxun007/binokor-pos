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
import axios, { AxiosError, type AxiosInstance } from 'axios';

export const API_BASE_URL = '/api/v1';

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
      case 404:
        return "So'ralgan ma'lumot topilmadi.";
      case 409:
        return "Amalni bajarib bo'lmadi: ma'lumotlar bir-biriga zid.";
      default:
        return "Kutilmagan xatolik yuz berdi. Qaytadan urinib ko'ring.";
    }
  }
  if (error instanceof Error && error.message) return error.message;
  return 'Kutilmagan xatolik yuz berdi.';
}

/** 401 kelganda tokenni tozalab, kirish sahifasiga qaytaramiz. */
api.interceptors.response.use(
  (response) => response,
  (error: AxiosError) => {
    const isAuthCall = error.config?.url?.includes('/auth/');
    if (error.response?.status === 401 && !isAuthCall) {
      tokenStore.clear();
      if (!window.location.pathname.startsWith('/login')) {
        window.location.assign('/login');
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

/**
 * SA-01..SA-10 (SA-PANEL-SPEC.md) — superadmin paneli uchun TanStack Query
 * hook va mutatsiyalar, bitta joyda (`UsersPage.tsx`/`audit-logs.api.ts`
 * bilan BIR XIL "feature api fayli" naqshi).
 *
 * ⚠️ HOLAT (2026-11-27, SA-backend agentining ko'rikdan keyingi yakuniy
 * o'tishi tasdiqlangandan so'ng tekshirildi) — `03-backend/src/modules/
 * superadmin/**`:
 *   - `POST/GET /superadmin/stores`, `GET /superadmin/stores/:id`,
 *     **`PATCH /superadmin/stores/:id {is_active}`** (bloklash/
 *     faollashtirish) — TO'LIQ ISHLAYDI. To'liq tahrirlash (`name` va h.k.)
 *     VA `DELETE` ATAYLAB QO'SHILMAGAN — `update-store-status.dto.ts`:
 *     "SUPERADMIN panelida FAQAT shu amal bor, bitta DTO — bitta aniq
 *     maqsad". Shuning uchun frontendda ham FAQAT shu ikkisi (Yaratish,
 *     Bloklash/Faollashtirish) bor — `SuperadminStoresPage.tsx`ga qarang.
 *   - `GET /audit-logs` endi ADMIN VA SUPERADMIN ikkisiga ham ochiq
 *     (`@Roles(ADMIN, SUPERADMIN)`), ixtiyoriy `?storeId=` bilan (FAQAT
 *     SUPERADMIN uchun ma'noli — ADMIN uchun bu parametr e'tiborsiz
 *     qoldiriladi, har doim `currentUser.storeId`). Javobda `store`
 *     relationi (`{id, name} | null`) bor. Alohida `/superadmin/audit`
 *     endpointi YO'Q va KERAK EMAS — B.5 shu mavjud endpointni ishlatadi.
 *   - `POST /superadmin/users`, `POST/GET /superadmin/users/:id/stores`,
 *     `DELETE /superadmin/users/:id/stores/:storeId` — ISHLAYDI.
 *   - `GET /superadmin/permissions`, `GET/PATCH/DELETE
 *     /superadmin/users/:id/permissions` — ISHLAYDI.
 *
 * `GET /superadmin/users` (ro'yxat) va `GET /superadmin/users/:id` (bitta
 * foydalanuvchi) — ISHLAYDI. Bular SA-frontend yozilgandan KEYIN, alohida
 * qadamda qo'shildi (`superadmin-users.{controller,service}.ts`): javob
 * maydonlari shu fayldagi `PlatformUser`/`SuperadminStoreAssignment`
 * tiplariga AYNAN moslashtirilgan — backend frontendga moslashdi, aksincha
 * emas, chunki UI allaqachon tayyor edi.
 */
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { deleteItem, getItem, getList, patchItem, postItem } from '@/shared/lib/api';
import type { ListParams } from '@/shared/lib/api';
import { qk } from '@/shared/lib/queryKeys';
import type {
  AuditLog, PermissionCatalogItem, PlatformUser, SuperadminStore, SuperadminStoreAssignment,
  SuperadminStoreDetail, UserPermissionsView,
} from '@/shared/types/domain';

/* ===== SA-01/02 — do'konlar ===== */

export function useSuperadminStores(params: ListParams) {
  return useQuery({
    queryKey: qk.superadminStores.list(params),
    queryFn: () => getList<SuperadminStore>('/superadmin/stores', params),
    placeholderData: (previous) => previous,
  });
}

export function useSuperadminStore(id: number) {
  return useQuery({
    queryKey: qk.superadminStores.one(id),
    queryFn: () => getItem<SuperadminStoreDetail>(`/superadmin/stores/${id}`),
    enabled: Number.isFinite(id),
  });
}

export interface CreateStorePayload {
  name: string;
  legal_name?: string;
  inn?: string;
  address?: string;
  phone?: string;
}

export function useCreateStore() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (payload: CreateStorePayload) => postItem<SuperadminStore>('/superadmin/stores', payload),
    onSuccess: () => qc.invalidateQueries({ queryKey: qk.superadminStores.all() }),
  });
}

/** SA-08/AUD-03 — ISHLAYDI (`PATCH /superadmin/stores/:id {is_active}`, 2026-11-27 tasdiqlangan). */
export function useSetStoreActive() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: ({ id, isActive }: { id: number; isActive: boolean }) =>
      patchItem<SuperadminStore>(`/superadmin/stores/${id}`, { is_active: isActive }),
    onSuccess: () => qc.invalidateQueries({ queryKey: qk.superadminStores.all() }),
  });
}

/* ===== SA-03/04/05 — platforma foydalanuvchilari ===== */

/**
 * B.3 — platforma bo'yicha foydalanuvchilar ro'yxati.
 * Backend filtrlari: `search` (`full_name`/`email`), `role`, `isActive`,
 * `unassigned` ("Biriktirilmagan" — `user_stores` da qatori yo'qlar, SA-05).
 * Har qatorda `stores[]` batch so'rov bilan keladi (N+1 yo'q).
 */
export function usePlatformUsers(params: ListParams) {
  return useQuery({
    queryKey: qk.superadminUsers.list(params),
    queryFn: () => getList<PlatformUser>('/superadmin/users', params),
    placeholderData: (previous) => previous,
  });
}

/** B.4 — bitta platforma foydalanuvchisi (do'konlari bilan). Backendda mavjud. */
export function usePlatformUser(id: number) {
  return useQuery({
    queryKey: qk.superadminUsers.one(id),
    queryFn: () => getItem<PlatformUser>(`/superadmin/users/${id}`),
    enabled: Number.isFinite(id),
  });
}

export interface CreatePlatformUserPayload {
  full_name: string;
  email: string;
  password: string;
  phone?: string;
  role: string;
  store_id?: number;
  is_active?: boolean;
}

/** SA-03/SA-07 — ISHLAYDI (`POST /superadmin/users`, tasdiqlangan). */
export function useCreatePlatformUser() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (payload: CreatePlatformUserPayload) =>
      postItem<PlatformUser>('/superadmin/users', withoutBlanks(payload)),
    onSuccess: () => qc.invalidateQueries({ queryKey: qk.superadminUsers.all() }),
  });
}

/**
 * The backend validators only skip `undefined`, so a blank optional field ('' phone, '' password
 * on an edit) would fail with 400. Blank strings are dropped before sending.
 */
export function withoutBlanks<T extends object>(payload: T): T {
  return Object.fromEntries(
    Object.entries(payload).filter(([, v]) => !(typeof v === 'string' && v.trim() === '')),
  ) as T;
}

/** `PATCH /superadmin/users/:id` — edit or change the role (all fields optional). */
export function useUpdatePlatformUser() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: ({ id, payload }: { id: number; payload: Partial<CreatePlatformUserPayload> }) =>
      patchItem<PlatformUser>(`/superadmin/users/${id}`, withoutBlanks(payload)),
    onSuccess: () => qc.invalidateQueries({ queryKey: qk.superadminUsers.all() }),
  });
}

/** ⚠️ OCHIQ BAND — `DELETE /superadmin/users/:id` backendda YO'Q. */
export function useDeletePlatformUser() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (id: number) => deleteItem(`/superadmin/users/${id}`),
    onSuccess: () => qc.invalidateQueries({ queryKey: qk.superadminUsers.all() }),
  });
}

/* ===== SA-04 — do'konga biriktirish ===== */

/** SA-04 — ISHLAYDI. Javob array (`{data: [...]}`, `meta` yo'q) — `getItem` bilan o'qiladi. */
export function useUserStores(userId: number) {
  return useQuery({
    queryKey: qk.superadminUsers.stores(userId),
    queryFn: () => getItem<SuperadminStoreAssignment[]>(`/superadmin/users/${userId}/stores`),
    enabled: Number.isFinite(userId),
  });
}

export function useAssignStore(userId: number) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (storeId: number) =>
      postItem<SuperadminStoreAssignment>(`/superadmin/users/${userId}/stores`, { store_id: storeId }),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: qk.superadminUsers.stores(userId) });
      qc.invalidateQueries({ queryKey: qk.superadminStores.one(userId) });
    },
  });
}

/**
 * B.2 (`SuperadminStoreDetailPage`) — "Xodim biriktirish": do'kon FIKS
 * (sahifa o'zi), foydalanuvchi TANLANADI — `useAssignStore` (userId fiks,
 * do'kon tanlanadi) bilan YO'NALISH teskari, shuning uchun ikkisi uchun
 * HAM aynan bir xil `POST /superadmin/users/:id/stores` chaqiriladi,
 * lekin parametrlar o'rni almashgani uchun ALOHIDA hook (chalkashlikni
 * oldini olish — ikkisi ham `useAssignStore`ning ICHIDA chaqirilganda
 * "qaysi ID qayerga tushadi" xatosiga moyil edi).
 */
export function useAssignUserToStore() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: ({ userId, storeId }: { userId: number; storeId: number }) =>
      postItem<SuperadminStoreAssignment>(`/superadmin/users/${userId}/stores`, { store_id: storeId }),
    onSuccess: (_data, { userId, storeId }) => {
      qc.invalidateQueries({ queryKey: qk.superadminStores.one(storeId) });
      qc.invalidateQueries({ queryKey: qk.superadminUsers.stores(userId) });
    },
  });
}

/**
 * SA-04 — ISHLAYDI. Do'kon olib tashlanganda "Ruxsatlar" tab ham
 * invalidate qilinadi (B.4.1 qoidasi) — shu doiradagi `user_permissions`
 * override'lari backendda HAM o'chadi, ro'yxat ESKI holatda qolmasligi
 * uchun.
 */
export function useRemoveStoreAssignment(userId: number) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (storeId: number) => deleteItem(`/superadmin/users/${userId}/stores/${storeId}`),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: qk.superadminUsers.stores(userId) });
      qc.invalidateQueries({ queryKey: qk.superadminUsers.permissions(userId) });
      qc.invalidateQueries({ queryKey: qk.superadminStores.all() });
    },
  });
}

/** B.2 — `SuperadminStoreDetailPage`dagi teskari yo'nalish, `useAssignUserToStore` bilan BIR XIL sabab. */
export function useRemoveUserFromStore() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: ({ userId, storeId }: { userId: number; storeId: number }) =>
      deleteItem(`/superadmin/users/${userId}/stores/${storeId}`),
    onSuccess: (_data, { userId, storeId }) => {
      qc.invalidateQueries({ queryKey: qk.superadminStores.one(storeId) });
      qc.invalidateQueries({ queryKey: qk.superadminUsers.stores(userId) });
      qc.invalidateQueries({ queryKey: qk.superadminUsers.permissions(userId) });
    },
  });
}

/* ===== PRM-01/02/04/06/07 — ruxsat kataloogi va boshqaruv ===== */

/** PRM-01 — ISHLAYDI. Javob array, `meta` yo'q. */
export function usePermissionCatalog() {
  return useQuery({
    queryKey: qk.superadminPermissions.catalog(),
    queryFn: () => getItem<PermissionCatalogItem[]>('/superadmin/permissions'),
    staleTime: 5 * 60_000,
  });
}

/** PRM-02 — ISHLAYDI. */
export function useUserPermissions(userId: number, enabled = true) {
  return useQuery({
    queryKey: qk.superadminUsers.permissions(userId),
    queryFn: () => getItem<UserPermissionsView>(`/superadmin/users/${userId}/permissions`),
    enabled: enabled && Number.isFinite(userId),
  });
}

export function useSetUserPermission(userId: number) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (payload: { permission_code: string; granted: boolean; store_id: number }) =>
      patchItem(`/superadmin/users/${userId}/permissions`, payload),
    onSettled: () => qc.invalidateQueries({ queryKey: qk.superadminUsers.permissions(userId) }),
  });
}

/** PRM-02/C.3 — override'ni butunlay o'chiradi (rol standart holatiga qaytadi). */
export function useResetUserPermission(userId: number) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: ({ code, storeId }: { code: string; storeId: number }) =>
      deleteItem(`/superadmin/users/${userId}/permissions/${code}?store_id=${storeId}`),
    onSettled: () => qc.invalidateQueries({ queryKey: qk.superadminUsers.permissions(userId) }),
  });
}

/* ===== AUD-02 — platformalararo audit ===== */

/**
 * AUD-02 — ISHLAYDI. `GET /audit-logs` endi ADMIN VA SUPERADMIN ikkisiga
 * ham ochiq; SUPERADMIN uchun ixtiyoriy `storeId` bilan bitta do'konga
 * toraytirish mumkin (qulaylik, ruxsat tasdiqlash EMAS — ADMIN tokeni
 * bilan yuborilsa backend buni e'tiborsiz qoldiradi). Alohida
 * `/superadmin/audit` endpointi YO'Q va KERAK EMAS.
 */
export function useSuperadminAudit(params: ListParams) {
  return useQuery({
    queryKey: qk.superadminAudit.list(params),
    queryFn: () => getList<AuditLog>('/audit-logs', params),
    placeholderData: (previous) => previous,
  });
}

/**
 * Mahsulotlar — TanStack Query hooklari.
 *
 * Barcha so'rovlar `shared/lib/api.ts` orqali ketadi, javob shakli esa
 * `docs/LOYIHA-BRIEF.md` 6-bo'limiga mos (`src/mocks/handlers.ts` buni aynan
 * shu ko'rinishda qaytaradi — 4-bosqichda mock o'chirilganda bu fayl
 * o'zgarishsiz qoladi).
 */
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import {
  apiErrorMessage, deleteItem, getItem, getList, patchItem, postItem,
} from '@/shared/lib/api';
import type { ListParams } from '@/shared/lib/api';
import { qk } from '@/shared/lib/queryKeys';
import { toast } from '@/shared/ui';
import type {
  Category, Product, StockLevel, StockMovement, Supplier, Unit,
} from '@/shared/types/domain';

/** Serverga yuboriladigan mahsulot maydonlari (POST/PATCH `/products`). */
export interface ProductPayload {
  name: string;
  sku: string;
  category_id: number;
  unit_id: number;
  supplier_id: number | null;
  /** Omitted on update when the backend masked it, so it stays unchanged. */
  purchase_price?: number;
  sale_price: number;
  min_stock: number;
  description: string | null;
  is_active: boolean;
  /** POS-04 — 17 raqamli MXIK/IKPU kodi. `null` — "to'ldirilmagan". */
  mxik_code: string | null;
  package_code: string | null;
  /** POS-04 — QQS stavkasi (%). `0` — QQSsiz ("ozod") tovar. */
  vat_percent: number;
  /** POS-04 — `true` (standart): narx QQS bilan (ichidan). */
  price_includes_vat: boolean;
  /** POS-01 — tashqi shtrix-kod (EAN-8/13, UPC). `null` — hali kiritilmagan. */
  barcode: string | null;
}

/* ===== Ro'yxat va bitta mahsulot ===== */

export function useProducts(params: ListParams) {
  return useQuery({
    queryKey: qk.products.list(params),
    queryFn: () => getList<Product>('/products', params),
    placeholderData: (previous) => previous,
  });
}

export function useProduct(id: number) {
  return useQuery({
    queryKey: qk.products.one(id),
    queryFn: () => getItem<Product>(`/products/${id}`),
    enabled: Number.isFinite(id) && id > 0,
    retry: false,
  });
}

/** Sahifa sarlavhasi uchun — barcha (filtrsiz) kritik qoldiqdagi mahsulotlar soni. */
export function useLowStockCount() {
  return useQuery({
    queryKey: qk.products.lowStock(),
    queryFn: () => getList<Product>('/products/low-stock'),
    select: (res) => res.meta.total,
  });
}

/**
 * Topbar "Bildirishnomalar" paneli uchun — kritik qoldiqdagi bir nechta
 * mahsulot (haqiqiy `/products/low-stock` endpointidan, hech qanday qattiq
 * kodlangan ma'lumot yo'q). `enabled` — the endpoint needs `products.read`.
 */
export function useLowStockProducts(limit = 5, enabled = true) {
  return useQuery({
    queryKey: qk.products.lowStockList(limit),
    queryFn: () => getList<Product>('/products/low-stock', { limit }),
    staleTime: 60_000,
    enabled,
  });
}

/* ===== Ma'lumotnomalar — filtr va forma select'lari uchun ===== */

export function useCategories(enabled = true) {
  return useQuery({
    queryKey: qk.categories.list({ limit: 100 }),
    queryFn: () => getList<Category>('/categories', { limit: 100 }),
    select: (res) => res.data,
    enabled,
  });
}

export function useUnits() {
  return useQuery({
    queryKey: qk.units.all(),
    queryFn: () => getList<Unit>('/units', { limit: 100 }),
    select: (res) => res.data,
  });
}

export function useSuppliers(enabled = true) {
  return useQuery({
    queryKey: qk.suppliers.list({ limit: 100 }),
    queryFn: () => getList<Supplier>('/suppliers', { limit: 100 }),
    select: (res) => res.data,
    enabled,
  });
}

/* ===== CRUD mutatsiyalari ===== */

export function useCreateProduct() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (body: ProductPayload) => postItem<Product>('/products', body),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: qk.products.all() });
      toast.success("Mahsulot qo'shildi");
    },
    onError: (error) => toast.error(apiErrorMessage(error)),
  });
}

export function useUpdateProduct() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: ({ id, body }: { id: number; body: ProductPayload }) =>
      patchItem<Product>(`/products/${id}`, body),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: qk.products.all() });
      toast.success('Mahsulot yangilandi');
    },
    onError: (error) => toast.error(apiErrorMessage(error)),
  });
}

export function useDeleteProduct() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (id: number) => deleteItem(`/products/${id}`),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: qk.products.all() });
      toast.success("Mahsulot o'chirildi");
    },
    onError: (error) => toast.error(apiErrorMessage(error)),
  });
}

/* ===== Mahsulot tafsiloti — omborlar bo'yicha qoldiq va harakatlar ===== */

export interface StockPerWarehouse {
  warehouse_id: number;
  warehouse_name: string;
  quantity: number;
}

/** `/stock` javobidagi bitta mahsulot qatori (mock shaklida — brief 6-bo'lim). */
export interface ProductStockRow {
  product_id: number;
  sku: string;
  name: string;
  unit: string;
  min_stock: number;
  per_warehouse: StockPerWarehouse[];
  total: number;
  level: StockLevel;
  value: number;
}

export function useProductStockRow(sku: string, enabled = true) {
  return useQuery({
    queryKey: qk.stock.list({ search: sku }),
    queryFn: () => getList<ProductStockRow>('/stock', { search: sku }),
    enabled: enabled && sku.length > 0,
    select: (res) => res.data.find((row) => row.sku === sku),
  });
}

export function useProductMovements(productId: number, params?: ListParams, enabled = true) {
  const query: ListParams = { productId, ...params };
  return useQuery({
    queryKey: qk.movements.list(query),
    queryFn: () => getList<StockMovement>('/stock-movements', query),
    enabled: enabled && Number.isFinite(productId) && productId > 0,
  });
}

/**
 * Qoldiq holatini hisoblaydi (brief 5-bo'lim, 7-qoida):
 * `quantity <= min_stock` → KRITIK, `<= min_stock * 1.25` → KAM, aks holda YETARLI.
 * Ombor kesimida — chunki `/stock` har bir ombor uchun alohida daraja qaytarmaydi.
 */
export function computeStockLevel(quantity: number, minStock: number): StockLevel {
  if (minStock <= 0) return 'YETARLI';
  if (quantity <= minStock) return 'KRITIK';
  if (quantity <= minStock * 1.25) return 'KAM';
  return 'YETARLI';
}

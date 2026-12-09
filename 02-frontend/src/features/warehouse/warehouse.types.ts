/**
 * `/stock` va `/stock/summary` javoblari uchun tiplar.
 *
 * Bu ikki endpoint `stock` jadvalining o'zi emas — mahsulot/ombor kesimida
 * hisoblangan agregatsiya natijasi, shuning uchun `domain.ts` da alohida
 * tip yo'q (brief 6-bo'lim: `GET /stock`, `GET /stock/summary`).
 * Shakli `src/mocks/handlers.ts` dagi `stockHandlers` bilan AYNAN bir xil
 * bo'lishi shart — 3-bosqichda backend ham shu ko'rinishda qaytaradi.
 */
import type { StockLevel } from '@/shared/types/domain';

/** Bitta mahsulotning bitta ombordagi qoldig'i. */
export interface StockPerWarehouse {
  warehouse_id: number;
  warehouse_name: string;
  quantity: number;
}

/** `/stock` ro'yxatidagi bitta qator — mahsulot kesimida, barcha omborlar bo'yicha. */
export interface StockRow {
  product_id: number;
  sku: string;
  name: string;
  unit: string;
  min_stock: number;
  per_warehouse: StockPerWarehouse[];
  total: number;
  level: StockLevel;
  /** Omitted for OMBORCHI (ADR-12). */
  value?: number;
}

/** `/stock/summary` dagi bitta ombor qatori. */
export interface StockSummaryWarehouse {
  warehouse_id: number;
  name: string;
  address: string | null;
  product_count: number;
  value?: number;
}

/** `/stock/summary` javobi. */
export interface StockSummary {
  warehouses: StockSummaryWarehouse[];
  total_value?: number;
  product_count: number;
  levels: Record<StockLevel, number>;
}

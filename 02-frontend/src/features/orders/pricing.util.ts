/**
 * RET-01/RET-02 (ACCEPTANCE.md, D-bo'lim) — "Yangi sotuv" ekrani uchun
 * birlik ro'yxati va narx hisoblash. Backend (`unit-conversion.util.ts`,
 * `price-tier.util.ts`) bilan BIR XIL qoida: narx avval mijoz toifasiga
 * (`product.prices`, topilmasa `sale_price` fallback) mos tanlanadi, so'ng
 * tanlangan birlikning `factor_to_base`siga ko'paytiriladi.
 *
 * Sof funksiyalar — API/stateга bog'liq emas, `pricing.util.test.ts` da
 * mustaqil sinaladi.
 */
import type { PriceType, Product } from '@/shared/types/domain';

export interface ProductUnitOption {
  id: number;
  name: string;
  short_name: string;
  factor_to_base: number;
}

/** Pulni 2 kasr xonaga yaxlitlaydi (backenddagi `round2` bilan bir xil qoida). */
export function round2(value: number): number {
  return Math.round(value * 100) / 100;
}

/**
 * Mahsulot uchun tanlash mumkin bo'lgan birliklar.
 *
 * Backend `product.units`ni to'liq qaytaradi (bazaviy + konvertatsiyalar).
 * Eski/mock javobda (`units` yo'q) — bitta, `product.unit_id`/`product.unit`
 * asosidagi birlik qaytariladi (regress yo'q, `factor_to_base=1`).
 */
export function getProductUnits(product: Product): ProductUnitOption[] {
  if (product.units && product.units.length > 0) return product.units;
  const id = product.base_unit_id ?? product.unit_id;
  return [{ id, name: product.unit?.name ?? '', short_name: product.unit?.short_name ?? '', factor_to_base: 1 }];
}

/** Mahsulotning bazaviy (standart) birlik ID si — birliklar ro'yxatining birinchisi. */
export function defaultUnitId(product: Product): number {
  return getProductUnits(product)[0]!.id;
}

/**
 * Mijoz narx toifasiga (`priceType`) mos BAZAVIY birlik narxi.
 * `product.prices`da topilmasa `sale_price`ga fallback (xato bermaydi).
 */
export function resolveBasePrice(product: Product, priceType: PriceType | undefined): number {
  if (priceType && product.prices && product.prices[priceType] !== undefined) {
    return product.prices[priceType]!;
  }
  return product.sale_price ?? 0;
}

/**
 * Tanlangan birlik uchun to'liq narx: bazaviy narx × shu birlikning
 * `factor_to_base`si (masalan tonna narxi × 0.05 = qop narxi).
 */
export function resolveUnitPrice(product: Product, priceType: PriceType | undefined, unitId: number): number {
  const basePrice = resolveBasePrice(product, priceType);
  const unit = getProductUnits(product).find((u) => u.id === unitId);
  const factor = unit?.factor_to_base ?? 1;
  return round2(basePrice * factor);
}

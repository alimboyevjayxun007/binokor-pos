/**
 * "Yangi sotuv" sahifasidagi savat holati.
 *
 * Savat faqat shu sahifa doirasida yashaydi — global store shart emas.
 * Har bir qator bitta mahsulot + miqdor + TANLANGAN BIRLIK (RET-01) dan
 * iborat; narx `NewOrderPage.tsx`da `pricing.util.ts` orqali hisoblanadi
 * (mijoz narx toifasi + tanlangan birlik kerak bo'lgani uchun `useCart`
 * o'zi narxni bilmaydi) — kassir `priceOverride` bilan qo'lda o'zgartirishi
 * mumkin (RET-02 "kassir qo'lda o'zgartira oladi" talabi).
 */
import { useState } from 'react';
import type { Product } from '@/shared/types/domain';
import { defaultUnitId, getProductUnits } from './pricing.util';

export interface CartLine {
  product: Product;
  /** Tanlangan birlikdagi miqdor — RET-01: kasrli bo'lishi mumkin (masalan 0.5 tonna). */
  quantity: number;
  /** RET-01 — tanlangan sotuv birligi (berilmasa mahsulotning bazaviy birligi). */
  unitId: number;
  /** Kassir qo'lda kiritgan narx (RET-02) — `null` bo'lsa avtomatik hisoblangan narx ishlatiladi. */
  priceOverride: number | null;
}

export interface UseCartResult {
  lines: CartLine[];
  /** Mahsulot savatda bo'lmasa (shu birlik bilan) qo'shadi, bo'lsa miqdorini bittaga oshiradi. */
  add: (product: Product) => void;
  setQuantity: (productId: number, quantity: number) => void;
  /** RET-01 — birlik almashtirilganda qo'lda kiritilgan narx ham tozalanadi (yangi birlik uchun qayta hisoblanadi). */
  setUnit: (productId: number, unitId: number) => void;
  setPriceOverride: (productId: number, price: number | null) => void;
  increment: (productId: number) => void;
  decrement: (productId: number) => void;
  remove: (productId: number) => void;
  clear: () => void;
}

/** Eng kichik ruxsat etilgan miqdor qadami (3 kasr xona — `order_items.quantity` aniqligi bilan bir xil). */
const MIN_QUANTITY = 0.001;

export function useCart(): UseCartResult {
  const [lines, setLines] = useState<CartLine[]>([]);

  function add(product: Product) {
    setLines((prev) => {
      const existing = prev.find((l) => l.product.id === product.id);
      if (existing) {
        return prev.map((l) =>
          l.product.id === product.id ? { ...l, quantity: l.quantity + 1 } : l,
        );
      }
      return [...prev, { product, quantity: 1, unitId: defaultUnitId(product), priceOverride: null }];
    });
  }

  function setQuantity(productId: number, quantity: number) {
    const safe = Number.isFinite(quantity) ? Math.max(MIN_QUANTITY, quantity) : MIN_QUANTITY;
    setLines((prev) => prev.map((l) => (l.product.id === productId ? { ...l, quantity: safe } : l)));
  }

  function setUnit(productId: number, unitId: number) {
    setLines((prev) =>
      prev.map((l) => (l.product.id === productId ? { ...l, unitId, priceOverride: null } : l)),
    );
  }

  function setPriceOverride(productId: number, price: number | null) {
    setLines((prev) => prev.map((l) => (l.product.id === productId ? { ...l, priceOverride: price } : l)));
  }

  function increment(productId: number) {
    setLines((prev) =>
      prev.map((l) => (l.product.id === productId ? { ...l, quantity: l.quantity + 1 } : l)),
    );
  }

  function decrement(productId: number) {
    setLines((prev) =>
      prev.map((l) =>
        l.product.id === productId ? { ...l, quantity: Math.max(MIN_QUANTITY, l.quantity - 1) } : l,
      ),
    );
  }

  function remove(productId: number) {
    setLines((prev) => prev.filter((l) => l.product.id !== productId));
  }

  function clear() {
    setLines([]);
  }

  return { lines, add, setQuantity, setUnit, setPriceOverride, increment, decrement, remove, clear };
}

/** Qo'shimcha — bitta qatorning birlik variantlari (NewOrderPage unit selectorida ishlatiladi). */
export { getProductUnits };

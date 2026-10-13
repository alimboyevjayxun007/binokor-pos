/**
 * "Yangi sotuv" sahifasidagi savat holati.
 *
 * Savat faqat shu sahifa doirasida yashaydi — global store shart emas.
 * Har bir qator bitta mahsulot + miqdordan iborat; narx mahsulotning
 * `sale_price`sidan olinadi (brief 5-bo'lim, 4-band: subtotal = Σ qty × narx).
 */
import { useMemo, useState } from 'react';
import type { Product } from '@/shared/types/domain';

export interface CartLine {
  product: Product;
  quantity: number;
}

export interface UseCartResult {
  lines: CartLine[];
  /** Mahsulot savatda bo'lmasa qo'shadi, bo'lsa miqdorini bittaga oshiradi. */
  add: (product: Product) => void;
  setQuantity: (productId: number, quantity: number) => void;
  increment: (productId: number) => void;
  decrement: (productId: number) => void;
  remove: (productId: number) => void;
  clear: () => void;
  subtotal: number;
}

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
      return [...prev, { product, quantity: 1 }];
    });
  }

  function setQuantity(productId: number, quantity: number) {
    const safe = Number.isFinite(quantity) ? Math.max(1, Math.floor(quantity)) : 1;
    setLines((prev) => prev.map((l) => (l.product.id === productId ? { ...l, quantity: safe } : l)));
  }

  function increment(productId: number) {
    setLines((prev) =>
      prev.map((l) => (l.product.id === productId ? { ...l, quantity: l.quantity + 1 } : l)),
    );
  }

  function decrement(productId: number) {
    setLines((prev) =>
      prev.map((l) =>
        l.product.id === productId ? { ...l, quantity: Math.max(1, l.quantity - 1) } : l,
      ),
    );
  }

  function remove(productId: number) {
    setLines((prev) => prev.filter((l) => l.product.id !== productId));
  }

  function clear() {
    setLines([]);
  }

  const subtotal = useMemo(
    () => lines.reduce((sum, l) => sum + l.quantity * l.product.sale_price, 0),
    [lines],
  );

  return { lines, add, setQuantity, increment, decrement, remove, clear, subtotal };
}

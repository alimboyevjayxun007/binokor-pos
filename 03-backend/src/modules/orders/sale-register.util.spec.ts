/** ADR-14 — which register a new sale is bound to. */
import { describe, expect, it, vi } from 'vitest';
import type { EntityManager } from 'typeorm';
import { CashShift } from '../../database/entities/index.js';
import { resolveSaleCashRegisterId } from './sale-register.util.js';

function managerReturning(shift: Partial<CashShift> | null) {
  const findOne = vi.fn().mockResolvedValue(shift);
  return { manager: { findOne } as unknown as EntityManager, findOne };
}

describe('resolveSaleCashRegisterId', () => {
  it("takes the register of the seller's OWN open shift in the order's warehouse", async () => {
    const { manager, findOne } = managerReturning({ id: 5, cash_register_id: 12 });

    await expect(resolveSaleCashRegisterId(manager, { storeId: 1, warehouseId: 3, userId: 7 })).resolves.toBe(12);
    expect(findOne).toHaveBeenCalledWith(CashShift, {
      where: { store_id: 1, warehouse_id: 3, opened_by: 7, status: 'OCHIQ' },
    });
  });

  it('an own open shift without a register -> null', async () => {
    const { manager } = managerReturning({ id: 5, cash_register_id: null });
    await expect(resolveSaleCashRegisterId(manager, { storeId: 1, warehouseId: 3, userId: 7 })).resolves.toBeNull();
  });

  it('no own open shift (a colleague\'s shift does not count) -> null', async () => {
    const { manager } = managerReturning(null);
    await expect(resolveSaleCashRegisterId(manager, { storeId: 1, warehouseId: 3, userId: 7 })).resolves.toBeNull();
  });
});

import type { EntityManager } from 'typeorm';
import { CashShift } from '../../database/entities/index.js';

/**
 * ADR-14 — the register a new sale is bound to: the one of the creating
 * user's OWN open shift in the order's warehouse (a user holds at most one
 * open shift, ADR-13). A colleague's shift does not count; no own shift, or a
 * shift without a register, gives `null`. Never taken from client input.
 */
export async function resolveSaleCashRegisterId(
  manager: EntityManager,
  where: { storeId: number; warehouseId: number; userId: number },
): Promise<number | null> {
  const shift = await manager.findOne(CashShift, {
    where: { store_id: where.storeId, warehouse_id: where.warehouseId, opened_by: where.userId, status: 'OCHIQ' },
  });
  return shift?.cash_register_id ?? null;
}

import { describe, expect, it, vi } from 'vitest';
import { UserRole } from '../database/entities/enums.js';
import { Warehouse } from '../database/entities/warehouse.entity.js';
import { canSeeMoney } from './financial-kpi.util.js';
import { isWarehouseInScope, resolveOwnWarehouseIds, warehouseScopeSql } from './warehouse-scope.util.js';

function managerReturning(rows: { id: number }[]) {
  return { find: vi.fn(async () => rows) };
}

describe('resolveOwnWarehouseIds', () => {
  it('returns the warehouses managed by an OMBORCHI, filtered by his store and id', async () => {
    const manager = managerReturning([{ id: 1 }, { id: 2 }]);
    const ids = await resolveOwnWarehouseIds(manager, { id: 3, role: UserRole.OMBORCHI, storeId: 9 });
    expect(ids).toEqual([1, 2]);
    expect(manager.find).toHaveBeenCalledWith(Warehouse, expect.objectContaining({
      where: { store_id: 9, manager_id: 3 },
    }));
  });

  it('returns an EMPTY list (not null) for an OMBORCHI who manages nothing', async () => {
    const ids = await resolveOwnWarehouseIds(managerReturning([]), { id: 3, role: UserRole.OMBORCHI, storeId: 9 });
    expect(ids).toEqual([]);
  });

  it('returns an empty list for an OMBORCHI without a store, without querying', async () => {
    const manager = managerReturning([{ id: 1 }]);
    expect(await resolveOwnWarehouseIds(manager, { id: 3, role: UserRole.OMBORCHI, storeId: null })).toEqual([]);
    expect(manager.find).not.toHaveBeenCalled();
  });

  it.each([UserRole.ADMIN, UserRole.MENEJER, UserRole.SOTUVCHI, UserRole.SUPERADMIN])(
    '%s is unrestricted (null) and triggers no query',
    async (role) => {
      const manager = managerReturning([{ id: 1 }]);
      expect(await resolveOwnWarehouseIds(manager, { id: 3, role, storeId: 9 })).toBeNull();
      expect(manager.find).not.toHaveBeenCalled();
    },
  );
});

describe('scope helpers', () => {
  it('isWarehouseInScope: null admits everything, an array only its members, empty nothing', () => {
    expect(isWarehouseInScope(null, 5)).toBe(true);
    expect(isWarehouseInScope([1, 2], 2)).toBe(true);
    expect(isWarehouseInScope([1, 2], 3)).toBe(false);
    expect(isWarehouseInScope([], 1)).toBe(false);
  });

  it('warehouseScopeSql: TRUE for null, IN (...) for ids, FALSE for an empty scope', () => {
    expect(warehouseScopeSql('s.warehouse_id', null)).toBe('TRUE');
    expect(warehouseScopeSql('s.warehouse_id', [1, 2])).toBe('s.warehouse_id IN (1, 2)');
    expect(warehouseScopeSql('s.warehouse_id', [])).toBe('FALSE');
  });
});

describe('canSeeMoney', () => {
  it('is false only for OMBORCHI', () => {
    expect(canSeeMoney(UserRole.OMBORCHI)).toBe(false);
    for (const role of [UserRole.ADMIN, UserRole.MENEJER, UserRole.SOTUVCHI, UserRole.SUPERADMIN]) {
      expect(canSeeMoney(role)).toBe(true);
    }
  });
});

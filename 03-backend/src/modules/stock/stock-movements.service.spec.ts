/**
 * RET-07 (ACCEPTANCE.md, D-bo'lim + PROBLEM_FIX_27_10_2026.md): musbat
 * korreksiya.
 *
 * Muammo: `create()`da `KORREKSIYA` doim `sign=-1` bilan hisoblanardi —
 * inventarizatsiyada chiqqan ORTIQCHA tovarni tizimga kiritib bo'lmasdi.
 * Endi `dto.is_increase=true` bo'lsa qoldiq OSHADI, aks holda (yo'q/`false`)
 * hozirgidek KAMAYADI (orqaga moslik).
 *
 * `stock.service.spec.ts` bilan bir xil naqsh — standalone `DataSource`
 * orqali haqiqiy `binokor_test` bazasida (pessimistic lock, CHECK
 * constraint'lar kabi — mock bilan tekshirib bo'lmaydigan narsalar uchun).
 */
import { ConflictException, ForbiddenException } from '@nestjs/common';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import type { DataSource, Repository } from 'typeorm';
import {
  Category, MovementReference, MovementType, Product, Stock, StockMovement, Store, Unit, User, UserRole,
  Warehouse,
} from '../../database/entities/index.js';
import { createTestDataSource } from '../../../test/helpers/test-datasource.js';
import { StockMovementsService } from './stock-movements.service.js';

const SUFFIX = `${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;

/** MT-01 — "Asosiy do'kon"ning ID'si QATTIQ KODLANMAYDI (MT-08), nom orqali qidiriladi. */
async function resolveMainStoreId(dataSource: DataSource): Promise<number> {
  const store = await dataSource.getRepository(Store).findOneBy({ name: "Asosiy do'kon" });
  if (!store) throw new Error("\"Asosiy do'kon\" topilmadi — 26-stores-and-tenancy.sql qo'llanganmi?");
  return store.id;
}

describe('StockMovementsService.create — RET-07 (is_increase)', () => {
  let dataSource: DataSource;
  let service: StockMovementsService;
  let movementRepo: Repository<StockMovement>;
  let stockRepo: Repository<Stock>;
  let categoryRepo: Repository<Category>;
  let unitRepo: Repository<Unit>;
  let warehouseRepo: Repository<Warehouse>;
  let productRepo: Repository<Product>;
  let userRepo: Repository<User>;

  let categoryId: number;
  let storeId: number;
  let unitId: number;
  let warehouseId: number;
  let foreignWarehouseId: number;
  let productId: number;
  let actorId: number;
  const actor = { id: 0, email: '', role: UserRole.OMBORCHI, storeId: 0 };

  beforeAll(async () => {
    dataSource = await createTestDataSource();
    movementRepo = dataSource.getRepository(StockMovement);
    stockRepo = dataSource.getRepository(Stock);
    categoryRepo = dataSource.getRepository(Category);
    unitRepo = dataSource.getRepository(Unit);
    warehouseRepo = dataSource.getRepository(Warehouse);
    productRepo = dataSource.getRepository(Product);
    userRepo = dataSource.getRepository(User);

    service = new StockMovementsService(movementRepo, dataSource);

    storeId = await resolveMainStoreId(dataSource);
    actor.storeId = storeId;
    const category = await categoryRepo.save(categoryRepo.create({ store_id: storeId, name: `RET07 kategoriya ${SUFFIX}`, slug: `ret07-${SUFFIX}` }));
    categoryId = category.id;
    const unit = await unitRepo.save(unitRepo.create({ name: `RET07 birlik ${SUFFIX}`, short_name: `r${SUFFIX}`.slice(0, 12) }));
    unitId = unit.id;
    const warehouse = await warehouseRepo.save(warehouseRepo.create({ store_id: storeId, name: `RET07 ombor ${SUFFIX}` }));
    warehouseId = warehouse.id;
    const foreignWarehouse = await warehouseRepo.save(warehouseRepo.create({ store_id: storeId, name: `RET07 begona ombor ${SUFFIX}` }));
    foreignWarehouseId = foreignWarehouse.id;
    const user = await userRepo.save(userRepo.create({
      full_name: `RET07 foydalanuvchi`, email: `ret07-${SUFFIX}@binokor.uz`, password_hash: 'x', role: UserRole.OMBORCHI,
    }));
    actorId = user.id;
    actor.id = actorId;
    // ADR-12 — an OMBORCHI moves stock only in the warehouse he manages.
    await warehouseRepo.update(warehouseId, { manager_id: actorId });

    const product = await productRepo.save(productRepo.create({
      store_id: storeId, sku: `RET07-${SUFFIX}`, name: `RET07 mahsulot ${SUFFIX}`, category_id: categoryId, unit_id: unitId,
      base_unit_id: unitId, purchase_price: 1000, sale_price: 2000, min_stock: 1,
    }));
    productId = product.id;

    // Boshlang'ich qoldiq — 100.
    await stockRepo.save(stockRepo.create({ store_id: storeId, product_id: productId, warehouse_id: warehouseId, quantity: 100 }));
  }, 60_000);

  afterAll(async () => {
    await movementRepo.delete({ product_id: productId });
    await stockRepo.delete({ product_id: productId });
    await productRepo.delete(productId);
    await warehouseRepo.delete([warehouseId, foreignWarehouseId]);
    await categoryRepo.delete(categoryId);
    await unitRepo.delete(unitId);
    await userRepo.delete(actorId);
    await dataSource.destroy();
  }, 60_000);

  async function currentQuantity(): Promise<number> {
    const stock = await stockRepo.findOne({ where: { product_id: productId, warehouse_id: warehouseId } });
    return Number(stock?.quantity ?? 0);
  }

  it('is_increase=false (standart) — KORREKSIYA qoldiqni KAMAYTIRADI (eski xatti-harakat)', async () => {
    const before = await currentQuantity();
    const result = await service.create(
      {
        product_id: productId, warehouse_id: warehouseId, type: MovementType.KORREKSIYA,
        quantity: 10, reference_type: MovementReference.MANUAL,
      },
      actor,
    );
    const after = await currentQuantity();
    expect(after).toBe(before - 10);
    expect(result.is_increase).toBe(false);
  });

  it('is_increase=true — KORREKSIYA qoldiqni OSHIRADI (RET-07 asosiy tuzatish)', async () => {
    const before = await currentQuantity();
    const result = await service.create(
      {
        product_id: productId, warehouse_id: warehouseId, type: MovementType.KORREKSIYA,
        quantity: 15, is_increase: true, reference_type: MovementReference.MANUAL,
      },
      actor,
    );
    const after = await currentQuantity();
    expect(after).toBe(before + 15);
    expect(result.is_increase).toBe(true);
  });

  it("musbat korreksiya hech qachon manfiy qoldiq bermaydi — bu holatda qo'shish, cheklov yo'q", async () => {
    const before = await currentQuantity();
    await service.create(
      {
        product_id: productId, warehouse_id: warehouseId, type: MovementType.KORREKSIYA,
        quantity: 5, is_increase: true, reference_type: MovementReference.MANUAL,
      },
      actor,
    );
    const after = await currentQuantity();
    expect(after).toBe(before + 5);
    expect(after).toBeGreaterThanOrEqual(0);
  });

  it('is_increase=false (kamaytiruvchi) qoldiqdan ko\'p bo\'lsa ConflictException (regress)', async () => {
    const before = await currentQuantity();
    await expect(
      service.create(
        {
          product_id: productId, warehouse_id: warehouseId, type: MovementType.KORREKSIYA,
          quantity: before + 1000, reference_type: MovementReference.MANUAL,
        },
        actor,
      ),
    ).rejects.toThrow(ConflictException);
    expect(await currentQuantity()).toBe(before);
  });

  it('REGRESS — KIRIM hamon qoldiqni oshiradi, is_increase bermasa ham e\'tiborga olinmaydi', async () => {
    const before = await currentQuantity();
    const result = await service.create(
      {
        product_id: productId, warehouse_id: warehouseId, type: MovementType.KIRIM,
        quantity: 20, reference_type: MovementReference.MANUAL,
      },
      actor,
    );
    expect(await currentQuantity()).toBe(before + 20);
    // KIRIM/CHIQIM uchun is_increase ma'nosiz — har doim null saqlanadi.
    expect(result.is_increase).toBeNull();
  });

  it("REGRESS — CHIQIM hamon qoldiqni kamaytiradi, is_increase=true bersa ham e'tiborga olinmaydi", async () => {
    const before = await currentQuantity();
    const result = await service.create(
      {
        product_id: productId, warehouse_id: warehouseId, type: MovementType.CHIQIM,
        quantity: 7, is_increase: true, reference_type: MovementReference.MANUAL,
      },
      actor,
    );
    expect(await currentQuantity()).toBe(before - 7);
    expect(result.is_increase).toBeNull();
  });

  it('ADR-12 — OMBORCHI cannot move stock of a warehouse he does not manage (403), nothing is written', async () => {
    const movementsBefore = await movementRepo.count({ where: { product_id: productId } });
    await expect(
      service.create(
        {
          product_id: productId, warehouse_id: foreignWarehouseId, type: MovementType.KIRIM,
          quantity: 1, reference_type: MovementReference.MANUAL,
        },
        actor,
      ),
    ).rejects.toThrow(ForbiddenException);
    expect(await movementRepo.count({ where: { product_id: productId } })).toBe(movementsBefore);
  });

  it('ADR-12 — the movement response of an OMBORCHI has no unit_price; an ADMIN keeps it', async () => {
    const dto = {
      product_id: productId, warehouse_id: warehouseId, type: MovementType.KIRIM,
      quantity: 1, unit_price: 1234, reference_type: MovementReference.MANUAL,
    };
    const asKeeper = await service.create(dto, actor);
    const asAdmin = await service.create(dto, { ...actor, role: UserRole.ADMIN });
    expect(asKeeper).not.toHaveProperty('unit_price');
    expect(asAdmin.unit_price).toBe(1234);
  });
});

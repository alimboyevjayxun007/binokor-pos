/**
 * RET-06 (ACCEPTANCE.md, D-bo'lim): filiallararo tovar ko'chirish.
 *
 * To'liq hayot sikli (yuborish -> qabul) + qisman yo'qotish + "YOLDA"
 * (hali qabul qilinmagan) holatni bekor qilish + o'ziga transfer -> 400.
 */
import { Test, type TestingModule } from '@nestjs/testing';
import {
  ClassSerializerInterceptor,
  ValidationPipe,
  type INestApplication,
} from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import { DataSource } from 'typeorm';
import request from 'supertest';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { AppModule } from '../src/app.module.js';
import {
  AuditLog,
  Category,
  MovementReference,
  Product,
  Stock,
  StockMovement,
  Unit,
  UserRole,
  Warehouse,
  WarehouseTransfer,
} from '../src/database/entities/index.js';
import {
  createAllRoleSessions,
  deleteRoleSessions,
  type RoleSession,
} from './helpers/roles.js';
import {
  createCategory,
  createUnit,
  createWarehouse,
  resolveMainStoreId,
  setWarehouseManager,
} from './helpers/fixtures.js';
import { runWithTenantContext } from '../src/common/tenancy/tenant-context.js';

const SUFFIX = `${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;

describe("RET-06 — filiallararo tovar ko'chirish (e2e)", () => {
  let app: INestApplication;
  let dataSource: DataSource;
  let sessions: Record<UserRole, RoleSession>;

  let categoryId: number;
  let unitId: number;
  let warehouseAId: number;
  let warehouseBId: number;
  let productId: number;
  let productId2: number;
  let mainStoreId: number;

  beforeAll(async () => {
    const moduleRef: TestingModule = await Test.createTestingModule({
      imports: [AppModule],
    }).compile();
    app = moduleRef.createNestApplication();
    app.setGlobalPrefix('api/v1', { exclude: ['api/docs'] });
    app.useGlobalPipes(
      new ValidationPipe({
        whitelist: true,
        forbidNonWhitelisted: true,
        transform: true,
      }),
    );
    app.useGlobalInterceptors(
      new ClassSerializerInterceptor(app.get(Reflector)),
    );
    await app.init();
    dataSource = app.get(DataSource);

    mainStoreId = await resolveMainStoreId(dataSource);
    sessions = await createAllRoleSessions(app, dataSource, SUFFIX);
    const adminToken = sessions[UserRole.ADMIN].token;

    categoryId = await createCategory(app, adminToken, SUFFIX);
    unitId = await createUnit(dataSource, SUFFIX);
    warehouseAId = await createWarehouse(dataSource, `${SUFFIX}-A`);
    warehouseBId = await createWarehouse(dataSource, `${SUFFIX}-B`);
    // ADR-12 — the OMBORCHI of this suite manages A and B (sends from A, receives into B).
    await setWarehouseManager(
      dataSource,
      warehouseAId,
      sessions[UserRole.OMBORCHI].id,
    );
    await setWarehouseManager(
      dataSource,
      warehouseBId,
      sessions[UserRole.OMBORCHI].id,
    );

    // To'g'ridan-to'g'ri `Product` repozitoriysi orqali — `supplies.e2e-spec.ts`
    // dagi izohga qarang: `POST /products` D1 agentining RET-01
    // (`base_unit_id`) ishi davom etayotgani sababli vaqtincha beqaror.
    // MT-06 — `products` RLS ostida, yozuv ANIQ `mainStoreId` kontekstida.
    const productRepo = dataSource.getRepository(Product);
    async function makeProduct(tag: string): Promise<number> {
      const product = await runWithTenantContext(
        { storeId: mainStoreId, bypass: false },
        () =>
          productRepo.save(
            productRepo.create({
              store_id: mainStoreId,
              sku: `E2E-RET06-${tag}-${SUFFIX}`,
              name: `E2E RET-06 mahsulot ${tag} ${SUFFIX}`,
              category_id: categoryId,
              unit_id: unitId,
              base_unit_id: unitId,
              purchase_price: 5000,
              sale_price: 9000,
              min_stock: 1,
            }),
          ),
      );
      return product.id;
    }
    productId = await makeProduct('1');
    productId2 = await makeProduct('2');

    // Ombor A da boshlang'ich qoldiq.
    await request(app.getHttpServer())
      .post('/api/v1/stock-movements')
      .set('Authorization', `Bearer ${adminToken}`)
      .send({
        product_id: productId,
        warehouse_id: warehouseAId,
        type: 'KIRIM',
        quantity: 100,
        reference_type: 'MANUAL',
      })
      .expect(201);
    await request(app.getHttpServer())
      .post('/api/v1/stock-movements')
      .set('Authorization', `Bearer ${adminToken}`)
      .send({
        product_id: productId2,
        warehouse_id: warehouseAId,
        type: 'KIRIM',
        quantity: 50,
        reference_type: 'MANUAL',
      })
      .expect(201);
  }, 60_000);

  afterAll(async () => {
    // MT-06 — `warehouse_transfers`/`stock_movements`/`stock`/`products`/
    // `warehouses`/`categories` RLS ostida. Birinchi so'rov aralash: ichki
    // `SELECT id FROM warehouse_transfers` RLS ostidagi jadvaldan o'qiydi,
    // shuning uchun u HAM kontekstga o'ralishi kerak (`warehouse_transfer_items`
    // o'zi RLS ostida EMAS, lekin aks holda ichki SELECT 0 qator topadi).
    // `units` RLS ostida EMAS.
    await runWithTenantContext(
      { storeId: mainStoreId, bypass: false },
      async () => {
        await dataSource.query(
          'DELETE FROM warehouse_transfer_items WHERE transfer_id IN (SELECT id FROM warehouse_transfers WHERE from_warehouse_id = $1 OR to_warehouse_id = $1)',
          [warehouseAId],
        );
        await dataSource
          .getRepository(WarehouseTransfer)
          .delete({ from_warehouse_id: warehouseAId });
        await dataSource
          .getRepository(StockMovement)
          .delete({ product_id: productId });
        await dataSource
          .getRepository(StockMovement)
          .delete({ product_id: productId2 });
        await dataSource.getRepository(Stock).delete({ product_id: productId });
        await dataSource
          .getRepository(Stock)
          .delete({ product_id: productId2 });
        await dataSource.getRepository(Product).delete([productId, productId2]);
        await dataSource.getRepository(Warehouse).delete(warehouseAId);
        await dataSource.getRepository(Warehouse).delete(warehouseBId);
        await dataSource.getRepository(Category).delete(categoryId);
      },
    );
    await dataSource.getRepository(Unit).delete(unitId);
    await deleteRoleSessions(dataSource, sessions);
    await app.close();
  });

  function authed(
    method: 'get' | 'post' | 'patch',
    path: string,
    role: UserRole,
  ) {
    return request(app.getHttpServer())
      [method](path)
      .set('Authorization', `Bearer ${sessions[role].token}`);
  }

  async function quantityAt(
    warehouseId: number,
    product: number,
  ): Promise<number> {
    // MT-06 — `stock` RLS ostida.
    const stock = await runWithTenantContext(
      { storeId: mainStoreId, bypass: false },
      () =>
        dataSource
          .getRepository(Stock)
          .findOne({
            where: { product_id: product, warehouse_id: warehouseId },
          }),
    );
    return Number(stock?.quantity ?? 0);
  }

  it("bir xil ombordan o'ziga transfer -> 400", async () => {
    await authed('post', '/api/v1/warehouse-transfers', UserRole.OMBORCHI)
      .send({
        from_warehouse_id: warehouseAId,
        to_warehouse_id: warehouseAId,
        items: [{ product_id: productId, quantity: 1 }],
      })
      .expect(400);
  });

  let fullCycleTransferId: number;

  it('POST /warehouse-transfers — darhol fromdan CHIQIM, status YUBORILDI, toga hali KIRIM yoq', async () => {
    const beforeA = await quantityAt(warehouseAId, productId);
    const beforeB = await quantityAt(warehouseBId, productId);

    const res = await authed(
      'post',
      '/api/v1/warehouse-transfers',
      UserRole.OMBORCHI,
    )
      .send({
        from_warehouse_id: warehouseAId,
        to_warehouse_id: warehouseBId,
        items: [{ product_id: productId, quantity: 30 }],
        note: "E2E to'liq sikl",
      })
      .expect(201);

    fullCycleTransferId = res.body.data.id;
    expect(res.body.data.status).toBe('YUBORILDI');
    expect(res.body.data.sent_by).toBe(sessions[UserRole.OMBORCHI].id);
    expect(res.body.data.received_by).toBeNull();
    expect(res.body.data.items[0].product).not.toHaveProperty('purchase_price');

    expect(await quantityAt(warehouseAId, productId)).toBe(beforeA - 30);
    expect(await quantityAt(warehouseBId, productId)).toBe(beforeB); // hali o'zgarmagan — yo'lda
  });

  it("SYS-02 — ko'chirish yaratilganda audit_logs yozuvi (entity='warehouse-transfers')", async () => {
    const log = await dataSource.getRepository(AuditLog).findOne({
      where: {
        entity: 'warehouse-transfers',
        entity_id: String(fullCycleTransferId),
      },
      order: { created_at: 'DESC' },
    });
    expect(log).toBeTruthy();
    expect(log?.action).toBe('CREATE');
    expect(log?.user_id).toBe(sessions[UserRole.OMBORCHI].id);
  });

  it('PATCH /:id/receive — toga KIRIM, status QABUL_QILINDI, received_by yoziladi', async () => {
    const beforeB = await quantityAt(warehouseBId, productId);

    const res = await authed(
      'patch',
      `/api/v1/warehouse-transfers/${fullCycleTransferId}/receive`,
      UserRole.OMBORCHI,
    )
      .send({})
      .expect(200);

    expect(res.body.data.status).toBe('QABUL_QILINDI');
    expect(res.body.data.received_by).toBe(sessions[UserRole.OMBORCHI].id);
    expect(res.body.data.items[0].received_quantity).toBe(30);

    expect(await quantityAt(warehouseBId, productId)).toBe(beforeB + 30);
  });

  it('allaqachon qabul qilingan hujjatni qayta qabul qilish -> 409', async () => {
    await authed(
      'patch',
      `/api/v1/warehouse-transfers/${fullCycleTransferId}/receive`,
      UserRole.OMBORCHI,
    )
      .send({})
      .expect(409);
  });

  it(
    "PARALLEL qabul qilish — bitta hujjatga bir vaqtda 8 ta /receive so'rovi kelsa qoldiq FAQAT bir marta oshadi " +
      "(nachalnik ko'rigi: pessimistic lock transfer qatorida, status tekshiruvi bilan bir xil tranzaksiyada)",
    async () => {
      const beforeA = await quantityAt(warehouseAId, productId);
      const beforeB = await quantityAt(warehouseBId, productId);

      const createRes = await authed(
        'post',
        '/api/v1/warehouse-transfers',
        UserRole.OMBORCHI,
      )
        .send({
          from_warehouse_id: warehouseAId,
          to_warehouse_id: warehouseBId,
          items: [{ product_id: productId, quantity: 8 }],
        })
        .expect(201);
      const parallelTransferId = createRes.body.data.id;
      expect(await quantityAt(warehouseAId, productId)).toBe(beforeA - 8);

      const CONCURRENCY = 8;
      const results = await Promise.allSettled(
        Array.from({ length: CONCURRENCY }, () =>
          authed(
            'patch',
            `/api/v1/warehouse-transfers/${parallelTransferId}/receive`,
            UserRole.OMBORCHI,
          ).send({}),
        ),
      );

      const statuses = results.map((r) =>
        r.status === 'fulfilled' ? r.value.status : -1,
      );
      const okCount = statuses.filter((s) => s === 200).length;
      const conflictCount = statuses.filter((s) => s === 409).length;

      // Faqat BITTASI muvaffaqiyatli bo'lishi kerak — qolganlari 409
      // ("allaqachon qabul qilingan"). Agar bundan ko'p 200 chiqsa — bu
      // qoldiq ikki marotaba (yoki undan ko'p) oshganini bildiradi.
      expect({ okCount, conflictCount, total: CONCURRENCY }).toEqual({
        okCount: 1,
        conflictCount: CONCURRENCY - 1,
        total: CONCURRENCY,
      });

      // Omborga FAQAT bitta marta 8 ta kirim tushgan bo'lishi kerak — 16, 24... emas.
      expect(await quantityAt(warehouseBId, productId)).toBe(beforeB + 8);

      // MT-06 — `stock_movements` RLS ostida.
      const movementCount = await runWithTenantContext(
        { storeId: mainStoreId, bypass: false },
        () =>
          dataSource.getRepository(StockMovement).count({
            where: {
              reference_type: MovementReference.TRANSFER,
              reference_id: parallelTransferId,
              warehouse_id: warehouseBId,
            },
          }),
      );
      expect(movementCount).toBe(1);
    },
  );

  it(
    "PARALLEL receive VA cancel — bir vaqtda ikkisi ham kelsa faqat BITTASI g'alaba qiladi, " +
      "qoldiq ikkalasi bilan birga buzilmaydi (nachalnik ko'rigi, 1b-band)",
    async () => {
      const beforeA = await quantityAt(warehouseAId, productId);
      const beforeB = await quantityAt(warehouseBId, productId);

      const createRes = await authed(
        'post',
        '/api/v1/warehouse-transfers',
        UserRole.OMBORCHI,
      )
        .send({
          from_warehouse_id: warehouseAId,
          to_warehouse_id: warehouseBId,
          items: [{ product_id: productId, quantity: 6 }],
        })
        .expect(201);
      const raceTransferId = createRes.body.data.id;
      expect(await quantityAt(warehouseAId, productId)).toBe(beforeA - 6);

      const [receiveResult, cancelResult] = await Promise.allSettled([
        authed(
          'patch',
          `/api/v1/warehouse-transfers/${raceTransferId}/receive`,
          UserRole.OMBORCHI,
        ).send({}),
        authed(
          'patch',
          `/api/v1/warehouse-transfers/${raceTransferId}/cancel`,
          UserRole.OMBORCHI,
        ),
      ]);

      const receiveStatus =
        receiveResult.status === 'fulfilled' ? receiveResult.value.status : -1;
      const cancelStatus =
        cancelResult.status === 'fulfilled' ? cancelResult.value.status : -1;

      // Faqat bittasi 200 bo'lishi kerak, ikkinchisi 409 — ikkisi ham
      // muvaffaqiyatli bo'lishi (yoki ikkisi ham muvaffaqiyatsiz bo'lishi)
      // mumkin emas.
      const okCount = [receiveStatus, cancelStatus].filter(
        (s) => s === 200,
      ).length;
      const conflictCount = [receiveStatus, cancelStatus].filter(
        (s) => s === 409,
      ).length;
      expect(okCount).toBe(1);
      expect(conflictCount).toBe(1);

      const finalRes = await authed(
        'get',
        `/api/v1/warehouse-transfers/${raceTransferId}`,
        UserRole.ADMIN,
      ).expect(200);
      const finalStatus = finalRes.body.data.status;

      if (receiveStatus === 200) {
        expect(finalStatus).toBe('QABUL_QILINDI');
        expect(await quantityAt(warehouseAId, productId)).toBe(beforeA - 6); // qaytarilmagan
        expect(await quantityAt(warehouseBId, productId)).toBe(beforeB + 6); // bir marta kirim
      } else {
        expect(finalStatus).toBe('BEKOR_QILINGAN');
        expect(await quantityAt(warehouseAId, productId)).toBe(beforeA); // to'liq qaytgan
        expect(await quantityAt(warehouseBId, productId)).toBe(beforeB); // o'zgarmagan
      }
    },
  );

  let shortageTransferId: number;

  it("qisman yo'qotish — qabul qilingan miqdor kam bo'lsa farq yo'qotish, qaytarilmaydi", async () => {
    const beforeA = await quantityAt(warehouseAId, productId2);
    const beforeB = await quantityAt(warehouseBId, productId2);

    const createRes = await authed(
      'post',
      '/api/v1/warehouse-transfers',
      UserRole.OMBORCHI,
    )
      .send({
        from_warehouse_id: warehouseAId,
        to_warehouse_id: warehouseBId,
        items: [{ product_id: productId2, quantity: 20 }],
      })
      .expect(201);
    shortageTransferId = createRes.body.data.id;
    expect(await quantityAt(warehouseAId, productId2)).toBe(beforeA - 20);

    // Yo'lda 5 ta yo'qolgan — faqat 15 ta qabul qilinadi.
    const receiveRes = await authed(
      'patch',
      `/api/v1/warehouse-transfers/${shortageTransferId}/receive`,
      UserRole.OMBORCHI,
    )
      .send({ items: [{ product_id: productId2, received_quantity: 15 }] })
      .expect(200);

    expect(receiveRes.body.data.items[0].received_quantity).toBe(15);
    expect(receiveRes.body.data.status).toBe('QABUL_QILINDI');

    // `to` faqat 15 ta oladi — 5 ta hech qayerga qaytarilmaydi (yo'qotish).
    expect(await quantityAt(warehouseBId, productId2)).toBe(beforeB + 15);
    expect(await quantityAt(warehouseAId, productId2)).toBe(beforeA - 20);
  });

  it("qabul qilingan miqdor yuborilganidan ko'p bo'lsa -> 400", async () => {
    const createRes = await authed(
      'post',
      '/api/v1/warehouse-transfers',
      UserRole.OMBORCHI,
    )
      .send({
        from_warehouse_id: warehouseAId,
        to_warehouse_id: warehouseBId,
        items: [{ product_id: productId, quantity: 5 }],
      })
      .expect(201);
    const id = createRes.body.data.id;

    await authed(
      'patch',
      `/api/v1/warehouse-transfers/${id}/receive`,
      UserRole.OMBORCHI,
    )
      .send({ items: [{ product_id: productId, received_quantity: 999 }] })
      .expect(400);

    // tozalash — to'liq qabul qilib yopamiz
    await authed(
      'patch',
      `/api/v1/warehouse-transfers/${id}/receive`,
      UserRole.OMBORCHI,
    )
      .send({})
      .expect(200);
  });

  let cancelTransferId: number;

  it('YUBORILDI (yolda) holatni bekor qilish -> fromga ortga KIRIM', async () => {
    const beforeA = await quantityAt(warehouseAId, productId);

    const createRes = await authed(
      'post',
      '/api/v1/warehouse-transfers',
      UserRole.OMBORCHI,
    )
      .send({
        from_warehouse_id: warehouseAId,
        to_warehouse_id: warehouseBId,
        items: [{ product_id: productId, quantity: 10 }],
      })
      .expect(201);
    cancelTransferId = createRes.body.data.id;
    expect(await quantityAt(warehouseAId, productId)).toBe(beforeA - 10);

    const cancelRes = await authed(
      'patch',
      `/api/v1/warehouse-transfers/${cancelTransferId}/cancel`,
      UserRole.OMBORCHI,
    ).expect(200);
    expect(cancelRes.body.data.status).toBe('BEKOR_QILINGAN');

    expect(await quantityAt(warehouseAId, productId)).toBe(beforeA);
  });

  it('bekor qilingan hujjatni qayta bekor qilish -> 409', async () => {
    await authed(
      'patch',
      `/api/v1/warehouse-transfers/${cancelTransferId}/cancel`,
      UserRole.OMBORCHI,
    ).expect(409);
  });

  it('bekor qilingan hujjatni qabul qilish -> 409', async () => {
    await authed(
      'patch',
      `/api/v1/warehouse-transfers/${cancelTransferId}/receive`,
      UserRole.OMBORCHI,
    )
      .send({})
      .expect(409);
  });

  it("omborda yetarli qoldiq yo'q bo'lsa -> 409", async () => {
    await authed('post', '/api/v1/warehouse-transfers', UserRole.OMBORCHI)
      .send({
        from_warehouse_id: warehouseAId,
        to_warehouse_id: warehouseBId,
        items: [{ product_id: productId, quantity: 999999 }],
      })
      .expect(409);
  });

  describe('Rol matritsasi — ADMIN/MENEJER/OMBORCHI kiradi, SOTUVCHI kirmaydi', () => {
    it('SOTUVCHI: GET /warehouse-transfers -> 403', async () => {
      await authed(
        'get',
        '/api/v1/warehouse-transfers',
        UserRole.SOTUVCHI,
      ).expect(403);
    });
    it('SOTUVCHI: POST /warehouse-transfers -> 403', async () => {
      await authed('post', '/api/v1/warehouse-transfers', UserRole.SOTUVCHI)
        .send({
          from_warehouse_id: warehouseAId,
          to_warehouse_id: warehouseBId,
          items: [{ product_id: productId, quantity: 1 }],
        })
        .expect(403);
    });
    for (const role of [UserRole.ADMIN, UserRole.MENEJER, UserRole.OMBORCHI]) {
      it(`${role}: GET /warehouse-transfers -> 200`, async () => {
        await authed('get', '/api/v1/warehouse-transfers', role).expect(200);
      });
    }
  });

  /**
   * ADR-12 — an OMBORCHI sees a transfer when he manages its source OR target
   * warehouse; creating needs the source to be his, receiving the target; a
   * transfer touching none of his warehouses is a 404 (read, receive, cancel).
   */
  describe('ADR-12 — OMBORCHI own-warehouse scope', () => {
    let warehouseCId: number;
    let warehouseDId: number;
    let cToATransferId: number;
    let cToDTransferId: number;

    beforeAll(async () => {
      warehouseCId = await createWarehouse(dataSource, `${SUFFIX}-C`);
      warehouseDId = await createWarehouse(dataSource, `${SUFFIX}-D`);
      const admin = sessions[UserRole.ADMIN].token;
      await request(app.getHttpServer())
        .post('/api/v1/stock-movements')
        .set('Authorization', `Bearer ${admin}`)
        .send({
          product_id: productId,
          warehouse_id: warehouseCId,
          type: 'KIRIM',
          quantity: 40,
          reference_type: 'MANUAL',
        })
        .expect(201);
      const make = async (from: number, to: number) => {
        const res = await authed(
          'post',
          '/api/v1/warehouse-transfers',
          UserRole.ADMIN,
        )
          .send({
            from_warehouse_id: from,
            to_warehouse_id: to,
            items: [{ product_id: productId, quantity: 2 }],
          })
          .expect(201);
        return res.body.data.id as number;
      };
      cToATransferId = await make(warehouseCId, warehouseAId);
      cToDTransferId = await make(warehouseCId, warehouseDId);
    }, 60_000);

    afterAll(async () => {
      await runWithTenantContext(
        { storeId: mainStoreId, bypass: false },
        async () => {
          // Transfers of this block touch C or D as source or target (A->C and C->B included).
          const touching =
            'from_warehouse_id = ANY($1) OR to_warehouse_id = ANY($1)';
          const ids = [warehouseCId, warehouseDId];
          await dataSource.query(
            `DELETE FROM warehouse_transfer_items WHERE transfer_id IN (SELECT id FROM warehouse_transfers WHERE ${touching})`,
            [ids],
          );
          await dataSource.query(
            `DELETE FROM warehouse_transfers WHERE ${touching}`,
            [ids],
          );
          await dataSource
            .getRepository(StockMovement)
            .delete({ warehouse_id: warehouseCId });
          await dataSource
            .getRepository(StockMovement)
            .delete({ warehouse_id: warehouseDId });
          await dataSource
            .getRepository(Stock)
            .delete({ warehouse_id: warehouseCId });
          await dataSource
            .getRepository(Stock)
            .delete({ warehouse_id: warehouseDId });
          await dataSource
            .getRepository(Warehouse)
            .delete([warehouseCId, warehouseDId]);
        },
      );
    });

    it('create from a warehouse he does not manage -> 403; an ADMIN may', async () => {
      const body = {
        from_warehouse_id: warehouseCId,
        to_warehouse_id: warehouseAId,
        items: [{ product_id: productId, quantity: 1 }],
      };
      const res = await authed(
        'post',
        '/api/v1/warehouse-transfers',
        UserRole.OMBORCHI,
      )
        .send(body)
        .expect(403);
      expect(res.body.message).toContain('ombor');
      await authed('post', '/api/v1/warehouse-transfers', UserRole.ADMIN)
        .send(body)
        .expect(201);
    });

    it('GET list — visible if the source OR the target is his, a foreign pair is hidden', async () => {
      const keeper = await authed(
        'get',
        '/api/v1/warehouse-transfers?limit=100',
        UserRole.OMBORCHI,
      ).expect(200);
      const ids = keeper.body.data.map((t: { id: number }) => t.id);
      expect(ids).toContain(cToATransferId);
      expect(ids).not.toContain(cToDTransferId);
      const admin = await authed(
        'get',
        '/api/v1/warehouse-transfers?limit=100',
        UserRole.ADMIN,
      ).expect(200);
      const adminIds = admin.body.data.map((t: { id: number }) => t.id);
      expect(adminIds).toEqual(
        expect.arrayContaining([cToATransferId, cToDTransferId]),
      );
    });

    it('GET /:id — 404 for a transfer touching none of his warehouses', async () => {
      await authed(
        'get',
        `/api/v1/warehouse-transfers/${cToATransferId}`,
        UserRole.OMBORCHI,
      ).expect(200);
      await authed(
        'get',
        `/api/v1/warehouse-transfers/${cToDTransferId}`,
        UserRole.OMBORCHI,
      ).expect(404);
      await authed(
        'get',
        `/api/v1/warehouse-transfers/${cToDTransferId}`,
        UserRole.ADMIN,
      ).expect(200);
    });

    it('receive / cancel of a foreign pair -> 404 and the transfer stays untouched', async () => {
      await authed(
        'patch',
        `/api/v1/warehouse-transfers/${cToDTransferId}/receive`,
        UserRole.OMBORCHI,
      )
        .send({})
        .expect(404);
      await authed(
        'patch',
        `/api/v1/warehouse-transfers/${cToDTransferId}/cancel`,
        UserRole.OMBORCHI,
      ).expect(404);
      const after = await authed(
        'get',
        `/api/v1/warehouse-transfers/${cToDTransferId}`,
        UserRole.ADMIN,
      ).expect(200);
      expect(after.body.data.status).toBe('YUBORILDI');
    });

    it('receive needs the TARGET to be his: A->C (target foreign) is 403, C->A (target his) is 200', async () => {
      const out = await authed(
        'post',
        '/api/v1/warehouse-transfers',
        UserRole.OMBORCHI,
      )
        .send({
          from_warehouse_id: warehouseAId,
          to_warehouse_id: warehouseCId,
          items: [{ product_id: productId, quantity: 1 }],
        })
        .expect(201);
      const res = await authed(
        'patch',
        `/api/v1/warehouse-transfers/${out.body.data.id}/receive`,
        UserRole.OMBORCHI,
      )
        .send({})
        .expect(403);
      expect(res.body.message).toContain('ombor');
      await authed(
        'patch',
        `/api/v1/warehouse-transfers/${out.body.data.id}/receive`,
        UserRole.ADMIN,
      )
        .send({})
        .expect(200);

      await authed(
        'patch',
        `/api/v1/warehouse-transfers/${cToATransferId}/receive`,
        UserRole.OMBORCHI,
      )
        .send({})
        .expect(200);
    });

    it('cancel needs one of the two warehouses to be his', async () => {
      const res = await authed(
        'post',
        '/api/v1/warehouse-transfers',
        UserRole.ADMIN,
      )
        .send({
          from_warehouse_id: warehouseCId,
          to_warehouse_id: warehouseBId,
          items: [{ product_id: productId, quantity: 1 }],
        })
        .expect(201);
      await authed(
        'patch',
        `/api/v1/warehouse-transfers/${res.body.data.id}/cancel`,
        UserRole.OMBORCHI,
      ).expect(200);
    });
  });
});

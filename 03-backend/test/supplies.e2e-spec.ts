/**
 * RET-05 (ACCEPTANCE.md, D-bo'lim): ta'minotchilar oldidagi qarz.
 *
 * Stsenariy (ACCEPTANCE talabi so'zma-so'z): faktura -> qoldiq ortishi ->
 * qisman to'lov -> ta'minotchi qarzi kamayishi; akt sverka; OMBORCHI/
 * SOTUVCHI -> 403.
 */
import { Test, type TestingModule } from '@nestjs/testing';
import { ClassSerializerInterceptor, ValidationPipe, type INestApplication } from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import { DataSource } from 'typeorm';
import request from 'supertest';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { AppModule } from '../src/app.module.js';
import {
  AuditLog, Category, Product, Stock, StockMovement, Supplier, SupplierPayment, Supply, Unit, UserRole, Warehouse,
} from '../src/database/entities/index.js';
import { createAllRoleSessions, deleteRoleSessions, type RoleSession } from './helpers/roles.js';
import { createCategory, createSupplier, createUnit, createWarehouse, resolveMainStoreId } from './helpers/fixtures.js';
import { runWithTenantContext } from '../src/common/tenancy/tenant-context.js';

const SUFFIX = `${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
const DENIED_ROLES = [UserRole.OMBORCHI, UserRole.SOTUVCHI];

describe('RET-05 — ta\'minotchi fakturalari va qarz (e2e)', () => {
  let app: INestApplication;
  let dataSource: DataSource;
  let sessions: Record<UserRole, RoleSession>;

  let categoryId: number;
  let unitId: number;
  let warehouseId: number;
  let supplierId: number;
  let productId: number;
  let mainStoreId: number;

  beforeAll(async () => {
    const moduleRef: TestingModule = await Test.createTestingModule({ imports: [AppModule] }).compile();
    app = moduleRef.createNestApplication();
    app.setGlobalPrefix('api/v1', { exclude: ['api/docs'] });
    app.useGlobalPipes(new ValidationPipe({ whitelist: true, forbidNonWhitelisted: true, transform: true }));
    app.useGlobalInterceptors(new ClassSerializerInterceptor(app.get(Reflector)));
    await app.init();
    dataSource = app.get(DataSource);

    mainStoreId = await resolveMainStoreId(dataSource);
    sessions = await createAllRoleSessions(app, dataSource, SUFFIX);
    const adminToken = sessions[UserRole.ADMIN].token;

    categoryId = await createCategory(app, adminToken, SUFFIX);
    unitId = await createUnit(dataSource, SUFFIX);
    warehouseId = await createWarehouse(dataSource, SUFFIX);
    supplierId = await createSupplier(app, adminToken, SUFFIX);

    // To'g'ridan-to'g'ri `Product` repozitoriysi orqali yaratiladi
    // (`createWarehouse` fixture'i bilan bir xil g'oya) — `POST /products`
    // hozir D1 agentining RET-01 (`base_unit_id`) ishi davom etayotgani
    // sababli vaqtincha beqaror; bu RET-05 testlarini D1 ishidan
    // mustaqil qiladi, baribir haqiqiy baza yozuvi (soxtalashtirish emas).
    // MT-06 — `products` RLS ostida, yozuv ANIQ `mainStoreId` kontekstida.
    const productRepo = dataSource.getRepository(Product);
    const product = await runWithTenantContext({ storeId: mainStoreId, bypass: false }, () =>
      productRepo.save(productRepo.create({
        store_id: mainStoreId,
        sku: `E2E-RET05-${SUFFIX}`,
        name: `E2E RET-05 mahsulot ${SUFFIX}`,
        category_id: categoryId,
        unit_id: unitId,
        base_unit_id: unitId,
        supplier_id: supplierId,
        purchase_price: 10000,
        sale_price: 20000,
        min_stock: 1,
      })),
    );
    productId = product.id;
  }, 60_000);

  afterAll(async () => {
    // FK RESTRICT tartibida: supply_items -> supplies -> supplier_payments,
    // keyin mahsulot/ombor/kategoriya/birlik, oxirida sessiyalar.
    // MT-06 — `supplies`/`stock`/`stock_movements`/`products`/`suppliers`/
    // `warehouses`/`categories` RLS ostida. Birinchi so'rov aralash: ichki
    // `SELECT id FROM supplies` RLS ostidagi jadvaldan o'qiydi, shuning
    // uchun u HAM kontekstga o'ralishi kerak (aks holda 0 qator topiladi va
    // `supply_items` jim qoladi). `supplier_payments`/`units` RLS ostida EMAS.
    await runWithTenantContext({ storeId: mainStoreId, bypass: false }, async () => {
      await dataSource.query('DELETE FROM supply_items WHERE supply_id IN (SELECT id FROM supplies WHERE supplier_id = $1)', [supplierId]);
      await dataSource.getRepository(Supply).delete({ supplier_id: supplierId });
      // `supplier_payments` RLS ostida EMAS, lekin FK RESTRICT tartibi
      // sababli `suppliers`ni o'chirishdan OLDIN bo'lishi SHART.
      await dataSource.getRepository(SupplierPayment).delete({ supplier_id: supplierId });
      await dataSource.getRepository(StockMovement).delete({ product_id: productId });
      await dataSource.getRepository(Stock).delete({ product_id: productId });
      await dataSource.getRepository(Product).delete(productId);
      await dataSource.getRepository(Supplier).delete(supplierId);
      await dataSource.getRepository(Warehouse).delete(warehouseId);
      await dataSource.getRepository(Category).delete(categoryId);
    });
    await dataSource.getRepository(Unit).delete(unitId);
    await deleteRoleSessions(dataSource, sessions);
    await app.close();
  });

  function authed(method: 'get' | 'post', path: string, role: UserRole) {
    return request(app.getHttpServer())[method](path).set('Authorization', `Bearer ${sessions[role].token}`);
  }

  async function stockQuantity(): Promise<number> {
    // MT-06 — `stock` RLS ostida.
    const stock = await runWithTenantContext({ storeId: mainStoreId, bypass: false }, () =>
      dataSource.getRepository(Stock).findOne({ where: { product_id: productId, warehouse_id: warehouseId } }),
    );
    return Number(stock?.quantity ?? 0);
  }

  let supplyId: number;

  it('POST /supplies — faktura yaratilganda darhol stock_movements KIRIM va qoldiq ortadi', async () => {
    const before = await stockQuantity();

    const res = await authed('post', '/api/v1/supplies', UserRole.ADMIN)
      .send({
        supplier_id: supplierId,
        warehouse_id: warehouseId,
        invoice_number: `NAK-${SUFFIX}`,
        items: [{ product_id: productId, quantity: 100, purchase_price: 9500 }],
        note: 'E2E faktura',
      })
      .expect(201);

    supplyId = res.body.data.id;
    expect(res.body.data.status).toBe('OCHIQ');
    expect(res.body.data.total_amount).toBe(950000);
    expect(res.body.data.paid_amount).toBe(0);
    expect(res.body.data.items).toHaveLength(1);
    expect(res.body.data.items[0].product).toMatchObject({ id: productId });

    const after = await stockQuantity();
    expect(after).toBe(before + 100);

    // MT-06 — `stock_movements` RLS ostida.
    const movement = await runWithTenantContext({ storeId: mainStoreId, bypass: false }, () =>
      dataSource.getRepository(StockMovement).findOne({
        where: { reference_id: supplyId, product_id: productId },
      }),
    );
    expect(movement).toBeTruthy();
    expect(movement?.type).toBe('KIRIM');
    expect(movement?.reference_type).toBe('SUPPLY');
  });

  it("SYS-02 — faktura yaratilganda audit_logs yozuvi (entity='supplies')", async () => {
    const log = await dataSource.getRepository(AuditLog).findOne({
      where: { entity: 'supplies', entity_id: String(supplyId) },
      order: { created_at: 'DESC' },
    });
    expect(log).toBeTruthy();
    expect(log?.action).toBe('CREATE');
    expect(log?.user_id).toBe(sessions[UserRole.ADMIN].id);
  });

  it('bir xil ta\'minotchi + faktura raqami takrorlansa -> 400', async () => {
    await authed('post', '/api/v1/supplies', UserRole.ADMIN)
      .send({
        supplier_id: supplierId,
        warehouse_id: warehouseId,
        invoice_number: `NAK-${SUFFIX}`,
        items: [{ product_id: productId, quantity: 1, purchase_price: 100 }],
      })
      .expect(400);
  });

  it('GET /suppliers/:id — debt faktura summasiga teng (hali to\'lov yo\'q)', async () => {
    const res = await authed('get', `/api/v1/suppliers/${supplierId}`, UserRole.ADMIN).expect(200);
    expect(res.body.data.debt).toBe(950000);
  });

  it('POST /suppliers/:id/payments — qisman to\'lov qarzni kamaytiradi va fakturani OCHIQ qoldiradi', async () => {
    await authed('post', `/api/v1/suppliers/${supplierId}/payments`, UserRole.ADMIN)
      .send({ amount: 350000, note: "Qisman to'lov" })
      .expect(201);

    const supplierRes = await authed('get', `/api/v1/suppliers/${supplierId}`, UserRole.ADMIN).expect(200);
    expect(supplierRes.body.data.debt).toBe(600000);

    const supplyRes = await authed('get', `/api/v1/supplies/${supplyId}`, UserRole.ADMIN).expect(200);
    expect(supplyRes.body.data.status).toBe('OCHIQ');
    expect(supplyRes.body.data.paid_amount).toBe(350000);
  });

  it('qolgan qarzni to\'liq to\'lash -> faktura YOPILGAN, debt 0', async () => {
    await authed('post', `/api/v1/suppliers/${supplierId}/payments`, UserRole.ADMIN)
      .send({ amount: 600000 })
      .expect(201);

    const supplierRes = await authed('get', `/api/v1/suppliers/${supplierId}`, UserRole.ADMIN).expect(200);
    expect(supplierRes.body.data.debt).toBe(0);

    const supplyRes = await authed('get', `/api/v1/supplies/${supplyId}`, UserRole.ADMIN).expect(200);
    expect(supplyRes.body.data.status).toBe('YOPILGAN');
    expect(supplyRes.body.data.paid_amount).toBe(950000);
  });

  it('GET /suppliers/:id/statement — akt sverka: faktura(+), to\'lovlar(-), yakuniy qoldiq 0', async () => {
    const res = await authed('get', `/api/v1/suppliers/${supplierId}/statement`, UserRole.ADMIN).expect(200);
    expect(res.body.data.closing_balance).toBe(0);
    expect(res.body.data.lines.length).toBeGreaterThanOrEqual(3);
    const types = res.body.data.lines.map((l: { type: string }) => l.type);
    expect(types).toContain('FAKTURA');
    expect(types).toContain('TOLOV');
  });

  it(
    'GET /suppliers/:id/statement — "from" dan OLDINGI operatsiyalar opening_balance ga tushadi, ' +
      "lines bo'sh qolsa ham",
    async () => {
      // Yangi faktura — shu paytgacha debt=0 edi, endi 50000 bo'ladi.
      const res2 = await authed('post', '/api/v1/supplies', UserRole.ADMIN)
        .send({
          supplier_id: supplierId,
          warehouse_id: warehouseId,
          invoice_number: `NAK-2-${SUFFIX}`,
          items: [{ product_id: productId, quantity: 10, purchase_price: 5000 }],
        })
        .expect(201);
      expect(res2.body.data.total_amount).toBe(50000);

      // Ertangi kundan boshlab so'ralsa — bugungi faktura oraliqdan TASHQARIDA
      // qoladi, lekin "opening_balance" (davrdan oldingi qoldiq) sifatida
      // hisobga olinishi SHART — aks holda akt sverka matematikasi buziladi.
      const tomorrow = new Date(Date.now() + 24 * 3600 * 1000).toISOString().slice(0, 10);
      const stmt = await authed('get', `/api/v1/suppliers/${supplierId}/statement?from=${tomorrow}`, UserRole.ADMIN).expect(200);
      expect(stmt.body.data.lines).toHaveLength(0);
      expect(stmt.body.data.opening_balance).toBe(50000);
      expect(stmt.body.data.closing_balance).toBe(50000);
    },
  );

  it(
    "ortiqcha to'lov (umumiy qarzdan ko'p) -> 409 EMAS, debt manfiy bo'ladi (oldindan to'lov/kredit sifatida) — " +
      'ongli qaror: ACCEPTANCE.md RET-05 (RET-04dan farqli) buni taqiqlamaydi',
    async () => {
      const before = await authed('get', `/api/v1/suppliers/${supplierId}`, UserRole.ADMIN).expect(200);
      const currentDebt = before.body.data.debt;
      expect(currentDebt).toBe(50000);

      await authed('post', `/api/v1/suppliers/${supplierId}/payments`, UserRole.ADMIN)
        .send({ amount: currentDebt + 20000 })
        .expect(201);

      const after = await authed('get', `/api/v1/suppliers/${supplierId}`, UserRole.ADMIN).expect(200);
      expect(after.body.data.debt).toBe(-20000);
    },
  );

  describe('SEC-03 bilan bir xil qoida — OMBORCHI/SOTUVCHI uchun 403', () => {
    for (const role of DENIED_ROLES) {
      it(`${role}: GET /supplies -> 403`, async () => {
        await authed('get', '/api/v1/supplies', role).expect(403);
      });
      it(`${role}: POST /supplies -> 403`, async () => {
        await authed('post', '/api/v1/supplies', role)
          .send({ supplier_id: supplierId, warehouse_id: warehouseId, invoice_number: 'X', items: [{ product_id: productId, quantity: 1, purchase_price: 1 }] })
          .expect(403);
      });
      it(`${role}: POST /suppliers/:id/payments -> 403`, async () => {
        await authed('post', `/api/v1/suppliers/${supplierId}/payments`, role).send({ amount: 1 }).expect(403);
      });
      it(`${role}: GET /suppliers/:id/statement -> 403`, async () => {
        await authed('get', `/api/v1/suppliers/${supplierId}/statement`, role).expect(403);
      });
    }
  });

  it('faktura o\'chirilmaydi — DELETE /supplies/:id endpoint umuman yo\'q (404)', async () => {
    await request(app.getHttpServer())
      .delete(`/api/v1/supplies/${supplyId}`)
      .set('Authorization', `Bearer ${sessions[UserRole.ADMIN].token}`)
      .expect(404);
  });

  /**
   * NACHALNIK KO'RIGI (DAT-02/RET-05 kelishmovchiligi, D2 nachalnigi topib,
   * qarorni D1 nachalnigiga (products moduli egasi) topshirgan) — faktura
   * tasdiqlanganda `products.purchase_price` HECH QACHON yangilanmasdi,
   * holbuki DAT-02 COGS'ni aynan shu maydondan muhrlaydi. Tuzatish:
   * `ProductsService.applyIncomingSupply()` — o'rtacha og'irlikli tannarx.
   * O'z alohida mahsuloti bilan — oldingi testlarning holatiga bog'liq
   * emas.
   */
  describe("DAT-02/RET-05 — faktura kelganda o'rtacha og'irlikli tannarx qayta hisoblanadi", () => {
    let wacProductId: number;

    beforeAll(async () => {
      // MT-06 — `products` RLS ostida, yozuv ANIQ `mainStoreId` kontekstida.
      const productRepo = dataSource.getRepository(Product);
      const product = await runWithTenantContext({ storeId: mainStoreId, bypass: false }, () =>
        productRepo.save(productRepo.create({
          store_id: mainStoreId,
          sku: `E2E-WAC-${SUFFIX}`,
          name: `E2E o'rtacha tannarx mahsuloti ${SUFFIX}`,
          category_id: categoryId,
          unit_id: unitId,
          base_unit_id: unitId,
          supplier_id: supplierId,
          purchase_price: 100, // boshlang'ich (hech qachon ishlatilmasligi kerak — qoldiq 0)
          sale_price: 500,
          min_stock: 1,
        })),
      );
      wacProductId = product.id;
    });

    afterAll(async () => {
      // `supply_items` RLS ostida EMAS (shunchaki `product_id` ustunga
      // filtrlanadi, RLS ostidagi jadvaldan ichki SELECT yo'q), lekin
      // `stock_movements`/`stock`/`products` RLS ostida — MT-06.
      await dataSource.query(
        'DELETE FROM supply_items WHERE product_id = $1',
        [wacProductId],
      );
      await runWithTenantContext({ storeId: mainStoreId, bypass: false }, async () => {
        await dataSource.getRepository(StockMovement).delete({ product_id: wacProductId });
        await dataSource.getRepository(Stock).delete({ product_id: wacProductId });
        await dataSource.getRepository(Product).delete(wacProductId);
      });
      await dataSource.getRepository(AuditLog).delete({ entity: 'products', entity_id: String(wacProductId) });
    });

    it("qoldiq 0 bo'lganda birinchi faktura — purchase_price to'g'ridan-to'g'ri kelgan narxga teng bo'ladi", async () => {
      await authed('post', '/api/v1/supplies', UserRole.ADMIN)
        .send({
          supplier_id: supplierId,
          warehouse_id: warehouseId,
          invoice_number: `NAK-WAC1-${SUFFIX}`,
          items: [{ product_id: wacProductId, quantity: 10, purchase_price: 200 }],
        })
        .expect(201);

      // MT-06 — `products` RLS ostida.
      const product = await runWithTenantContext({ storeId: mainStoreId, bypass: false }, () =>
        dataSource.getRepository(Product).findOne({ where: { id: wacProductId } }),
      );
      expect(Number(product!.purchase_price)).toBe(200);
    });

    it("qoldiq bor paytda ikkinchi faktura — o'rtacha og'irlikli formula bo'yicha qayta hisoblanadi", async () => {
      // Oldin: qoldiq=10, narx=200. Endi: 10 dona, narx=400.
      // Kutilgan: (10*200 + 10*400) / 20 = 300.
      await authed('post', '/api/v1/supplies', UserRole.ADMIN)
        .send({
          supplier_id: supplierId,
          warehouse_id: warehouseId,
          invoice_number: `NAK-WAC2-${SUFFIX}`,
          items: [{ product_id: wacProductId, quantity: 10, purchase_price: 400 }],
        })
        .expect(201);

      // MT-06 — `products` RLS ostida.
      const product = await runWithTenantContext({ storeId: mainStoreId, bypass: false }, () =>
        dataSource.getRepository(Product).findOne({ where: { id: wacProductId } }),
      );
      expect(Number(product!.purchase_price)).toBe(300);
    });

    it("SYS-02 — har bir narx o'zgarishi uchun aniq audit yozuvi (action=PURCHASE_PRICE_UPDATED, old/new_value)", async () => {
      const logs = await dataSource.getRepository(AuditLog).find({
        where: { entity: 'products', entity_id: String(wacProductId), action: 'PURCHASE_PRICE_UPDATED' },
        order: { id: 'ASC' },
      });
      expect(logs).toHaveLength(2);
      expect(logs[0]!.old_value).toEqual({ purchase_price: 100 });
      expect(logs[0]!.new_value).toEqual({ purchase_price: 200 });
      expect(logs[1]!.old_value).toEqual({ purchase_price: 200 });
      expect(logs[1]!.new_value).toEqual({ purchase_price: 300 });
    });

    it('SEC-02 — yangilangan purchase_price ham OMBORCHI/SOTUVCHI javobidan olib tashlanadi', async () => {
      for (const role of DENIED_ROLES) {
        const res = await request(app.getHttpServer())
          .get(`/api/v1/products/${wacProductId}`)
          .set('Authorization', `Bearer ${sessions[role].token}`)
          .expect(200);
        expect(res.body.data.purchase_price).toBeUndefined();
      }
      const adminRes = await request(app.getHttpServer())
        .get(`/api/v1/products/${wacProductId}`)
        .set('Authorization', `Bearer ${sessions[UserRole.ADMIN].token}`)
        .expect(200);
      expect(adminRes.body.data.purchase_price).toBe(300);
    });
  });
});

/**
 * ADR-14 — a sale is bound to the register of the seller's own open shift,
 * and cancelling a fiscalized sale queues a REFUND fiscal receipt.
 *
 * BRIEF.md rule 6: the operator key/URL are empty in the test env, so the
 * Null adapter answers every attempt (SOZLANMAGAN) and nothing leaves the
 * machine. A "fiscalized" sale is simulated by writing a MUVAFFAQIYATLI SALE
 * receipt row directly — exactly what a real operator success leaves behind.
 */
import type { INestApplication } from '@nestjs/common';
import { DataSource, In } from 'typeorm';
import request from 'supertest';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import {
  CashRegister,
  CashShift,
  Category,
  Customer,
  FiscalReceipt,
  FiscalReceiptType,
  FiscalStatus,
  Order,
  OrderItem,
  Payment,
  Product,
  StockMovement,
  UserRole,
  Warehouse,
} from '../src/database/entities/index.js';
import { runWithTenantContext } from '../src/common/tenancy/tenant-context.js';
import { createTestApp } from './helpers/app.js';
import {
  createAllRoleSessions,
  deleteRoleSessions,
  type RoleSession,
} from './helpers/roles.js';
import {
  addStock,
  createCategory,
  createCustomer,
  createOrder,
  createProduct,
  createUnit,
  createWarehouse,
  resolveMainStoreId,
} from './helpers/fixtures.js';

const SUFFIX = `fpay-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`;
const PRICE = 40_000;

describe('ADR-14 — sale bound to the register, refund receipt on cancel (e2e)', () => {
  let app: INestApplication;
  let dataSource: DataSource;
  let sessions: Record<UserRole, RoleSession>;
  let mainStoreId: number;
  let categoryId: number;
  let customerId: number;
  let productId: number;
  let registerWarehouseId: number;
  let plainWarehouseId: number;
  let registerId: number;
  const orderIds: number[] = [];

  const tenant = <T>(fn: () => Promise<T>): Promise<T> =>
    runWithTenantContext({ storeId: mainStoreId, bypass: false }, fn);

  const as = (role: UserRole) => ({
    get: (path: string) =>
      request(app.getHttpServer())
        .get(`/api/v1${path}`)
        .set('Authorization', `Bearer ${sessions[role].token}`),
    post: (path: string, body: object) =>
      request(app.getHttpServer())
        .post(`/api/v1${path}`)
        .set('Authorization', `Bearer ${sessions[role].token}`)
        .send(body),
    patch: (path: string, body: object) =>
      request(app.getHttpServer())
        .patch(`/api/v1${path}`)
        .set('Authorization', `Bearer ${sessions[role].token}`)
        .send(body),
  });

  async function sell(
    role: UserRole,
    warehouseId: number,
  ): Promise<Record<string, unknown> & { id: number }> {
    const order = await createOrder(app, sessions[role].token, {
      customer_id: customerId,
      warehouse_id: warehouseId,
      items: [{ product_id: productId, quantity: 1, unit_price: PRICE }],
      payment: { amount: PRICE, method: 'PLASTIK' },
    });
    orderIds.push(order.id);
    return order;
  }

  /** The fire-and-forget fiscal attempt runs after the response — wait for its row. */
  async function waitForReceipts(
    orderId: number,
    type: FiscalReceiptType,
    timeoutMs = 3000,
  ): Promise<FiscalReceipt[]> {
    const deadline = Date.now() + timeoutMs;
    let rows: FiscalReceipt[] = [];
    while (Date.now() < deadline) {
      rows = await tenant(() =>
        dataSource
          .getRepository(FiscalReceipt)
          .find({
            where: { order_id: orderId, receipt_type: type },
            order: { id: 'ASC' },
          }),
      );
      if (rows.length > 0) return rows;
      await new Promise((resolve) => setTimeout(resolve, 50));
    }
    return rows;
  }

  async function markSaleFiscalized(orderId: number): Promise<FiscalReceipt> {
    return tenant(async () => {
      const repo = dataSource.getRepository(FiscalReceipt);
      const sale = await repo.save(
        repo.create({
          store_id: mainStoreId,
          order_id: orderId,
          receipt_type: FiscalReceiptType.SALE,
          refund_of_receipt_id: null,
          status: FiscalStatus.MUVAFFAQIYATLI,
          fiscal_sign: `FB-${SUFFIX}`,
          receipt_number: `R-${orderId}`,
          attempt_count: 1,
          total_amount: PRICE,
        }),
      );
      await dataSource
        .getRepository(Order)
        .update(orderId, { fiscal_status: FiscalStatus.MUVAFFAQIYATLI });
      return sale;
    });
  }

  beforeAll(async () => {
    app = await createTestApp();
    dataSource = app.get(DataSource);
    mainStoreId = await resolveMainStoreId(dataSource);
    sessions = await createAllRoleSessions(app, dataSource, SUFFIX);
    const adminToken = sessions[UserRole.ADMIN].token;

    categoryId = await createCategory(app, adminToken, SUFFIX);
    const unitId = await createUnit(dataSource, SUFFIX);
    customerId = await createCustomer(app, adminToken, SUFFIX);
    registerWarehouseId = await createWarehouse(dataSource, `${SUFFIX}-reg`);
    plainWarehouseId = await createWarehouse(dataSource, `${SUFFIX}-plain`);
    productId = (
      await createProduct(app, adminToken, {
        suffix: SUFFIX,
        categoryId,
        unitId,
        purchasePrice: 10_000,
        salePrice: PRICE,
      })
    ).id;
    await addStock(app, adminToken, {
      productId,
      warehouseId: registerWarehouseId,
      quantity: 50,
    });
    await addStock(app, adminToken, {
      productId,
      warehouseId: plainWarehouseId,
      quantity: 50,
    });

    const register = await as(UserRole.ADMIN)
      .post('/cash-registers', {
        warehouse_id: registerWarehouseId,
        name: `Kassa ${SUFFIX}`.slice(0, 100),
      })
      .expect(201);
    registerId = register.body.data.id as number;

    // The seller opens their own shift on the register.
    await as(UserRole.SOTUVCHI)
      .post('/cash-shifts', {
        warehouse_id: registerWarehouseId,
        cash_register_id: registerId,
        starting_cash: 0,
      })
      .expect(201);
  }, 60_000);

  afterAll(async () => {
    const userIds = Object.values(sessions).map((s) => s.id);
    await tenant(async () => {
      await dataSource
        .getRepository(CashShift)
        .delete({ opened_by: In(userIds) });
      if (orderIds.length > 0) {
        await dataSource
          .getRepository(FiscalReceipt)
          .delete({ order_id: In(orderIds) });
        await dataSource
          .getRepository(Payment)
          .delete({ order_id: In(orderIds) });
        await dataSource
          .getRepository(OrderItem)
          .delete({ order_id: In(orderIds) });
        await dataSource.getRepository(Order).delete(orderIds);
      }
      await dataSource
        .getRepository(StockMovement)
        .delete({ product_id: productId });
      await dataSource.getRepository(Product).delete(productId);
      await dataSource.getRepository(CashRegister).delete(registerId);
      await dataSource
        .getRepository(Warehouse)
        .delete([registerWarehouseId, plainWarehouseId]);
      await dataSource.getRepository(Customer).delete(customerId);
      await dataSource.getRepository(Category).delete(categoryId);
    });
    await deleteRoleSessions(dataSource, sessions);
    await app.close();
  });

  describe('orders.cash_register_id', () => {
    it('a seller with an own register shift in the warehouse -> bound to that register (create, detail, list)', async () => {
      const order = await sell(UserRole.SOTUVCHI, registerWarehouseId);
      expect(order.cash_register_id).toBe(registerId);
      expect(order.cash_register).toEqual({
        id: registerId,
        name: `Kassa ${SUFFIX}`.slice(0, 100),
      });

      const detail = await as(UserRole.ADMIN)
        .get(`/orders/${order.id}`)
        .expect(200);
      expect(detail.body.data.cash_register_id).toBe(registerId);
      expect(detail.body.data.cash_register).toEqual({
        id: registerId,
        name: `Kassa ${SUFFIX}`.slice(0, 100),
      });

      const list = await as(UserRole.ADMIN)
        .get(`/orders?warehouseId=${registerWarehouseId}`)
        .expect(200);
      const row = (
        list.body.data as {
          id: number;
          cash_register_id: number | null;
          cash_register: unknown;
        }[]
      ).find((r) => r.id === order.id);
      expect(row?.cash_register_id).toBe(registerId);
      expect(row?.cash_register).toEqual({
        id: registerId,
        name: `Kassa ${SUFFIX}`.slice(0, 100),
      });
    });

    it('the same seller in a warehouse without their shift -> null', async () => {
      const order = await sell(UserRole.SOTUVCHI, plainWarehouseId);
      expect(order.cash_register_id).toBeNull();
      expect(order.cash_register).toBeNull();
    });

    it("a colleague's register shift does not bind another user's sale -> null", async () => {
      const order = await sell(UserRole.MENEJER, registerWarehouseId);
      expect(order.cash_register_id).toBeNull();
    });

    it('the client cannot choose the register (unknown field -> 400)', async () => {
      await as(UserRole.SOTUVCHI)
        .post('/orders', {
          customer_id: customerId,
          warehouse_id: plainWarehouseId,
          cash_register_id: registerId,
          items: [{ product_id: productId, quantity: 1, unit_price: PRICE }],
        })
        .expect(400);
    });
  });

  describe('refund receipt on cancel', () => {
    it('cancelling a fiscalized sale writes a REFUND receipt pointing at the sale receipt', async () => {
      const order = await sell(UserRole.SOTUVCHI, registerWarehouseId);
      await waitForReceipts(order.id, FiscalReceiptType.SALE);
      const sale = await markSaleFiscalized(order.id);

      await as(UserRole.MENEJER)
        .patch(`/orders/${order.id}/status`, { status: 'BEKOR_QILINGAN' })
        .expect(200);

      const refunds = await waitForReceipts(order.id, FiscalReceiptType.REFUND);
      expect(refunds).toHaveLength(1);
      expect(refunds[0]!.refund_of_receipt_id).toBe(sale.id);
      // Null adapter in tests: an honest SOZLANMAGAN, never a fake success.
      expect(refunds[0]!.status).toBe(FiscalStatus.SOZLANMAGAN);

      const status = await as(UserRole.ADMIN)
        .get(`/fiscal/orders/${order.id}`)
        .expect(200);
      // The refund does not overwrite the sale status of the order.
      expect(status.body.data.fiscal_status).toBe(FiscalStatus.MUVAFFAQIYATLI);
      const receipts = status.body.data.receipts as {
        id: number;
        receipt_type: string;
        refund_of_receipt_id: number | null;
      }[];
      expect(receipts.find((r) => r.id === sale.id)).toMatchObject({
        receipt_type: 'SALE',
        refund_of_receipt_id: null,
      });
      expect(receipts.find((r) => r.id === refunds[0]!.id)).toMatchObject({
        receipt_type: 'REFUND',
        refund_of_receipt_id: sale.id,
      });
    });

    it('cancelling a sale that was never fiscalized writes no REFUND receipt', async () => {
      const order = await sell(UserRole.SOTUVCHI, registerWarehouseId);
      await waitForReceipts(order.id, FiscalReceiptType.SALE);

      await as(UserRole.MENEJER)
        .patch(`/orders/${order.id}/status`, { status: 'BEKOR_QILINGAN' })
        .expect(200);

      // The cancel hook is fire-and-forget; give it time to (not) write a row.
      const refunds = await waitForReceipts(
        order.id,
        FiscalReceiptType.REFUND,
        1000,
      );
      expect(refunds).toHaveLength(0);
    });
  });
});

/**
 * `OrdersService.completeDelivery` authorization. The endpoint can be granted to
 * any role (`orders.delivery.complete`), so only ADMIN/MENEJER may complete a
 * delivery assigned to somebody else.
 *
 * No database: the fake order is already delivered, so a caller who passes the
 * authorization check gets a 409 and one who does not gets a 403.
 */
import { ConflictException, ForbiddenException } from '@nestjs/common';
import { describe, expect, it, vi } from 'vitest';
import type { DataSource, Repository } from 'typeorm';
import {
  DeliveryStatus, Order, OrderItem, User, UserRole, UserStore,
} from '../../database/entities/index.js';
import type { AuthUser } from '../../common/index.js';
import type { AuditLogsService } from '../audit-logs/audit-logs.service.js';
import type { FiscalService } from '../fiscal/fiscal.service.js';
import { OrdersService } from './orders.service.js';

const ASSIGNEE_ID = 99;

function makeService(): OrdersService {
  const order = { id: 1, store_id: 1, delivery_user_id: ASSIGNEE_ID, delivery_status: DeliveryStatus.YETKAZILDI };
  const qb: Record<string, unknown> = {};
  const self = () => qb;
  qb.setLock = vi.fn(self);
  qb.where = vi.fn(self);
  qb.andWhere = vi.fn(self);
  qb.getOne = vi.fn(async () => order);
  const manager = { getRepository: () => ({ createQueryBuilder: () => qb }) };
  const dataSource = {
    transaction: async (cb: (m: typeof manager) => unknown) => cb(manager),
  } as unknown as DataSource;

  return new OrdersService(
    {} as Repository<Order>, {} as Repository<OrderItem>, {} as Repository<User>, {} as Repository<UserStore>,
    dataSource, {} as AuditLogsService, {} as FiscalService,
  );
}

function user(role: UserRole, id: number): AuthUser {
  return { id, email: 'x@binokor.uz', role, storeId: 1 };
}

describe('OrdersService.completeDelivery — who may complete a delivery', () => {
  it.each([UserRole.SOTUVCHI, UserRole.OMBORCHI, UserRole.SUPERADMIN])(
    '%s cannot complete a delivery assigned to somebody else (403)',
    async (role) => {
      await expect(makeService().completeDelivery(1, user(role, 5))).rejects.toBeInstanceOf(ForbiddenException);
    },
  );

  it.each([UserRole.SOTUVCHI, UserRole.OMBORCHI])('%s may complete their own assigned delivery', async (role) => {
    await expect(makeService().completeDelivery(1, user(role, ASSIGNEE_ID))).rejects.toBeInstanceOf(ConflictException);
  });

  it.each([UserRole.ADMIN, UserRole.MENEJER])('%s may complete any delivery', async (role) => {
    await expect(makeService().completeDelivery(1, user(role, 5))).rejects.toBeInstanceOf(ConflictException);
  });
});

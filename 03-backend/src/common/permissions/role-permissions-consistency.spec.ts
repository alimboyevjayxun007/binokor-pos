/**
 * PRM-01/PRM-02 (ACCEPTANCE-2.md) — three things must never drift apart
 * silently:
 *   1) the frozen default matrix (`default-role-matrix.ts`),
 *   2) the `role_permissions` table,
 *   3) the guard on every HTTP handler of the application.
 *
 * Controllers are discovered from the source tree, not from the route map, so a
 * new controller or handler without a guard fails here (an undecorated handler
 * is open to every authenticated user).
 *
 * Connects to `binokor_test` only (`createTestDataSource()`), sends no HTTP.
 */
import 'reflect-metadata';
import { readdirSync, readFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { MetadataScanner } from '@nestjs/core';
import { PATH_METADATA } from '@nestjs/common/constants';
import type { Type } from '@nestjs/common';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import type { DataSource } from 'typeorm';
import { ROLES_KEY } from '../decorators/roles.decorator.js';
import { IS_PUBLIC_KEY } from '../decorators/public.decorator.js';
import { REQUIRE_PERMISSION_KEY } from '../decorators/require-permission.decorator.js';
import { UserRole } from '../../database/entities/enums.js';
import { ROUTE_PERMISSION_MAP } from './route-permission-map.js';
import { DEFAULT_ROLE_MATRIX } from './default-role-matrix.js';
import { createTestDataSource } from '../../../test/helpers/test-datasource.js';

const SOURCE_ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');

/** Self-service routes: the resource is the caller, so no role or permission applies. */
const AUTH_SELF_SERVICE = [
  'register', 'login', 'refresh', 'selectStore', 'logout', 'me', 'exportMyData', 'updateProfile', 'changePassword',
].map((handler) => `AuthController.${handler}`);

/** Unauthenticated routes (`@Public()`): no user exists, so no role or permission applies. */
const PUBLIC_ROUTES = ['HealthController.database', 'PaymeController.handle'];

/** Mapped routes that stay undecorated: open to all roles, and SUPERADMIN needs them. */
const OPEN_ROUTES = ['UnitsController.findAll', 'ShopConfigController.getReceiptConfig'];

/** Superadmin controllers keep `@Roles(SUPERADMIN)` plus the permission listed here (if any). */
const SUPERADMIN_CONTROLLERS: Record<string, string[] | undefined> = {
  SuperadminPermissionsController: undefined,
  SuperadminUserPermissionsController: ['platform.permissions.manage'],
  SuperadminStoresController: ['platform.stores.manage'],
  SuperadminUsersController: ['platform.users.manage'],
  SuperadminTariffsController: ['platform.tariffs.manage'],
  SuperadminSubscriptionsController: ['platform.subscriptions.manage'],
};

/**
 * Which permission each handler requires, frozen on purpose: editing a decorator
 * together with the route map changes who may call it, so it must also be
 * changed here.
 */
const FROZEN_BINDINGS: Record<string, string> = {
  'UsersController.findAll': 'users.manage',
  'UsersController.findOne': 'users.manage',
  'UsersController.create': 'users.manage',
  'UsersController.update': 'users.manage',
  'UsersController.remove': 'users.manage',
  'CategoriesController.findAll': 'categories.read',
  'CategoriesController.create': 'categories.manage',
  'CategoriesController.update': 'categories.manage',
  'CategoriesController.remove': 'categories.manage',
  'UnitsController.findAll': 'units.read',
  'WarehousesController.findAll': 'warehouses.read',
  'WarehousesController.findOne': 'warehouses.read',
  'WarehousesController.create': 'warehouses.manage',
  'WarehousesController.update': 'warehouses.manage',
  'WarehousesController.remove': 'warehouses.manage',
  'SuppliersController.findAll': 'suppliers.read',
  'SuppliersController.findOne': 'suppliers.read',
  'SuppliersController.create': 'suppliers.manage',
  'SuppliersController.update': 'suppliers.manage',
  'SuppliersController.remove': 'suppliers.manage',
  'SuppliersController.recordPayment': 'suppliers.payments.create',
  'SuppliersController.statement': 'suppliers.statement.read',
  'SuppliesController.findAll': 'supplies.manage',
  'SuppliesController.findOne': 'supplies.manage',
  'SuppliesController.create': 'supplies.manage',
  'ProductsController.findLowStock': 'products.read',
  'ProductsController.findByBarcode': 'products.read',
  'ProductsController.findAll': 'products.read',
  'ProductsController.findOne': 'products.read',
  'ProductsController.create': 'products.create',
  'ProductsController.update': 'products.update',
  'ProductsController.remove': 'products.delete',
  'StockController.summary': 'stock.read',
  'StockController.findAll': 'stock.read',
  'StockMovementsController.findAll': 'stock_movements.read',
  'StockMovementsController.create': 'stock_movements.create',
  'WarehouseTransfersController.findAll': 'warehouse_transfers.manage',
  'WarehouseTransfersController.findOne': 'warehouse_transfers.manage',
  'WarehouseTransfersController.create': 'warehouse_transfers.manage',
  'WarehouseTransfersController.receive': 'warehouse_transfers.manage',
  'WarehouseTransfersController.cancel': 'warehouse_transfers.manage',
  'CustomersController.findAll': 'customers.read',
  'CustomersController.findOne': 'customers.read',
  'CustomersController.create': 'customers.create',
  'CustomersController.update': 'customers.update',
  'CustomersController.remove': 'customers.delete',
  'CustomersController.anonymize': 'customers.anonymize',
  'CustomersController.payDebt': 'customers.payments.create',
  'OrdersController.deliveryCandidates': 'orders.delivery_candidates.read',
  'OrdersController.findAll': 'orders.read',
  'OrdersController.findOne': 'orders.read',
  'OrdersController.create': 'orders.create',
  'OrdersController.updateStatus': 'orders.update_status',
  'OrdersController.addPayment': 'orders.payments.create',
  'OrdersController.assignDelivery': 'orders.delivery.assign',
  'OrdersController.completeDelivery': 'orders.delivery.complete',
  'ReportsController.dashboard': 'reports.dashboard',
  'ReportsController.salesChart': 'reports.dashboard',
  'ReportsController.sales': 'reports.sales',
  'ReportsController.stock': 'reports.stock',
  'ReportsController.topProducts': 'reports.top_products',
  'ReportsController.abc': 'reports.abc',
  'AuditLogsController.findAll': 'audit_logs.read',
  'CashShiftsController.findAll': 'cash_shifts.read',
  'CashShiftsController.current': 'cash_shifts.current.read',
  'CashShiftsController.open': 'cash_shifts.open',
  'CashShiftsController.close': 'cash_shifts.close',
  'CashShiftsController.forceClose': 'cash_shifts.force_close',
  'CashRegistersController.findAll': 'cash_registers.read',
  'CashRegistersController.findOne': 'cash_registers.read',
  'CashRegistersController.create': 'cash_registers.manage',
  'CashRegistersController.update': 'cash_registers.manage',
  'CashRegistersController.testPrint': 'cash_registers.manage',
  'StoreRequisitesController.getRequisites': 'shop_config.read',
  'StoreRequisitesController.updateRequisites': 'stores.requisites.manage',
  'SubscriptionController.current': 'subscription.read',
  'SubscriptionController.tariffs': 'subscription.read',
  'SubscriptionController.createInvoice': 'subscription.pay',
  'SubscriptionController.invoices': 'subscription.read',
  'SubscriptionController.createCard': 'subscription.pay',
  'SubscriptionController.cardVerifyCode': 'subscription.pay',
  'SubscriptionController.cardVerify': 'subscription.pay',
  'SubscriptionController.payByCard': 'subscription.pay',
  'FiscalController.offlineWarnings': 'fiscal.offline_warnings.read',
  'FiscalController.getStatus': 'fiscal.status.read',
  'FiscalController.retry': 'fiscal.retry',
  'ShopConfigController.getReceiptConfig': 'shop_config.read',
};

const metadataScanner = new MetadataScanner();

interface Handler {
  controller: Type<unknown>;
  name: string;
  /** `ControllerName.handlerName` */
  id: string;
}

function handlerFunction(controller: Type<unknown>, name: string): object {
  return (controller.prototype as Record<string, unknown>)[name] as object;
}

/** Real HTTP handlers only (they carry `PATH_METADATA`). */
function httpHandlers(controller: Type<unknown>): Handler[] {
  return metadataScanner
    .getAllMethodNames(controller.prototype as object)
    .filter((name) => Reflect.getMetadata(PATH_METADATA, handlerFunction(controller, name)) !== undefined)
    .map((name) => ({ controller, name, id: `${controller.name}.${name}` }));
}

/** Same precedence as `Reflector.getAllAndOverride` in both guards: handler first, then class. */
function effectiveMetadata<T>(key: string, handler: Handler): T | undefined {
  const own = Reflect.getMetadata(key, handlerFunction(handler.controller, handler.name)) as T | undefined;
  return own ?? (Reflect.getMetadata(key, handler.controller) as T | undefined);
}

async function discoverControllers(): Promise<{ controllers: Type<unknown>[]; declared: number }> {
  const files = readdirSync(SOURCE_ROOT, { recursive: true, encoding: 'utf8' })
    .filter((file) => file.endsWith('.ts') && !file.endsWith('.spec.ts'))
    .map((file) => path.join(SOURCE_ROOT, file));

  const controllers: Type<unknown>[] = [];
  let declared = 0;
  for (const file of files) {
    const occurrences = readFileSync(file, 'utf8').match(/^\s*@Controller\(/gm)?.length ?? 0;
    if (occurrences === 0) continue;
    declared += occurrences;
    const exported = (await import(/* @vite-ignore */ pathToFileURL(file).href)) as Record<string, unknown>;
    for (const value of Object.values(exported)) {
      if (typeof value === 'function' && Reflect.getMetadata(PATH_METADATA, value) !== undefined) {
        controllers.push(value as Type<unknown>);
      }
    }
  }
  return { controllers, declared };
}

const discovered = await discoverControllers();
const allHandlers = discovered.controllers.flatMap(httpHandlers);
const mappedIds = new Map(ROUTE_PERMISSION_MAP.map((e) => [`${e.controller.name}.${e.handler}`, e]));
const guardedEntries = ROUTE_PERMISSION_MAP.filter((e) => !OPEN_ROUTES.includes(`${e.controller.name}.${e.handler}`));

function pairs(rows: { role: UserRole; permission_code: string }[]): string[] {
  return rows.map((row) => `${row.permission_code}:${row.role}`).sort();
}

describe('PRM — default matrix, role_permissions and route guards stay consistent', () => {
  let dataSource: DataSource;

  beforeAll(async () => {
    dataSource = await createTestDataSource();
  });

  afterAll(async () => {
    await dataSource.destroy();
  });

  describe('role_permissions', () => {
    it('equals the frozen default matrix exactly', async () => {
      const rows: { role: UserRole; permission_code: string }[] = await dataSource.query(
        'SELECT role, permission_code FROM role_permissions',
      );
      const frozen = Object.entries(DEFAULT_ROLE_MATRIX).flatMap(([permission_code, roles]) =>
        roles.map((role) => ({ permission_code, role })),
      );
      expect(pairs(rows)).toEqual(pairs(frozen));
    });

    it("every code of the matrix and of the route map exists in the 'permissions' table", async () => {
      const rows: { code: string }[] = await dataSource.query('SELECT code FROM permissions');
      const dbCodes = new Set(rows.map((r) => r.code));
      const wanted = new Set([...Object.keys(DEFAULT_ROLE_MATRIX), ...ROUTE_PERMISSION_MAP.map((e) => e.code)]);
      expect([...wanted].filter((code) => !dbCodes.has(code))).toEqual([]);
    });

    it('platform.* codes belong to SUPERADMIN only', () => {
      const platform = Object.entries(DEFAULT_ROLE_MATRIX).filter(([code]) => code.startsWith('platform.'));
      expect(platform).toHaveLength(6);
      for (const [code, roles] of platform) expect(roles, code).toEqual([UserRole.SUPERADMIN]);
    });

    it('SUPERADMIN holds no store code except audit_logs.read', () => {
      const codes = Object.entries(DEFAULT_ROLE_MATRIX)
        .filter(([code, roles]) => !code.startsWith('platform.') && roles.includes(UserRole.SUPERADMIN))
        .map(([code]) => code);
      expect(codes).toEqual(['audit_logs.read']);
    });
  });

  describe('route map', () => {
    it('has 87 entries (85 guarded routes and 2 open ones)', () => {
      expect(ROUTE_PERMISSION_MAP).toHaveLength(87);
      expect(mappedIds.size).toBe(87);
      expect(guardedEntries).toHaveLength(85);
    });

    it('binds every handler to exactly the frozen permission', () => {
      const actual = Object.fromEntries([...mappedIds].map(([id, entry]) => [id, entry.code]));
      expect(actual).toEqual(FROZEN_BINDINGS);
    });

    it('has no dangling entry', () => {
      const existing = new Set(allHandlers.map((h) => h.id));
      expect([...mappedIds.keys()].filter((id) => !existing.has(id))).toEqual([]);
      for (const entry of ROUTE_PERMISSION_MAP) expect(discovered.controllers).toContain(entry.controller);
    });
  });

  describe('guards on every controller of the application', () => {
    it('discovers every declared controller', () => {
      expect(discovered.controllers).toHaveLength(discovered.declared);
      expect(new Set(discovered.controllers.map((c) => c.name)).size).toBe(discovered.declared);
    });

    it('every handler is either mapped or an explicit exemption', () => {
      const unaccounted = allHandlers
        .filter((h) => !mappedIds.has(h.id))
        .filter((h) => !AUTH_SELF_SERVICE.includes(h.id) && !PUBLIC_ROUTES.includes(h.id) && !(h.controller.name in SUPERADMIN_CONTROLLERS))
        .map((h) => h.id);
      expect(unaccounted).toEqual([]);
    });

    it('every listed exemption still exists', () => {
      const existing = new Set(allHandlers.map((h) => h.id));
      expect([...AUTH_SELF_SERVICE, ...PUBLIC_ROUTES, ...OPEN_ROUTES].filter((id) => !existing.has(id))).toEqual([]);
      const names = discovered.controllers.map((c) => c.name);
      expect(Object.keys(SUPERADMIN_CONTROLLERS).filter((name) => !names.includes(name))).toEqual([]);
    });

    it.each(guardedEntries.map((e) => [`${e.controller.name}.${e.handler}`, e.code, e] as const))(
      '%s is guarded by exactly @RequirePermission(%s), without @Roles',
      (id, code, { controller, handler }) => {
        const target: Handler = { controller, name: handler, id };
        expect(effectiveMetadata<string[]>(REQUIRE_PERMISSION_KEY, target)).toEqual([code]);
        expect(Reflect.getMetadata(ROLES_KEY, handlerFunction(controller, handler))).toBeUndefined();
        expect(Reflect.getMetadata(ROLES_KEY, controller)).toBeUndefined();
      },
    );

    it.each(OPEN_ROUTES)('%s stays undecorated', (id) => {
      const handler = allHandlers.find((h) => h.id === id)!;
      expect(effectiveMetadata(REQUIRE_PERMISSION_KEY, handler)).toBeUndefined();
      expect(effectiveMetadata(ROLES_KEY, handler)).toBeUndefined();
    });

    it.each(PUBLIC_ROUTES)('%s is @Public() and carries no role or permission guard', (id) => {
      const handler = allHandlers.find((h) => h.id === id)!;
      expect(effectiveMetadata(IS_PUBLIC_KEY, handler)).toBe(true);
      expect(effectiveMetadata(REQUIRE_PERMISSION_KEY, handler)).toBeUndefined();
      expect(effectiveMetadata(ROLES_KEY, handler)).toBeUndefined();
    });

    it('superadmin handlers require the SUPERADMIN role and their platform permission', () => {
      const handlers = allHandlers.filter((h) => h.controller.name in SUPERADMIN_CONTROLLERS);
      expect(handlers.length).toBeGreaterThan(0);
      for (const handler of handlers) {
        expect(effectiveMetadata(ROLES_KEY, handler), handler.id).toEqual([UserRole.SUPERADMIN]);
        expect(effectiveMetadata(REQUIRE_PERMISSION_KEY, handler), handler.id).toEqual(
          SUPERADMIN_CONTROLLERS[handler.controller.name],
        );
      }
    });
  });
});

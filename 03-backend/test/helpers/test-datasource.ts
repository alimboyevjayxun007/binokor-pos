/**
 * Standalone TypeORM `DataSource` — `*.service.spec.ts` testlari (masalan
 * `stock.service.spec.ts`, `orders.service.spec.ts`, `reports.service.spec.ts`)
 * xizmat qatlamini NestJS DI konteyneri ORQALI emas, to'g'ridan-to'g'ri
 * (`new XService(repo1, repo2, ...)`) qurib, haqiqiy SQL ustida (masshtab,
 * poyga holati, COGS kabi — mock bilan tekshirib bo'lmaydigan) sinaydi.
 *
 * MUHIM (BRIEF.md 3-band): bu DataSource `process.env.DB_NAME`ga QARAMAYDI —
 * baza nomi doim `binokor_test`ga QATTIQ YOZILGAN. `npm test` (unit svita)
 * odatda `DB_NAME` muhit o'zgaruvchisisiz yuritiladi, `.env`dagi standart esa
 * `binokor_db` (haqiqiy 48 mahsulot/18 mijoz/109 sotuvlik ma'lumot) — shu
 * sababli bu yerda ataylab `binokor_test` qattiq yozilgan, toki unit test
 * HECH QACHON tasodifan real bazani bulg'amasin.
 */
import 'reflect-metadata';
import { config as loadEnv } from 'dotenv';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { DataSource } from 'typeorm';
import {
  AuditLog, Category, Customer, Order, OrderItem, Payment, Product, ProductPrice, Stock,
  StockMovement, Supplier, SupplierPayment, Supply, SupplyItem, Unit, UnitConversion, User,
  Warehouse, WarehouseTransfer, WarehouseTransferItem,
} from '../../src/database/entities/index.js';

const here = path.dirname(fileURLToPath(import.meta.url));
// `override: false` (dotenv standarti) — allaqachon o'rnatilgan muhit
// o'zgaruvchilari (masalan CI/shell eksporti) ustidan YOZILMAYDI.
loadEnv({ path: path.resolve(here, '../../.env') });

const ENTITIES = [
  User, Category, Unit, Supplier, Warehouse, Product,
  Stock, StockMovement, Customer, Order, OrderItem, Payment, AuditLog,
  UnitConversion, ProductPrice,
  Supply, SupplyItem, SupplierPayment, WarehouseTransfer, WarehouseTransferItem,
];

export async function createTestDataSource(): Promise<DataSource> {
  const dataSource = new DataSource({
    type: 'postgres',
    host: process.env.DB_HOST ?? '127.0.0.1',
    port: Number(process.env.DB_PORT ?? 5432),
    username: process.env.DB_USER ?? 'postgres',
    password: process.env.DB_PASSWORD ?? '',
    // Qattiq yozilgan — yuqoridagi izohga qarang.
    database: 'binokor_test',
    entities: ENTITIES,
    synchronize: false,
    logging: false,
  });
  await dataSource.initialize();
  return dataSource;
}

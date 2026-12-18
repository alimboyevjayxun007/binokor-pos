import { Module } from '@nestjs/common';
import { ConfigModule, ConfigService } from '@nestjs/config';
import { TypeOrmModule } from '@nestjs/typeorm';
import { APP_FILTER, APP_GUARD, APP_INTERCEPTOR } from '@nestjs/core';
import { ThrottlerModule } from '@nestjs/throttler';

import configuration from './config/configuration.js';
import { envValidationSchema } from './config/validation.js';
import { ALL_ENTITIES } from './database/entities/index.js';

import {
  HttpExceptionFilter, ResponseInterceptor, RolesGuard, PermissionsGuard, SubscriptionGuard,
} from './common/index.js';
import { TenancyInterceptor } from './common/interceptors/tenancy.interceptor.js';
import { ensurePgRlsPatchApplied } from './common/tenancy/pg-rls.patch.js';
import { JwtAuthGuard } from './modules/auth/jwt-auth.guard.js';

// MT-06 (ACCEPTANCE-2.md) — `pg.Pool.prototype.connect` patchi MODUL
// YUKLANGANDA (har qanday DataSource/Pool yaratilishidan OLDIN) bir marta
// qo'llanadi — shu bilan `TenancyInterceptor` o'rnatgan kontekst HAR bir
// pool-checkout'da `app.current_store_id`/`app.bypass_rls`ga yoziladi
// (tafsilot: `common/tenancy/pg-rls.patch.ts`).
ensurePgRlsPatchApplied();

import { AuthModule } from './modules/auth/auth.module.js';
import { UsersModule } from './modules/users/users.module.js';
import { CategoriesModule } from './modules/categories/categories.module.js';
import { UnitsModule } from './modules/units/units.module.js';
import { SuppliersModule } from './modules/suppliers/suppliers.module.js';
import { WarehousesModule } from './modules/warehouses/warehouses.module.js';
import { ProductsModule } from './modules/products/products.module.js';
import { StockModule } from './modules/stock/stock.module.js';
import { CustomersModule } from './modules/customers/customers.module.js';
import { OrdersModule } from './modules/orders/orders.module.js';
import { ReportsModule } from './modules/reports/reports.module.js';
import { AuditLogsModule } from './modules/audit-logs/audit-logs.module.js';
import { AuditInterceptor } from './modules/audit-logs/audit.interceptor.js';
import { AuditedThrottlerGuard } from './modules/audit-logs/audited-throttler.guard.js';
import { SuppliesModule } from './modules/supplies/supplies.module.js';
import { WarehouseTransfersModule } from './modules/warehouse-transfers/warehouse-transfers.module.js';
import { FiscalModule } from './modules/fiscal/fiscal.module.js';
import { CashShiftsModule } from './modules/cash-shifts/cash-shifts.module.js';
import { CashRegistersModule } from './modules/cash-registers/cash-registers.module.js';
import { ShopConfigModule } from './modules/shop-config/shop-config.module.js';
import { SuperadminModule } from './modules/superadmin/superadmin.module.js';
import { HealthModule } from './modules/health/health.module.js';
import { PaymeModule } from './modules/payme/payme.module.js';
import { SubscriptionModule } from './modules/subscription/subscription.module.js';

@Module({
  imports: [
    ConfigModule.forRoot({
      isGlobal: true,
      load: [configuration],
      validationSchema: envValidationSchema,
      envFilePath: ['.env'],
    }),

    TypeOrmModule.forRootAsync({
      inject: [ConfigService],
      useFactory: (config: ConfigService) => ({
        type: 'postgres' as const,
        host: config.get<string>('database.host')!,
        port: config.get<number>('database.port')!,
        username: config.get<string>('database.username')!,
        password: config.get<string>('database.password')!,
        database: config.get<string>('database.database')!,
        entities: ALL_ENTITIES,
        synchronize: config.get<boolean>('database.synchronize') ?? false,
        logging: config.get<boolean>('database.logging') ?? false,
      }),
    }),

    // SYS-01 — global so'rov cheklovi. Standart (generic) nomli cheklov
    // `AuthController`dagi `/login`, `/register`, `/refresh` da
    // `@Throttle({ default: {...} })` orqali qattiqroq qiymatga almashtiriladi.
    ThrottlerModule.forRootAsync({
      inject: [ConfigService],
      useFactory: (config: ConfigService) => ({
        throttlers: [
          {
            name: 'default',
            ttl: (config.get<number>('throttle.ttl') ?? 60) * 1000,
            limit: config.get<number>('throttle.limit') ?? 100,
          },
        ],
        errorMessage: "Juda ko'p so'rov yuborildi. Birozdan keyin qaytadan urinib ko'ring.",
      }),
    }),

    AuthModule,
    UsersModule,
    CategoriesModule,
    UnitsModule,
    SuppliersModule,
    WarehousesModule,
    ProductsModule,
    StockModule,
    CustomersModule,
    OrdersModule,
    ReportsModule,
    AuditLogsModule,
    SuppliesModule,
    WarehouseTransfersModule,
    // POS-05 — `@Global()`: `OrdersService` (D3 agenti `src/modules/orders/**`ni
    // kengaytirmoqda) `orders.module.ts`ni tahrirlamasdan `FiscalService`ni
    // inject qila oladi (`fiscal.module.ts` izohiga qarang).
    FiscalModule,
    // POS-03 — `@Global()` (`cash-shifts.module.ts` izohiga qarang): FiscalModule
    // bilan BIR XIL sabab — `OrdersService` (D3/E2 ayni paytda kengaytirgan
    // `src/modules/orders/**`) `orders.module.ts`ga tegmasdan
    // `CashShiftsService`ni inject qila oladi.
    CashShiftsModule,
    CashRegistersModule,
    // DE-FIX band 1 — `GET /config/receipt` (POS-02 chek rekvizitlari).
    ShopConfigModule,
    // PRM-01/02/04/06/07 — SUPERADMIN ruxsat boshqaruvi (`/superadmin/*`).
    SuperadminModule,
    // ADR-15/16 — store subscription (`/subscription/*`, tariff limits) and Payme (`POST /payme`).
    SubscriptionModule,
    PaymeModule,
    // Public, non-production `GET /health/database` for the integration script.
    HealthModule,
  ],
  providers: [
    // Tartib muhim: avval so'rov tezligi, keyin autentifikatsiya, keyin rol tekshiruvi.
    // `AuditedThrottlerGuard` — oddiy `ThrottlerGuard`, lekin 429 bo'lganda buni
    // SYS-02 audit jurnaliga ham yozadi (ACCEPTANCE.md SYS-01 talabi).
    { provide: APP_GUARD, useClass: AuditedThrottlerGuard },
    { provide: APP_GUARD, useClass: JwtAuthGuard },
    { provide: APP_GUARD, useClass: RolesGuard },
    // PRM-01/02/03 — runs after `RolesGuard` and checks `@RequirePermission(...)`
    // against the effective (role + per-user override) permissions.
    { provide: APP_GUARD, useClass: PermissionsGuard },
    // ADR-16 — restricted store (expired subscription / manual): 402 except `@AllowWhenRestricted()`.
    { provide: APP_GUARD, useClass: SubscriptionGuard },
    // MT-06 — BIRINCHI interceptor: RLS kontekstini (`app.current_store_id`)
    // ResponseInterceptor/AuditInterceptor VA butun controller/servis
    // zanjiridan OLDIN o'rnatadi (Guard'lar — demak `request.user` —
    // interceptor'lardan OLDIN ishlagani uchun bu yerda allaqachon mavjud).
    { provide: APP_INTERCEPTOR, useClass: TenancyInterceptor },
    { provide: APP_INTERCEPTOR, useClass: ResponseInterceptor },
    // AuditInterceptor ResponseInterceptor dan KEYIN — shuning uchun u hali
    // o'ralmagan (xom) javob tanasini ko'radi (`audit.interceptor.ts` izohi).
    { provide: APP_INTERCEPTOR, useClass: AuditInterceptor },
    { provide: APP_FILTER, useClass: HttpExceptionFilter },
  ],
})
export class AppModule {}

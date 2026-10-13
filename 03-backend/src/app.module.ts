import { Module } from '@nestjs/common';
import { ConfigModule, ConfigService } from '@nestjs/config';
import { TypeOrmModule } from '@nestjs/typeorm';
import { APP_FILTER, APP_GUARD, APP_INTERCEPTOR } from '@nestjs/core';

import configuration from './config/configuration.js';
import { envValidationSchema } from './config/validation.js';
import {
  Category, Customer, Order, OrderItem, Payment, Product, Stock, StockMovement,
  Supplier, Unit, User, Warehouse,
} from './database/entities/index.js';

/** Barcha 12 jadval — yangi entity qo'shilsa shu ro'yxatga ham qo'shiladi. */
const ENTITIES = [
  User, Category, Unit, Supplier, Warehouse, Product,
  Stock, StockMovement, Customer, Order, OrderItem, Payment,
];

import { HttpExceptionFilter, ResponseInterceptor, RolesGuard } from './common/index.js';
import { JwtAuthGuard } from './modules/auth/jwt-auth.guard.js';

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
        entities: ENTITIES,
        synchronize: config.get<boolean>('database.synchronize') ?? false,
        logging: config.get<boolean>('database.logging') ?? false,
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
  ],
  providers: [
    // Tartib muhim: avval autentifikatsiya, keyin rol tekshiruvi
    { provide: APP_GUARD, useClass: JwtAuthGuard },
    { provide: APP_GUARD, useClass: RolesGuard },
    { provide: APP_INTERCEPTOR, useClass: ResponseInterceptor },
    { provide: APP_FILTER, useClass: HttpExceptionFilter },
  ],
})
export class AppModule {}

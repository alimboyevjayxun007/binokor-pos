import { Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';
import {
  Order, OrderItem, Payment, Product, Stock, StockMovement, Customer, Warehouse, User, UserStore,
} from '../../database/entities/index.js';
import { OrdersController } from './orders.controller.js';
import { OrdersService } from './orders.service.js';
import { AuditLogsModule } from '../audit-logs/audit-logs.module.js';

@Module({
  imports: [
    TypeOrmModule.forFeature([
      Order, OrderItem, Payment, Product, Stock, StockMovement, Customer, Warehouse, User, UserStore,
    ]),
    // AuditLogsModule — D3: yetkazishga tayinlash/yakunlashni aniq
    // DELIVERY_ASSIGNED/DELIVERY_COMPLETED yozuvlari bilan audit qilish
    // uchun (`CustomersModule`dagi CUSTOMER_ANONYMIZED bilan bir xil naqsh).
    AuditLogsModule,
  ],
  controllers: [OrdersController],
  providers: [OrdersService],
  exports: [OrdersService],
})
export class OrdersModule {}

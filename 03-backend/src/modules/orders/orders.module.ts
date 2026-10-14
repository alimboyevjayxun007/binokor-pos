import { Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';
import {
  Order, OrderItem, Payment, Product, Stock, StockMovement, Customer, Warehouse, User,
} from '../../database/entities/index.js';
import { OrdersController } from './orders.controller.js';
import { OrdersService } from './orders.service.js';

@Module({
  imports: [
    TypeOrmModule.forFeature([
      Order, OrderItem, Payment, Product, Stock, StockMovement, Customer, Warehouse, User,
    ]),
  ],
  controllers: [OrdersController],
  providers: [OrdersService],
  exports: [OrdersService],
})
export class OrdersModule {}

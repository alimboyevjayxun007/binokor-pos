import { Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';
import { Order, OrderItem, Payment, Product, Stock, StockMovement, Customer } from '../../database/entities/index.js';

@Module({
  imports: [TypeOrmModule.forFeature([Order, OrderItem, Payment, Product, Stock, StockMovement, Customer])],
  controllers: [],
  providers: [],
  exports: [],
})
export class OrdersModule {}

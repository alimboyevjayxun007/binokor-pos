import { Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';
import { Order, OrderItem, Product, Stock, Customer, Category, Warehouse } from '../../database/entities/index.js';

@Module({
  imports: [TypeOrmModule.forFeature([Order, OrderItem, Product, Stock, Customer, Category, Warehouse])],
  controllers: [],
  providers: [],
  exports: [],
})
export class ReportsModule {}

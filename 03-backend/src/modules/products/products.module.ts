import { Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';
import {
  Product, Category, Unit, Supplier, Stock, Warehouse, OrderItem,
} from '../../database/entities/index.js';
import { ProductsController } from './products.controller.js';
import { ProductsService } from './products.service.js';

@Module({
  // `Warehouse` — mahsulot yaratilganda barcha omborlar uchun 0 qoldiqli
  // `stock` qatorlarini yaratish uchun; `OrderItem` — mahsulotni
  // o'chirishdan oldin sotuvlarda ishtirok etganini tekshirish uchun kerak.
  imports: [TypeOrmModule.forFeature([Product, Category, Unit, Supplier, Stock, Warehouse, OrderItem])],
  controllers: [ProductsController],
  providers: [ProductsService],
  exports: [ProductsService],
})
export class ProductsModule {}

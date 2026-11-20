import { Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';
import {
  Order, Product, Stock, StockMovement, User, UserStore, Warehouse,
} from '../../database/entities/index.js';
import { WarehousesController } from './warehouses.controller.js';
import { WarehousesService } from './warehouses.service.js';

@Module({
  // `StockMovement` — ombor o'chirilishdan oldin harakatlar tarixida
  // ishtirok etganini tekshirish uchun kerak (DAT-05 — 500 o'rniga 409).
  // `UserStore` — MT-04 (`manager_id` do'konga biriktirilganligini tekshirish).
  imports: [TypeOrmModule.forFeature([Warehouse, Stock, User, Product, Order, StockMovement, UserStore])],
  controllers: [WarehousesController],
  providers: [WarehousesService],
  exports: [WarehousesService],
})
export class WarehousesModule {}

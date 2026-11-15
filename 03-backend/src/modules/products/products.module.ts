import { Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';
import {
  Product, Category, Unit, Supplier, Stock, Warehouse, OrderItem, StockMovement, UnitConversion,
  ProductPrice,
} from '../../database/entities/index.js';
import { ProductsController } from './products.controller.js';
import { ProductsService } from './products.service.js';
import { AuditLogsModule } from '../audit-logs/audit-logs.module.js';

@Module({
  // `Warehouse` — mahsulot yaratilganda barcha omborlar uchun 0 qoldiqli
  // `stock` qatorlarini yaratish uchun; `OrderItem`/`StockMovement` —
  // mahsulotni o'chirishdan oldin sotuvlarda/ombor harakatlarida ishtirok
  // etganini tekshirish uchun kerak (DAT-05 — 500 o'rniga 409).
  // `AuditLogsModule` — `applyIncomingSupply()` (ta'minot kelganda o'rtacha
  // og'irlikli tannarxni qayta hisoblash, nachalnik ko'rigi — DAT-02/RET-05
  // kelishmovchiligi) narx o'zgarishini aniq audit yozuvi bilan belgilashi
  // uchun (`CustomersModule`dagi `CUSTOMER_ANONYMIZED` bilan bir xil naqsh).
  imports: [
    TypeOrmModule.forFeature([
      Product, Category, Unit, Supplier, Stock, Warehouse, OrderItem, StockMovement,
      UnitConversion, ProductPrice,
    ]),
    AuditLogsModule,
  ],
  controllers: [ProductsController],
  providers: [ProductsService],
  exports: [ProductsService],
})
export class ProductsModule {}

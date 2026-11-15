import { Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';
import {
  Product, Stock, StockMovement, Supplier, Supply, SupplyItem, Warehouse,
} from '../../database/entities/index.js';
import { SuppliesController } from './supplies.controller.js';
import { SuppliesService } from './supplies.service.js';
import { ProductsModule } from '../products/products.module.js';

@Module({
  // `ProductsModule` — nachalnik ko'rigi (DAT-02/RET-05 kelishmovchiligi):
  // faktura tasdiqlanganda `ProductsService.applyIncomingSupply()` chaqirib,
  // o'rtacha og'irlikli tannarxni (va audit yozuvini) shu modul ichida
  // qayta hisoblatadi — tannarx hisoblash mantig'i `products` modulida
  // bitta joyda qoladi.
  imports: [
    TypeOrmModule.forFeature([Supply, SupplyItem, Supplier, Warehouse, Product, Stock, StockMovement]),
    ProductsModule,
  ],
  controllers: [SuppliesController],
  providers: [SuppliesService],
  exports: [SuppliesService],
})
export class SuppliesModule {}

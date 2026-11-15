import { Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';
import {
  Product, Stock, StockMovement, Warehouse, WarehouseTransfer, WarehouseTransferItem,
} from '../../database/entities/index.js';
import { WarehouseTransfersController } from './warehouse-transfers.controller.js';
import { WarehouseTransfersService } from './warehouse-transfers.service.js';

@Module({
  imports: [TypeOrmModule.forFeature([
    WarehouseTransfer, WarehouseTransferItem, Warehouse, Product, Stock, StockMovement,
  ])],
  controllers: [WarehouseTransfersController],
  providers: [WarehouseTransfersService],
  exports: [WarehouseTransfersService],
})
export class WarehouseTransfersModule {}

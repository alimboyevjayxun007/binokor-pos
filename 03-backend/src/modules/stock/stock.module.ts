import { Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';
import { Stock, StockMovement, Product, Warehouse } from '../../database/entities/index.js';
import { StockController } from './stock.controller.js';
import { StockService } from './stock.service.js';
import { StockMovementsController } from './stock-movements.controller.js';
import { StockMovementsService } from './stock-movements.service.js';

@Module({
  imports: [TypeOrmModule.forFeature([Stock, StockMovement, Product, Warehouse])],
  controllers: [StockController, StockMovementsController],
  providers: [StockService, StockMovementsService],
  exports: [StockService, StockMovementsService],
})
export class StockModule {}

import { Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';
import { Stock, StockMovement, Product, Warehouse } from '../../database/entities/index.js';

@Module({
  imports: [TypeOrmModule.forFeature([Stock, StockMovement, Product, Warehouse])],
  controllers: [],
  providers: [],
  exports: [],
})
export class StockModule {}

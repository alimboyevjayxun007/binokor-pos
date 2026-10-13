import { Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';
import { Warehouse, Stock, User } from '../../database/entities/index.js';

@Module({
  imports: [TypeOrmModule.forFeature([Warehouse, Stock, User])],
  controllers: [],
  providers: [],
  exports: [],
})
export class WarehousesModule {}

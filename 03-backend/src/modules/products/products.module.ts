import { Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';
import { Product, Category, Unit, Supplier, Stock } from '../../database/entities/index.js';

@Module({
  imports: [TypeOrmModule.forFeature([Product, Category, Unit, Supplier, Stock])],
  controllers: [],
  providers: [],
  exports: [],
})
export class ProductsModule {}

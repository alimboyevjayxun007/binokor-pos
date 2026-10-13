import { Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';
import { Supplier, Product } from '../../database/entities/index.js';

@Module({
  imports: [TypeOrmModule.forFeature([Supplier, Product])],
  controllers: [],
  providers: [],
  exports: [],
})
export class SuppliersModule {}

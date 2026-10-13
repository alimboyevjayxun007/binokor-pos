import { Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';
import { Category, Product } from '../../database/entities/index.js';

@Module({
  imports: [TypeOrmModule.forFeature([Category, Product])],
  controllers: [],
  providers: [],
  exports: [],
})
export class CategoriesModule {}

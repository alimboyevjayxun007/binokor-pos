import { Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';
import { Customer, Order } from '../../database/entities/index.js';

@Module({
  imports: [TypeOrmModule.forFeature([Customer, Order])],
  controllers: [],
  providers: [],
  exports: [],
})
export class CustomersModule {}

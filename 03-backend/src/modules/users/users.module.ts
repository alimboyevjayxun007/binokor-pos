import { Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';
import { Order, Payment, StockMovement, User } from '../../database/entities/index.js';
import { UsersController } from './users.controller.js';
import { UsersService } from './users.service.js';

@Module({
  // `StockMovement`/`Payment` — foydalanuvchini o'chirishdan oldin ombor
  // harakatlarida/to'lovlarda ishtirok etganini tekshirish uchun kerak
  // (DAT-05 — 500 o'rniga 409).
  imports: [TypeOrmModule.forFeature([User, Order, StockMovement, Payment])],
  controllers: [UsersController],
  providers: [UsersService],
  exports: [UsersService],
})
export class UsersModule {}

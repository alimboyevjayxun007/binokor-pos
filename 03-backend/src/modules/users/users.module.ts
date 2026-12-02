import { Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';
import {
  Order, Payment, RolePermission, StockMovement, User, UserPermission, UserStore,
} from '../../database/entities/index.js';
import { UsersController } from './users.controller.js';
import { UsersService } from './users.service.js';

@Module({
  // `StockMovement`/`Payment` — foydalanuvchini o'chirishdan oldin ombor
  // harakatlarida/to'lovlarda ishtirok etganini tekshirish uchun kerak
  // (DAT-05 — 500 o'rniga 409). `UserStore` — MT-01/A.6 do'kon biriktirish.
  // `UserPermission` — a non-ADMIN may not manage an account that holds more rights.
  // `RolePermission` — an ADMIN may not assign or manage rights they do not hold.
  imports: [TypeOrmModule.forFeature([User, Order, StockMovement, Payment, UserStore, UserPermission, RolePermission])],
  controllers: [UsersController],
  providers: [UsersService],
  exports: [UsersService],
})
export class UsersModule {}

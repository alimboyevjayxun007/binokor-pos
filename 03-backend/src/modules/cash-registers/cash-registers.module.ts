import { Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';
import { CashRegister } from '../../database/entities/index.js';
import { CashRegistersController } from './cash-registers.controller.js';
import { CashRegistersService } from './cash-registers.service.js';

/** ADR-13 — cash registers (`31-cash-registers.sql`). */
@Module({
  imports: [TypeOrmModule.forFeature([CashRegister])],
  controllers: [CashRegistersController],
  providers: [CashRegistersService],
})
export class CashRegistersModule {}

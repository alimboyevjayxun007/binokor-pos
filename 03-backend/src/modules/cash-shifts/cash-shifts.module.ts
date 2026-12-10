import { Global, Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';
import { CashRegister, CashShift, Payment } from '../../database/entities/index.js';
import { CashShiftsController } from './cash-shifts.controller.js';
import { CashShiftsService } from './cash-shifts.service.js';

/**
 * POS-03 — kassa smenasi moduli. `@Global()` ATAYLAB — `FiscalModule`
 * bilan BIR XIL sabab (`fiscal.module.ts` izohiga qarang): `OrdersService`
 * (`src/modules/orders/**`, D3/E2 ayni paytda kengaytirgan) `orders.module.ts`ga
 * qo'shimcha `imports` yozmasdan `CashShiftsService`ni inject qila oladi
 * (`CASH_SHIFT_REQUIRED=true` bo'lsa naqd sotuvdan oldin tekshirish uchun).
 */
@Global()
@Module({
  imports: [TypeOrmModule.forFeature([CashShift, Payment, CashRegister])],
  controllers: [CashShiftsController],
  providers: [CashShiftsService],
  exports: [CashShiftsService],
})
export class CashShiftsModule {}

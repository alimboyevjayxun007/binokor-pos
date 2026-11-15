import { Global, Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';
import { FiscalReceipt, Order } from '../../database/entities/index.js';
import { FiscalController } from './fiscal.controller.js';
import { FiscalService } from './fiscal.service.js';
import { NullFiscalAdapter } from './null-fiscal.adapter.js';
import { AuditLogsModule } from '../audit-logs/audit-logs.module.js';

/**
 * POS-05 — fiskal modul. `@Global()` ATAYLAB: `OrdersService` (D3 agenti
 * ayni paytda kengaytirayotgan `src/modules/orders/**`) `FiscalService`ni
 * konstruktorida inject qilishi kerak (yangi sotuv yaratilgandan keyin
 * fiskallashtirish uchun), lekin `orders.module.ts`ni tahrirlamasdan —
 * global modul eksport qilgan provayderlar HAR QANDAY modulga qo'shimcha
 * `imports` yozmasdan ulanadi. Shu bilan D3 bilan fayl to'qnashuvi
 * (`orders.module.ts`) butunlay oldini olinadi.
 */
@Global()
@Module({
  imports: [TypeOrmModule.forFeature([Order, FiscalReceipt]), AuditLogsModule],
  controllers: [FiscalController],
  providers: [NullFiscalAdapter, FiscalService],
  exports: [FiscalService],
})
export class FiscalModule {}

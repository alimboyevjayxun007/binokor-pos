import { Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';
import { Customer, Order } from '../../database/entities/index.js';
import { CustomersController } from './customers.controller.js';
import { CustomersService } from './customers.service.js';
import { AuditLogsModule } from '../audit-logs/audit-logs.module.js';

@Module({
  // AuditLogsModule — anonimlashtirish uchun aniq `CUSTOMER_ANONYMIZED`
  // yozuvini yozish uchun (mavjud `AuditLogsService.record()` chaqiriladi,
  // audit-logs modulining o'zi o'zgartirilmaydi).
  imports: [TypeOrmModule.forFeature([Customer, Order]), AuditLogsModule],
  controllers: [CustomersController],
  providers: [CustomersService],
  exports: [CustomersService],
})
export class CustomersModule {}

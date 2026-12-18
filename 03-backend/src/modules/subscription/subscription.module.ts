import { Global, Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';
import {
  Store, StoreSubscription, SubscriptionInvoice, Tariff,
} from '../../database/entities/index.js';
import { PaymeModule } from '../payme/payme.module.js';
import { SubscriptionController } from './subscription.controller.js';
import { SubscriptionService } from './subscription.service.js';
import { SubscriptionLimitsService } from './subscription-limits.service.js';

/**
 * ADR-15/16 — the store-side subscription (`/subscription/*`) and the tariff-limit service.
 * `@Global()` so that `UsersService`, `WarehousesService` and `ProductsService` can inject
 * `SubscriptionLimitsService` without their modules importing this one.
 */
@Global()
@Module({
  imports: [TypeOrmModule.forFeature([Store, StoreSubscription, SubscriptionInvoice, Tariff]), PaymeModule],
  controllers: [SubscriptionController],
  providers: [SubscriptionService, SubscriptionLimitsService],
  exports: [SubscriptionLimitsService],
})
export class SubscriptionModule {}

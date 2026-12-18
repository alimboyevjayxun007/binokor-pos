import { Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';
import { PaymeTransaction, SubscriptionInvoice, Tariff } from '../../database/entities/index.js';
import { PaymeController } from './payme.controller.js';
import { PaymeService } from './payme.service.js';
import { PaymeSettingsService } from './payme-settings.service.js';
import { PAYME_FETCH, PaymeSubscribeClient, type FetchLike } from './payme-subscribe.client.js';

/** ADR-16 — Payme Merchant API (`POST /payme`) and the Subscribe API client. */
@Module({
  imports: [TypeOrmModule.forFeature([PaymeTransaction, SubscriptionInvoice, Tariff])],
  controllers: [PaymeController],
  providers: [
    PaymeService,
    PaymeSettingsService,
    PaymeSubscribeClient,
    // The real transport is the global `fetch`; tests replace this token with a fake.
    { provide: PAYME_FETCH, useValue: ((url, init) => fetch(url, init)) as FetchLike },
  ],
  exports: [PaymeSettingsService, PaymeSubscribeClient],
})
export class PaymeModule {}

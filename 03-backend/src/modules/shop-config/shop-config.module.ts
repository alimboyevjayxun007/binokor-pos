import { Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';
import { CashRegister, Store } from '../../database/entities/index.js';
import { ShopConfigController } from './shop-config.controller.js';
import { ShopConfigService } from './shop-config.service.js';
import { StoreRequisitesController } from './store-requisites.controller.js';

/** DE-FIX band 1 — `GET /config/receipt` (POS-02); ADR-13 — `/store/requisites`. */
@Module({
  imports: [TypeOrmModule.forFeature([Store, CashRegister])],
  controllers: [ShopConfigController, StoreRequisitesController],
  providers: [ShopConfigService],
})
export class ShopConfigModule {}
